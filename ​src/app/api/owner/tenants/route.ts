import { NextResponse } from "next/server";
import { z } from "zod";
import { pool } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import {
  isValidHexColor,
  listTenantsForOwner,
  normalizeLocaleList,
} from "@/lib/tenants";

const hexSchema = z
  .string()
  .trim()
  .refine(isValidHexColor, "Expected #RRGGBB hex color");

const patchTenantSchema = z.object({
  tenantId: z.string().uuid().optional(),
  brandName: z.string().trim().min(2).max(120).optional(),
  productKey: z
    .enum([
      "costbyte",
      "apex-digital",
      "elevate-cv",
      "ai-automation",
      "software-factory",
      "nexus",
    ])
    .optional(),
  countryCode: z
    .string()
    .trim()
    .regex(/^[A-Z]{2}$/, "Expected 2-letter ISO country code")
    .optional(),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Z]{3}$/, "Expected 3-letter ISO currency code")
    .optional(),
  timezone: z.string().trim().min(3).max(64).optional(),
  locale: z.string().trim().min(2).max(16).optional(),
  supportedLocales: z.array(z.string().trim().min(2).max(16)).min(1).max(12).optional(),
  vatRateBps: z.number().int().min(0).max(10000).optional(),
  whiteLabelEnabled: z.boolean().optional(),
  settings: z
    .object({
      logoUrl: z.string().trim().max(500).nullable().optional(),
      primaryHex: hexSchema.optional(),
      accentHex: hexSchema.optional(),
      supportEmail: z.string().trim().email().nullable().optional(),
      customDomain: z
        .string()
        .trim()
        .regex(/^[a-z0-9.-]+\.[a-z]{2,}$/i, "Invalid domain")
        .nullable()
        .optional(),
      eftBankName: z.string().trim().max(80).nullable().optional(),
      eftAccountHolder: z.string().trim().max(120).nullable().optional(),
      eftAccountLast4: z
        .string()
        .trim()
        .regex(/^\d{4}$/, "Expected last 4 digits")
        .nullable()
        .optional(),
      freeDailyCredits: z.number().int().min(0).max(1000).optional(),
      freeMonthlyCredits: z.number().int().min(0).max(10000).optional(),
    })
    .optional(),
});

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const tenants = await listTenantsForOwner(pool, user.tenant_id);
  return NextResponse.json({ tenants });
}

export async function PATCH(req: Request) {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (user.role !== "OWNER") {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = patchTenantSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid tenant update payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const input = parsed.data;
  const targetTenantId = input.tenantId ?? user.tenant_id;

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const tenantRes = await client.query(
      `SELECT id, white_label_enabled FROM tenants WHERE id = $1 FOR UPDATE`,
      [targetTenantId]
    );
    const existingTenant = tenantRes.rows[0];
    if (!existingTenant) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Tenant not found" }, { status: 404 });
    }

    const canManage =
      existingTenant.id === user.tenant_id ||
      Boolean(existingTenant.white_label_enabled);
    if (!canManage) {
      await client.query("ROLLBACK");
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const locales = input.supportedLocales
      ? normalizeLocaleList(input.supportedLocales)
      : null;

    await client.query(
      `UPDATE tenants
       SET brand_name = COALESCE($2, brand_name),
           product_key = COALESCE($3, product_key),
           country_code = COALESCE($4, country_code),
           currency = COALESCE($5, currency),
           timezone = COALESCE($6, timezone),
           locale = COALESCE($7, locale),
           supported_locales = COALESCE($8::text[], supported_locales),
           vat_rate_bps = COALESCE($9, vat_rate_bps),
           white_label_enabled = COALESCE($10, white_label_enabled),
           updated_at = NOW()
       WHERE id = $1`,
      [
        targetTenantId,
        input.brandName ?? null,
        input.productKey ?? null,
        input.countryCode ? input.countryCode.toUpperCase() : null,
        input.currency ? input.currency.toUpperCase() : null,
        input.timezone ?? null,
        input.locale ?? null,
        locales,
        input.vatRateBps ?? null,
        input.whiteLabelEnabled ?? null,
      ]
    );

    const s = input.settings;
    await client.query(
      `INSERT INTO tenant_settings
         (tenant_id, logo_url, primary_hex, accent_hex, support_email,
          custom_domain, eft_bank_name, eft_account_holder, eft_account_last4,
          free_daily_credits, free_monthly_credits, updated_at)
       VALUES ($1, $2, COALESCE($3, '#0f172a'), COALESCE($4, '#047857'),
               $5, $6, $7, $8, $9, COALESCE($10, 5), COALESCE($11, 30), NOW())
       ON CONFLICT (tenant_id) DO UPDATE
       SET logo_url = COALESCE($2, tenant_settings.logo_url),
           primary_hex = COALESCE($3, tenant_settings.primary_hex),
           accent_hex = COALESCE($4, tenant_settings.accent_hex),
           support_email = COALESCE($5, tenant_settings.support_email),
           custom_domain = COALESCE($6, tenant_settings.custom_domain),
           eft_bank_name = COALESCE($7, tenant_settings.eft_bank_name),
           eft_account_holder = COALESCE($8, tenant_settings.eft_account_holder),
           eft_account_last4 = COALESCE($9, tenant_settings.eft_account_last4),
           free_daily_credits = COALESCE($10, tenant_settings.free_daily_credits),
           free_monthly_credits = COALESCE($11, tenant_settings.free_monthly_credits),
           updated_at = NOW()`,
      [
        targetTenantId,
        s?.logoUrl ?? null,
        s?.primaryHex ?? null,
        s?.accentHex ?? null,
        s?.supportEmail ?? null,
        s?.customDomain ?? null,
        s?.eftBankName ?? null,
        s?.eftAccountHolder ?? null,
        s?.eftAccountLast4 ?? null,
        s?.freeDailyCredits ?? null,
        s?.freeMonthlyCredits ?? null,
      ]
    );

    await client.query(
      `INSERT INTO audit_logs
         (tenant_id, actor_user_id, action, target_type, target_id, metadata)
       VALUES ($1, $2, 'TENANT_SETTINGS_UPDATED', 'tenant', $3, $4::jsonb)`,
      [
        user.tenant_id,
        user.id,
        targetTenantId,
        JSON.stringify({
          updatedFields: Object.keys(input).filter((k) => k !== "tenantId"),
        }),
      ]
    );

    const tenants = await listTenantsForOwner(client, user.tenant_id);
    await client.query("COMMIT");

    return NextResponse.json({
      updatedTenantId: targetTenantId,
      tenants,
    });
  } catch {
    await client.query("ROLLBACK");
    return NextResponse.json(
      { error: "Failed to update tenant configuration" },
      { status: 500 }
    );
  } finally {
    client.release();
  }
}
