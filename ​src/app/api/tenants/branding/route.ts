import { NextResponse } from "next/server";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const slug = url.searchParams.get("slug")?.trim().toLowerCase() || "costbyte-za";
  const user = await getSessionUser();

  const res = user
    ? await pool.query(
        `SELECT t.slug, t.product_key, COALESCE(t.brand_name, t.name) AS brand_name,
                t.currency, t.locale, t.vat_rate_bps,
                s.logo_url, COALESCE(s.primary_hex, '#0f172a') AS primary_hex,
                COALESCE(s.accent_hex, '#047857') AS accent_hex, s.support_email
         FROM tenants t
         LEFT JOIN tenant_settings s ON s.tenant_id = t.id
         WHERE t.id = $1`,
        [user.tenant_id]
      )
    : await pool.query(
        `SELECT t.slug, t.product_key, COALESCE(t.brand_name, t.name) AS brand_name,
                t.currency, t.locale, t.vat_rate_bps,
                s.logo_url, COALESCE(s.primary_hex, '#0f172a') AS primary_hex,
                COALESCE(s.accent_hex, '#047857') AS accent_hex, s.support_email
         FROM tenants t
         LEFT JOIN tenant_settings s ON s.tenant_id = t.id
         WHERE t.slug = $1`,
        [slug]
      );

  const row = res.rows[0];
  if (!row) {
    return NextResponse.json({ error: "Branding not found" }, { status: 404 });
  }

  return NextResponse.json({ branding: row });
}
