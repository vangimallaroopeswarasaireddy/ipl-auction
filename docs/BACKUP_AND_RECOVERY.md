# IPL Auction — Database Backup & Recovery Guide

**Project Owner:** Vangimalla Roopeswara Sai Reddy  
**Database Engine:** PostgreSQL 15/16

---

## 1. Automated Cross-Environment Snapshots (`server/scripts/backup.js`)

The backend ships with a zero-binary-dependency Node backup script that exports all tables in topological foreign-key order, attaches per-table row counts, and computes a SHA-256 integrity hash over the exported table payload before gzip compression.

```bash
# Run manually from repository root
npm run server:backup

# Or write directly to a dated archive path
node server/scripts/backup.js /mnt/backups/ipl-auction-$(date +%F).json.gz
```

Default destination: `server/backups/ipl-auction-backup-<ISO-timestamp>.json.gz` (includes all 23 relational tables in `BACKUP_TABLE_ORDER`, including `refresh_tokens`, `password_reset_tokens`, `bids`, `auction_results`, and `team_purse_transactions`).

---

## 1A. Auction & Application Crash Recovery Strategy

- **Live Auction Recovery (`auctions.live_state`):** Every lot progression, bid, pass vote, pause timestamp, and winner settlement commits transactionally to PostgreSQL (`auctions.live_state` + `bids` + `auction_results` + `team_purse_transactions`). Restarting `server/` immediately restores room state (`GET /api/auctions/:id` & WS `room:snapshot`), and the `500ms` server tick (`tickActiveAuctions()`) settles any expired active lots automatically.
- **Health & Error Visibility:** Monitor `GET /health` (active `SELECT 1` + WebSocket stats), `GET /metrics` (authenticated `admin`/`moderator` JSON telemetry), and structured redacted JSON stdout/stderr logs (`server/src/utils/logger.js`).

---

## 2. Native `pg_dump` Backups (Optional Production CLI)

If PostgreSQL client tools are installed on your server or CI runner:

```bash
# Compressed binary dump (excludes local OS role ownership flags)
pg_dump --format=custom --no-owner --dbname="$DATABASE_URL" > ipl_auction_$(date +%F).dump
```

---

## 3. Recommended Backup Schedule & Retention

| Environment | Schedule | Retention | Off-Site Storage |
| :--- | :--- | :--- | :--- |
| Production VPS (`docker-compose.yml`) | Daily `02:00 UTC` via host `crontab` | Keep 7 daily + 4 weekly + 3 monthly | Sync compressed files to encrypted Cloudflare R2 / Backblaze B2 / AWS S3 bucket (`rclone`) |
| Managed Postgres (Neon / Render) | Platform automatic snapshots + weekly manual export | Per provider tier (Neon 7-day point-in-time branch history; Render Paid automated daily dumps) | Download periodic `.json.gz` or `.dump` verification archives |

Example Linux VPS cron job (`crontab -e`):

```cron
0 2 * * * cd /opt/ipl-auction && /usr/bin/docker compose exec -T server npm run backup >> /var/log/ipl-auction-backup.log 2>&1
```

---

## 4. Transactional Restore Procedure

### Option A: Using Node Checksum-Verified Restore (`server/scripts/restore.js`)

Verifies the archive's SHA-256 checksum first, then restores parent tables before child tables inside a single atomic `BEGIN ... COMMIT` PostgreSQL transaction (automatically rolling back if any error occurs):

```bash
node server/scripts/restore.js server/backups/ipl-auction-backup-YYYY-MM-DDTHH-MM-SS.json.gz
```

### Option B: Native `pg_restore`

```bash
pg_restore --clean --if-exists --no-owner --dbname="$DATABASE_URL" ipl_auction_YYYY-MM-DD.dump
```

---

## 5. Recovery Verification Drill

Run a periodic restore check into a scratch database before relying on backups in an incident:

1. Start an isolated scratch PostgreSQL container or staging database.
2. Run `npm run server:migrate`.
3. Execute `node server/scripts/restore.js <latest-backup.json.gz>`.
4. Verify `/health` returns `"database": "connected"` and confirm row counts match `counts` printed by `backup.js`.
