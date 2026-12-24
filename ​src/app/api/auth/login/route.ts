import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { createSession, SESSION_COOKIE, verifyPassword } from "@/lib/auth";

const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  tenantSlug: z.string().default("costbyte-za"),
});

export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json());
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid credentials" }, { status: 400 });
  }

  const res = await pool.query(
    `SELECT u.id, u.tenant_id, u.email, u.role, u.password_hash, u.is_active
     FROM users u
     JOIN tenants t ON t.id = u.tenant_id
     WHERE t.slug = $1 AND u.email = $2`,
    [parsed.data.tenantSlug, parsed.data.email.toLowerCase().trim()]
  );
  const user = res.rows[0];
  if (!user || !user.is_active || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }

  const token = await createSession(user.id);
  const response = NextResponse.json({
    user: { id: user.id, tenant_id: user.tenant_id, email: user.email, role: user.role },
  });
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
  });
  return response;
}
