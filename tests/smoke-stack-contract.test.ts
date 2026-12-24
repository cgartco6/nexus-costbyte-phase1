import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

const CRITICAL_FILES = [
  "src/lib/db.ts",
  "src/lib/auth.ts",
  "src/lib/ai/registry.ts",
  "src/app/layout.tsx",
  "src/app/globals.css",
  "src/app/page.tsx",
  "src/app/owner/page.tsx",
  "src/app/owner/approvals/page.tsx",
  "src/app/apex/page.tsx",
  "src/app/elevate/page.tsx",
  "src/app/automation/page.tsx",
  "src/app/factory/page.tsx",
  "src/app/api/health/route.ts",
  "src/app/api/auth/login/route.ts",
  "src/app/api/auth/register/route.ts",
  "src/app/api/auth/logout/route.ts",
  "src/app/api/auth/me/route.ts",
  "src/app/api/credits/ledger/route.ts",
  "src/app/api/products/route.ts",
  "src/app/api/ads/generate/route.ts",
  "src/app/api/payments/intents/route.ts",
  "src/app/api/payments/eft/intent/route.ts",
  "src/app/api/payments/payfast/intent/route.ts",
  "src/app/api/payments/refunds/route.ts",
  "src/app/api/webhooks/payfast/route.ts",
  "src/app/api/owner/overview/route.ts",
  "src/app/api/owner/payments/route.ts",
  "src/app/api/owner/payments/[id]/verify-eft/route.ts",
  "src/app/api/owner/payments/[id]/refund/route.ts",
  "src/app/api/owner/tenants/route.ts",
  "src/app/api/tenants/current/route.ts",
  "src/app/api/tenants/branding/route.ts",
  "scripts/smoke-auth-billing.ts",
];

test("all critical runtime, auth, billing, and page files exist", () => {
  const cwd = process.cwd();
  const missing = CRITICAL_FILES.filter((rel) => !fs.existsSync(path.join(cwd, rel)));
  assert.deepEqual(missing, [], `Missing files: ${missing.join(", ")}`);
});
