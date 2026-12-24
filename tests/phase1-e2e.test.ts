import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";

const BASE_URL = process.env.E2E_BASE_URL || "http://127.0.0.1:3000";
const SEED_TENANT_B_PRODUCT_ID =
  process.env.E2E_TENANT_B_PRODUCT_ID ||
  "00000000-0000-4000-8000-000000000001";

function extractSessionCookie(setCookieHeader: string | null): string | null {
  if (!setCookieHeader) return null;
  const match = setCookieHeader.match(/nexus_session=([^;]+)/);
  return match ? match[1] : null;
}

test("e2e: unauthenticated image fetch returns 401", async () => {
  const res = await fetch(
    `${BASE_URL}/api/products/${SEED_TENANT_B_PRODUCT_ID}/image`
  );
  assert.equal(res.status, 401);
});

test("e2e: register, verify session, reject cross-tenant image, logout clears cookie", async () => {
  const suffix = crypto.randomBytes(6).toString("hex");
  const email = `e2e-${suffix}@costbyte.example.za`;
  const password = `Pass!${crypto.randomBytes(12).toString("hex")}`;

  const regRes = await fetch(`${BASE_URL}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email,
      password,
      tenantSlug: "costbyte-za",
    }),
  });
  assert.equal(regRes.status, 201);

  const cookieVal = extractSessionCookie(regRes.headers.get("set-cookie"));
  assert.ok(cookieVal, "Expected nexus_session cookie on registration");

  const authHeader = { Cookie: `nexus_session=${cookieVal}` };

  // Session is active
  const meBefore = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: authHeader,
  });
  assert.equal(meBefore.status, 200);

  // Cross-tenant or non-owned product image must be 404
  const crossImg = await fetch(
    `${BASE_URL}/api/products/${SEED_TENANT_B_PRODUCT_ID}/image`,
    { headers: authHeader }
  );
  assert.equal(crossImg.status, 404);

  // Logout deletes DB session and clears cookie
  const logoutRes = await fetch(`${BASE_URL}/api/auth/logout`, {
    method: "POST",
    headers: authHeader,
  });
  assert.equal(logoutRes.status, 200);

  const clearedHeader = logoutRes.headers.get("set-cookie") ?? "";
  assert.match(clearedHeader, /nexus_session=;/i);
  assert.match(clearedHeader, /Max-Age=0/i);

  // Subsequent /api/auth/me with old cookie must fail with 401
  const meAfter = await fetch(`${BASE_URL}/api/auth/me`, {
    headers: authHeader,
  });
  assert.equal(meAfter.status, 401);
});
