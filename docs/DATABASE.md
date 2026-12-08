# IPL Auction — PostgreSQL Database Schema & Operations

Author & Owner: **Vangimalla Roopeswara Sai Reddy**  
Schema Migrations: [`server/migrations/001_initial_schema.sql`](../server/migrations/001_initial_schema.sql), [`server/migrations/002_seed_roles_settings.sql`](../server/migrations/002_seed_roles_settings.sql)

---

## Entity-Relationship Overview

```mermaid
erDiagram
    users ||--o| user_profiles : "has profile"
    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "grants"
    roles ||--o{ role_permissions : "includes"
    permissions ||--o{ role_permissions : "defined by"
    users ||--o{ refresh_tokens : "holds"
    users ||--o{ auctions : "hosts"
    users ||--o{ auction_participants : "joins as"
    teams ||--o{ players : "retains"
    teams ||--o{ auction_participants : "represented by"
    players ||--o| player_statistics : "stats"
    auctions ||--o{ auction_participants : "contains"
    auctions ||--o{ bids : "logs"
    auctions ||--o{ auction_results : "finalizes"
    auction_participants ||--o{ bids : "places"
    auction_participants ||--o{ team_purse_transactions : "tracks purse"
    auctions ||--o{ auction_messages : "chats"
    users ||--o{ notifications : "receives"
    users ||--o{ push_tokens : "registers device"
```

---

## Core Tables Summary

| Table | Purpose | Key Constraints & Indexes |
| :--- | :--- | :--- |
| `users` | Account credentials (`scrypt` password hash) and guest flags | `UNIQUE(email)`, `idx_users_email`, `idx_users_created_at` |
| `user_profiles` | Favorite team, Dark/Light theme, preferred platform (`web`/`android`/`ios`) | `PK(user_id)` -> `users(id) ON DELETE CASCADE` |
| `roles`, `permissions`, `role_permissions`, `user_roles` | Role-based access control (`user`, `moderator`, `admin`) | Composite PKs + FKs with cascade cleanup |
| `refresh_tokens` | SHA-256 hashed rotating refresh tokens with revocation timestamps | `UNIQUE(token_hash)`, `idx_refresh_tokens_user` |
| `teams` | 10 canonical IPL franchise records & theme palettes | `PK(id)` |
| `players` | Master auction player catalog, base price, overseas/legend flags, 2027 retentions | `CHECK(base_price_cr >= 0)`, indexes on `role`, `is_overseas`, `retained_team_id` |
| `player_statistics` | Matches, runs, wickets, strike rate, economy, JSON telemetry | `PK(player_id)` -> `players(id)` |
| `auctions` | Room configuration, `live_state` JSONB, `player_order`, `ai_analysis`, status state machine | `CHECK(status IN ('waiting','active','paused','completed','cancelled'))`, `idx_auctions_public_status` |
| `auction_participants` | Franchise slot allocations per room (human or bot), remaining purse, squad JSONB | `UNIQUE(auction_id, team_id)`, `CHECK(budget_remaining_cr >= 0)` |
| `bids` | Immutable ordered audit log of every bid per lot | `UNIQUE(auction_id, client_request_id)` prevents duplicate clicks, `idx_bids_auction_lot` |
| `auction_results` | Final outcome (`sold`, `unsold`, `retained`) per player per room | `UNIQUE(auction_id, player_id)` guarantees single sale settlement |
| `team_purse_transactions` | Immutable financial ledger (`initial`, `retention_deduction`, `bid_debit`, `refund`, `adjustment`) | `idx_purse_tx_participant` |
| `auction_messages` | Live room chat messages & auctioneer event log | `idx_messages_auction` |
| `notifications`, `push_tokens` | In-app notifications + Android/iOS Expo push tokens | `idx_notifications_user`, `idx_push_tokens_user` |
| `application_settings` | Runtime feature/platform config rows (`key -> JSONB value`) | `PK(key)` |
| `audit_logs` | Security & admin audit trail (room creation, kicks, role changes, feedback) | `idx_audit_logs_created` |
| `feedbacks` | User bug reports, ratings (1–5), and admin workflow status | `CHECK(rating BETWEEN 1 AND 5)` |

---

## Transactional Integrity Guarantees

1. **Row-Level Locking (`SELECT ... FOR UPDATE`):** All bidding (`placeBid`), lot settlement (`settleOrAdvanceLot`), participant eviction (`kickParticipant`), and team switching lock the parent `auctions` row first inside an explicit `BEGIN ... COMMIT` PostgreSQL transaction.
2. **Idempotent Bidding:** Every bid submission accepts `clientRequestId`. Duplicate retries hit `UNIQUE (auction_id, client_request_id)` or early duplicate lookup and safely return the current snapshot without double-bidding.
3. **Immutable Purse Ledger:** Every franchise initialization, retention deduction, and winning bid writes an append-only row in `team_purse_transactions` matching `balance_after_cr` on `auction_participants`.

---

## Migrations, Seeding, Backups & Restore

Run from `server/` (or via root shortcuts):

```bash
# 1. Apply ordered SQL migrations (idempotent via schema_migrations)
npm run server:migrate

# 2. Seed RBAC roles/permissions, 10 franchises, 100+ players & optional admin bootstrap
npm run server:seed

# 3. Create checksum-verified gzip JSON snapshot in server/backups/
npm run server:backup

# 4. Restore from snapshot file cleanly inside an ACID transaction
node server/scripts/restore.js server/backups/ipl-auction-backup-<timestamp>.json.gz
```

When using standard PostgreSQL CLI tools directly (`pg_dump` / `pg_restore`):

```bash
# Full SQL dump
pg_dump --format=custom --no-owner "$DATABASE_URL" > ipl_auction_$(date +%F).dump

# Restore into fresh PostgreSQL database
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" ipl_auction_YYYY-MM-DD.dump
```
