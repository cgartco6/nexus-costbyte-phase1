import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const idSchema = z.string().uuid();

const reviewSchema = z.object({
  action: z.enum(["SUBMIT_REVIEW", "REQUEST_REVISION", "APPROVE", "MARK_DELIVERED"]),
  qaNotes: z.string().trim().max(2000).optional(),
  printReadyVerified: z.boolean().optional(),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!idSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid brief ID" }, { status: 400 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = reviewSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid review payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { action, qaNotes, printReadyVerified } = parsed.data;

  if (
    (action === "MARK_DELIVERED" || printReadyVerified === true) &&
    user.role !== "OWNER"
  ) {
    return NextResponse.json(
      { error: "Only OWNER accounts can verify print-ready output or mark DELIVERED" },
      { status: 403 }
    );
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existingRes = await client.query(
      `SELECT id, tenant_id, user_id, status, revision_count,
              print_ready_required, print_ready_verified
       FROM apex_briefs
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [id, user.tenant_id]
    );

    const brief = existingRes.rows[0];
    if (!brief || (user.role !== "OWNER" && brief.user_id !== user.id)) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Brief not found" }, { status: 404 });
    }

    const nextStatusMap: Record<typeof action, string> = {
      SUBMIT_REVIEW: "IN_REVIEW",
      REQUEST_REVISION: "REVISION_REQUESTED",
      APPROVE: "APPROVED",
      MARK_DELIVERED: "DELIVERED",
    };
    const nextStatus = nextStatusMap[action];
    const nextRevisionCount =
      action === "REQUEST_REVISION"
        ? Number(brief.revision_count) + 1
        : Number(brief.revision_count);

    const nextPrintVerified =
      typeof printReadyVerified === "boolean" && user.role === "OWNER"
        ? printReadyVerified
        : Boolean(brief.print_ready_verified);

    const updatedRes = await client.query(
      `UPDATE apex_briefs
       SET status = $1,
           revision_count = $2,
           qa_notes = COALESCE($3, qa_notes),
           print_ready_verified = $4,
           updated_at = NOW()
       WHERE id = $5 AND tenant_id = $6
       RETURNING id, service_type, title, quoted_amount_cents, currency,
                 print_ready_required, print_ready_verified, status,
                 revision_count, qa_notes, updated_at`,
      [nextStatus, nextRevisionCount, qaNotes ?? null, nextPrintVerified, brief.id, user.tenant_id]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, $3, 'apex_brief', $4, $5::jsonb)`,
      [
        user.tenant_id,
        user.id,
        `APEX_BRIEF_${action}`,
        brief.id,
        JSON.stringify({
          previousStatus: brief.status,
          nextStatus,
          revisionCount: nextRevisionCount,
          printReadyVerified: nextPrintVerified,
        }),
      ]
    );

    await client.query("COMMIT");
    return NextResponse.json({ brief: updatedRes.rows[0] });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Failed to review brief" }, { status: 500 });
  } finally {
    client.release();
  }
}
