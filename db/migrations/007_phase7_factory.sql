CREATE TABLE IF NOT EXISTS factory_projects (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK (
    category IN (
      'WEBSITE',
      'WEB_APP',
      'MOBILE_APP',
      'DESKTOP_APP',
      'ECOMMERCE',
      'SAAS',
      'BUSINESS_MANAGEMENT',
      'WHITE_LABEL'
    )
  ),
  prompt_spec TEXT NOT NULL,
  architecture_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  readiness_status TEXT NOT NULL DEFAULT 'GENERATED_UNVERIFIED' CHECK (
    readiness_status IN (
      'GENERATED_UNVERIFIED',
      'SANDBOX_TESTED',
      'SECURITY_REVIEWED',
      'ARCHIVED'
    )
  ),
  version INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  zip_export_ready BOOLEAN NOT NULL DEFAULT FALSE,
  github_repo_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_factory_projects_tenant_user
  ON factory_projects(tenant_id, user_id, created_at DESC);
