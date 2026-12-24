import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const idSchema = z.string().uuid();

const refundSchema = z.object({
  reason: z.string().trim().min(3).max(500),
  creditsToClawback: z.number().int().min(0).max(1_000_000).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid payment intent ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = refundSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Refund reason is required", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const intentRes = await client.query(
      `SELECT id, tenant_id, user_id, provider, amount_cents, currency,
              credits_to_allocate, status
       FROM payment_intents
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [id, user.tenant_id]
    );

    const intent = intentRes.rows[0];
    if (!intent) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Payment intent not found" }, { status: 404 });
    }

    if (intent.status === "REFUNDED") {
      await client.query("COMMIT");
      return NextResponse.json({ id: intent.id, status: "REFUNDED", idempotent: true });
    }

    if (intent.status !== "PAID") {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: `Only PAID intents can be refunded (current: ${intent.status})` },
        { status: 409 }
      );
    }

    const requestedClawback =
      parsed.data.creditsToClawback ?? intent.credits_to_allocate;

    const acctRes = await client.query(
      `SELECT balance_credits
       FROM credit_accounts
       WHERE tenant_id = $1 AND user_id = $2
       FOR UPDATE`,
      [intent.tenant_id, intent.user_id]
    );
    const currentBalance = Number(acctRes.rows[0]?.balance_credits ?? 0);
    const actualClawback = Math.min(Math.max(currentBalance, 0), requestedClawback);

    await client.query(
      `UPDATE payment_intents
       SET status = 'REFUNDED', updated_at = NOW()
       WHERE id = $1 AND tenant_id = $2`,
      [intent.id, user.tenant_id]
    );

    if (actualClawback > 0) {
      await client.query(
        `UPDATE credit_accounts
         SET balance_credits = balance_credits - $1, updated_at = NOW()
         WHERE tenant_id = $2 AND user_id = $3`,
        [actualClawback, intent.tenant_id, intent.user_id]
      );
    }

    const idempotencyKey = `payment-refund:${intent.id}`;
    await client.query(
      `INSERT INTO credit_ledger
         (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id, metadata)
       VALUES ($1, $2, 'REFUND', $3, $4, $5, $6::jsonb)
       ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
      [
        intent.tenant_id,
        intent.user_id,
        -actualClawback,
        idempotencyKey,
        intent.id,
        JSON.stringify({
          reason: parsed.data.reason,
          requestedClawback,
          actualClawback,
          refundedBy: user.id,
        }),
      ]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'PAYMENT_REFUNDED', 'payment_intent', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        intent.id,
        JSON.stringify({
          amountCents: intent.amount_cents,
          currency: intent.currency,
          requestedClawback,
          actualClawback,
          reason: parsed.data.reason,
        }),
      ]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      id: intent.id,
      status: "REFUNDED",
      requestedClawback,
      actualClawback,
      unrecoveredCredits: Math.max(0, requestedClawback - actualClawback),
    });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Refund failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
