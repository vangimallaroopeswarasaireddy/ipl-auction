# IPL Auction — Initial Admin System Audit (`docs/admin/ADMIN_INITIAL_AUDIT.md`)

**Project:** IPL Auction (`v2.0.0`)  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Audit Date:** 2026-12-20  
**Scope:** Full inspection of existing admin UI (`src/pages/AdminPanel.jsx`, `src/components/admin/*`), backend routes (`server/src/routes/adminRoutes.js`, `catalogRoutes.js`, `app.js`, `middleware/auth.js`), database migrations (`001`–`007`), AI bots (`shared/data/teams.js`, `auctionEngine.js`), WebSocket hub, and mobile client (`mobile/`).

---

## 1. Existing Admin Implementation Found

| Layer | File(s) | What Exists Today |
| :--- | :--- | :--- |
| RBAC Middleware | `server/src/middleware/auth.js` | `authenticate`, `optionalAuth`, `requireRole`, `requirePermission`, 5s in-memory TTL auth cache, `recordAuditLog` |
| Seeded Roles & Perms | `server/migrations/002_seed_roles_settings.sql` | 3 roles (`user`, `moderator`, `admin`), 8 permissions (`auctions:play`, `players:manage`, `teams:manage`, `auctions:moderate`, `users:manage`, `settings:manage`, `audit:read`, `feedback:manage`) |
| Admin REST API | `server/src/routes/adminRoutes.js` (209L) | 11 endpoints: `overview`, `auctions` (list/delete), `feedbacks` (list/patch status/delete), `users` (list/patch role), `settings` (get/patch), `audit-logs` (list 150) |
| Catalog Admin API | `server/src/routes/catalogRoutes.js` (251L) | `POST /api/players`, `PATCH /api/players/:id` (guarded by `players:manage`); public `GET /teams`, `/players`, `/catalog` |
| Health / Metrics | `server/src/app.js:132-184` | Public `/health`; role-gated `/metrics` (`admin`/`moderator`) |
| Web Admin UI | `src/pages/AdminPanel.jsx` (954L) + `src/components/admin/*` (7 files) | 4 tabs (`overview`, `feedbacks`, `auctions`, `players`); email/password lock screen; `OverviewTab` (feedback ratings only); `PlayersTab` (read-only static `IPL_PLAYERS`); `AuctionsTab` (list/delete); `FeedbacksTab` (filter/note/star/delete) |
| Mobile App | `mobile/src/` | **Zero** admin screens or role-gated admin navigation |

---

## 2. Critical Gaps & Defects Identified

1. **Missing Roles & Granular Permissions:** Only `user`/`moderator`/`admin` exist; missing `super_admin`, `analyst`, `support`, and fine-grained least-privilege permissions (`dashboard.read`, `analytics.read`, `players.create/update/archive`, `teams.manage`, `users.moderate`, `rooms.read/moderate`, `ai.read/configure`, `reports.read/export`, `notifications.manage`, `system.read`, `admins.manage`).
2. **Disconnected Player Management:** `PlayersTab.jsx` renders static `src/data/players.js` instead of PostgreSQL `/api/players`; no Add, Edit, Archive/Restore, Safe Delete (checking `bids`/`auction_results`), Bulk CSV Import/Export, duplicate detection, or image validation/preview.
3. **Missing Team Management:** No admin CRUD, logo validation, archive/restore, or squad/spending history view for `teams`.
4. **Missing User Management UI & Moderation:** No UI for users list/search/profile/history; no suspend/reactivate endpoint storing reason/timestamp; no self-demotion/Super Admin protection on role changes.
5. **Incomplete Auction & Room Moderation:** No auction detail drawer (participants, bids, purses, results), no dedicated Room Management view showing live WS connection counts, no safe close/moderate endpoint preserving completed history.
6. **Missing AI Bot Management:** No admin view/config for the 9 named bots (`Sai`, `Santhosh`, `Vishnu`, `Manish`, `Shankar`, `Karthik`, `Jashwanth`, `Rohan`, `Phani`), difficulty/enabled flags, or Zigzag strategy stats.
7. **Missing Analytics, Reports & Exports:** `OverviewTab` only visualizes feedback star counts; no real DB time-series analytics (users/auctions/players/teams/AI), date-range filters, virtual spending charts, or CSV/JSON/printable PDF exports.
8. **Missing Announcements, System Health, Audit Filters & Settings UI:** No admin announcements publisher/history, no System Health dashboard (backend/DB/WS/memory/uptime/recent audit errors), no filtered/paginated/exportable Audit Logs, no Settings UI, and `feedbacks` lacks `admin_note`/`is_starred` DB columns (causing UI edits to vanish on reload).
9. **Monolithic Frontend & Legacy Coupling:** `AdminPanel.jsx` (954L) mixes login, cache, filtering, and 4 tabs; still imports deprecated `useQuota()` (`handleFirebaseError`); lacks dedicated sidebar layout and sub-routes.
10. **Security Risks:**
    - `adminRoutes.js:131`: admins can self-demote or strip `super_admin`; role changes don't revoke active refresh tokens or close WS.
    - `adminRoutes.js:168`: `PATCH /admin/settings` accepts arbitrary `key` and `value: z.any()`.
    - `catalogRoutes.js:23`: `z.string().url()` permits non-`http(s)` image URLs (e.g., `javascript:`).
    - `adminRoutes.js:68`: `DELETE /admin/auctions/:id` does not close active WS sockets.
    - `audit_logs` lacks `result`, `before_state`, `after_state`, `correlation_id`.
    - `src/pages/AdminPanel.jsx:178`: `VITE_ADMIN_EMAIL` check should be supplemented by backend `user.roles` check.

