import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const statusFilter = url.searchParams.get("status");
  const allowedStatuses = new Set([
    "PENDING_VERIFICATION",
    "PAID",
    "REFUNDED",
    "FAILED",
  ]);

  const params: unknown[] = [user.tenant_id, user.id];
  let whereSql = "WHERE tenant_id = $1 AND user_id = $2";
  if (statusFilter && allowedStatuses.has(statusFilter)) {
    params.push(statusFilter);
    whereSql += ` AND status = $${params.length}`;
  }

  const res = await pool.query(
    `SELECT id, provider, kind, amount_cents, currency, credits_to_allocate,
            status, provider_reference, created_at, updated_at
     FROM payment_intents
     ${whereSql}
     ORDER BY created_at DESC
     LIMIT 100`,
    params
  );

  return NextResponse.json({ intents: res.rows });
}
