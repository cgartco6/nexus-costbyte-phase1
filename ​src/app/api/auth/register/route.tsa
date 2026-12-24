import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { createSession, hashPassword, SESSION_COOKIE } from "@/lib/auth";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(10),
  tenantSlug: z.string().default("costbyte-za"),
});

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const tenantRes = await client.query(
      `SELECT id FROM tenants WHERE slug = $1`,
      [parsed.data.tenantSlug]
    );
    const tenant = tenantRes.rows[0];
    if (!tenant) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const email = parsed.data.email.toLowerCase().trim();
    const passwordHash = hashPassword(parsed.data.password);

    const userRes = await client.query(
      `INSERT INTO users (tenant_id, email, password_hash, role)
       VALUES ($1, $2, $3, 'CUSTOMER')
       RETURNING id, tenant_id, email, role`,
      [tenant.id, email, passwordHash]
    );
    const user = userRes.rows[0];

    // Free plan starter allocation (configurable in Phase 2)
    await client.query(
      `INSERT INTO credit_accounts (tenant_id, user_id, balance_credits)
       VALUES ($1, $2, 10)`,
      [tenant.id, user.id]
    );
    await client.query(
      `INSERT INTO credit_ledger
         (tenant_id, user_id, entry_type, delta_credits, idempotency_key, reference_id)
       VALUES ($1, $2, 'ALLOCATE', 10, $3, 'free-tier-init')`,
      [tenant.id, user.id, `alloc:${user.id}`]
    );

    const token = await createSession(user.id);
    await client.query("COMMIT");

    const response = NextResponse.json({ user }, { status: 201 });
    response.cookies.set(SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
    });
    return response;
  } catch (err: unknown) {
    await client.query("ROLLBACK");
    const code = (err as { code?: string })?.code;
    if (code === "23505") {
      return NextResponse.json({ error: "Email already exists" }, { status: 409 });
    }
    return NextResponse.json({ error: "Registration failed" }, { status: 500 });
  } finally {
    client.release();
  }
}
