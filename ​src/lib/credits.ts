import type { PoolClient } from "pg";

export type CreditErrorCode = "INSUFFICIENT_CREDITS" | "DUPLICATE_OPERATION";

export class CreditError extends Error {
  code: CreditErrorCode;
  constructor(code: CreditErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

export async function reserveCredits(
  client: PoolClient,
  params: {
    tenantId: string;
    userId: string;
    amount: number;
    idempotencyKey: string;
    referenceId: string;
  }
) {
  if (!Number.isInteger(params.amount) || params.amount <= 0) {
    throw new Error("Credit reservation amount must be a positive integer");
  }

  const existing = await client.query(
    `SELECT id FROM credit_ledger WHERE tenant_id = $1 AND idempotency_key = $2`,
    [params.tenantId, params.idempotencyKey]
  );
  if (existing.rowCount && existing.rowCount > 0) {
    throw new CreditError("DUPLICATE_OPERATION", "Duplicate idempotency key");
  }

  const updated = await client.query(
    `UPDATE credit_accounts
     SET balance_credits = balance_credits - $1,
         reserved_credits = reserved_credits + $1,
         updated_at = NOW()
     WHERE tenant_id = $2 AND user_id = $3 AND balance_credits >= $1
     RETURNING balance_credits, reserved_credits`,
    [params.amount, params.tenantId, params.userId]
  );

  if (updated.rowCount === 0) {
    throw new CreditError("INSUFFICIENT_CREDITS", "Insufficient available credits");
  }

  await client.query(
    `INSERT INTO credit_ledger
       (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
     VALUES ($1, $2, 'RESERVE', $3, $4, $5)`,
    [
      params.tenantId,
      params.userId,
      -params.amount,
      params.idempotencyKey,
      params.referenceId,
    ]
  );

  return updated.rows[0];
}

export async function consumeReservedCredits(
  client: PoolClient,
  params: {
    tenantId: string;
    userId: string;
    amount: number;
    idempotencyKey: string;
    referenceId: string;
  }
) {
  await client.query(
    `UPDATE credit_accounts
     SET reserved_credits = GREATEST(reserved_credits - $1, 0),
         updated_at = NOW()
     WHERE tenant_id = $2 AND user_id = $3`,
    [params.amount, params.tenantId, params.userId]
  );

  await client.query(
    `INSERT INTO credit_ledger
       (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
     VALUES ($1, $2, 'CONSUME', 0, $3, $4)
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
    [params.tenantId, params.userId, params.idempotencyKey, params.referenceId]
  );
}

export async function refundReservedCredits(
  client: PoolClient,
  params: {
    tenantId: string;
    userId: string;
    amount: number;
    idempotencyKey: string;
    referenceId: string;
  }
) {
  await client.query(
    `UPDATE credit_accounts
     SET balance_credits = balance_credits + $1,
         reserved_credits = GREATEST(reserved_credits - $1, 0),
         updated_at = NOW()
     WHERE tenant_id = $2 AND user_id = $3`,
    [params.amount, params.tenantId, params.userId]
  );

  await client.query(
    `INSERT INTO credit_ledger
       (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
     VALUES ($1, $2, 'REFUND', $1, $3, $4)
     ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
    [params.tenantId, params.userId, params.idempotencyKey, params.referenceId]
  );
}
