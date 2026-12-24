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
  const limitParam = Number(url.searchParams.get("limit") ?? "50");
  const limit = Number.isFinite(limitParam)
    ? Math.min(Math.max(Math.trunc(limitParam), 1), 200)
    : 50;

  const [eventsRes, summaryRes] = await Promise.all([
    pool.query(
      `SELECT id, provider, event_hash, verified,
              payload->>'m_payment_id' AS payment_intent_id,
              payload->>'pf_payment_id' AS provider_payment_id,
              payload->>'payment_status' AS payment_status,
              payload->>'amount_gross' AS amount_gross,
              received_at
       FROM webhook_events
       WHERE provider = 'PAYFAST'
       ORDER BY received_at DESC
       LIMIT $1`,
      [limit]
    ),
    pool.query(
      `SELECT verified, COUNT(*)::int AS count
       FROM webhook_events
       WHERE provider = 'PAYFAST'
       GROUP BY verified`
    ),
  ]);

  return NextResponse.json({
    events: eventsRes.rows,
    summary: summaryRes.rows,
  });
}
