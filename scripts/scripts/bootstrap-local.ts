import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";

function loadEnvFile(envPath: string): void {
  if (!fs.existsSync(envPath)) return;

  const content = fs.readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;

    const eqIndex = line.indexOf("=");
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

function ensureEnvFile(cwd: string): string {
  const envPath = path.join(cwd, ".env");
  const examplePath = path.join(cwd, ".env.example");

  if (fs.existsSync(envPath)) {
    console.log("ENV   .env already exists (keeping current values)");
  } else if (fs.existsSync(examplePath)) {
    fs.copyFileSync(examplePath, envPath);
    console.log("ENV   Copied .env.example -> .env");
  } else {
    throw new Error("Missing both .env and .env.example");
  }

  loadEnvFile(envPath);
  return envPath;
}

function checkNodeVersion(): void {
  const major = Number(process.versions.node.split(".")[0] ?? "0");
  if (!Number.isFinite(major) || major < 20) {
    throw new Error(
      `Node.js >= 20 is required for bootstrap; detected ${process.version}`
    );
  }
  console.log(`NODE  ${process.version}`);
}

async function checkPostgres(databaseUrl: string): Promise<void> {
  const requiresSsl =
    process.env.DATABASE_SSL === "true" || /sslmode=require/i.test(databaseUrl);

  const pool = new Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 10_000,
    ssl: requiresSsl ? { rejectUnauthorized: false } : undefined,
  });

  try {
    const res = await pool.query<{ now: string; version: string }>(
      "SELECT NOW()::text AS now, version() AS version"
    );
    const row = res.rows[0];
    console.log(`DB    Connected (${row?.now ?? "ok"})`);
  } finally {
    await pool.end();
  }
}

function runNpmScript(cwd: string, scriptName: string): void {
  const npmCmd = process.platform === "win32" ? "npm.cmd" : "npm";
  console.log(`RUN   npm run ${scriptName}`);
  execFileSync(npmCmd, ["run", scriptName], {
    cwd,
    stdio: "inherit",
    env: process.env,
  });
}

function runSeedIfConfigured(cwd: string): void {
  const ownerEmail = (process.env.SEED_OWNER_EMAIL ?? "").trim();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD ?? "";

  if (!ownerEmail && !ownerPassword) {
    console.log(
      "SEED  Skipped (set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD to seed initial OWNER)"
    );
    return;
  }

  if (!ownerEmail || !ownerPassword) {
    throw new Error(
      "Partial seed config: provide both SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD, or unset both"
    );
  }

  const seedScriptPath = path.join(cwd, "scripts", "seed-owner-tenant.ts");
  if (!fs.existsSync(seedScriptPath)) {
    throw new Error(`Missing seed script: ${seedScriptPath}`);
  }

  const nodeCmd = process.execPath;
  console.log(`RUN   node --import tsx scripts/seed-owner-tenant.ts (${ownerEmail})`);
  execFileSync(nodeCmd, ["--import", "tsx", "scripts/seed-owner-tenant.ts"], {
    cwd,
    stdio: "inherit",
    env: {
      ...process.env,
      SEED_OWNER_EMAIL: ownerEmail,
    },
  });
}

async function main() {
  const cwd = process.cwd();
  checkNodeVersion();
  ensureEnvFile(cwd);

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is empty after loading .env");
  }

  await checkPostgres(databaseUrl);
  runNpmScript(cwd, "db:migrate");
  runSeedIfConfigured(cwd);
  runNpmScript(cwd, "test:unit");

  console.log("DONE  Local bootstrap, migrations, and unit tests succeeded.");
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`Bootstrap failed: ${message}`);
  process.exit(1);
});
