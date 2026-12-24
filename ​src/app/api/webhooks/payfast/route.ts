import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { verifyPayFastSignature } from "@/lib/payments/payfast";

export async function POST(req: Request) {
  const rawBody = await req.text();
  const params = new URLSearchParams(rawBody);
  const fields: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    fields[k] = v;
  }

  const signatureOk = verifyPayFastSignature(
    fields,
    fields.signature,
    process.env.PAYFAST_PASSPHRASE
  );

  const eventHash = crypto
    .createHash("sha256")
    .update(rawBody || JSON.stringify(fields))
    .digest("hex");

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const eventInsert = await client.query(
      `INSERT INTO webhook_events (provider, event_hash, verified, payload)
       VALUES ('PAYFAST', $1, $2, $3::jsonb)
       ON CONFLICT (event_hash) DO NOTHING
       RETURNING id`,
      [eventHash, signatureOk, JSON.stringify(fields)]
    );

    if (!eventInsert.rows[0]) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "duplicate_ignored" }, { status: 200 });
    }

    if (!signatureOk) {
      await client.query("COMMIT");
      return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
    }

    const intentId = fields.m_payment_id;
    const paymentStatus = (fields.payment_status || "").toUpperCase();
    const amountGrossZar = Number(fields.amount_gross || "0");

    if (!intentId) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "recorded_no_intent" }, { status: 200 });
    }

    const intentRes = await client.query(
      `SELECT id, tenant_id, user_id, amount_cents, credits_to_allocate, status
       FROM payment_intents
       WHERE id = $1
       FOR UPDATE`,
      [intentId]
    );
    const intent = intentRes.rows[0];
    if (!intent) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "intent_not_found" }, { status: 200 });
    }

    const expectedCents = Number(intent.amount_cents);
    const receivedCents = Math.round(amountGrossZar * 100);
    if (paymentStatus === "COMPLETE" && receivedCents === expectedCents) {
      if (intent.status !== "PAID") {
        await client.query(
          `UPDATE payment_intents
           SET status = 'PAID', provider_reference = $1, updated_at = NOW()
           WHERE id = $2`,
          [fields.pf_payment_id || eventHash.slice(0, 16), intent.id]
        );
        await client.query(
          `UPDATE credit_accounts
           SET balance_credits = balance_credits + $1, updated_at = NOW()
           WHERE tenant_id = $2 AND user_id = $3`,
          [intent.credits_to_allocate, intent.tenant_id, intent.user_id]
        );
        await client.query(
          `INSERT INTO credit_ledger
             (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
           VALUES ($1, $2, 'ALLOCATE', $3, $4, $5)
           ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
          [
            intent.tenant_id,
            intent.user_id,
            intent.credits_to_allocate,
            `payfast:${intent.id}`,
            fields.pf_payment_id || intent.id,
          ]
        );
      }
    } else if (paymentStatus === "FAILED" || paymentStatus === "CANCELLED") {
      if (intent.status === "PENDING_VERIFICATION") {
        await client.query(
          `UPDATE payment_intents SET status = 'FAILED', updated_at = NOW() WHERE id = $1`,
          [intent.id]
        );
      }
    }

    await client.query("COMMIT");
    return NextResponse.json({ status: "ok" }, { status: 200 });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
