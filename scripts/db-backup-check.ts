import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is required for backup readiness checks.");
    process.exit(1);
  }

  const backupDir = path.join(process.cwd(), "backups");
  fs.mkdirSync(backupDir, { recursive: true });

  const pool = new Pool({ connectionString: databaseUrl });
  try {
    const versionRes = await pool.query(`SELECT version() AS version`);
    const countsRes = await pool.query(`
      SELECT
        (SELECT COUNT(*)::bigint FROM tenants) AS tenants,
        (SELECT COUNT(*)::bigint FROM users) AS users,
        (SELECT COUNT(*)::bigint FROM payment_intents) AS payment_intents,
        (SELECT COUNT(*)::bigint FROM credit_ledger) AS credit_ledger,
        (SELECT COUNT(*)::bigint FROM audit_logs) AS audit_logs
    `);

    const report = {
      checkedAt: new Date().toISOString(),
      timezone: process.env.TZ || "Africa/Johannesburg",
      postgresVersion: versionRes.rows[0]?.version ?? "unknown",
      counts: countsRes.rows[0] ?? {},
      retentionNote:
        "Use pg_dump --format=custom against a read-only replica or maintenance window; keep audit_logs and credit_ledger immutable.",
    };

    const outPath = path.join(backupDir, "readiness-report.json");
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2), "utf8");
    console.log(`Wrote backup readiness report to ${outPath}`);
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Backup check failed:", err);
  process.exit(1);
});
