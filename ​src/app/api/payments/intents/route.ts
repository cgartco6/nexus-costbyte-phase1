// src/app/api/payments/intents/route.ts
import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const res = await pool.query(
    `SELECT id, provider, kind, package_code, amount_cents, currency,
            credits_to_allocate, status, provider_reference, created_at, updated_at
     FROM payment_intents
     WHERE tenant_id = $1 AND user_id = $2
     ORDER BY created_at DESC
     LIMIT 50`,
    [user.tenant_id, user.id]
  );

  return NextResponse.json({ intents: res.rows });
}
