# Backend Server Architecture (`server/`)

**Author:** Vangimalla Roopeswara Sai Reddy  
**Stack:** Node.js 20, Express, `ws` WebSocket server, PostgreSQL (`pg`), `zod`, `helmet`, `cors`, `express-rate-limit`, `jsonwebtoken`

---

## 1. Architecture Choice

Following inspection of the repository, the independent backend is standardized on the existing **`server/` Node.js + Express + `ws` + PostgreSQL** service rather than duplicating business logic in a second Python server. This lets the backend directly consume [`@ipl-auction/shared`](../shared/index.js) so bid increments, purse ledgers, overseas caps, IPL 2027 retentions, and AI bot heuristics share one codebase with Web, Android, and iOS.

---

## 2. Request Pipeline & Security Middleware (`server/src/app.js`)

- **`helmet()`** security headers & **`express.json({ limit: '1mb' })`**.
- **Strict CORS:** Production allows only origins listed in `CORS_ORIGINS`; localhost wildcards apply strictly when `!config.isProd`.
- **Rate Limiting:**
  - Global `/api/*`: `180` requests / 60s (`rateLimitMaxRequests`).
  - Auth `/api/auth/*`: `25` attempts / 60s (`authRateLimitMax`).
- **Role-Based Access Control (`server/src/middleware/auth.js`):**
  - Bearer JWT verification against PostgreSQL user roles (`user`, `moderator`, `admin`) and granular permissions (`auctions:moderate`, `feedback:manage`, `settings:manage`, `players:manage`).
  - `/metrics` requires authenticated `admin` or `moderator` role.
- **Interactive API Docs:** OpenAPI 3.0.3 JSON served at `GET /api/openapi.json` and Swagger/OpenAPI Explorer at `GET /api/docs` (`server/src/docs/openApiSpec.js`).

---

## 3. Route Modules (`server/src/routes/`)

- **`authRoutes.js`:** Register, email/password login (`scrypt` hash), guest sessions, rotating SHA-256 refresh tokens (`refresh_tokens`), `/me`, `POST /api/auth/change-password`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password` (using `password_reset_tokens`).
- **`catalogRoutes.js`:** Catalog metadata, all 10 teams, `GET /api/teams/:id` (franchise info + 2027 retentions + live PostgreSQL stats), searchable/paginated players (`GET /api/players`, `GET /api/players/:id`), admin CRUD (`POST/PATCH /api/players/:id`).
- **`userRoutes.js`:** User profile (`GET/PUT /api/users/profile`), history (`GET/DELETE /api/users/history`), notification inbox (`GET /api/notifications`, `PATCH /api/notifications/:id/read`), Expo push tokens (`POST/DELETE /api/notifications/tokens`), feedback (`POST /api/feedback`).
- **`auctionRoutes.js` & `services/auctionEngine.js`:** Room create, join, leave (`POST /api/auctions/:id/leave`), team claim, kick & ban, settings update, AI bot management, start lot, ACID transactional bid (`SELECT ... FOR UPDATE`), consensus pass, pause/resume, end early, solo sync, chat messages, tactical scout rating.
- **`adminRoutes.js`:** Overview metrics, auction moderation, feedback triage, user role assignments, app settings, and audit logs.

---

## 4. PostgreSQL Migrations (`server/migrations/`)

1. `001_initial_schema.sql` — Relational schema (`users`, `user_profiles`, `roles`, `permissions`, `role_permissions`, `user_roles`, `refresh_tokens`, `teams`, `players`, `player_statistics`, `auctions`, `auction_participants`, `bids`, `auction_results`, `team_purse_transactions`, `auction_messages`, `ai_analysis`, `feedbacks`, `notifications`, `push_tokens`, `application_settings`, `audit_logs`).
2. `002_seed_roles_settings.sql` — Default RBAC roles, permissions, and `allow_guest_login` / `max_room_participants` settings.
3. `003_password_reset_tokens.sql` — Single-use expiring `password_reset_tokens` table & index.
