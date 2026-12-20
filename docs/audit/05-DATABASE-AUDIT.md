# 05 — Database Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (`pg-mem` migration & ACID transaction tests pass; live Neon PostgreSQL `EXPLAIN` and backup/restore drill `BLOCKED` offline)

---

## 1. Migrations Inventory (`server/migrations/`)

| File | Git Status | Purpose |
| :--- | :--- | :--- |
| `001_initial_schema.sql` | Tracked | Core schema: `schema_migrations`, `users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `refresh_tokens`, `teams`, `players`, `player_statistics`, `auctions`, `auction_participants`, `bids`, `auction_results`, `team_purse_transactions`, `auction_messages`, `notifications`, `push_tokens`, `application_settings`, `audit_logs`, `feedbacks`. |
| `002_seed_roles_settings.sql` | Tracked | Baseline roles, permissions, and app settings. |
| `003_password_reset_tokens.sql` | Tracked | Hashed single-use password reset codes with expiry. |
| `004_google_auth.sql` | **Untracked** | Adds Google OAuth identity column (`google_sub`) / index. |
| `005_room_lifecycle_and_presence.sql` | **Untracked** | Adds durable lifecycle timestamps, `expired`/`offline` statuses, `presence_status`, and `room_connections` lease table. |
| `006_fix_room_connections_platform.sql` | **Untracked** | Repairs missing `platform` column on legacy `room_connections` tables. |
| `007_performance_indexes.sql` | **Untracked** | Adds `idx_bids_auction_recent` and `idx_results_sold_feed`. |

---

## 2. Constraints, Integrity & SQL Safety

- **Primary/Foreign Keys & Checks:**
  - `auction_participants`: `UNIQUE (auction_id, team_id)`, `CHECK (budget_remaining_cr >= 0)`, `CHECK (spent_cr >= 0)`, `CHECK (presence_status IN ('online','reconnecting','offline'))`.
  - `bids`: `CHECK (bid_amount_cr > 0)`, `UNIQUE (auction_id, client_request_id)` (idempotency guard).
  - `auction_results`: `UNIQUE (auction_id, player_id)`, `CHECK (status IN ('sold','unsold','retained'))`.
  - `team_purse_transactions`: ledger entries (`initial`, `retention_deduction`, `bid_debit`, `refund`, `adjustment`).
- **Transaction Safety:** `withTransaction` (`server/src/db/pool.js:34-53`) runs explicit `BEGIN`/`COMMIT`/`ROLLBACK` and discards broken pool clients on rollback failure. `auctionEngine.js` uses `SELECT ... FOR UPDATE` row locks for bidding and settlement.
- **SQL Injection Scan:** All inspected queries across `server/src/routes/*.js` and `auctionEngine.js` use parameterized `$1, $2, ...` placeholders; zero unparameterized `sql.raw` concatenation found.
- **Production SSL Verification:** Fixed `server/src/config.js:51` so `databaseSslRejectUnauthorized` defaults to `true` when `NODE_ENV === 'production'`. Verified live `:4000/health` connects to the configured PostgreSQL DB (`dbLatencyMs: 279`).

---

## 3. Verified Database Bugs & Blockers

1. **P1 — `auctions.host_user_id ON DELETE CASCADE` (`001_initial_schema.sql:128`):** Deleting a user who hosted an auction deletes the entire auction room and ledger for all other participants instead of nulling `host_user_id` and anonymizing `host_name`. Requires an approved migration converting `host_user_id` to nullable `ON DELETE SET NULL` (after checking all `host_user_id` consumers).
2. **P1 — Untracked migrations `004`–`007`:** Must be committed before CI/Render deployments.
3. **P2 — No real PostgreSQL `EXPLAIN ANALYZE` or backup/restore execution in this session (`BLOCKED`):** All automated DB tests execute against `pg-mem`, which skips AST checks (`noAstCoverageCheck: true`) and does not simulate Postgres lock contention identically.
4. **P3 — Minor schema check (`server/src/db/pool.js` warning):** `pg` emits a deprecation notice on startup for `sslmode=require` alias behavior; update `DATABASE_URL` to `sslmode=verify-full` when ready.
5. **Account Deletion Anonymization (Fixed & Verified):** `DELETE /api/users/me` now anonymizes `feedbacks`, `auction_participants`, `bids`, `auction_messages`, and `audit_logs` links inside one atomic transaction (`integrationSuite.test.js` PASS).
