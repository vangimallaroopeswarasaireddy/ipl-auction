# 04 — Backend & API Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (all auth/RBAC checks verified on isolated `pg-mem` server; some admin/catalog write paths remain lightly tested)

---

## 1. Complete REST Endpoint Inventory (Verified from `server/src/`)

### System & Docs (`server/src/app.js`)
| Method & Path | Auth | Verified Status |
| :--- | :--- | :--- |
| `GET /health` | Public | **PASS** — live `:4000/health` returned `200 ok`; prod DB error message redacted (`Database unavailable`). |
| `GET /metrics` | `admin`/`moderator` | **PASS** — `401` unauth, `403` normal user (verified in `load_bench.mjs`). |
| `GET /api/openapi.json` | Public | **PASS** (code inspected; updated with Google auth, `DELETE /api/users/me`, player writes, kick/settings/bots/messages). |
| `GET /api/docs` | Public | **PASS** (custom CSP allows inline script for static spec renderer). |

### Authentication (`server/src/routes/authRoutes.js`)
- `POST /api/auth/google` — Public; **PASS** (`backend.test.js`: registration, returning login, `hasPassword: false`, invalid token `401`, existing-account protection `409`).
- `POST /api/auth/register` — Public; **PASS** (`backend.test.js`, `integrationSuite.test.js`, `load_bench.mjs`).
- `POST /api/auth/login` — Public; **PASS** (`integrationSuite.test.js` including `429 AUTH_RATE_LIMITED`).
- `POST /api/auth/guest` — Public; **PASS** (`backend.test.js`, `integrationSuite.test.js`).
- `POST /api/auth/refresh` — Public (refresh token); **PASS** (tested in `backend.test.js` rotation & reuse detection).
- `POST /api/auth/logout` — `optionalAuth`; **NOT TESTED** explicitly in coverage (`authRoutes.js` lines 611–629 uncovered).
- `GET /api/auth/me` — Auth; **PASS** (`401` unauth; exposes `hasPassword` without leaking `password_hash`).
- `POST /api/auth/change-password` — Auth; **PASS** (blocks guest accounts; tested in `integrationSuite.test.js`).
- `POST /api/auth/forgot-password` & `POST /api/auth/reset-password` — Public; **PARTIAL** (unit coverage via `backend.test.js`; no email delivery exists by design).

### Catalog, Teams & Players (`server/src/routes/catalogRoutes.js`)
- `GET /api/catalog` — Public; **PASS** (`4,343 bytes`, `5.94 ms` local `pg-mem`).
- `GET /api/teams` — Public; **PASS** (`3,061 bytes`, `12.28 ms`).
- `GET /api/teams/:id` — Public; **PASS** (code inspected; DB-backed franchise stats).
- `GET /api/players` — Public (paginated, max `limit=200`, parameterized filters); **PASS** (`103,875 bytes` for 200 rows, `49.93 ms`).
- `GET /api/players/:id` — Public; **NOT TESTED** directly in automated suite (`catalogRoutes.js` lines 139–149 uncovered).
- `POST /api/players` — `players:manage`; **PASS** for auth matrix (`401` unauth, `403` user); happy-path creation **NOT TESTED** (`158–197` uncovered).
- `PATCH /api/players/:id` — `players:manage`; **PASS** for auth matrix (`401` unauth, `403` user); happy-path update **NOT TESTED** (`207–246` uncovered).

### Users, Notifications & Feedback (`server/src/routes/userRoutes.js`)
- `GET /api/users/profile` — Auth; **PASS** (`401` unauth; `has_password` verified in `backend.test.js`).
- `PUT /api/users/profile` — Auth; **PARTIAL** (`401` unauth verified; write path uncovered `59–98`).
- `GET /api/users/history` & `DELETE /api/users/history/:id` — Auth; **PARTIAL** (`401` unauth verified; `106–147` uncovered).
- `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `POST/DELETE /api/notifications/tokens` — Auth; **PARTIAL** (`401` unauth verified; `169–209` uncovered).
- `POST /api/feedback` — `optionalAuth`; **PASS** (`integrationSuite.test.js`).
- `DELETE /api/users/me` — Auth; **PASS** for registered password, Google `confirm: 'DELETE'`, guest `confirm: 'DELETE'`, and anonymization of `feedbacks`, `auction_participants`, `bids`, `auction_messages` (`integrationSuite.test.js`, `backend.test.js`).

### Auctions & Live Bidding (`server/src/routes/auctionRoutes.js`)
- `GET /api/auctions/stats`, `GET /api/auctions/activity/stream` (SSE), `GET /api/auctions/public`, `GET /api/auctions/:id` — **PASS** (`integrationSuite.test.js`, `liveBiddingSync.test.js`).
- `POST /api/auctions`, `POST /api/auctions/solo/sync`, `POST /api/auctions/:id/{join,leave,kick,bots,start,bid,pass,settle,pause,claim-host,end,messages,ai-rating}`, `PATCH /api/auctions/:id/{team,settings}`, `DELETE /api/auctions/:id/bots/:participantId`, `GET /api/auctions/:id/ai-rating` — **PASS** (`91.56%` line coverage across `auctionRoutes.js`; `solo/sync`, `leave`, `bots` create/delete lines show uncovered gaps).

### Admin (`server/src/routes/adminRoutes.js`)
- All `/api/admin/*` routes enforce `auth.authenticate` + `auth.requireRole('admin', 'moderator')` (and `admin` role for `/admin/users`, `/admin/settings`).
- Verified `401` unauth on all 6 admin GET endpoints and `403` non-admin on `/admin/overview`, `/admin/users` (`load_bench.mjs`).
- `GET /api/admin/overview` — **PASS** (`integrationSuite.test.js`).
- Remaining write/list endpoints (`auctions`, `feedbacks`, `users/:id/role`, `settings`, `audit-logs`) — **PARTIAL** (`adminRoutes.js` line coverage `61.72%`, `16.67%` funcs; fixed `PATCH /admin/users/:id/role` to verify user existence inside `withTransaction`).

---

## 2. Verified Auth & RBAC Matrix (`load_bench.mjs`)
- **Unauthenticated requests:** `16/16` protected endpoints returned `HTTP 401`.
- **Non-admin user requests:** `5/5` privileged endpoints (`/metrics`, `/api/admin/overview`, `/api/admin/users`, `POST /api/players`, `PATCH /api/players/p_1`) returned `HTTP 403`.
- **CORS enforcement:** Blocked untrusted origin returns `HTTP 403` (`code: 'CORS_BLOCKED'`) with no `Access-Control-Allow-Origin` header (`integrationSuite.test.js`).

---

## 3. Gaps & Recommendations
- Add API integration tests for `POST /api/auth/logout`, `POST/PATCH /api/players`, `PATCH /api/admin/users/:id/role` (`404` & `200`), `PUT /api/users/profile`, and notification CRUD.
- Add offset pagination & search query params to `/api/admin/users`, `/api/admin/auctions`, and `/api/admin/audit-logs` (currently fixed `LIMIT 100`/`150`).
- Consider an explicit max concurrent connection limit on `GET /api/auctions/activity/stream` (SSE).
