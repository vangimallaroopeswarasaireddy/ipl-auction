# IPL Auction — Admin Features Overview

| Module | Route | Backend Endpoint(s) | Key Capabilities |
| :--- | :--- | :--- | :--- |
| Overview Dashboard | `/admin/dashboard` | `GET /api/admin/dashboard` | 14 real KPIs + active rooms, recent users, latest players, audit feed |
| Analytics | `/admin/analytics` | `GET /api/admin/analytics` | Date windows (`1D/7D/30D/90D/1Y`), trends, roles, countries, virtual spending, AI vs human |
| Player Management | `/admin/players` | `/api/admin/players*` | PostgreSQL CRUD, duplicate guard, archive/restore, history-protected delete, CSV preview/import/export |
| Team Management | `/admin/teams` | `/api/admin/teams*` | Franchise CRUD, color pickers, logo path/URL validation, archive/restore, spending stats |
| User Management | `/admin/users` | `/api/admin/users*` | Search, detail + auction history drawer, suspend/reactivate (revokes refresh tokens), role change |
| Auction Management | `/admin/auctions` | `/api/admin/auctions*` | Filter by status, inspect participants/bids/results, pause/close/cancel moderation, safe delete |
| Room Management | `/admin/rooms` | `/api/admin/rooms*` | Live WS connection counts, participant/bot split, safe closure for waiting/paused rooms |
| AI Bot Management | `/admin/ai-bots` | `/api/admin/ai-bots*` | Exact 9 named bots, live DB bids/won/spent stats, enable/disable, difficulty, cap % |
| Notifications | `/admin/notifications` | `/api/admin/announcements*` | Draft/publish/disable announcements fanning out to in-app `notifications` |
| Feedback | `/admin/feedbacks` | `/api/admin/feedbacks*` | Search/filter, real PostgreSQL `admin_note` & `is_starred` persistence, delete error surface |
| Reports & Exports | `/admin/reports` | `/api/admin/reports/:type` | 8 real reports, preview table, CSV export (formula-safe), printable PDF |
| Audit Logs | `/admin/audit-logs` | `/api/admin/audit-logs/search` | Filtered, paginated immutable records with result badge |
| System Health | `/admin/system-health` | `/api/admin/system-health` | Read-only backend, DB latency, migrations, memory, uptime, WS stats (zero secrets) |
| Permissions | `/admin/permissions` | `/api/admin/permissions*` | Role × permission checkbox matrix with Super Admin lock |
| Settings | `/admin/settings` | `/api/admin/settings` | Allowlisted JSON configuration editor with audit logging |
