import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

const idSchema = z.string().uuid();

const verifyEftSchema = z
  .object({
    action: z.enum(["APPROVE", "REJECT"]).default("APPROVE"),
    bankReference: z.string().trim().min(2).max(120).optional(),
    reason: z.string().trim().min(2).max(500).optional(),
  })
  .optional();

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
    return NextResponse.json({ error: "Invalid payment intent ID" }, { status: 400 });
  }

  let rawBody: unknown = undefined;
  try {
    const text = await req.text();
    if (text.trim().length > 0) {
      rawBody = JSON.parse(text);
    }
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = verifyEftSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid EFT reconciliation payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const action = parsed.data?.action ?? "APPROVE";
  const bankReference = parsed.data?.bankReference ?? null;
  const reason = parsed.data?.reason ?? null;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const intentRes = await client.query(
      `SELECT id, tenant_id, user_id, provider, kind, amount_cents, currency,
              credits_to_allocate, status, provider_reference
       FROM payment_intents
       WHERE id = $1 AND tenant_id = $2
       FOR UPDATE`,
      [id, user.tenant_id]
    );

    const intent = intentRes.rows[0];
    if (!intent) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Payment intent not found" }, { status: 404 });
    }

    if (intent.provider !== "MANUAL_EFT") {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: "Only MANUAL_EFT payment intents can be verified via this endpoint" },
        { status: 409 }
      );
    }

    if (intent.status === "PAID" && action === "APPROVE") {
      await client.query("COMMIT");
      return NextResponse.json({
        id: intent.id,
        status: "PAID",
        idempotent: true,
        creditsAllocated: intent.credits_to_allocate,
      });
    }

    if (intent.status !== "PENDING_VERIFICATION") {
      await client.query("ROLLBACK");
      return NextResponse.json(
        { error: `Cannot reconcile intent in status ${intent.status}` },
        { status: 409 }
      );
    }

    const nextStatus = action === "APPROVE" ? "PAID" : "FAILED";
    const referenceToStore = bankReference ?? intent.provider_reference ?? null;

    await client.query(
      `UPDATE payment_intents
       SET status = $1,
           provider_reference = COALESCE($2, provider_reference),
           updated_at = NOW()
       WHERE id = $3 AND tenant_id = $4`,
      [nextStatus, referenceToStore, intent.id, user.tenant_id]
    );

    let allocatedNow = 0;

    if (action === "APPROVE" && intent.credits_to_allocate > 0) {
      const idempotencyKey = `eft-verify:${intent.id}`;

      const ledgerInsert = await client.query(
        `INSERT INTO credit_ledger
           (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id, metadata)
         VALUES ($1, $2, 'ALLOCATE', $3, $4, $5, $6::jsonb)
         ON CONFLICT (tenant_id, idempotency_key) DO NOTHING
         RETURNING id`,
        [
          intent.tenant_id,
          intent.user_id,
          intent.credits_to_allocate,
          idempotencyKey,
          referenceToStore ?? intent.id,
          JSON.stringify({
            provider: "MANUAL_EFT",
            intentId: intent.id,
            verifiedBy: user.id,
            bankReference: referenceToStore,
          }),
        ]
      );

      if (ledgerInsert.rowCount && ledgerInsert.rowCount > 0) {
        await client.query(
          `INSERT INTO credit_accounts (tenant_id, user_id, balance_credits, reserved_credits)
           VALUES ($1, $2, $3, 0)
           ON CONFLICT (tenant_id, user_id)
           DO UPDATE SET balance_credits = credit_accounts.balance_credits + $3,
                         updated_at = NOW()`,
          [intent.tenant_id, intent.user_id, intent.credits_to_allocate]
        );
        allocatedNow = intent.credits_to_allocate;
      }
    }

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, $3, 'payment_intent', $4, $5::jsonb)`,
      [
        user.tenant_id,
        user.id,
        action === "APPROVE" ? "EFT_PAYMENT_VERIFIED" : "EFT_PAYMENT_REJECTED",
        intent.id,
        JSON.stringify({
          targetUserId: intent.user_id,
          amountCents: intent.amount_cents,
          currency: intent.currency,
          creditsToAllocate: intent.credits_to_allocate,
          bankReference: referenceToStore,
          reason,
        }),
      ]
    );

    await client.query("COMMIT");

    return NextResponse.json({
      id: intent.id,
      status: nextStatus,
      providerReference: referenceToStore,
      creditsAllocated: allocatedNow,
    });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to reconcile EFT payment intent" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
