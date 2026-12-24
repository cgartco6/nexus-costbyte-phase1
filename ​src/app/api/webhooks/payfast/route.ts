import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";

function buildPayFastSignature(
  params: Record<string, string>,
  passphrase?: string
): string {
  const keys = Object.keys(params)
    .filter((k) => k !== "signature" && params[k] !== "")
    .sort();

  const query = keys
    .map((k) => `${k}=${encodeURIComponent(params[k].trim()).replace(/%20/g, "+")}`)
    .join("&");

  const withPassphrase = passphrase
    ? `${query}&passphrase=${encodeURIComponent(passphrase.trim()).replace(/%20/g, "+")}`
    : query;

  return crypto.createHash("md5").update(withPassphrase).digest("hex");
}

export async function POST(req: Request) {
  const rawBody = await req.text();
  const formParams = new URLSearchParams(rawBody);
  const payload: Record<string, string> = {};
  for (const [k, v] of formParams.entries()) {
    payload[k] = v;
  }

  const receivedSig = (payload.signature ?? "").toLowerCase();
  const expectedSig = buildPayFastSignature(
    payload,
    process.env.PAYFAST_PASSPHRASE
  );

  const sigValid =
    receivedSig.length > 0 &&
    receivedSig.length === expectedSig.length &&
    crypto.timingSafeEqual(Buffer.from(receivedSig), Buffer.from(expectedSig));

  const eventHash = crypto
    .createHash("sha256")
    .update(`payfast:${rawBody}`)
    .digest("hex");

  await pool.query(
    `INSERT INTO webhook_events (provider, event_hash, verified, payload)
     VALUES ('PAYFAST', $1, $2, $3::jsonb)
     ON CONFLICT (event_hash) DO NOTHING`,
    [eventHash, sigValid, JSON.stringify(payload)]
  );

  if (!sigValid) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const intentId = payload.m_payment_id;
  const paymentStatus = payload.payment_status;

  if (!intentId || paymentStatus !== "COMPLETE") {
    return NextResponse.json({ received: true, status: paymentStatus ?? "IGNORED" });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const intentRes = await client.query(
      `SELECT id, tenant_id, user_id, credits_to_allocate, status
       FROM payment_intents
       WHERE id = $1 AND provider = 'PAYFAST'
       FOR UPDATE`,
      [intentId]
    );
    const intent = intentRes.rows[0];

    if (!intent) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Intent not found" }, { status: 404 });
    }

    if (intent.status !== "PAID") {
      await client.query(
        `UPDATE payment_intents
         SET status = 'PAID', provider_reference = $1, updated_at = NOW()
         WHERE id = $2`,
        [payload.pf_payment_id ?? null, intent.id]
      );

      if (intent.credits_to_allocate > 0) {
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
            payload.pf_payment_id ?? intent.id,
          ]
        );
      }
    }

    await client.query("COMMIT");
    return NextResponse.json({ received: true, status: "PAID" });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Reconciliation failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
