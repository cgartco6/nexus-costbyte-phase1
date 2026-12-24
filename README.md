# Nexus Platform AI

Modular monolith built with Next.js (App Router, TypeScript), PostgreSQL, Zod, and a server-enforced credit/billing ledger tailored for South African (`ZAR`, `en-ZA`/`af-ZA`, `Africa/Johannesburg`) and international SMEs.

## Phases Covered

- **Phases 1–2:** Auth, credit ledger, PayFast ITN webhook (`signature` + `amount_gross` checks), Manual EFT intents (`PENDING_VERIFICATION`), owner reconciliation queue, and refunds.
- **Phase 3:** Multi-tenant branding, `tenant_settings`, VAT basis points, and regional defaults via `/api/tenants/current` and `/api/owner/tenants`.
- **Phase 4:** Apex Digital service briefs, ZAR quotes, revision/approval flow, and owner-gated print-ready verification (`/apex`, `/api/apex/briefs`).
- **Phase 5:** ElevateCV transparent ATS checklist scorer (`/api/elevate/assess`).
- **Phase 6:** AI Business Automation knowledge base and approval-gated enquiry triage (`/api/automation/knowledge`, `/api/automation/chat`).
- **Phase 7:** Nexus Software Factory blueprints with `GENERATED_UNVERIFIED` readiness gating (`/api/factory/projects`).
- **Phase 8:** Owner approval queue, idempotent decisions, audit export (`/api/owner/approvals`, `/api/owner/audit/export`), and migration checksum runner.

## Local Verification

```bash
cp .env.example .env
npm run typecheck
npm run test:unit
npm run stack:verify
npm run db:migrate
npm run build
