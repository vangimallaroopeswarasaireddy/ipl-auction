# IPL Auction — Security Architecture & Hardening Guide

**Project Owner:** Vangimalla Roopeswara Sai Reddy  
**Institution:** Amrita Vishwa Vidyapeetham, Chennai — B.Tech CSE (Graduation Year: 2028)

---

## 1. Authentication & Credential Storage

Implemented in [`server/src/utils/crypto.js`](../server/src/utils/crypto.js), [`server/src/routes/authRoutes.js`](../server/src/routes/authRoutes.js), and [`server/src/middleware/auth.js`](../server/src/middleware/auth.js).

- **Salted `scrypt` Password Hashing:** Every registered user password is hashed using Node's native `crypto.scrypt` with a 16-byte random cryptographic salt (`salt:hash`) and verified with constant-time comparison (`crypto.timingSafeEqual`). Plaintext passwords are never stored or logged.
- **Short-Lived JWT Access Tokens:** Signed HMAC-SHA256 JWTs (`HS256`, default 15m TTL) authorize HTTP routes (`Authorization: Bearer <token>`) and WebSocket handshakes.
- **Rotating Refresh Tokens & Reuse Detection:** Refresh tokens are generated via `crypto.randomBytes(48)`, stored strictly as SHA-256 hashes inside `refresh_tokens`, and rotated on every refresh (`POST /api/auth/refresh`). Presenting an already-revoked refresh token invalidates all active sessions (`revoked_at = NOW()`) for that user account.
- **Separate Production Secrets:** `server/src/config.js` aborts startup in `NODE_ENV=production` if `JWT_ACCESS_SECRET` or `JWT_REFRESH_SECRET` are missing or retain development defaults.

---

## 2. Role-Based Access Control (RBAC)

Defined in [`server/migrations/002_seed_roles_settings.sql`](../server/migrations/002_seed_roles_settings.sql) and enforced via `auth.requireRole(...)` and `auth.requirePermission(...)`:

| Role | Granted Permissions | Capabilities |
| :--- | :--- | :--- |
| `user` | `auctions:create`, `auctions:bid`, `profile:self` | Join/create rooms, bid, select franchises, sync solo sessions |
| `moderator` | `user` + `auctions:moderate`, `feedback:manage` | Moderate/delete rooms, triage and manage user feedbacks |
| `admin` | All permissions (`catalog:manage`, `users:manage`, `settings:manage`, `audit:read`) | Full system & catalog administration, role assignment, audit log visibility |

- Administrative pages (`AdminPanel.jsx`) require an authenticated account carrying `admin`/`moderator` role or matching `VITE_ADMIN_EMAIL`. All sensitive admin mutations on the server still re-verify JWT claims and PostgreSQL `user_roles`/`role_permissions` regardless of client UI state.

---

## 3. Bidding Integrity & Anti-Cheat Protections

Implemented in [`server/src/services/auctionEngine.js`](../server/src/services/auctionEngine.js):

1. **ACID Transactions & Row Locking:** Every bid (`placeBid`), lot transition (`settleOrAdvanceLot`), team claim (`selectTeam`), and participant kick (`kickParticipant`) wraps database reads/updates inside `BEGIN ... COMMIT` with `SELECT * FROM auctions WHERE id = $1 FOR UPDATE`.
2. **Duplicate Bid Idempotency:** Each bid carries `clientRequestId` enforced by `UNIQUE (auction_id, client_request_id)` on the `bids` table so double-taps or network retries never place duplicate bids.
3. **Server-Authoritative Purse & Rules Verification:** Clients cannot supply their own remaining budget or skip limits; the backend recomputes next bid steps, remaining purse (`budget_remaining_cr >= targetAmount`), squad size (`max_squad`), and overseas player limits (`max_overseas`) before accepting any bid.
4. **Participant Kick & Ban Enforcement:** Kicked users are appended to `bannedUserIds`, disconnected from their slot (`freeing` their franchise), and rejected with `HTTP 403 BANNED` on future `join`, `selectTeam`, or chat attempts.

---

## 4. Network, Transport & Input Security

- **SQL Injection Prevention:** All queries across every route and service strictly use PostgreSQL parameterized bindings (`$1`, `$2`, ...) via `pg`. Dynamic identifiers are never interpolated from request inputs.
- **Strict Input Validation (`zod`):** All JSON payloads pass typed schemas in `server/src/middleware/validate.js` before reaching business logic.
- **HTTP Hardening & CORS:** `helmet` secures standard HTTP headers (`X-Content-Type-Options`, `X-Frame-Options`, HSTS under TLS proxy); `CORS_ORIGINS` restricts cross-origin browser requests to configured domains (`https://www.<your-domain>`, `https://admin.<your-domain>`).
- **Rate Limiting:** `express-rate-limit` throttles general endpoints (`180 req/min` default) and tightens `/api/auth/*` (`25 req/min`), while `socketServer.js` disconnects floods exceeding `60 WS frames / 10s`.
- **WebSocket Authentication:** `/ws` upgrades inspect the JWT `?token=` before completing the HTTP 101 handshake; unauthenticated upgrades are terminated immediately with `401 Unauthorized`.

---

## 5. GitHub & Secret Hygiene Checklist

Before pushing any commit to GitHub:
1. Confirm `.env`, `server/.env`, and `mobile/.env` remain ignored by [`.gitignore`](../.gitignore) and untracked in `git status`.
2. Never commit keystore files (`*.jks`, `*.keystore`, `*.p8`, `*.p12`), database dump `.gz` files, or API tokens.
3. Rotate secrets immediately via hosting environment settings if any key was pasted outside `.env`.
