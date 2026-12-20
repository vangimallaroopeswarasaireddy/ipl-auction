# Admin API Reference

All endpoints live under `/api/admin/*`, require `Authorization: Bearer <JWT>`, and return `Cache-Control: no-store`.

| Method | Path | Permission | Purpose |
| :--- | :--- | :--- | :--- |
| GET | `/api/admin/dashboard` | `dashboard.read` | 14 real KPIs + 4 operational feeds |
| GET | `/api/admin/analytics?days=30&from=&to=` | `analytics.read` | User, auction, player, team, AI analytics (preset or custom date range) |
| GET | `/api/admin/players` | `players.read` | Filtered, sorted, paginated player catalog |
| POST | `/api/admin/players` | `players.create` | Create player (duplicate check + stats) |
| PATCH | `/api/admin/players/:id` | `players.update` | Edit player metadata & statistics |
| POST | `/api/admin/players/bulk-status` | `players.update` (+ `players.archive` for archive/restore) | Bulk activate, deactivate, archive, or restore players |
| POST | `/api/admin/players/:id/archive` | `players.archive` | Soft-archive player |
| POST | `/api/admin/players/:id/restore` | `players.archive` | Restore archived player |
| DELETE | `/api/admin/players/:id` | `players.archive` | Hard-delete only when zero auction history (`409` else) |
| POST | `/api/admin/players/import` | `players.create` | CSV preview (`dryRun: true`) or commit with row errors |
| GET | `/api/admin/players/export` | `reports.export` | CSV/JSON player catalog export |
| GET | `/api/admin/players/import-jobs` | `players.read` | Bulk import job history |
| GET/POST/PATCH | `/api/admin/teams`, `/:id`, `/:id/details` | `teams.read` / `teams.manage` | Franchise CRUD + retained players & history inspection + `/archive` + `/restore` |
| GET/POST/PATCH | `/api/admin/users`, `/:id`, `/:id/role`, `/suspend`, `/reactivate` | `users.read` / `users.moderate` / `admins.manage` | User management & session revocation |
| GET/POST/DELETE | `/api/admin/auctions`, `/:id`, `/:id/moderate` | `auctions.read` / `auctions.moderate` | Auction inspection, moderation, delete |
| GET/POST | `/api/admin/rooms`, `/:id/close` | `rooms.read` / `rooms.moderate` | Live WS monitor & safe room closure |
| GET/PATCH | `/api/admin/ai-bots`, `/:botName` | `ai.read` / `ai.configure` | 9 named bots stats & config |
| GET/POST/PATCH | `/api/admin/announcements`, `/:id` | `notifications.manage` | Announcement drafting, draft->published notification fan-out & history |
| GET/PATCH/DELETE | `/api/admin/feedbacks`, `/:id` | `feedback:manage` | Feedback workflow + persisted `admin_note`/`is_starred` |
| GET | `/api/admin/reports/:type?format=json\|csv` | `reports.read` (+ `reports.export` for CSV) | 8 administrative reports |
| GET | `/api/admin/audit-logs`, `/audit-logs/search?q=&action=&from=&to=&format=json\|csv` | `audit.read` (+ `reports.export` for CSV) | Immutable audit logs with search, date filters, diff payloads & CSV export |
| GET | `/api/admin/system-health` | `system.read` | Read-only backend, DB, memory, WS health |
| GET/PUT | `/api/admin/permissions`, `/:roleId` | `admins.manage` | Role permission matrix |
| GET/PATCH | `/api/admin/settings` | `settings.manage` | Allowlisted application settings |
