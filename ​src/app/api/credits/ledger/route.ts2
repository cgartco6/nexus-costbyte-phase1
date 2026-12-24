import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [accountRes, entriesRes] = await Promise.all([
    pool.query(
      `SELECT balance_credits, reserved_credits, updated_at
       FROM credit_accounts
       WHERE tenant_id = $1 AND user_id = $2`,
      [user.tenant_id, user.id]
    ),
    pool.query(
      `SELECT id, entry_type, delta_credits, idempotency_key, reference_id, created_at
       FROM credit_ledger
       WHERE tenant_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT 100`,
      [user.tenant_id, user.id]
    ),
  ]);

  const acct = accountRes.rows[0] ?? {
    balance_credits: 0,
    reserved_credits: 0,
    updated_at: null,
  };

  return NextResponse.json({
    account: {
      balanceCredits: Number(acct.balance_credits ?? 0),
      reservedCredits: Number(acct.reserved_credits ?? 0),
      updatedAt: acct.updated_at,
    },
    entries: entriesRes.rows,
  });
}
