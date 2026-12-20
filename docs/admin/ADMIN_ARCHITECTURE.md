# IPL Auction — Admin Platform Architecture

**Project:** IPL Auction (`v2.0.0`)  
**Owner:** Vangimalla Roopeswara Sai Reddy

## 1. Layered Architecture
- **Database (`server/migrations/008_admin_platform.sql`):** Extends existing `roles`, `permissions`, `role_permissions`, `players`, `teams`, `users`, `feedbacks`, and `audit_logs` tables (zero duplicate entity tables). Adds `admin_announcements`, `player_import_jobs`, and `ai_bot_configs` (seeded with the exact 9 named bots).
- **Middleware (`server/src/middleware/auth.js`):** Enforces JWT auth, role gates (`super_admin`, `admin`, `moderator`, `analyst`, `support`), granular least-privilege permissions (`requirePermission`), 5s TTL auth cache with targeted/global invalidation, and immutable structured `recordAuditLog` (`result`, `before_state`, `after_state`, `correlation_id`).
- **Backend Routes:**
  - `server/src/routes/adminRoutes.js` — preserves all 11 legacy routes, now with `feedbacks` `admin_note`/`is_starred` persistence, WS close on auction delete, self-demotion & Super Admin protection, and allowlisted settings.
  - `server/src/routes/adminPlatformRoutes.js` — adds `/dashboard`, `/analytics`, `/players` (CRUD + archive/restore + safe delete + CSV import/export), `/teams`, `/users` (detail/suspend/reactivate), `/auctions` (detail/moderate), `/rooms` (monitor/close), `/ai-bots`, `/announcements`, `/reports/:type`, `/audit-logs/search`, `/system-health`, and `/permissions`.
- **Web Console (`src/pages/AdminPanel.jsx` + `src/components/admin/*` + `src/lib/adminApi.js`):** Separate sidebar workspace supporting Midnight Stadium (dark) and Daylight (light) themes, role-filtered navigation, real PostgreSQL data, CSV import preview, and print/PDF export.
- **Mobile Admin (`mobile/src/screens/AdminScreen.tsx`):** Role-gated React Native screen linked from `ProfileSettingsScreen` covering Overview KPIs, Players search/archive/restore, Teams, Auctions monitor, 9 AI Bots, and Audit Logs.

## 2. Routes (`src/App.jsx`)
- `/admin`, `/admin/login`, `/admin/:tab` (`dashboard`, `analytics`, `players`, `teams`, `users`, `auctions`, `rooms`, `ai-bots`, `notifications`, `feedbacks`, `reports`, `audit-logs`, `system-health`, `permissions`, `settings`), `/admin/players/add`, `/admin/players/:playerId`, `/admin/auctions/:auctionId`.
- `admin.<domain>` subdomain mounts `AdminPanel` directly at `/`.
