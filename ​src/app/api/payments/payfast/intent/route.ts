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

const createPayFastIntentSchema = z.object({
  kind: z.enum(["CREDIT_PACK", "SUBSCRIPTION"]),
  packageCode: z.string().trim().min(2).max(40),
  idempotencyKey: z.string().trim().min(8).max(128).optional(),
});

function encodePayFastValue(value: string): string {
  return encodeURIComponent(value.trim()).replace(/%20/g, "+");
}

function buildPayFastSignature(
  params: Record<string, string>,
  passphrase?: string
): string {
  const keys = Object.keys(params)
    .filter((k) => k !== "signature" && params[k].trim() !== "")
    .sort();

  const query = keys
    .map((k) => `${k}=${encodePayFastValue(params[k])}`)
    .join("&");

  const withPassphrase = passphrase?.trim()
    ? `${query}&passphrase=${encodePayFastValue(passphrase)}`
    : query;

  return crypto.createHash("md5").update(withPassphrase).digest("hex");
}

function getAppBaseUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/$/, "");
  return new URL(req.url).origin;
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const merchantId = process.env.PAYFAST_MERCHANT_ID?.trim();
  const merchantKey = process.env.PAYFAST_MERCHANT_KEY?.trim();
  if (!merchantId || !merchantKey) {
    return NextResponse.json(
      {
        error:
          "PayFast is not configured on the server (PAYFAST_MERCHANT_ID / PAYFAST_MERCHANT_KEY missing).",
      },
      { status: 503 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createPayFastIntentSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid PayFast intent payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { kind, packageCode, idempotencyKey } = parsed.data;
  const catalogEntry =
    kind === "CREDIT_PACK"
      ? CREDIT_PACK_CATALOG.get(packageCode)
      : SUBSCRIPTION_TIER_CATALOG.get(packageCode);

  if (!catalogEntry) {
    return NextResponse.json(
      { error: "Unknown or unsupported ZAR packageCode for PayFast" },
      { status: 400 }
    );
  }

  const sandbox = process.env.PAYFAST_SANDBOX !== "false";
  const processUrl = sandbox
    ? "https://sandbox.payfast.co.za/eng/process"
    : "https://www.payfast.co.za/eng/process";
  const baseUrl = getAppBaseUrl(req);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    let intent: {
      id: string;
      provider: string;
      kind: string;
      amount_cents: number;
      currency: string;
      credits_to_allocate: number;
      status: string;
      provider_reference: string | null;
      created_at: string;
    } | null = null;

    let idempotent = false;

    if (idempotencyKey) {
      const existingAudit = await client.query(
        `SELECT target_id
         FROM audit_logs
         WHERE tenant_id = $1
           AND actor_user_id = $2
           AND action = 'PAYFAST_INTENT_CREATED'
           AND metadata->>'idempotencyKey' = $3
         ORDER BY created_at DESC
         LIMIT 1`,
        [user.tenant_id, user.id, idempotencyKey]
      );
      const existingId = existingAudit.rows[0]?.target_id as string | undefined;
      if (existingId) {
        const existingRes = await client.query(
          `SELECT id, provider, kind, amount_cents, currency, credits_to_allocate,
                  status, provider_reference, created_at
           FROM payment_intents
           WHERE id = $1 AND tenant_id = $2 AND user_id = $3`,
          [existingId, user.tenant_id, user.id]
        );
        if (existingRes.rows[0]) {
          intent = existingRes.rows[0];
          idempotent = true;
        }
      }
    }

    if (!intent) {
      const inserted = await client.query(
        `INSERT INTO payment_intents
           (tenant_id, user_id, provider, kind, amount_cents, currency,
            credits_to_allocate, status, provider_reference)
         VALUES ($1, $2, 'PAYFAST', $3, $4, 'ZAR', $5, 'PENDING_VERIFICATION', NULL)
         RETURNING id, provider, kind, amount_cents, currency, credits_to_allocate,
                   status, provider_reference, created_at`,
        [
          user.tenant_id,
          user.id,
          kind,
          catalogEntry.amountCents,
          catalogEntry.credits,
        ]
      );
      intent = inserted.rows[0];

      await client.query(
        `INSERT INTO audit_logs
           (tenant_id, actor_user_id, action, target_type, target_id, metadata)
         VALUES ($1, $2, 'PAYFAST_INTENT_CREATED', 'payment_intent', $3, $4::jsonb)`,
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
            sandbox,
            idempotencyKey: idempotencyKey ?? null,
          }),
        ]
      );
    }

    await client.query("COMMIT");

    const formFields: Record<string, string> = {
      merchant_id: merchantId,
      merchant_key: merchantKey,
      return_url: `${baseUrl}/?payment=return&intentId=${intent.id}`,
      cancel_url: `${baseUrl}/?payment=cancel&intentId=${intent.id}`,
      notify_url: `${baseUrl}/api/webhooks/payfast`,
      email_address: user.email,
      m_payment_id: intent.id,
      amount: (catalogEntry.amountCents / 100).toFixed(2),
      item_name: `CostByte ${catalogEntry.label}`,
    };

    formFields.signature = buildPayFastSignature(
      formFields,
      process.env.PAYFAST_PASSPHRASE
    );

    return NextResponse.json(
      {
        intent,
        idempotent,
        checkout: {
          provider: "PAYFAST",
          sandbox,
          processUrl,
          method: "POST",
          fields: formFields,
        },
      },
      { status: idempotent ? 200 : 201 }
    );
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to create PayFast payment intent" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
