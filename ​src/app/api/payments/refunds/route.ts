import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res =
    user.role === "OWNER"
      ? await pool.query(
          `SELECT l.id, l.user_id, u.email, l.delta_credits, l.idempotency_key,
                  l.reference_id, l.created_at
           FROM credit_ledger l
           LEFT JOIN users u ON u.id = l.user_id AND u.tenant_id = l.tenant_id
           WHERE l.tenant_id = $1 AND l.entry_type = 'REFUND'
           ORDER BY l.created_at DESC
           LIMIT 100`,
          [user.tenant_id]
        )
      : await pool.query(
          `SELECT id, user_id, delta_credits, idempotency_key, reference_id, created_at
           FROM credit_ledger
           WHERE tenant_id = $1 AND user_id = $2 AND entry_type = 'REFUND'
           ORDER BY created_at DESC
           LIMIT 100`,
          [user.tenant_id, user.id]
        );

  return NextResponse.json({ refunds: res.rows });
}
