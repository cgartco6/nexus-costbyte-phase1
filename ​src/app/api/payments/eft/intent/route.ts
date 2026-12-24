// src/app/api/payments/eft/intent/route.ts
import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const PACKAGES = new Map<string, { kind: "CREDIT_PACK" | "SUBSCRIPTION"; amountCents: number; credits: number }>([
  ["pack-49", { kind: "CREDIT_PACK", amountCents: 4900, credits: 25 }],
  ["pack-149", { kind: "CREDIT_PACK", amountCents: 14900, credits: 85 }],
  ["pack-299", { kind: "CREDIT_PACK", amountCents: 29900, credits: 190 }],
  ["starter-299", { kind: "SUBSCRIPTION", amountCents: 29900, credits: 150 }],
  ["business-599", { kind: "SUBSCRIPTION", amountCents: 59900, credits: 350 }],
  ["pro-999", { kind: "SUBSCRIPTION", amountCents: 99900, credits: 700 }],
]);

const eftSchema = z.object({
  kind: z.enum(["CREDIT_PACK", "SUBSCRIPTION"]),
  packageCode: z.string().trim().min(2),
  bankReference: z.string().trim().min(3).max(64).optional(),
  idempotencyKey: z.string().trim().min(4).max(128),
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
  const parsed = eftSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid EFT request" }, { status: 400 });
  }

  const pkg = PACKAGES.get(parsed.data.packageCode);
  if (!pkg || pkg.kind !== parsed.data.kind) {
    return NextResponse.json({ error: "Unknown package" }, { status: 400 });
  }

  const ref =
    parsed.data.bankReference ??
    `EFT-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;

  const inserted = await pool.query(
    `INSERT INTO payment_intents
       (tenant_id, user_id, provider, kind, package_code, amount_cents,
        currency, credits_to_allocate, status, provider_reference, idempotency_key)
     VALUES ($1, $2, 'MANUAL_EFT', $3, $4, $5, 'ZAR', $6, 'PENDING_VERIFICATION', $7, $8)
     ON CONFLICT (tenant_id, idempotency_key) DO UPDATE
     SET updated_at = payment_intents.updated_at
     RETURNING id, provider, kind, package_code, amount_cents, currency,
               credits_to_allocate, status, provider_reference, created_at, updated_at`,
    [
      user.tenant_id,
      user.id,
      pkg.kind,
      parsed.data.packageCode,
      pkg.amountCents,
      pkg.credits,
      ref,
      parsed.data.idempotencyKey,
    ]
  );

  const intent = inserted.rows[0];
  return NextResponse.json(
    {
      intent,
      settlement: { paymentReference: intent.provider_reference },
    },
    { status: 201 }
  );
}
