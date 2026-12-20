# IPL Auction — Master Project Audit

**Project:** IPL Auction (`v2.0.0`)  
**Repository:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction`  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Audit Date:** 2026-12-20  
**Environment:** Windows (PowerShell 5.1), Node `v20.19.5`, npm `10.9.4`, JDK `17.0.15.6`, Android SDK (`Pixel_35`, `android-35`, `build-tools 35.0.0/36.1.0`; `adb` attached devices: none; `docker` & `psql` missing).

> No `.env` values, credentials, private keys, or secrets were read, printed, or logged during this audit.

## 1. Architecture Verified from Source
- **Web (`src/`):** React 19 + Vite 6.4.6 + Tailwind CSS v4 + React Router v7 (`17` `<Route>` entries, lazy code-split except `LandingPage`).
- **Mobile (`mobile/`):** Expo SDK `~52.0.37` + React Native `0.76.7` + React `18.3.1` + TypeScript `~5.3.3` + React Navigation v7 + `expo-secure-store` + `expo-notifications` + `NetInfo` + `newArchEnabled: true` + `supportsTablet: true` (`app.iplauction.mobile`).
- **Shared Engine (`shared/`):** Canonical teams (`TEAMS`, `TEAM_THEME`), `AI_BOT_ROSTER` (9 named bots), `IPL_PLAYERS` (`~460` players, `230.9 KB`), `retentions.js` (`55.7 KB`), `localAuctionReducer`, `botEngine`, `auctionDisplay` (`shouldAcceptAuctionSnapshot`).
- **Backend (`server/`):** Express 4.21.2 (`65` REST endpoints) + `ws` 8.18.1 (`/ws` real-time hub) + PostgreSQL (`pg` 8.13.3, `7` migrations, `24` tables) + `zod` validation + `helmet`/`cors`/`express-rate-limit`.
- **Legacy/Docs Hygiene:** Unused `"ipl-auction": "file:.."` in `server/package.json:26` pulls stale `firebase` entry in `server/package-lock.json:34`; legacy `cloudflare/` worker remains superseded; stray root files `npm` (0 B), `glisse/`, `-files *env* *.pem *.key`, `guest-response.json` left untouched.

## 2. Summary of Findings by Severity

| Severity | Count (Total Verified) | Fixed in This QA Pass | Remaining |
| :--- | ---: | ---: | ---: |
| **P0 (Critical)** | 2 (`QA-SEC-01`, `QA-SEC-02`) | **2** | 0 |
| **P1 (High)** | 10 (`QA-SEC-03..05`, hosted-auction cascade, private room ACL, WS JWT query string, `isRealPostgres` untested, `render.yaml` free tier, web/mobile light mode, zero UI component/E2E framework) | **5** (`QA-SEC-03..05` incl. `fillBots`/`removeBot`/`kick` WS close/chat ACL, web+mobile light mode core surfaces & `SRH` contrast, `LandingPage`/`AdminPanel`/`AuctionRoom` bugs) | 5 (architectural/infra/framework) |
| **P2 (Medium)** | 20+ (refresh `FOR UPDATE` fixed, `maxPayload` fixed, Zigzag pending-update fixed, `PlayerAvatar` reset fixed, solo `results`+`synced` fixed; remaining: Google Sign-In on mobile, email mailer for prod reset, `nginx.conf` header drop, `docker-compose.yml` env vars, CI real-PG job, monolithic files, duplicated API clients, mobile a11y/SafeArea/KeyboardAvoidingView) | **8+** | ~12 |
| **P3/P4 (Low / Hygiene)** | 19+ (missing DB FKs/CHECKs, `migrate.js` advisory lock, `seed.js` partial `DO UPDATE`, `openApiSpec.js` drift, `og-image.png` `1920x1080` vs `1200x630`, byte-identical mobile icons, placeholder `eas.projectId`, stray root files) | **3** (duplicate font `@import`, `Navbar` ARIA, `PlayersDirectory` search icon/empty/Escape) | ~16 |

## 3. Master Audit Test Table

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| AUD-01 | Root & Server | Verify toolchain & configs | Node 20, npm 10, JDK 17, Android SDK checked | Node `v20.19.5`, npm `10.9.4`, JDK `17.0.15.6`, `Pixel_35` AVD present; `docker`/`psql` missing | PASS | CLI output |
| AUD-02 | Web (`src/`) | Full static audit of 15 pages, contexts, libs, CSS | Document all defects with file:line evidence | Recorded in [FRONTEND_AUDIT.md](../frontend/FRONTEND_AUDIT.md) | PASS | `docs/frontend/FRONTEND_AUDIT.md` |
| AUD-03 | Mobile (`mobile/`) | Full static audit of 20 source files, assets, tests | Document gaps, contrast, a11y, duplication | Recorded in [FRONTEND_AUDIT.md](../frontend/FRONTEND_AUDIT.md) & Android/iOS reports | PASS | `mobile/src/*`, `app.config.ts` |
| AUD-04 | Backend & DB | Full audit of 65 endpoints, 7 migrations, 24 tables, WS | Catalog endpoints, schema, races, security risks | 2 P0, 10 P1, 17 P2, 11 P3, 8 P4 cataloged | PASS | `server/src/*`, `server/migrations/*` |
| AUD-05 | CI/CD & Deploy | Inspect `.github/workflows/ci-deploy.yml`, `render.yaml`, `docker-compose.yml`, `deploy/nginx.conf`, `server/Dockerfile` | Document gaps without changing prod | Free-tier Render DB/API, missing `permissions:`/`concurrency:`/real-PG CI, `nginx.conf` header override, missing `GOOGLE_CLIENT_ID` in compose | PASS | Read-only inspection |
| AUD-06 | Secrets Hygiene | Verify `.env` files are gitignored & untracked | Only `*.example` tracked in git | Confirmed `.env`, `server/.env`, `mobile/.env` ignored; only `*.example` tracked | PASS | `.gitignore` + `git ls-files` |
| AUD-07 | Dependency Audit | Run `npm audit` on root & `server/` | Retrieve CVE report | `403 Forbidden` — `registry.npmjs.org` blocked by sandbox policy | BLOCKED | `npm audit` exit `1` |
