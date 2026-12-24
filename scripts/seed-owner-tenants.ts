import crypto from "node:crypto";
import { Pool } from "pg";

function hashPasswordScrypt(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) {
    console.error("DATABASE_URL is required.");
    process.exit(1);
  }

  const ownerEmail = (process.env.SEED_OWNER_EMAIL || "").trim().toLowerCase();
  const ownerPassword = process.env.SEED_OWNER_PASSWORD || "";
  if (!ownerEmail || ownerPassword.length < 10) {
    console.error(
      "Set SEED_OWNER_EMAIL and SEED_OWNER_PASSWORD (min 10 chars) to seed the initial OWNER."
    );
    process.exit(1);
  }

  const pool = new Pool({ connectionString: databaseUrl });
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const tenantRes = await client.query(
      `INSERT INTO tenants
         (slug, name, product_key, brand_name, country_code, currency,
          timezone, locale, supported_locales, vat_rate_bps)
       VALUES
         ('costbyte-za', 'CostByte South Africa', 'costbyte', 'CostByte',
          'ZA', 'ZAR', 'Africa/Johannesburg', 'en-ZA',
          ARRAY['en-ZA', 'af-ZA']::TEXT[], 1500)
       ON CONFLICT (slug) DO UPDATE
       SET updated_at = NOW()
       RETURNING id, slug`
    );
    const tenantId = tenantRes.rows[0].id as string;

    await client.query(
      `INSERT INTO tenant_settings (tenant_id, primary_hex, accent_hex)
       VALUES ($1, '#0f172a', '#047857')
       ON CONFLICT (tenant_id) DO NOTHING`,
      [tenantId]
    );

    const passwordHash = hashPasswordScrypt(ownerPassword);
    const userRes = await client.query(
      `INSERT INTO users (tenant_id, email, password_hash, role)
       VALUES ($1, $2, $3, 'OWNER')
       ON CONFLICT (tenant_id, email) DO UPDATE
       SET role = 'OWNER'
       RETURNING id, email, role`,
      [tenantId, ownerEmail, passwordHash]
    );
    const userId = userRes.rows[0].id as string;

    await client.query(
      `INSERT INTO credit_accounts (tenant_id, user_id, balance_credits, reserved_credits)
       VALUES ($1, $2, 100, 0)
       ON CONFLICT (tenant_id, user_id) DO NOTHING`,
      [tenantId, userId]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'SEED_OWNER_TENANT', 'tenant', $3, $4::jsonb)`,
      [tenantId, userId, tenantId, JSON.stringify({ email: ownerEmail })]
    );

    await client.query("COMMIT");
    console.log(`Seeded tenant costbyte-za (${tenantId}) and OWNER ${ownerEmail}.`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
