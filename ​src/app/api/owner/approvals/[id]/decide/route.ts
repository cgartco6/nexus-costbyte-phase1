import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const idSchema = z.string().uuid();

const decideSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  note: z.string().trim().max(1000).optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid approval ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = decideSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid decision payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const nextStatus = parsed.data.decision === "APPROVE" ? "APPROVED" : "REJECTED";

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existingRes = await client.query(
      `SELECT id, tenant_id, action_type, target_type, target_id, status
       FROM owner_approvals
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [id, user.tenant_id]
    );
    const approval = existingRes.rows[0];
    if (!approval) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Approval not found" }, { status: 404 });
    }

    if (approval.status !== "PENDING") {
      await client.query("COMMIT");
      return NextResponse.json({
        id: approval.id,
        status: approval.status,
        idempotent: true,
      });
    }

    const updatedRes = await client.query(
      `UPDATE owner_approvals
       SET status = $1,
           decision_note = $2,
           decided_by_user_id = $3,
           decided_at = NOW()
       WHERE id = $4 AND tenant_id = $5
       RETURNING id, action_type, target_type, target_id, status,
                 decision_note, decided_by_user_id, decided_at`,
      [nextStatus, parsed.data.note ?? null, user.id, approval.id, user.tenant_id]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, $3, 'owner_approval', $4, $5::jsonb)`,
      [
        user.tenant_id,
        user.id,
        `OWNER_APPROVAL_${nextStatus}`,
        approval.id,
        JSON.stringify({
          actionType: approval.action_type,
          targetType: approval.target_type,
          targetId: approval.target_id,
          note: parsed.data.note ?? null,
        }),
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({ approval: updatedRes.rows[0], idempotent: false });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to record approval decision" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
