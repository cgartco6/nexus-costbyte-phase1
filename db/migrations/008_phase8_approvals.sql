CREATE TABLE IF NOT EXISTS owner_approvals (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  requested_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action_type TEXT NOT NULL CHECK (
    action_type IN (
      'EFT_CREDIT_ALLOCATION',
      'PAYMENT_REFUND',
      'AUTOMATION_ESCALATION',
      'EXTERNAL_PUBLISH',
      'FACTORY_REPO_EXPORT',
      'TENANT_BILLING_OVERRIDE'
    )
  ),
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'APPROVED', 'REJECTED', 'EXPIRED')
  ),
  decision_note TEXT,
  decided_by_user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_owner_approvals_tenant_status
  ON owner_approvals(tenant_id, status, created_at DESC);
