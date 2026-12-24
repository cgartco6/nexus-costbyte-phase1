# CHANGELOG

## 0.1.0-phase1 (Unreleased — Pending Local/CI Execution)
- Added PostgreSQL schema (`db/migrations/001_phase1_init.sql`) with tenant-scoped users, sessions, credit accounts, immutable credit ledger, products, ad jobs, assets, and audit logs.
- Implemented scrypt password hashing, HMAC-signed session tokens, HttpOnly cookies, `/api/auth/register`, `/api/auth/login`, `/api/auth/me`, and `/api/auth/logout`.
- Implemented atomic credit reservation, consumption, refunds, and idempotency keys in `src/lib/credits.ts`.
- Implemented capability-aware AI registry (`src/lib/ai/registry.ts`) with explicit unavailability reporting (no silent text-for-image substitution).
- Implemented multipart product upload (`POST /api/products`), tenant-isolated image/asset serving (`GET /api/products/[id]/image`, `GET /api/assets/[id]/download`), ledger/job history (`GET /api/credits/ledger`), and RBAC-gated owner overview (`GET /api/owner/overview`).
- Added CostByte Studio (`src/app/page.tsx`), Owner Foundation (`src/app/owner/page.tsx`), unit security tests (`tests/phase1-security.test.ts`), and E2E test script (`tests/phase1-e2e.test.ts`).
