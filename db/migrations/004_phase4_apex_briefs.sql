CREATE TABLE IF NOT EXISTS apex_briefs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  service_type TEXT NOT NULL CHECK (
    service_type IN (
      'LOGO',
      'BRAND_KIT',
      'BUSINESS_CARD',
      'FLYER',
      'POSTER',
      'BANNER',
      'VEHICLE_WRAP',
      'WEBSITE',
      'LANDING_PAGE',
      'ECOMMERCE',
      'SOCIAL_CAMPAIGN',
      'PROMO_VIDEO'
    )
  ),
  title TEXT NOT NULL,
  brief_text TEXT NOT NULL,
  quoted_amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (quoted_amount_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'ZAR',
  print_ready_required BOOLEAN NOT NULL DEFAULT FALSE,
  print_ready_verified BOOLEAN NOT NULL DEFAULT FALSE,
  status TEXT NOT NULL CHECK (
    status IN ('DRAFT', 'IN_REVIEW', 'REVISION_REQUESTED', 'APPROVED', 'DELIVERED')
  ),
  revision_count INTEGER NOT NULL DEFAULT 0 CHECK (revision_count >= 0),
  qa_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_apex_briefs_tenant_user
  ON apex_briefs(tenant_id, user_id, created_at DESC);
