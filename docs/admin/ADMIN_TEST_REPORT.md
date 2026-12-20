# IPL Auction — Admin Platform Test Report

**Date:** 2026-12-20  
**Environment:** Windows (Node `v20.19.5`, `pg-mem` isolated DB for backend tests, Vite `6.4.6` on `http://localhost:5173/`, Expo SDK `~52.0.37` offline Hermes export).  
**Host-Verified Screenshot:** `C:\Users\roope\.gemini\antigravity\brain\97adef5c-7fc7-456a-9225-1c2e402cbead\browser_evidence\49b85624-b47d-4f41-929d-99aa726721fd\final_step_138.png`

| Test ID | Module | Test Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| ADM-01 | RBAC / Migration 008 | Normal user denied `/dashboard`, `/analytics`, `/players`, `/permissions`; analyst allowed read-only, denied `POST /players`; Super Admin self-demote & matrix edit blocked | `403`/`200`/`400` enforced on backend | **PASS** | PASS | `adminPlatform.test.js` #1 (`1056.66ms`) |
| ADM-02 | Players CRUD | Reject `javascript:` URL (`400`), create + duplicate (`409`), edit, archive, restore, bulk CSV preview/commit, CSV export, hard delete allowed unreferenced, blocked (`409`) when referenced in `auction_results` | Full lifecycle + history protection | **PASS** | PASS | `adminPlatform.test.js` #2 (`452.36ms`) |
| ADM-03 | Teams, Users, AI, Notices, Feedback, Analytics, Reports, Health, Audit, Settings | Team CRUD+archive/restore; user suspend revokes refresh (`401`)+reactivate; exact 9 AI bots + PATCH config; announcement fan-out delivery; feedback `admin_note`/`is_starred` persisted; dashboard (`11` teams); analytics virtual note; CSV report; health zero secrets; audit search; unknown settings key rejected (`400`) | All assertions pass | **PASS** | PASS | `adminPlatform.test.js` #3 (`516.12ms`) |
| ADM-04 | Gap-Closure & Live AI Bot Config Gating | `POST /players/bulk-status` (RBAC + deactivate/activate/archive/restore); `GET /teams/:id/details`; `GET /audit-logs/search` (`from`/`to`/`format=csv`); `GET /analytics` custom `from`/`to`; `PATCH /announcements/:id` draft->published delivery; live `ai_bots_enabled` & per-bot `enabled` gating in `tickActiveAuctions()` (`0` bids when disabled, `Sai` bids when re-enabled) | All assertions pass | **PASS** | PASS | `adminPlatform.test.js` #4 (`791.86ms`) |
| ADM-05 | Regression (Backend) | Full backend suite (`npm run server:test`) | `27/27` pass | **`27/27` pass** (`7836.27ms`) | PASS | `task-5598` |
| ADM-06 | Regression (Web/Shared) | `npm test` | `147/147` pass | **`147/147` pass** (`8009.89ms`) | PASS | `task-5585` |
| ADM-07 | Regression (Mobile) | `npm run mobile:test` + `npm run mobile:typecheck` | `6/6` + exit `0` | **`6/6` pass (`1010.53ms`), exit `0`** | PASS | `task-5585` |
| ADM-08 | Lint & Web Build | `npm run lint` + `npm run build` | Exit `0` | **Exit `0` (`0` errors, `0` warnings); `2252` modules (`48.53s`), `AdminPanel` `123.32 kB`** | PASS | `task-5586` |
| ADM-09 | Mobile Export | Offline `expo export --platform android --platform ios` | Clean `.hbc` bundles | **Exit `0`**: Android `1147` modules (`3.32 MB`, `19529ms`), iOS `1146` modules (`3.31 MB`, `22647ms`), `43` assets | PASS | `task-5599` (`expo-export-admin-v2`) |
| ADM-10 | Live Browser UI | Pre-gap-closure `/admin` Dark & Light lock screen (`1280px`), `375px` mobile overflow, `/` Light Feedback pill contrast | Readable contrast, `0` overflow, `0` JS errors | **`3/3` PASS** (not re-run post-gap-closure) | PASS | Prior live browser check |
| ADM-11 | Live Admin Login UI | Click through authenticated sidebar tabs on live Neon DB | Inspect rendered tables/charts post-login | **NOT TESTED** — `008_admin_platform.sql` was intentionally NOT applied to live Neon DB without explicit owner approval | NOT TESTED | Safety rule |
| ADM-12 | Mobile Admin Device QA | Open `AdminScreen` on Android emulator / physical phone / Xcode iOS | Touch targets & live API on device | **NOT TESTED** (Android) / **BLOCKED** (iOS — Windows host) | BLOCKED | No device / Xcode |
