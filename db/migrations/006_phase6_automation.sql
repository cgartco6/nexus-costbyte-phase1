CREATE TABLE IF NOT EXISTS business_knowledge_entries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'FAQ',
  content TEXT NOT NULL,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS automation_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id UUID REFERENCES users(id) ON DELETE SET NULL,
  channel TEXT NOT NULL CHECK (channel IN ('WEB_CHAT', 'WHATSAPP', 'EMAIL', 'LEAD_FORM')),
  customer_message TEXT NOT NULL,
  assistant_reply TEXT NOT NULL,
  requires_approval BOOLEAN NOT NULL DEFAULT FALSE,
  approval_reason TEXT,
  escalated_to_human BOOLEAN NOT NULL DEFAULT FALSE,
  matched_entry_ids UUID[] NOT NULL DEFAULT ARRAY[]::UUID[],
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kb_tenant_created
  ON business_knowledge_entries(tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_automation_conv_tenant_created
  ON automation_conversations(tenant_id, created_at DESC);
