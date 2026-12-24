import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

const REQUIRED_FILES = [
  "db/migrations/003_phase3_tenants.sql",
  "db/migrations/004_phase4_apex_briefs.sql",
  "db/migrations/005_phase5_elevate_cv.sql",
  "db/migrations/006_phase6_automation.sql",
  "db/migrations/007_phase7_factory.sql",
  "db/migrations/008_phase8_approvals.sql",
  "src/lib/payments/payfast.ts",
  "src/lib/tenants.ts",
  "src/lib/elevate/ats.ts",
  "src/lib/factory/blueprint.ts",
  "src/app/api/payments/eft/intent/route.ts",
  "src/app/api/payments/intents/route.ts",
  "src/app/api/payments/payfast/intent/route.ts",
  "src/app/api/webhooks/payfast/route.ts",
  "src/app/api/owner/payments/route.ts",
  "src/app/api/owner/payments/[id]/refund/route.ts",
  "src/app/api/owner/tenants/route.ts",
  "src/app/api/tenants/current/route.ts",
  "src/app/api/apex/briefs/route.ts",
  "src/app/api/apex/briefs/[id]/review/route.ts",
  "src/app/api/elevate/assess/route.ts",
  "src/app/api/automation/knowledge/route.ts",
  "src/app/api/automation/chat/route.ts",
  "src/app/api/factory/projects/route.ts",
  "src/app/api/owner/approvals/route.ts",
  "src/app/api/owner/approvals/[id]/decide/route.ts",
  "src/app/api/owner/audit/export/route.ts",
  "tests/phase2-payfast.test.ts",
  "tests/phase3-tenants.test.ts",
  "tests/phase4-apex.test.ts",
  "tests/phase5-elevate.test.ts",
  "tests/phase6-automation.test.ts",
  "tests/phase7-factory.test.ts",
  "tests/phase8-approvals.test.ts",
];

const REQUIRED_TABLES = [
  "tenants",
  "users",
  "payment_intents",
  "credit_accounts",
  "credit_ledger",
  "webhook_events",
  "audit_logs",
  "tenant_settings",
  "apex_briefs",
  "elevate_cv_assessments",
  "business_knowledge_entries",
  "automation_conversations",
  "factory_projects",
  "owner_approvals",
];

async function main() {
  const cwd = process.cwd();
  const missingFiles = REQUIRED_FILES.filter(
    (rel) => !fs.existsSync(path.join(cwd, rel))
  );

  console.log(`Checked ${REQUIRED_FILES.length} Phase 1-8 stack files.`);
  if (missingFiles.length > 0) {
    console.error("Missing files:");
    for (const f of missingFiles) console.error(`  - ${f}`);
    process.exitCode = 1;
  } else {
    console.log("All required Phase 1-8 files are present.");
  }

  const envWarnings: string[] = [];
  if (!process.env.DATABASE_URL) envWarnings.push("DATABASE_URL");
  if (!process.env.PAYFAST_MERCHANT_ID) envWarnings.push("PAYFAST_MERCHANT_ID");
  if (!process.env.PAYFAST_MERCHANT_KEY) envWarnings.push("PAYFAST_MERCHANT_KEY");
  if (!process.env.PAYFAST_PASSPHRASE) envWarnings.push("PAYFAST_PASSPHRASE");

  if (envWarnings.length > 0) {
    console.warn(`Env vars not set in current shell: ${envWarnings.join(", ")}`);
  }

  if (process.env.DATABASE_URL) {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    try {
      for (const table of REQUIRED_TABLES) {
        const res = await pool.query(
          `SELECT COUNT(*)::bigint AS rows_count FROM ${table}`
        );
        console.log(`Table ${table}: ${res.rows[0]?.rows_count ?? 0} rows`);
      }
    } finally {
      await pool.end();
    }
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
