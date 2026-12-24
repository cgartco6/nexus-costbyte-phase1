CREATE TABLE IF NOT EXISTS elevate_cv_assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  language TEXT NOT NULL CHECK (language IN ('en-ZA', 'af-ZA')),
  target_role TEXT NOT NULL,
  cv_text TEXT NOT NULL,
  job_description TEXT,
  score INTEGER NOT NULL CHECK (score >= 0 AND score <= 100),
  checks_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  matched_keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  missing_keywords TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_elevate_cv_tenant_user
  ON elevate_cv_assessments(tenant_id, user_id, created_at DESC);
