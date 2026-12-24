import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const CREDIT_PACK_CATALOG = new Map<
  string,
  { amountCents: number; credits: number; label: string }
>([
  ["pack-49", { amountCents: 4900, credits: 25, label: "Starter Pack R49" }],
  ["pack-149", { amountCents: 14900, credits: 85, label: "Growth Pack R149" }],
  ["pack-299", { amountCents: 29900, credits: 190, label: "Scale Pack R299" }],
]);

const SUBSCRIPTION_TIER_CATALOG = new Map<
  string,
  { amountCents: number; credits: number; label: string }
>([
  ["starter-299", { amountCents: 29900, credits: 150, label: "Starter R299/mo" }],
  ["business-599", { amountCents: 59900, credits: 350, label: "Business R599/mo" }],
  ["pro-999", { amountCents: 99900, credits: 700, label: "Professional R999/mo" }],
]);

const createEftIntentSchema = z.object({
  kind: z.enum(["CREDIT_PACK", "SUBSCRIPTION"]),
  packageCode: z.string().trim().min(2).max(40),
  bankReference: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9\-_/. ]{3,64}$/, "Invalid bank reference format")
    .optional(),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createEftIntentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid EFT intent payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { kind, packageCode, bankReference, idempotencyKey } = parsed.data;
  const catalogEntry =
    kind === "CREDIT_PACK"
      ? CREDIT_PACK_CATALOG.get(packageCode)
      : SUBSCRIPTION_TIER_CATALOG.get(packageCode);

  if (!catalogEntry) {
    return NextResponse.json(
      { error: "Unknown or unsupported ZAR packageCode for EFT" },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    if (idempotencyKey) {
      const existingAudit = await client.query(
        `SELECT target_id
         FROM audit_logs
         WHERE tenant_id = $1
           AND actor_user_id = $2
           AND action = 'EFT_INTENT_CREATED'
           AND metadata->>'idempotencyKey' = $3
         ORDER BY created_at DESC
         LIMIT 1`,
        [user.tenant_id, user.id, idempotencyKey]
      );

      const existingId = existingAudit.rows[0]?.target_id as string | undefined;
      if (existingId) {
        const existingIntent = await client.query(
          `SELECT id, provider, kind, amount_cents, currency, credits_to_allocate,
                  status, provider_reference, created_at
           FROM payment_intents
           WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
          [existingId, user.tenant_id, user.id]
        );
        if (existingIntent.rows[0]) {
          await client.query("COMMIT");
          return NextResponse.json(
            { intent: existingIntent.rows[0], idempotent: true },
            { status: 200 }
          );
        }
      }
    }

    const generatedRef =
      bankReference ??
      `CB-EFT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

    const inserted = await client.query(
      `INSERT INTO payment_intents
         (tenant_id, user_id, provider, kind, amount_cents, currency,
          credits_to_allocate, status, provider_reference)
       VALUES ($1, $2, 'MANUAL_EFT', $3, $4, 'ZAR', $5, 'PENDING_VERIFICATION', $6)
       RETURNING id, provider, kind, amount_cents, currency, credits_to_allocate,
                 status, provider_reference, created_at`,
      [
        user.tenant_id,
        user.id,
        kind,
        catalogEntry.amountCents,
        catalogEntry.credits,
        generatedRef,
      ]
    );

    const intent = inserted.rows[0];

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'EFT_INTENT_CREATED', 'payment_intent', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        intent.id,
        JSON.stringify({
          packageCode,
          packageLabel: catalogEntry.label,
          amountCents: catalogEntry.amountCents,
          currency: "ZAR",
          creditsToAllocate: catalogEntry.credits,
          providerReference: generatedRef,
          idempotencyKey: idempotencyKey ?? null,
        }),
      ]
    );

    await client.query("COMMIT");

    return NextResponse.json(
      {
        intent,
        settlement: {
          status: "PENDING_VERIFICATION",
          creditsAllocatedNow: 0,
          currency: "ZAR",
          amountZar: (catalogEntry.amountCents / 100).toFixed(2),
          paymentReference: generatedRef,
          note: "Credits are allocated only after owner EFT reconciliation via POST /api/owner/payments/[id]/verify-eft.",
        },
      },
      { status: 201 }
    );
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to create EFT payment intent" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
