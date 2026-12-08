# IPL Auction — PostgreSQL Migration Plan (`POSTGRESQL_MIGRATION_PLAN.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy

---

## 1. Legacy Storage Evaluation

Originally, state lived in three uncoordinated stores:
1. **Firebase RTDB JSON Tree (`auctions/$roomId/{room,live,playerOrder,teams,messages,presence}`):** Low-latency sync, but lacked relational constraints, forced permissive client writes (`database.rules.json`), and hit free-tier concurrent connection caps (requiring complex 7-node sharding).
2. **Firebase Firestore (`auctions`, `teams`, `feedbacks`):** Stored feedback and room snapshots without foreign keys or transactional joins; `firestore.rules` allowed any authenticated user to modify any auction/team document.
3. **Cloudflare D1 SQLite (`cloudflare/schema.sql`):** Tracked only 5 denormalized tables (`auctions`, `teams`, `platform_stats`, `user_profiles`, `push_tokens`) stored largely as JSON text blobs (`settings`, `players`, `banned_players`, `squad`), with no `users`, `roles`, `bids`, or `team_purse_transactions` ledger.

---

## 2. Target Relational PostgreSQL Mapping (`server/migrations/001_initial_schema.sql`)

| Legacy Source | Target PostgreSQL Table(s) | Improvements Gained |
| :--- | :--- | :--- |
| Firebase Auth (`email`, `guest`) | `users`, `user_profiles`, `refresh_tokens`, `roles`, `permissions`, `role_permissions`, `user_roles` | Salted `scrypt` password hashes, token rotation & reuse revocation, relational RBAC roles |
| Static `src/data/teams.js` + `players.js` | `teams`, `players`, `player_statistics` | Indexed searchable catalog + FK retention pointers (`retained_team_id`) synced by `seed.js` |
| RTDB `/room` + D1 `auctions` | `auctions` (`CHECK` on `status`, indexed `(is_public, status, created_at)`) | Strict state machine (`waiting`/`active`/`paused`/`completed`/`cancelled`) |
| RTDB `/teams` + D1 `teams` | `auction_participants`, `team_purse_transactions`, `auction_results` | `CHECK (budget_remaining_cr >= 0)`, `UNIQUE (auction_id, team_id)`, immutable purse debit audit log |
| RTDB `/live` client transactions | `bids` (`UNIQUE (auction_id, client_request_id)`) | Row-locked `SELECT ... FOR UPDATE` transactions & idempotent bid audit trail |
| RTDB `/messages` | `auction_messages` | Indexed chat/system event history tied cleanly with `ON DELETE CASCADE` |
| D1 `push_tokens` & new alerts | `push_tokens`, `notifications` | Platform-scoped (`web`/`android`/`ios`) device tokens + unread inbox persistence |
| Firestore `feedbacks` | `feedbacks`, `audit_logs`, `application_settings` | Admin feedback workflow (`new`/`in_progress`/`resolved`/`starred`) + security audit trail |

---

## 3. Data Migration & Cutover Phases

### Phase A — Schema Provisioning & Catalog Bootstrap *(Zero Downtime Ready)*
1. Provision your owned PostgreSQL 15/16 instance (Neon, Render Managed Postgres, Supabase Postgres, or Docker `postgres:16-alpine`).
2. Execute ordered migrations and catalog/RBAC seeding:
   ```bash
   npm run server:migrate
   npm run server:seed
   ```
   *(Already verified end-to-end against real SQL statements in `server/tests/backend.test.js` using `pg-mem`.)*

### Phase B — Legacy Data Import (Optional, Only If Carrying Over Prior History)
If preserving historical `feedbacks`, `auctions`, or completed `teams` from old Firebase/D1 dumps:
1. Export old D1 JSON via Wrangler (`wrangler d1 export`) and Firestore JSON via personal script (never open live Firebase rules).
2. Map each old auction record into `auctions`, map non-bot human squads into `auction_participants`, and backfill synthetic `users` rows (with password reset required on first login since legacy Firebase `scrypt` password salts reside inside Firebase Auth).
3. Run integrity verification queries: confirm zero negative `budget_remaining_cr` rows and verify FK consistency via `npm run server:backup`.

### Phase C — Live Cutover & Decommissioning
1. Fix `LandingPage.jsx` undefined server helpers and deploy `server/` behind HTTPS (`api.<your-domain>`).
2. Deploy updated Web (`VITE_API_URL`) and Mobile (`EXPO_PUBLIC_API_URL`) builds pointing exclusively to `api.<your-domain>`.
3. Verify live Web, Android, and iOS real-time bidding sync and run `node server/scripts/backup.js` + `restore.js` drill.
4. Decommission legacy `database.node.rules.json`, `database.rules.json`, `firestore.rules`, and Cloudflare D1 endpoints.
