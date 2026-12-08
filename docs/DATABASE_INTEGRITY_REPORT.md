# Database Integrity Report (Section 16)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Schema Migrations Verified:** `001_initial_schema.sql`, `002_seed_roles_settings.sql`, `003_password_reset_tokens.sql`

---

## 1. Relational Constraints & Invariants

| Constraint Area | Enforcement Mechanism | Verification Status |
| :--- | :--- | :--- |
| **Referential Integrity (FKs)** | Foreign keys with `ON DELETE CASCADE` / `SET NULL` linking `users -> user_profiles / user_roles / refresh_tokens / password_reset_tokens / auctions -> auction_participants -> bids / auction_results / team_purse_transactions` | Verified via migrations + FK-ordered backup/restore (`server/tests/backend.test.js`) |
| **Unique Ownership (`auction_results`, `auction_participants`, `bids`)** | `UNIQUE (auction_id, team_id)`, `UNIQUE (auction_id, client_request_id)`, `UNIQUE (auction_id, player_id)` + `ON CONFLICT DO NOTHING` + pre-bid `ALREADY_SOLD` query | Verified (`backend.test.js`, `integrationSuite.test.js`) |
| **Non-Negative Purse Balances** | SQL `CHECK (budget_remaining_cr >= 0)` & `CHECK (spent_cr >= 0)` + `getSquadConstraintError()` bid guard + pre-debit check in `settleOrAdvanceLot()` | Verified (`overPurseBid` rejected `400`; end-of-auction purse assertion) |
| **Concurrent Bid Serialization** | Per-room lock queue (`withRoomLock`) paired with `SELECT ... FOR UPDATE` inside ACID `withTransaction` (`BEGIN ... COMMIT / ROLLBACK`) | Verified (`samePriceRace` & `dupRace` in `integrationSuite.test.js`) |
| **Backup Fidelity** | `BACKUP_TABLE_ORDER` updated to include all 23 tables including `password_reset_tokens`; verified SHA-256 checksum & single-transaction restore | Verified (`createSnapshotObject` / `restoreSnapshotObject`) |
