# IPL Auction — Frontend Test Report

**Environment:** Live Vite dev server `http://localhost:5173/` (React 19 + Tailwind CSS v4) proxied to `http://localhost:4000`, verified via read-only browser QA + `npm test` (`147/147`), `npm run lint` (exit `0`), `npm run build` (`4.26s`).  
**Host-Verified Browser Screenshot:** `C:\Users\roope\.gemini\antigravity\brain\97adef5c-7fc7-456a-9225-1c2e402cbead\browser_evidence\49b85624-b47d-4f41-929d-99aa726721fd\final_step_132.png`  
**Test Date:** 2026-12-20

> Zero forms were submitted and neither Google Sign-In nor Guest Login was clicked during live browser QA to protect existing Neon DB records.

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| FE-01 | `/` (Dark) | Hero, Navbar, Live Auction Activity, Auth Card, Footer | Clean render, `SOLD`-only feed, `0` Room IDs, `0` JS errors | `12` `SOLD` signings, `2 LIVE`, `15 ROOMS TOTAL`, `0` Room IDs, `0` `UNSOLD`, `0` console errors | PASS | Live browser QA |
| FE-02 | `/` (Light) | `"CREATE YOUR"` hero text + Footer `"Cookie Preferences"` dialog | Crisp dark text on light surface | Baseline **FAIL** (invisible text & dark-on-dark dialog); post-fix **PASS** | PASS | Live post-fix browser QA |
| FE-03 | `/players` | Catalog load (`460` players), role filter chips | Accurate counts (`108`/`180`/`114`/`58`) | Exact counts matched (`Showing 36 of 460`) | PASS | Live browser QA |
| FE-04 | `/players` | Search `zzznoplayer999` + `"Clear Filters"` + icon clearance | Empty-state card restores `36 of 460`; `'S'` clear of icon | Baseline **FAIL** (no empty state, tight icon); post-fix **PASS** | PASS | Live post-fix browser QA |
| FE-05 | `/players` | Modal `role="dialog"` + `Escape` close | Opens modal with dialog role, closes on `Escape` | Baseline **FAIL** (`Escape` ignored); post-fix **PASS** (`count === 1` -> `0`) | PASS | Live post-fix browser QA |
| FE-06 | `/profile` (Light) | Signed-out `"SIGN IN REQUIRED"` card | Light surface with dark readable text | Baseline **FAIL** (dark-on-dark); post-fix **PASS** | PASS | Live post-fix browser QA |
| FE-07 | `/support` (Light) | Maintainer Contact & Support/Feedback cards | Light surfaces with dark readable text | Baseline **FAIL** (dark-on-dark); post-fix **PASS** | PASS | Live post-fix browser QA |
| FE-08 | `/admin` (Light) | `"SIGN IN TO ADMIN PORTAL"` button affordance | Strong dark fill with white text | Baseline **FAIL** (blended white-on-white); post-fix **PASS** | PASS | Live post-fix browser QA |
| FE-09 | Static Pages | `/guide`, `/about`, `/privacy`, `/cookie-policy`, `/terms`, `/credits`, `/does-not-exist-404` | HTTP `200`, content renders, `0` error boundaries | All `7` routes rendered cleanly | PASS | Live browser QA |
| FE-10 | Responsive | Horizontal overflow at `375px`, `768px`, `1280px`, `1440px` across `/`, `/players`, `/support`, `/profile`, `/admin` | `scrollWidth <= innerWidth` | `overflowed: false` on all `20` route/viewport checks | PASS | Live browser QA |
| FE-11 | Mobile FAB | `/` at `375px` bottom-right Feedback FAB | Compact, unobstructed auth card text | Baseline **FAIL** (overlap); post-fix **PASS** (`34.4 x 27.5px` icon-only) | PASS | Live post-fix browser QA |
| FE-12 | Code Fixes | `LandingPage` history delete (no admin call), `AdminPanel` feedback DELETE error surface, `AuctionRoom` Sold gradients & roster search | Verified by ESLint + Vite build | All compile cleanly (`0` ESLint errors, `4.26s` build) | PASS | `task-5368` |
| FE-13 | Auth Flows | Live Google/Guest login -> create room -> live bid -> summary E2E in browser | Full interactive journey | **NOT TESTED** against live Neon DB; backend covered via `pg-mem` | NOT TESTED | Safety constraint |
| FE-14 | Unit/Comp Tests | Automated React component tests (`@testing-library/react`, Playwright) | Component & E2E coverage | `0` component/E2E frameworks installed; `147/147` pure Node unit tests pass | PARTIAL | `package.json`, `tests/` |
| FE-15 | Missing Pages | Dedicated `/teams` explorer & mobile `<1024px` Navbar drawer | Full route parity with mobile | Logged as P2 backlog | NOT TESTED | `docs/frontend/FRONTEND_AUDIT.md` |
