import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { getProviderRegistry } from "@/lib/ai/registry";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "OWNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const [usersCount, jobsCount, ledgerSummary, auditLogs] = await Promise.all([
    pool.query(`SELECT COUNT(*)::int AS count FROM users WHERE tenant_id = $1`, [user.tenant_id]),
    pool.query(
      `SELECT status, COUNT(*)::int AS count FROM ad_jobs WHERE tenant_id = $1 GROUP BY status`,
      [user.tenant_id]
    ),
    pool.query(
      `SELECT entry_type, COALESCE(SUM(delta_credits), 0)::int AS total_delta
       FROM credit_ledger WHERE tenant_id = $1 GROUP BY entry_type`,
      [user.tenant_id]
    ),
    pool.query(
      `SELECT id, action, target_type, target_id, created_at
       FROM audit_logs WHERE tenant_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [user.tenant_id]
    ),
  ]);

  return NextResponse.json({
    usersCount: usersCount.rows[0].count,
    jobsByStatus: jobsCount.rows,
    ledgerSummary: ledgerSummary.rows,
    providers: Object.values(getProviderRegistry()),
    auditLogs: auditLogs.rows,
  });
}
