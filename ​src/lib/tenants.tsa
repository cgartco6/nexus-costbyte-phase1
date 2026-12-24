import type { PoolClient, Pool } from "pg";

export type DbQueryable = Pick<Pool, "query"> | Pick<PoolClient, "query">;

export interface TenantBrandingSettings {
  logoUrl: string | null;
  primaryHex: string;
  accentHex: string;
  supportEmail: string | null;
  customDomain: string | null;
  eftBankName: string | null;
  eftAccountHolder: string | null;
  eftAccountLast4: string | null;
  freeDailyCredits: number;
  freeMonthlyCredits: number;
}

export interface TenantRecord {
  id: string;
  slug: string;
  name: string;
  productKey: string;
  brandName: string;
  countryCode: string;
  currency: string;
  timezone: string;
  locale: string;
  supportedLocales: string[];
  vatRateBps: number;
  whiteLabelEnabled: boolean;
  createdAt: string;
  updatedAt: string;
  settings: TenantBrandingSettings;
}

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string): boolean {
  return HEX_COLOR_RE.test(value.trim());
}

export function normalizeLocaleList(locales: string[]): string[] {
  const unique = new Set<string>();
  for (const raw of locales) {
    const clean = raw.trim();
    if (clean.length >= 2 && clean.length <= 16) {
      unique.add(clean);
    }
  }
  return unique.size > 0 ? Array.from(unique) : ["en-ZA", "af-ZA"];
}

export function formatMoneyFromCents(
  amountCents: number,
  currency = "ZAR",
  locale = "en-ZA"
): string {
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amountCents / 100);
  } catch {
    return `${currency} ${(amountCents / 100).toFixed(2)}`;
  }
}

export async function listTenantsForOwner(
  db: DbQueryable,
  primaryTenantId: string
): Promise<TenantRecord[]> {
  const res = await db.query(
    `SELECT t.id, t.slug, t.name, t.product_key,
            COALESCE(t.brand_name, t.name) AS brand_name,
            t.country_code, t.currency, t.timezone, t.locale,
            t.supported_locales, t.vat_rate_bps, t.white_label_enabled,
            t.created_at, t.updated_at,
            s.logo_url,
            COALESCE(s.primary_hex, '#0f172a') AS primary_hex,
            COALESCE(s.accent_hex, '#047857') AS accent_hex,
            s.support_email, s.custom_domain,
            s.eft_bank_name, s.eft_account_holder, s.eft_account_last4,
            COALESCE(s.free_daily_credits, 5) AS free_daily_credits,
            COALESCE(s.free_monthly_credits, 30) AS free_monthly_credits
     FROM tenants t
     LEFT JOIN tenant_settings s ON s.tenant_id = t.id
     WHERE t.id = $1 OR t.white_label_enabled = TRUE
     ORDER BY (t.id = $1) DESC, t.created_at ASC`,
    [primaryTenantId]
  );

  return res.rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    name: row.name,
    productKey: row.product_key,
    brandName: row.brand_name,
    countryCode: row.country_code,
    currency: row.currency,
    timezone: row.timezone,
    locale: row.locale,
    supportedLocales: row.supported_locales ?? ["en-ZA", "af-ZA"],
    vatRateBps: Number(row.vat_rate_bps ?? 1500),
    whiteLabelEnabled: Boolean(row.white_label_enabled),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    settings: {
      logoUrl: row.logo_url ?? null,
      primaryHex: row.primary_hex,
      accentHex: row.accent_hex,
      supportEmail: row.support_email ?? null,
      customDomain: row.custom_domain ?? null,
      eftBankName: row.eft_bank_name ?? null,
      eftAccountHolder: row.eft_account_holder ?? null,
      eftAccountLast4: row.eft_account_last4 ?? null,
      freeDailyCredits: Number(row.free_daily_credits ?? 5),
      freeMonthlyCredits: Number(row.free_monthly_credits ?? 30),
    },
  }));
}
