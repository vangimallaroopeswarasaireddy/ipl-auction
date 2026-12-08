# Web & Backend Verification Report (`UI_TEST_REPORT.md`)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Environment Verified:** Windows PowerShell + Node.js `v20.19.5`

---

## 1. Automated Verification Results

| Check | Command | Outcome | Observed Coverage |
| :--- | :--- | :--- | :--- |
| **ESLint (`eslint .`)** | `npm run lint` | **Pass (0 errors, 0 warnings)** | React Hooks rules, unused vars/imports across `src/`, `server/`, `shared/`, `tests/` |
| **Web Production Bundle** | `npm run build` | **Pass (`dist/` generated)** | Vite 6.4.1 build (`2241` modules transformed cleanly, code-split chunks including `ProfilePage`) |
| **Full Node Test Suite** | `npm test` | **141 passed, 0 failed (`8654ms`)** | Auction rules, AI bot bidding, solo mode reducer & two-tab lock, IPL 2027 retentions, branding/URL parity |
| **Backend Integration Suite** | `npm test --prefix server` | **2 passed, 0 failed (`7786ms`)** | SQL migrations (`001`–`003`), RBAC (`/metrics` 401/403/200), OpenAPI JSON, `/api/teams/MI`, password change/forgot/reset, WS auth & ACID bidding, backup/restore |

---

## 2. Functional Web Flows Verified in Code

- **Landing & Auth (`LandingPage.jsx`):** Resolved broken `getAvailableServers`/`isServerAvailable` calls, added `Forgot Password?` -> `Reset Password` toggle, and surfaced retryable public room fetch errors.
- **Manager Command Center (`/profile` -> `ProfilePage.jsx`):** Profile editing (`displayName`, `bio`, `favoriteTeam`), Dark/Light theme toggle, PostgreSQL notifications inbox + read-marking, Password rotation (`POST /api/auth/change-password`), and Franchise Statistics & 2027 Retentions (`GET /api/teams/:id`).

---

## 3. Environment Scope & Manual Checks Required

- Backend tests use embedded **`pg-mem`** because local `psql` and Docker daemon were unavailable in this environment. Run `npm run server:migrate && npm run server:seed && npm run server:dev` + `npm run dev` against a live PostgreSQL 15/16 instance and verify visual browser rendering interactively via Playwright/Chrome before public release.
