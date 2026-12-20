# IPL Auction — Database Test Report

**Database Engine Tested:** Isolated `pg-mem` (`newDb()`) across `5` server test suites (`23/23` PASS) + read-only Neon health/endpoint check (`dbLatencyMs: 257ms`).  
**Note:** No destructive SQL or schema mutations were run on the connected Neon PostgreSQL database.  
**Test Date:** 2026-12-20

## 1. Schema & Migration Verification (`7` Migrations, `24` Tables)
- `001_initial_schema.sql` — 22 core tables (`users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `refresh_tokens`, `teams`, `players`, `player_statistics`, `auctions`, `auction_participants`, `bids`, `auction_results`, `team_purse_transactions`, `auction_messages`, `notifications`, `push_tokens`, `application_settings`, `audit_logs`, `feedbacks`, `schema_migrations`).
- `002_seed_roles_settings.sql` — idempotent roles, permissions, settings.
- `003_password_reset_tokens.sql` — reset token table.
- `004_google_auth.sql` — `users.google_sub` + partial unique index.
- `005_room_lifecycle_and_presence.sql` — lifecycle columns, `expired`/`offline` status check, `room_connections`.
- `006_fix_room_connections_platform.sql` — legacy `platform` column repair.
- `007_performance_indexes.sql` — `idx_bids_auction_recent`, `idx_results_sold_feed`.

## 2. Executed Database Test Table

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| DB-01 | Migrations | Execute all 7 migrations + seed idempotently on fresh DB | `24` tables, `10` teams, `460` players created cleanly | Passed across all 23 server tests | PASS | `npm run server:test` |
| DB-02 | Migration 006 | Repair legacy `room_connections` lacking `platform` column | Column restored safely without data loss | Passed | PASS | `roomLifecycleAndPresence.test.js` #23 (`613.17ms`) |
| DB-03 | Constraints | Purse conservation (`budget_remaining_cr + spent_cr === startPurse`), non-negative balances, squad `<= max_squad`, overseas `<= max_overseas` | Exact 2-decimal conservation, no constraint violations | Passed on `sprint5` (`60 Cr`) human+9-bot game | PASS | `qaMasterSuite.test.js` `QA-GAME-01` (`396.22ms`) |
| DB-04 | Uniqueness | No duplicate `player_id` in `auction_results` per auction | `new Set(ids).size === ids.length` | Passed *(note: `pg-mem` ignores `HAVING COUNT(*) > 1`; test verifies directly in JS)* | PASS | `QA-GAME-01` |
| DB-05 | Ledger & Bids | Atomic bid debit + `team_purse_transactions` + `client_request_id` idempotency | Zero double debits or duplicate bid rows | Passed | PASS | `backend.test.js` #3 (`2045.24ms`) |
| DB-06 | Backup/Restore | `createSnapshotObject` + `restoreSnapshotObject` round-trip | Checksum matches, transaction restores cleanly | Passed | PASS | `backend.test.js` #3 |
| DB-07 | Restore SQLi | Crafted malicious table name (`users; DROP TABLE users; --`) & column name | Rejected before SQL executes | Baseline **FAIL** (executed `DROP TABLE users`!); fixed -> **PASS** (rejected) | PASS | `qaMasterSuite.test.js` `QA-SEC-05` (`172.25ms`) |
| DB-08 | Real PG Path | `placeBid` `isRealPostgres` (`FOR UPDATE OF a` + CTE) on real PostgreSQL | Executed & verified on PostgreSQL 15/16 | Not executed (`psql`/Docker absent; Neon prod DB not mutated) | BLOCKED | `auctionEngine.js:63,1765,1971` |
| DB-09 | Schema FK | `auctions.host_user_id ON DELETE CASCADE` | Deleting user must not wipe hosted multiplayer auctions | Open P1 schema migration item (do not alter live DB without approval) | FAIL | `001_initial_schema.sql:128` |
| DB-10 | Constraints | Missing `UNIQUE (auction_id, lot_index, bid_seq)`, `migrate.js` advisory lock, partial `DO UPDATE` in `seed.js` | Present for multi-instance hardening | Logged as P3 backlog | NOT TESTED | Static audit |
