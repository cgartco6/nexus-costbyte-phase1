import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const limitParam = Number(url.searchParams.get("limit") ?? "200");
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.trunc(limitParam), 1), 1000)
    : 200;

  const [logsRes, approvalsRes, paymentsRes, tenantRes] = await Promise.all([
    pool.query(
      `SELECT id, actor_user_id, action, target_type, target_id, metadata, created_at
       FROM audit_logs
       WHERE tenant_id = $1
       ORDER BY created_at DESC
       LIMIT $2`,
      [user.tenant_id, limit]
    ),
    pool.query(
      `SELECT status, COUNT(*)::int AS count
       FROM owner_approvals
       WHERE tenant_id = $1
       GROUP BY status`,
      [user.tenant_id]
    ),
    pool.query(
      `SELECT status, currency, COUNT(*)::int AS count,
              COALESCE(SUM(amount_cents), 0)::bigint AS total_cents
       FROM payment_intents
       WHERE tenant_id = $1
       GROUP BY status, currency`,
      [user.tenant_id]
    ),
    pool.query(
      `SELECT id, slug, currency, timezone, locale
       FROM tenants
       WHERE id = $1`,
      [user.tenant_id]
    ),
  ]);

  return NextResponse.json({
    exportedAt: new Date().toISOString(),
    tenant: tenantRes.rows[0] ?? null,
    summary: {
      approvalsByStatus: approvalsRes.rows,
      paymentsByStatus: paymentsRes.rows,
    },
    auditLogs: logsRes.rows,
  });
}
