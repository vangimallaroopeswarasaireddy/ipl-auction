# Security Audit & Verification Report (Section 16)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Vulnerabilities Discovered, Fixed & Re-Tested

| Severity | Finding | Fix Applied | Re-Test Evidence |
| :--- | :--- | :--- | :--- |
| **Critical** | Insufficient purse bid allowed (`getSquadConstraintError` omitted `nextBid` vs `budgetRemaining` check) | Added strict `budgetRemaining < nextBid` guard in `shared/engine/auctionRules.js` + passed `playerIndex: IPL_PLAYERS` in `server/src/services/auctionEngine.js` | `integrationSuite.test.js` (`overPurseBid` -> `400 CONSTRAINT_VIOLATION`) |
| **High** | Root Web `npm audit` reported 6 high vulnerabilities (`react-router-dom` XSS/CSRF/open redirect, `vite` Windows FS issues, `postcss`, `nanoid`, `source-map-js`) | Ran `npm audit fix` upgrading `react-router-dom@7.18.7`, `vite@6.4.6`, `postcss@8.5.34`, `nanoid@3.3.20` | Re-ran `npm audit --omit=dev` -> **`found 0 vulnerabilities`**, `npm run build` + `npm test` pass |
| **High** | `/api/auctions/solo/sync` lacked schema validation and `customRetainedIds` array had no max bound | Added `soloSyncSchema` & `.max(60)` array bound in `server/src/routes/auctionRoutes.js` | `integrationSuite.test.js` (`400 VALIDATION_ERROR`) |
| **High** | Concurrent duplicate `clientRequestId` checked before acquiring row lock | Moved `dupCheck` after `SELECT ... FOR UPDATE` inside `withRoomLock` in `server/src/services/auctionEngine.js` | `integrationSuite.test.js` (`dupRace` -> single bid row) |
| **Medium** | Production weak/shared JWT secrets check allowed short or matching access/refresh secrets; Nginx API block had `X-Content-Options` header typo | Enforced `>= 32` chars, distinct access/refresh secrets, and blocked `dev_only_` in `server/src/config.js`; fixed `X-Content-Type-Options` in `deploy/nginx.conf` | `integrationSuite.test.js` + `deploy/nginx.conf` |

---

## 2. Security Control Verification Matrix

- **Password Hashing:** Salted `scrypt` per-user hashes (`server/src/utils/crypto.js`).
- **Tokens:** 15m JWT access tokens + 30d SHA-256 hashed rotating refresh tokens with reuse-detection family revocation (`refresh_tokens`); mobile tokens encrypted via `expo-secure-store`.
- **RBAC & Admin Access:** `authenticate`, `requireRole`, `requirePermission` enforced on `/api/admin/*` and `/metrics` (`backend.test.js` verifies 401/403).
- **WebSocket Auth & Bans:** Unauthenticated `/ws` upgrades return HTTP `401`; banned users blocked with `4003` / `BANNED`.
- **SQL Injection & CORS:** Parameterized `$1, $2...` PostgreSQL bindings tested against `' OR 1=1;--`; production CORS denies unlisted origins.
- **Rate Limits & Input Validation:** Express global `180/min`, auth `25/min` (tested `429`), WS `60 frames / 10s`, Zod validation middleware, `helmet()` security headers, and redacted logs (`logger.js`).
- **CSRF & Uploads:** Stateless Bearer Authorization tokens (no ambient cookie sessions, eliminating cookie-based CSRF); no file upload endpoints exist (squad posters export client-side PNG).
- **Remaining Advisories (Monitored):**
  - `server/` has `1` high transitive advisory on `zod <4.6.6` (breaking major upgrade); mitigated via strict `.max()` array/string bounds on all schemas.
  - `mobile/` reports `41` build-time CLI advisories (`@expo/cli`, `tar`, `@xmldom/xmldom`, `xcode`, `uuid`) tied to Expo SDK 52 (requires breaking upgrade to Expo SDK 57). None of these CLI tools ship inside compiled Android/iOS JS bundles.
