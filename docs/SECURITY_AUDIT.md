# IPL Auction — Security Audit Report (`SECURITY_AUDIT.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy  
**Audit Scope:** Legacy Firebase/Cloudflare security configurations, current Node.js/PostgreSQL server (`server/`), and Web/Mobile client surfaces

---

## 1. Executive Risk Summary

| Severity | Finding | Location | Status |
| :--- | :--- | :--- | :--- |
| **CRITICAL** | Publicly readable & publicly writable Realtime Database rules (`.read: true`, `.write: true`) | [`database.node.rules.json`](../database.node.rules.json#L2-L3) | **Legacy file still present** — NEVER deploy |
| **HIGH** | Any signed-in/guest user can overwrite live auction bids, teams, and statuses in Firebase RTDB & Firestore | [`database.rules.json`](../database.rules.json#L58-L90), [`firestore.rules`](../firestore.rules#L21-L28) | Mitigated on active runtime (clients moved to `server/`), **must decommission rules** |
| **HIGH** | Spoofable client-header authorization on mutating D1 endpoints (`POST /api/auctions`, `DELETE /api/auctions/:id`, `POST /api/teams/batch`) | [`cloudflare/worker.js`](../cloudflare/worker.js#L285-L295) | Mitigated on active runtime (`server/` requires Bearer JWT + DB ownership/RBAC); retire Worker from prod |
| **MEDIUM** | Unauthenticated `GET /metrics` exposes user/auction/bid counts and RSS memory telemetry publicly | [`server/src/app.js`](../server/src/app.js#L86-L100) | **Open in `server/` — fix in Section 12** |
| **MEDIUM** | Original developer email hardcoded in baseline `HEAD:firestore.rules` & placeholder `contact@iplauction.app` in current `firestore.rules` | [`firestore.rules`](../firestore.rules#L9) | Retire `firestore.rules` / use PostgreSQL RBAC + `ADMIN_EMAIL` env |
| **MEDIUM** | CORS wildcard localhost fallback (`origin.startsWith('http://localhost:')`) allowed alongside `CORS_ORIGINS` even in production config | [`server/src/app.js`](../server/src/app.js#L27-L28) | **Tighten in Section 12** (`isProd` should strictly match explicit `config.corsOrigins`) |
| **LOW** | Password reset / email verification flows not yet exposed; JWT secrets remain in memory/env without key-ID (`kid`) rotation header | [`server/src/routes/authRoutes.js`](../server/src/routes/authRoutes.js) | Planned in roadmap Phase 2 |

---

## 2. Detailed Audit of Legacy Firebase & Cloudflare Security Rules

### 2.1 `database.node.rules.json` (Critical Public Write Vulnerability)
Lines 2–3 declare:
```json
".read": true,
".write": true
```
Deploying this file to any secondary RTDB node allows the entire unauthenticated internet to read, modify, or wipe every auction room, message log, and team purse in real time. It must **never** be deployed.

### 2.2 `database.rules.json` & `firestore.rules` (Broken Authorization Boundary)
- Even in the hardened `database.rules.json`, paths `/auctions/$roomId/live` (`.write: "auth != null"`), `/auctions/$roomId/teams` (`.write: "auth != null"`), and `/auctions/$roomId/room/status` (`.write: "auth != null"`) grant write access to **any authenticated Firebase user**, including anonymous guests (`signInAnonymously`). Because Firebase rules cannot run full auction bid-step validation across squads and budgets, any malicious client with the 6-character room code could mutate purse balances or overwrite high bids.
- Similarly, `firestore.rules` lines 21–28 grant `allow read, write: if request.auth != null;` on both `/auctions/{auctionId}` and `/teams/{teamId}` without checking document creator (`hostId`) or participant membership.

### 2.3 `cloudflare/worker.js` (Client-Header Spoofing & Open D1 Mutations)
At lines 285–290 of `cloudflare/worker.js`:
```js
const isAllowed =
  isAllowedOrigin(origin, env) ||
  ALLOWED_CLIENTS.has(clientHeader) ||
  Boolean(verifiedUser);
```
Because non-browser HTTP clients (`curl`, scripts) do not send an `Origin` header and can trivially supply `-H "X-IPL-Auction-Client: ipl-auction-web"`, routes such as `POST /api/auctions`, `PATCH /api/auctions/:id`, `DELETE /api/auctions/:id`, and `DELETE /api/teams/:id` execute without verifying a cryptographic JWT or checking user ownership.

---

## 3. Security Evaluation of the New Backend (`server/`)

The new PostgreSQL + Express backend corrects the core architectural trust boundary:

| Control | Current Implementation (`server/`) | Verified Result |
| :--- | :--- | :--- |
| **Password Hashing** | `crypto.scrypt` + 16-byte random salt + `timingSafeEqual` (`server/src/utils/crypto.js`) | Verified in `server/tests/backend.test.js` |
| **Tokens & Reuse Protection** | 15m HMAC-SHA256 JWT access tokens + 30d SHA-256 hashed rotating refresh tokens; reusing a revoked refresh token revokes all tokens for that user | Verified in `server/tests/backend.test.js` |
| **Production Secret Guard** | `loadServerConfig()` throws fatal startup error if `NODE_ENV=production` uses empty or default `change_me` secrets | Inspected in `server/src/config.js#L20-L22` |
| **RBAC Separation** | `roles` (`user`, `moderator`, `admin`), `permissions`, `user_roles`, enforced via `auth.requireRole()` / `auth.requirePermission()` (`server/src/middleware/auth.js`) | Verified (`403` for regular user, `200` for admin) |
| **SQL Injection Prevention** | All queries use `$1..$N` parameterized bindings with `pg` (tested against `' OR '1'='1` SQLi payloads in `catalogRoutes`) | Verified in `server/tests/backend.test.js` |
| **Authoritative Bidding** | `SELECT ... FOR UPDATE` locks auction row, enforces increments, purse (`budget_remaining_cr >= amount`), overseas/squad limits, and `UNIQUE(auction_id, client_request_id)` | Verified across REST & WS |
| **Rate Limiting & Headers** | `helmet()`, `express-rate-limit` (`180/min` API, `25/min` Auth), `1mb` JSON limit, `60 frames/10s` WS cap | Inspected in `app.js` & `socketServer.js` |

### Hardening Tasks Required Before Production Cutover (Section 12)
1. **Protect `/metrics` (`server/src/app.js`):** Gate `/metrics` behind `auth.authenticate` + `auth.requireRole('admin', 'moderator')` (or an internal `METRICS_TOKEN`).
2. **Restrict `localhost` CORS in Production:** Only allow `http://localhost:*` / `http://127.0.0.1:*` when `!config.isProd`.
3. **WebSocket Room Authorization Check:** In `server/src/ws/socketServer.js`, check `settings.bannedUserIds` before sending `room:snapshot` or accepting frames over WS for banned users.
4. **Mobile Token Storage Upgrade:** Currently `mobile/src/services/backendClient.ts` stores JWT access/refresh tokens in `AsyncStorage` (plaintext sandbox storage). Migrate refresh token storage to `expo-secure-store` (iOS Keychain / Android Keystore) for store releases.
5. **Decommission Firebase & Worker Deployments:** Remove active reliance on `database.rules.json`, `database.node.rules.json`, `firestore.rules`, and `cloudflare/` once final cleanup is complete.
