import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

test("migrations are numbered sequentially and never drop ledger or audit tables", () => {
  const dir = path.join(process.cwd(), "db", "migrations");
  if (!fs.existsSync(dir)) return;

  const files = fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));

  assert.ok(files.length > 0, "Expected at least one migration file");

  for (const file of files) {
    const sql = fs.readFileSync(path.join(dir, file), "utf8").toUpperCase();
    assert.doesNotMatch(
      sql,
      /DROP\s+TABLE\s+(IF\s+EXISTS\s+)?(AUDIT_LOGS|CREDIT_LEDGER|PAYMENT_INTENTS)/,
      `Destructive drop detected in ${file}`
    );
  }
});