---

## 3. Database & API Plan (Additive, Backwards-Compatible)

- **New Migration `server/migrations/008_admin_platform.sql`** (tested strictly on isolated `pg-mem`; NOT applied to live Neon DB without explicit user approval):
  - Reuse `roles`, `permissions`, `role_permissions`, `user_roles`, `players`, `player_statistics`, `teams`, `users`, `auctions`, `auction_participants`, `bids`, `auction_results`, `feedbacks`, `notifications`, `application_settings`, `audit_logs`.
  - Add `super_admin`, `analyst`, `support` roles + 23 least-privilege permissions.
  - Add columns: `players` (`batting_style`, `bowling_style`, `age`, `is_available`, `is_archived`, `archived_at`), `teams` (`is_archived`, `archived_at`), `users` (`suspended_reason`, `suspended_at`), `feedbacks` (`admin_note`, `is_starred`), `audit_logs` (`result`, `before_state`, `after_state`, `correlation_id`).
  - Add tables: `admin_announcements`, `player_import_jobs`, `ai_bot_configs` (seeded with the exact 9 bots).
- **New Backend Module `server/src/routes/adminPlatformRoutes.js`** (mounted cleanly alongside existing `adminRoutes.js` so zero existing routes break):
  - `/api/admin/dashboard`, `/api/admin/analytics`, `/api/admin/players` (GET/POST/PATCH/archive/restore/DELETE-safe/import/export), `/api/admin/teams` (GET/POST/PATCH/archive/restore), `/api/admin/users` (GET/detail/suspend/reactivate/role), `/api/admin/auctions` (GET/detail/moderate), `/api/admin/rooms` (GET/close), `/api/admin/ai-bots` (GET/PATCH), `/api/admin/announcements` (GET/POST/PATCH), `/api/admin/reports/:type` (JSON/CSV), `/api/admin/audit-logs` (filtered/paginated/export), `/api/admin/system-health`, `/api/admin/settings` (allowlisted keys), `/api/admin/permissions` (matrix GET/PUT with Super Admin escalation protection).
- **New Modular Web Admin Workspace (`src/pages/admin/*` + `src/components/admin/*`)**:
  - Dedicated responsive sidebar layout supporting Dark ("Midnight Stadium") & Light ("Daylight") themes, role-based navigation, pure-SVG real-data charts, CSV import preview + row-level validation, and printable report export (`window.print()`).
- **Mobile Admin Experience (`mobile/src/screens/AdminScreen.tsx`)**:
  - Role-gated Admin Overview accessible from `ProfileSettingsScreen` for `super_admin`/`admin`/`moderator`/`analyst`/`support`: KPI summary, player search/add/archive, team overview, auction monitor, AI bot status, and audit feed using the same secure backend APIs.

---

## 4. Cost & Safety Constraints

- **Zero paid dependencies or services** — uses only installed libraries (`react`, `lucide-react`, `framer-motion`, `zod`, `express`, `pg`, `expo`, `react-native`).
- **Zero production deployment or live Neon DB writes** — all schema migrations and destructive test checks execute in isolated `pg-mem` harnesses.
- **No hardcoded default passwords** — admin provisioning uses `server/src/db/seed.js` with env `ADMIN_PASSWORD`.
