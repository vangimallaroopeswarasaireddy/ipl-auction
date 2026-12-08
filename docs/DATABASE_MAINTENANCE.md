# Database Maintenance, Tuning & Lifecycle Guide (Section 19)

**Engine:** PostgreSQL 15 / 16 (`server/migrations/001_initial_schema.sql`, `002_seed_roles_settings.sql`)  
**Total Schema Tables Exported by Backup:** `23` tables (`server/scripts/backup.js` `BACKUP_TABLE_ORDER`)

---

## 1. Routine PostgreSQL Housekeeping Queries

Once live in production PostgreSQL, schedule safe periodic maintenance jobs (via managed DB maintenance window or cron):

```sql
-- 1. Purge revoked/expired refresh tokens older than 30 days
DELETE FROM refresh_tokens
WHERE (revoked_at IS NOT NULL AND revoked_at < NOW() - INTERVAL '30 days')
   OR expires_at < NOW() - INTERVAL '7 days';

-- 2. Purge used or expired password reset tokens older than 7 days
DELETE FROM password_reset_tokens
WHERE (used_at IS NOT NULL AND used_at < NOW() - INTERVAL '7 days')
   OR expires_at < NOW() - INTERVAL '7 days';

-- 3. Purge read user notifications older than 90 days (keep storage lean)
DELETE FROM notifications
WHERE is_read = TRUE AND created_at < NOW() - INTERVAL '90 days';

-- 4. Refresh planner statistics & reclaim dead tuples on high-churn tables
VACUUM (ANALYZE) auctions, bids, auction_participants, team_purse_transactions, refresh_tokens;
```

---

## 2. Schema Evolution & Zero-Breakage Migration Rules
- **Never edit an already-applied migration (`001_*.sql`, `002_*.sql`).** `server/src/db/migrate.js` tracks applied files inside `schema_migrations` (`id` / checksum) and skips prior filenames.
- Create forward-only migrations cleanly (`003_add_tournament_seasons.sql`, `004_...`):
  - Add nullable columns or safe defaults first so older code doesn't fail during rolling restarts.
  - Use `CREATE INDEX CONCURRENTLY` outside transactions for large live tables when needed.
  - Add every new table to `BACKUP_TABLE_ORDER` inside [`server/scripts/backup.js`](../server/scripts/backup.js) in foreign-key parent-before-child order so backups & restores remain complete!

---

## 3. Automated Backups & Monthly Restore Drills
- Run `npm run server:backup` daily on self-hosted VPS (`02:00 UTC`) and sync compressed `.json.gz` files off-site (`docs/BACKUP_AND_RECOVERY.md`).
- Perform a monthly restore verification against a scratch database (`node server/scripts/restore.js <archive>.json.gz`) and inspect row counts & `sha256` verification output before marking the monthly maintenance check complete.
- Monitor table bloat, active connections (`pg_stat_activity`), and lock contention (`SELECT ... FOR UPDATE` inside `auctionEngine.js` holds locks strictly per single auction row ID for sub-15ms transactions).
