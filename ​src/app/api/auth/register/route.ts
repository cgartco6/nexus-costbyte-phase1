// src/app/api/auth/register/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import {
  buildSessionCookieOptions,
  hashPassword,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/lib/auth";

const registerSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(10).max(128),
  tenantSlug: z.string().trim().min(2).default("costbyte-za"),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = registerSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Password must be at least 10 characters" }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const tenantRes = await client.query(
      `SELECT id FROM tenants WHERE slug = $1`,
      [parsed.data.tenantSlug.toLowerCase()]
    );
    const tenantId = tenantRes.rows[0]?.id as string | undefined;
    if (!tenantId) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const existsRes = await client.query(
      `SELECT id FROM users WHERE tenant_id = $1 AND LOWER(email) = LOWER($2)`,
      [tenantId, parsed.data.email]
    );
    if (existsRes.rows[0]) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Email already registered" }, { status: 409 });
    }

    const inserted = await client.query(
      `INSERT INTO users (tenant_id, email, password_hash, role)
       VALUES ($1, LOWER($2), $3, 'CUSTOMER')
       RETURNING id, tenant_id, email, role`,
      [tenantId, parsed.data.email, hashPassword(parsed.data.password)]
    );
    const user = inserted.rows[0];

    await client.query(
      `INSERT INTO credit_accounts (tenant_id, user_id, balance_credits, reserved_credits)
       VALUES ($1, $2, 10, 0)
       ON CONFLICT (tenant_id, user_id) DO NOTHING`,
      [tenantId, user.id]
    );
    await client.query(
      `INSERT INTO credit_ledger
         (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
       VALUES ($1, $2, 'ALLOCATE', 10, $3, 'initial-signup')
       ON CONFLICT (tenant_id, idempotency_key) DO NOTHING`,
      [tenantId, user.id, `signup:${user.id}`]
    );

    await client.query("COMMIT");

    const token = signSessionToken({
      userId: user.id,
      tenantId: user.tenant_id,
      exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
    });
    const response = NextResponse.json({ user }, { status: 201 });
    response.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
    return response;
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
