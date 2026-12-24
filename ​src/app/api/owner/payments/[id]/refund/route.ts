// src/app/api/owner/payments/[id]/refund/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const schema = z.object({ reason: z.string().trim().max(500).optional() });

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "OWNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const { id } = await context.params;
  const parsed = schema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid payload" }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const res = await client.query(
      `SELECT id, user_id, credits_to_allocate, status
       FROM payment_intents WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [id, user.tenant_id]
    );
    const intent = res.rows[0];
    if (!intent || intent.status !== "PAID") {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Only PAID intents can be refunded" }, { status: 409 });
    }

    const acctRes = await client.query(
      `SELECT balance_credits FROM credit_accounts WHERE tenant_id = $1 AND user_id = $2 FOR UPDATE`,
      [user.tenant_id, intent.user_id]
    );
    const currentBalance = Number(acctRes.rows[0]?.balance_credits ?? 0);
    const actualClawback = Math.min(currentBalance, Number(intent.credits_to_allocate));

    await client.query(
      `UPDATE payment_intents SET status = 'REFUNDED', updated_at = NOW() WHERE id = $1`,
      [intent.id]
    );
    if (actualClawback > 0) {
      await client.query(
        `UPDATE credit_accounts SET balance_credits = balance_credits - $1, updated_at = NOW()
         WHERE tenant_id = $2 AND user_id = $3`,
        [actualClawback, user.tenant_id, intent.user_id]
      );
      await client.query(
        `INSERT INTO credit_ledger
           (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
         VALUES ($1, $2, 'REFUND', $3, $4, $5)
         ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
        [user.tenant_id, intent.user_id, -actualClawback, `refund:${intent.id}`, intent.id]
      );
    }

    await client.query(
      `INSERT INTO audit_logs (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'PAYMENT_REFUNDED', 'payment_intent', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        intent.id,
        JSON.stringify({ actualClawback, reason: parsed.data.reason ?? null }),
      ]
    );
    await client.query("COMMIT");
    return NextResponse.json({ status: "REFUNDED", actualClawback });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Refund failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
