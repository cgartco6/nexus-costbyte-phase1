import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const createApprovalSchema = z.object({
  actionType: z.enum([
    "EFT_CREDIT_ALLOCATION",
    "PAYMENT_REFUND",
    "AUTOMATION_ESCALATION",
    "EXTERNAL_PUBLISH",
    "FACTORY_REPO_EXPORT",
    "TENANT_BILLING_OVERRIDE",
  ]),
  targetType: z.string().trim().min(2).max(64),
  targetId: z.string().trim().min(1).max(128),
  summary: z.string().trim().min(4).max(400),
  payload: z.record(z.string(), z.unknown()).optional(),
});

export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const url = new URL(req.url);
  const statusParam = url.searchParams.get("status") || "PENDING";
  const allowed = new Set(["ALL", "PENDING", "APPROVED", "REJECTED", "EXPIRED"]);
  const status = allowed.has(statusParam) ? statusParam : "PENDING";

  const res =
    status === "ALL"
      ? await pool.query(
          `SELECT a.id, a.action_type, a.target_type, a.target_id, a.summary,
                  a.payload_json, a.status, a.decision_note, a.decided_at,
                  a.created_at, u.email AS requested_by_email
           FROM owner_approvals a
           LEFT JOIN users u ON u.id = a.requested_by_user_id
           WHERE a.tenant_id = $1
           ORDER BY a.created_at DESC
           LIMIT 200`,
          [user.tenant_id]
        )
      : await pool.query(
          `SELECT a.id, a.action_type, a.target_type, a.target_id, a.summary,
                  a.payload_json, a.status, a.decision_note, a.decided_at,
                  a.created_at, u.email AS requested_by_email
           FROM owner_approvals a
           LEFT JOIN users u ON u.id = a.requested_by_user_id
           WHERE a.tenant_id = $1 AND a.status = $2
           ORDER BY a.created_at DESC
           LIMIT 200`,
          [user.tenant_id, status]
        );

  return NextResponse.json({ filter: status, approvals: res.rows });
}

export async function POST(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = createApprovalSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid approval request", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const inserted = await client.query(
      `INSERT INTO owner_approvals
         (tenant_id, requested_by_user_id, action_type, target_type,
          target_id, summary, payload_json, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, 'PENDING')
       RETURNING id, action_type, target_type, target_id, summary,
                 payload_json, status, created_at`,
      [
        user.tenant_id,
        user.id,
        parsed.data.actionType,
        parsed.data.targetType,
        parsed.data.targetId,
        parsed.data.summary,
        JSON.stringify(parsed.data.payload ?? {}),
      ]
    );
    const approval = inserted.rows[0];

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'OWNER_APPROVAL_REQUESTED', 'owner_approval', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        approval.id,
        JSON.stringify({
          actionType: approval.action_type,
          targetType: approval.target_type,
          targetId: approval.target_id,
        }),
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({ approval }, { status: 201 });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to create approval request" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
