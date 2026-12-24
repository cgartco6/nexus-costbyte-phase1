import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const limitParam = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.trunc(limitParam), 1), 200)
    : 50;

  const [accountRes, ledgerRes, jobsRes] = await Promise.all([
    pool.query(
      `SELECT balance_credits, reserved_credits, updated_at
       FROM credit_accounts
       WHERE tenant_id = $1 AND user_id = $2`,
      [user.tenant_id, user.id]
    ),
    pool.query(
      `SELECT id, entry_type, delta_credits, idempotency_key, reference_id,
              metadata, created_at
       FROM credit_ledger
       WHERE tenant_id = $1 AND user_id = $2
       ORDER BY created_at DESC
       LIMIT $3`,
      [user.tenant_id, user.id, limit]
    ),
    pool.query(
      `SELECT j.id, j.product_id, p.name AS product_name, j.platform, j.style,
              j.language, j.provider, j.requested_artwork, j.artwork_status,
              j.status, j.reserved_credits, j.ad_copy, j.error_message, j.created_at,
              a.id AS asset_id, a.kind AS asset_kind, a.mime_type AS asset_mime_type
       FROM ad_jobs j
       JOIN products p ON p.id = j.product_id
       LEFT JOIN LATERAL (
         SELECT id, kind, mime_type
         FROM assets
         WHERE job_id = j.id AND tenant_id = j.tenant_id AND user_id = j.user_id
         ORDER BY created_at DESC
         LIMIT 1
       ) a ON TRUE
       WHERE j.tenant_id = $1 AND j.user_id = $2
       ORDER BY j.created_at DESC
       LIMIT 25`,
      [user.tenant_id, user.id]
    ),
  ]);

  const account = accountRes.rows[0] ?? {
    balance_credits: 0,
    reserved_credits: 0,
    updated_at: null,
  };

  return NextResponse.json({
    account,
    ledger: ledgerRes.rows,
    jobs: jobsRes.rows,
  });
}
