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
  const status = url.searchParams.get("status") || "PENDING_VERIFICATION";
  const allowed = new Set([
    "ALL",
    "PENDING_VERIFICATION",
    "PAID",
    "REFUNDED",
    "FAILED",
  ]);
  const effectiveStatus = allowed.has(status) ? status : "PENDING_VERIFICATION";

  const [intentsRes, summaryRes] = await Promise.all([
    effectiveStatus === "ALL"
      ? pool.query(
          `SELECT pi.id, pi.user_id, u.email, pi.provider, pi.kind,
                  pi.amount_cents, pi.currency, pi.credits_to_allocate,
                  pi.status, pi.provider_reference, pi.created_at, pi.updated_at
           FROM payment_intents pi
           JOIN users u ON u.id = pi.user_id AND u.tenant_id = pi.tenant_id
           WHERE pi.tenant_id = $1
           ORDER BY pi.created_at DESC
           LIMIT 200`,
          [user.tenant_id]
        )
      : pool.query(
          `SELECT pi.id, pi.user_id, u.email, pi.provider, pi.kind,
                  pi.amount_cents, pi.currency, pi.credits_to_allocate,
                  pi.status, pi.provider_reference, pi.created_at, pi.updated_at
           FROM payment_intents pi
           JOIN users u ON u.id = pi.user_id AND u.tenant_id = pi.tenant_id
           WHERE pi.tenant_id = $1 AND pi.status = $2
           ORDER BY pi.created_at DESC
           LIMIT 200`,
          [user.tenant_id, effectiveStatus]
        ),
    pool.query(
      `SELECT status, currency,
              COUNT(*)::int AS count,
              COALESCE(SUM(amount_cents), 0)::bigint AS total_cents
       FROM payment_intents
       WHERE tenant_id = $1
       GROUP BY status, currency`,
      [user.tenant_id]
    ),
  ]);

  return NextResponse.json({
    filter: effectiveStatus,
    intents: intentsRes.rows,
    summary: summaryRes.rows,
  });
}
