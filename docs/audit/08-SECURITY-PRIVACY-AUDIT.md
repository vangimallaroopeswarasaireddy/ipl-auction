# 08 — Security, Privacy & Trust Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (strong core auth/RBAC/input controls verified; stray token file on disk, `auctions.host_user_id` cascade, `npm audit`, and legal review remain open)

---

## 1. Security Controls Verified

| Control | Evidence | Status |
| :--- | :--- | :--- |
| Password hashing (`scrypt`, random 16-byte salt, `timingSafeEqual`) | `server/src/utils/crypto.js` | **PASS** |
| Production JWT secret enforcement (`>= 32` chars, unique, non-placeholder) | `server/src/config.js:21-34`, `integrationSuite.test.js` | **PASS** |
| Rotating refresh tokens & reuse detection | `server/src/routes/authRoutes.js:565-597` | **PASS** |
| Unauthenticated access blocked (`401` on `16/16` protected endpoints) | `load_bench.mjs` | **PASS** |
| RBAC enforced (`403` on `5/5` privileged endpoints for regular users) | `load_bench.mjs` | **PASS** |
| Rate limiting (`globalLimiter` 180/m, `authLimiter` 25/m) | `server/src/app.js:82-105`, `integrationSuite.test.js` (`429 AUTH_RATE_LIMITED`) | **PASS** |
| Strict CORS returning `403 CORS_BLOCKED` (fixed from `500`) | `server/src/app.js:30-49`, `integrationSuite.test.js` | **PASS** |
| Production `/health` DB error redaction | `server/src/app.js:141-148` | **PASS** |
| PostgreSQL SSL cert verification defaults to `true` in production | `server/src/config.js:51` | **PASS** |
| SQL injection defense (parameterized queries `$1..$N`) | Inspected all `server/src/routes/*.js` + `auctionEngine.js` | **PASS** |
| Log secret redaction (`password`, `token`, `jwt`, `authorization`) | `server/src/utils/logger.js:1-23` | **PASS** |
| Web security headers (`public/_headers`, `helmet()`, Caddy/Nginx HSTS) | Added `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` to `public/_headers` | **PASS** *(live headers `BLOCKED` offline)* |
| No tracked `.env` or private keys in Git | `git ls-files "*.env*" "*.pem" "*.key"` returned only `.env.example` files | **PASS** |
| XSS sinks scan | Only `GameGuide.jsx:257` (static `JSON.stringify(faqSchema)`) and `openApiSpec.js:131` (static trusted OpenAPI spec) | **PASS** *(low-risk notes)* |
| Dependency vulnerability scan (`npm audit`) | Offline sandbox cannot reach npm registry | **BLOCKED** |

---

## 2. Privacy & Trust Audit Summary
- **Existing policies improved (no duplicates):** `/privacy`, `/terms`, `/cookie-policy`, `/credits`, and draft docs updated with working-draft notices (not final legal advice).
- **Mobile policy access added:** `ProfileSettingsScreen.tsx` & `AuthScreen.tsx` link directly to live Privacy, Terms, Cookie, Credits, and Support pages.
- **Cookie consent gating:** Single `CookieConsent.jsx` banner gates Cloudflare Web Analytics & AdSense behind `cookie_consent_status === 'accepted'`, with footer reopen trigger.
- **Third-party SDKs documented:** Google Sign-In, Google Fonts, Wikimedia Commons, GitHub API, optional Giphy (`VITE_GIPHY_API_KEY`), consent-gated Cloudflare Analytics & AdSense, Expo Push. Removed unnecessary external PNG texture from `NotFound.jsx`.
- **Account deletion:** Fixed Google-only deletion (`hasPassword: false` + `DELETE` confirmation on Web & Mobile) and anonymization of `auction_participants`, `bids`, and `auction_messages` (`userRoutes.js`, verified in `integrationSuite.test.js` and `backend.test.js`).
- **Age safeguards:** Concise 13+ & policy notice on Web/Mobile sign-in (no unnecessary birthdate collection).
- **Excluded bloat:** No refund policy, payment UI, promotional email subscription, or unsubscribe link added (no payments or outbound emails exist).

---

## 3. Open Security & Privacy Findings
1. **P1 — Stray untracked `guest-response.json` on disk (649 bytes):** Contains keys `['accessToken','refreshToken','expiresAt','user']`. Added to `.gitignore`; delete manually or approve deletion.
2. **P1 — `auctions.host_user_id ON DELETE CASCADE`:** Deleting a host deletes their hosted auction rooms for other participants. Requires approved schema migration (`ON DELETE SET NULL`).
3. **P2 — `npm audit` `BLOCKED` offline** and `package-lock.json` still lists `firebase` (`line 3043`).
4. **P2 — Legal review required:** Policies are drafts and must be reviewed by qualified counsel before binding public launch.
5. **P3 — Reverse-proxy headers parity:** `deploy/nginx.conf` lacks `Referrer-Policy` & `Permissions-Policy`; `deploy/Caddyfile` lacks `Permissions-Policy`.
