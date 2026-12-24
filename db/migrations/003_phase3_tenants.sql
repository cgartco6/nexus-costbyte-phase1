ALTER TABLE tenants
  ADD COLUMN IF NOT EXISTS product_key TEXT NOT NULL DEFAULT 'costbyte',
  ADD COLUMN IF NOT EXISTS brand_name TEXT,
  ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en-ZA',
  ADD COLUMN IF NOT EXISTS supported_locales TEXT[] NOT NULL DEFAULT ARRAY['en-ZA', 'af-ZA']::TEXT[],
  ADD COLUMN IF NOT EXISTS vat_rate_bps INTEGER NOT NULL DEFAULT 1500 CHECK (vat_rate_bps >= 0 AND vat_rate_bps <= 10000),
  ADD COLUMN IF NOT EXISTS white_label_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

UPDATE tenants
SET brand_name = COALESCE(brand_name, name)
WHERE brand_name IS NULL;

CREATE TABLE IF NOT EXISTS tenant_settings (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  logo_url TEXT,
  primary_hex TEXT NOT NULL DEFAULT '#0f172a',
  accent_hex TEXT NOT NULL DEFAULT '#047857',
  support_email TEXT,
  custom_domain TEXT,
  eft_bank_name TEXT,
  eft_account_holder TEXT,
  eft_account_last4 TEXT,
  free_daily_credits INTEGER NOT NULL DEFAULT 5 CHECK (free_daily_credits >= 0),
  free_monthly_credits INTEGER NOT NULL DEFAULT 30 CHECK (free_monthly_credits >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO tenant_settings (tenant_id, primary_hex, accent_hex)
SELECT id, '#0f172a', '#047857'
FROM tenants
ON CONFLICT (tenant_id) DO NOTHING;
