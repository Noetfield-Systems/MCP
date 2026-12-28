# Foundry database migration: Neon/Postgres -> Cloudflare DO SQLite

Founder decision 2026-12-28: Cloudflare is our infrastructure; Neon is not.
The legacy PostgreSQL (Neon) quota rejection must not block Foundry.

## Architecture
- The `mcp-foundry` Worker's Durable Object (`FoundryRuntime`, sqlite
  storage) is now the database. No new Cloudflare resource to provision,
  no external database, no `DATABASE_URL` at runtime.
- Container app keeps its existing SQL surface. `src/db.mjs` sends queries
  to the private `POST /__db/query` edge endpoint (authenticated with the
  existing `FOUNDRY_EDGE_INTERNAL_KEY` secret); the Worker translates
  PostgreSQL dialect to SQLite (`src/pg-sqlite.mjs`) and executes on
  `ctx.storage.sql`.
- Local development/tests: `FOUNDRY_DB_FILE=/tmp/foundry.db npm start`
  runs the same translated SQL on a local SQLite file.
- Health: `/healthz` reports `store: cloudflare-do-sqlite`.

## Data preservation (no destruction)
- Neon database, its `DATABASE_URL` Worker secret, and the private R2
  archive are untouched. Nothing was deleted or restored over.
- Known evidence: Dec-5 R2 archive 57 tables/692 rows; later state
  59 tables/718 rows. The archive was NOT restored (it would lose data).
- When the legacy quota allows connections again, run the idempotent
  one-way import (source read-only, `ON CONFLICT DO NOTHING`):
  `DATABASE_URL=... FOUNDRY_EDGE_INTERNAL_KEY=... node scripts/import-neon-to-do.mjs`
  It prints a per-table source/inserted receipt. Until then Foundry runs
  on DO SQLite with fresh schema; legacy rows remain preserved in Neon.

## Verification
- `initDb()` schema (45 tables) + native-chat/workflows/organizations/
  workspace-assets/managed-inference schemas execute on SQLite.
- Local boot: `/healthz` ok, `/api/status` ok, no DATABASE_URL set.
- Full test suite green (428 tests at migration time).
