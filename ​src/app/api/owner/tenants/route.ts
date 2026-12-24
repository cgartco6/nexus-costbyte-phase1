import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { isValidHexColor, normalizeLocaleList } from "@/lib/tenants";

const patchTenantSchema = z.object({
  tenantId: z.string().uuid().optional(),
  brandName: z.string().trim().min(2).max(120),
  productKey: z.string().trim().min(2).max(64).default("costbyte"),
  countryCode: z.string().trim().length(2),
  currency: z.string().trim().length(3),
  timezone: z.string().trim().min(3).max(64),
  locale: z.string().trim().min(2).max(24),
  supportedLocales: z.array(z.string().trim().min(2).max(24)).optional(),
  vatRateBps: z.number().int().min(0).max(10000),
  whiteLabelEnabled: z.boolean().default(false),
  settings: z
    .object({
      logoUrl: z.string().trim().max(500).nullable().optional(),
      primaryHex: z.string().trim().optional(),
      accentHex: z.string().trim().optional(),
      supportEmail: z.string().trim().email().nullable().optional(),
      customDomain: z.string().trim().max(200).nullable().optional(),
      eftBankName: z.string().trim().max(80).nullable().optional(),
      eftAccountHolder: z.string().trim().max(120).nullable().optional(),
      eftAccountLast4: z.string().trim().max(4).nullable().optional(),
      freeDailyCredits: z.number().int().min(0).max(1000).optional(),
      freeMonthlyCredits: z.number().int().min(0).max(10000).optional(),
    })
    .optional(),
});

async function listTenantsForOwner(tenantId: string) {
  const res = await pool.query(
    `SELECT t.id, t.slug, t.name, t.product_key, t.brand_name, t.country_code,
            t.currency, t.timezone, t.locale, t.supported_locales, t.vat_rate_bps,
            t.white_label_enabled, s.logo_url, s.primary_hex, s.accent_hex,
            s.support_email, s.custom_domain, s.eft_bank_name, s.eft_account_holder,
            s.eft_account_last4, s.free_daily_credits, s.free_monthly_credits
     FROM tenants t
     LEFT JOIN tenant_settings s ON s.tenant_id = t.id
     WHERE t.id = $1
     ORDER BY t.created_at ASC`,
    [tenantId]
  );

  return res.rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    productKey: r.product_key,
    brandName: r.brand_name ?? r.name,
    countryCode: r.country_code,
    currency: r.currency,
    timezone: r.timezone,
    locale: r.locale,
    supportedLocales: r.supported_locales ?? ["en-ZA", "af-ZA"],
    vatRateBps: Number(r.vat_rate_bps ?? 1500),
    whiteLabelEnabled: Boolean(r.white_label_enabled),
    settings: {
      logoUrl: r.logo_url ?? null,
      primaryHex: r.primary_hex ?? "#0f172a",
      accentHex: r.accent_hex ?? "#047857",
      supportEmail: r.support_email ?? null,
      customDomain: r.custom_domain ?? null,
      eftBankName: r.eft_bank_name ?? null,
      eftAccountHolder: r.eft_account_holder ?? null,
      eftAccountLast4: r.eft_account_last4 ?? null,
      freeDailyCredits: Number(r.free_daily_credits ?? 5),
      freeMonthlyCredits: Number(r.free_monthly_credits ?? 30),
    },
  }));
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "OWNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const tenants = await listTenantsForOwner(user.tenant_id);
  return NextResponse.json({ tenants });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (user.role !== "OWNER") return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchTenantSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid tenant configuration", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const data = parsed.data;
  const targetTenantId = data.tenantId ?? user.tenant_id;
  if (targetTenantId !== user.tenant_id) {
    return NextResponse.json({ error: "Cross-tenant update forbidden" }, { status: 403 });
  }

  const primaryHex = data.settings?.primaryHex ?? "#0f172a";
  const accentHex = data.settings?.accentHex ?? "#047857";
  if (!isValidHexColor(primaryHex) || !isValidHexColor(accentHex)) {
    return NextResponse.json({ error: "Hex colors must use #RRGGBB format" }, { status: 400 });
  }

  const supportedLocales = normalizeLocaleList(data.supportedLocales);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      `UPDATE tenants
       SET brand_name = $1,
           product_key = $2,
           country_code = $3,
           currency = $4,
           timezone = $5,
           locale = $6,
           supported_locales = $7::text[],
           vat_rate_bps = $8,
           white_label_enabled = $9
       WHERE id = $10`,
      [
        data.brandName,
        data.productKey,
        data.countryCode.toUpperCase(),
        data.currency.toUpperCase(),
        data.timezone,
        data.locale,
        supportedLocales,
        data.vatRateBps,
        data.whiteLabelEnabled,
        targetTenantId,
      ]
    );

    await client.query(
      `INSERT INTO tenant_settings
         (tenant_id, logo_url, primary_hex, accent_hex, support_email, custom_domain,
          eft_bank_name, eft_account_holder, eft_account_last4,
          free_daily_credits, free_monthly_credits, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, NOW())
       ON CONFLICT (tenant_id) DO UPDATE
       SET logo_url = EXCLUDED.logo_url,
           primary_hex = EXCLUDED.primary_hex,
           accent_hex = EXCLUDED.accent_hex,
           support_email = EXCLUDED.support_email,
           custom_domain = EXCLUDED.custom_domain,
           eft_bank_name = EXCLUDED.eft_bank_name,
           eft_account_holder = EXCLUDED.eft_account_holder,
           eft_account_last4 = EXCLUDED.eft_account_last4,
           free_daily_credits = EXCLUDED.free_daily_credits,
           free_monthly_credits = EXCLUDED.free_monthly_credits,
           updated_at = NOW()`,
      [
        targetTenantId,
        data.settings?.logoUrl ?? null,
        primaryHex,
        accentHex,
        data.settings?.supportEmail ?? null,
        data.settings?.customDomain ?? null,
        data.settings?.eftBankName ?? null,
        data.settings?.eftAccountHolder ?? null,
        data.settings?.eftAccountLast4 ?? null,
        data.settings?.freeDailyCredits ?? 5,
        data.settings?.freeMonthlyCredits ?? 30,
      ]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'TENANT_CONFIG_UPDATED', 'tenant', $3, $4::jsonb)`,
      [
        targetTenantId,
        user.id,
        targetTenantId,
        JSON.stringify({
          brandName: data.brandName,
          currency: data.currency.toUpperCase(),
          vatRateBps: data.vatRateBps,
        }),
      ]
    );

    await client.query("COMMIT");
    const tenants = await listTenantsForOwner(targetTenantId);
    return NextResponse.json({ tenants, updatedTenantId: targetTenantId });
  } catch {
    await client.query("ROLLBACK").catch(() => undefined);
    return NextResponse.json({ error: "Failed to update tenant" }, { status: 500 });
  } finally {
    client.release();
  }
}
