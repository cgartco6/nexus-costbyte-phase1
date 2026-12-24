// src/app/api/payments/payfast/intent/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { buildPayFastSignature } from "@/lib/payments/payfast";

const PACKAGES = new Map<string, { kind: "CREDIT_PACK" | "SUBSCRIPTION"; amountCents: number; credits: number; label: string }>([
  ["pack-49", { kind: "CREDIT_PACK", amountCents: 4900, credits: 25, label: "CostByte Starter Pack" }],
  ["pack-149", { kind: "CREDIT_PACK", amountCents: 14900, credits: 85, label: "CostByte Growth Pack" }],
  ["pack-299", { kind: "CREDIT_PACK", amountCents: 29900, credits: 190, label: "CostByte Scale Pack" }],
  ["starter-299", { kind: "SUBSCRIPTION", amountCents: 29900, credits: 150, label: "CostByte Starter Plan" }],
  ["business-599", { kind: "SUBSCRIPTION", amountCents: 59900, credits: 350, label: "CostByte Business Plan" }],
  ["pro-999", { kind: "SUBSCRIPTION", amountCents: 99900, credits: 700, label: "CostByte Pro Plan" }],
]);

const payfastSchema = z.object({
  kind: z.enum(["CREDIT_PACK", "SUBSCRIPTION"]),
  packageCode: z.string().trim().min(2),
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
  const parsed = payfastSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid PayFast request" }, { status: 400 });
  }

  const pkg = PACKAGES.get(parsed.data.packageCode);
  if (!pkg || pkg.kind !== parsed.data.kind) {
    return NextResponse.json({ error: "Unknown package" }, { status: 400 });
  }

  const inserted = await pool.query(
    `INSERT INTO payment_intents
       (tenant_id, user_id, provider, kind, package_code, amount_cents,
        currency, credits_to_allocate, status, idempotency_key)
     VALUES ($1, $2, 'PAYFAST', $3, $4, $5, 'ZAR', $6, 'PENDING_VERIFICATION', $7)
     ON CONFLICT (tenant_id, idempotency_key) DO UPDATE
     SET updated_at = payment_intents.updated_at
     RETURNING id, amount_cents, credits_to_allocate`,
    [
      user.tenant_id,
      user.id,
      pkg.kind,
      parsed.data.packageCode,
      pkg.amountCents,
      pkg.credits,
      parsed.data.idempotencyKey,
    ]
  );

  const intent = inserted.rows[0];
  const sandbox = process.env.PAYFAST_SANDBOX !== "false";
  const processUrl = sandbox
    ? "https://sandbox.payfast.co.za/eng/process"
    : "https://www.payfast.co.za/eng/process";
  const appUrl = process.env.APP_URL || "http://127.0.0.1:3000";

  const fields: Record<string, string> = {
    merchant_id: process.env.PAYFAST_MERCHANT_ID || "10000100",
    merchant_key: process.env.PAYFAST_MERCHANT_KEY || "46f0cd694581a",
    return_url: `${appUrl}/?payfast=return`,
    cancel_url: `${appUrl}/?payfast=cancel`,
    notify_url: `${appUrl}/api/webhooks/payfast`,
    m_payment_id: intent.id,
    amount: (intent.amount_cents / 100).toFixed(2),
    item_name: pkg.label,
    email_address: user.email,
  };
  fields.signature = buildPayFastSignature(fields, process.env.PAYFAST_PASSPHRASE);

  return NextResponse.json({
    checkout: {
      provider: "PAYFAST",
      sandbox,
      processUrl,
      method: "POST",
      fields,
    },
  });
}
