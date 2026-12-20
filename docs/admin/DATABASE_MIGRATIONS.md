# Database Migrations (`008_admin_platform.sql`)

- **File:** `server/migrations/008_admin_platform.sql`
- **Status:** Tested on isolated `pg-mem` across all `26/26` backend tests. **NOT applied to the connected live Neon database** without explicit owner approval.
- **Additive Changes:**
  - Roles seeded: `super_admin`, `analyst`, `support` (reuses `roles`).
  - Permissions seeded: 23 least-privilege permissions mapped into `role_permissions` (all 8 legacy permissions preserved).
  - Columns added safely (`IF NOT EXISTS`): `players` (`batting_style`, `bowling_style`, `age`, `is_available`, `is_archived`, `archived_at`), `teams` (`is_archived`, `archived_at`), `users` (`suspended_reason`, `suspended_at`), `feedbacks` (`admin_note`, `is_starred`), `audit_logs` (`result`, `before_state`, `after_state`, `correlation_id`).
  - New tables: `admin_announcements`, `player_import_jobs`, `ai_bot_configs` (seeded with the exact 9 named bots).
- **How to Apply When Approved:** Run `npm run server:migrate` against staging first, verify `008_admin_platform.sql` in `schema_migrations`, back up production (`npm run server:backup`), then run against production.
- **Rollback Strategy:** All new tables can be dropped (`DROP TABLE IF EXISTS admin_announcements, player_import_jobs, ai_bot_configs;`) and additive columns remain safely unused/nullable if rolling back application code.
