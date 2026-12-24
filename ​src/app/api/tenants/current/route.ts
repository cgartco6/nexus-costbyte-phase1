import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const slugParam = url.searchParams.get("slug")?.trim().toLowerCase() || "costbyte-za";
  const user = await getSessionUser();

  const res = user
    ? await pool.query(
        `SELECT t.id, t.slug, t.product_key,
                COALESCE(t.brand_name, t.name) AS brand_name,
                t.country_code, t.currency, t.timezone, t.locale,
                t.supported_locales, t.vat_rate_bps, t.white_label_enabled,
                s.logo_url,
                COALESCE(s.primary_hex, '#0f172a') AS primary_hex,
                COALESCE(s.accent_hex, '#047857') AS accent_hex,
                s.support_email,
                COALESCE(s.free_daily_credits, 5) AS free_daily_credits,
                COALESCE(s.free_monthly_credits, 30) AS free_monthly_credits
         FROM tenants t
         LEFT JOIN tenant_settings s ON s.tenant_id = t.id
         WHERE t.id = $1`,
        [user.tenant_id]
      )
    : await pool.query(
        `SELECT t.id, t.slug, t.product_key,
                COALESCE(t.brand_name, t.name) AS brand_name,
                t.country_code, t.currency, t.timezone, t.locale,
                t.supported_locales, t.vat_rate_bps, t.white_label_enabled,
                s.logo_url,
                COALESCE(s.primary_hex, '#0f172a') AS primary_hex,
                COALESCE(s.accent_hex, '#047857') AS accent_hex,
                s.support_email,
                COALESCE(s.free_daily_credits, 5) AS free_daily_credits,
                COALESCE(s.free_monthly_credits, 30) AS free_monthly_credits
         FROM tenants t
         LEFT JOIN tenant_settings s ON s.tenant_id = t.id
         WHERE t.slug = $1`,
        [slugParam]
      );

  const row = res.rows[0];
  if (!row) {
    return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
  }

  return NextResponse.json({
    tenant: {
      id: row.id,
      slug: row.slug,
      productKey: row.product_key,
      brandName: row.brand_name,
      countryCode: row.country_code,
      currency: row.currency,
      timezone: row.timezone,
      locale: row.locale,
      supportedLocales: row.supported_locales ?? ["en-ZA", "af-ZA"],
      vatRateBps: Number(row.vat_rate_bps ?? 1500),
      whiteLabelEnabled: Boolean(row.white_label_enabled),
      settings: {
        logoUrl: row.logo_url ?? null,
        primaryHex: row.primary_hex,
        accentHex: row.accent_hex,
        supportEmail: row.support_email ?? null,
        freeDailyCredits: Number(row.free_daily_credits ?? 5),
        freeMonthlyCredits: Number(row.free_monthly_credits ?? 30),
      },
    },
  });
}
