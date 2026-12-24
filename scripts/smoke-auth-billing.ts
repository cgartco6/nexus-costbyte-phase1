import assert from "node:assert/strict";

const BASE_URL = (process.env.APP_URL || "http://127.0.0.1:3000").replace(/\/+$/, "");

async function main() {
  const healthRes = await fetch(`${BASE_URL}/api/health`, { cache: "no-store" });
  assert.equal(healthRes.status, 200, `Expected 200 from /api/health, got ${healthRes.status}`);
  const health = (await healthRes.json()) as { status?: string; currency?: string };
  assert.equal(health.status, "ok");
  console.log(`OK /api/health (currency=${health.currency ?? "ZAR"})`);

  const meRes = await fetch(`${BASE_URL}/api/auth/me`, { cache: "no-store" });
  assert.equal(meRes.status, 200, `Expected 200 from /api/auth/me, got ${meRes.status}`);
  const me = (await meRes.json()) as { user?: unknown };
  assert.ok("user" in me, "Expected user field in /api/auth/me response");
  console.log("OK /api/auth/me");

  const tenantRes = await fetch(`${BASE_URL}/api/tenants/current?slug=costbyte-za`, {
    cache: "no-store",
  });
  assert.ok(
    tenantRes.status === 200 || tenantRes.status === 404,
    `Unexpected /api/tenants/current status ${tenantRes.status}`
  );
  console.log(`OK /api/tenants/current (status=${tenantRes.status})`);

  const ledgerUnauthRes = await fetch(`${BASE_URL}/api/credits/ledger`, {
    cache: "no-store",
  });
  assert.equal(
    ledgerUnauthRes.status,
    401,
    `Expected 401 for unauthenticated /api/credits/ledger, got ${ledgerUnauthRes.status}`
  );
  console.log("OK /api/credits/ledger 401 guard");
}

main().catch((err) => {
  console.error("Smoke check failed:", err);
  process.exit(1);
});
