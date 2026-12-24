// src/app/api/auth/login/route.ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import {
  buildSessionCookieOptions,
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";

const loginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  tenantSlug: z.string().trim().min(2).default("costbyte-za"),
});

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  const parsed = loginSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid credentials payload" }, { status: 400 });
  }

  const res = await pool.query(
    `SELECT u.id, u.tenant_id, u.email, u.password_hash, u.role
     FROM users u
     JOIN tenants t ON t.id = u.tenant_id
     WHERE t.slug = $1 AND LOWER(u.email) = LOWER($2)`,
    [parsed.data.tenantSlug.toLowerCase(), parsed.data.email]
  );
  const user = res.rows[0];
  if (!user || !verifyPassword(parsed.data.password, user.password_hash)) {
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }

  const token = signSessionToken({
    userId: user.id,
    tenantId: user.tenant_id,
    exp: Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 7,
  });

  const response = NextResponse.json({
    user: { id: user.id, tenant_id: user.tenant_id, email: user.email, role: user.role },
  });
  response.cookies.set(SESSION_COOKIE_NAME, token, buildSessionCookieOptions());
  return response;
}
