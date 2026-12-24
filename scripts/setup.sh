#!/usr/bin/env bash
set -euo pipefail

if [ ! -f .env.local ] && [ -f .env.example ]; then
  cp .env.example .env.local
  echo "Created .env.local from .env.example. Populate SESSION_SECRET and DATABASE_URL."
fi

npm ci
mkdir -p storage/uploads
psql "${DATABASE_URL:?DATABASE_URL must be set}" -f db/migrations/001_phase1_init.sql
echo "Phase 1 setup complete."
