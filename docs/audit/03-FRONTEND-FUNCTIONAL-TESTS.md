# 03 — Frontend Functional Tests

**Audit Date:** 2026-12-19  
**Target:** `http://localhost:5173/` (live Vite dev server; **read-only** browser QA — no accounts created or mutations sent to the connected Neon DB)  
**Verified Origin:** `http://localhost:5173` (host-verified)  
**Overall Phase Status:** **PARTIAL** (all public routes, 404, Light/Dark toggle, cookie preferences, and footer links verified live in browser; authenticated multiplayer room mutations tested via automated suites rather than browser writes to avoid mutating real Neon DB)

---

## 1. Live Read-Only Browser Verification (`1280x800`)

| Route | Result | Verified Evidence |
| :--- | :---: | :--- |
| `/` (Landing Page) | **PASS** | HTTP 200; renders `AUCTION ROOM`, `LIVE AUCTION ACTIVITY`, `CONFIRMED SIGNINGS`, `CREATE / JOIN / HISTORY`, `FIRST AUCTION QUICK GUIDE`, `Developer Note`, `FEEDBACK`, and footer legal links (`Terms & Conditions`, `Privacy Policy`, `Cookie Policy`, `Cookie Preferences`, `Photo Credits`). Cookie banner correctly hidden because `cookie_consent_status` was already stored as `declined`. |
| `/players` | **PASS** | HTTP 200; renders `Player Catalog` (`460` players), search/filter controls, 4-column grid, portraits + initials fallback. Navbar `GitHub` pill no longer clipped at `862x800` after `lg:` breakpoint fix. |
| `/guide` | **PASS** | HTTP 200; renders `Rulebook & Gameplay Guide` with breadcrumb header. |
| `/about` | **PASS** | HTTP 200; renders `About IPL Auction` with breadcrumb header. |
| `/support` | **PASS** | HTTP 200; renders `Contact & Support` with navbar, maintainer card, and form. |
| `/privacy` | **PASS** | HTTP 200; renders `Privacy Policy` cleanly in both Dark and Light modes (after `PageBackground` mid-stop and `.text-gray-200` fix). |
| `/cookie-policy` | **PASS** | HTTP 200; renders `Cookie Policy`, current preference readout, storage table with mobile scroll cue & scrollbar, and Light-mode `text-amber-200` code override. |
| `/terms` | **PASS** | HTTP 200; renders `Terms of Service`. |
| `/credits` | **PASS** | HTTP 200; renders `PLAYER PHOTO CREDITS & ATTRIBUTION` including Typography & Audio Assets section. |
| `/nonexistent-route-check` | **PASS** | HTTP 200 SPA fallback; renders `OUT OF BOUNDS!` / `404` / `Unsold Route / Page Not Found` with zero external texture requests. |
| `/lobby/:id`, `/auction/:id`, `/summary/:id`, `/profile`, `/admin` | **NOT TESTED** (live browser writes skipped to protect connected Neon DB) | Solo bug `BUG-SOLO-01` (`mgr.dispatch is not a function` on `/auction/SOLO-DRZBEW`) fixed & regression-tested (`tests/soloConnectionHandling.test.js`). |

---

## 2. Live Console & Network Findings
- **Browser console errors:** `0` console errors reported across the read-only session.
- **Network finding fixed (`BUG-RATE-01`):** Rapid multi-route navigation hit `GET /api/auth/me -> HTTP 429 Too Many Requests` because `authLimiter` (25/min) covered `GET /api/auth/me`. Exempted `GET /api/auth/me` from `authLimiter` in `server/src/app.js` (remains protected by `globalLimiter` 180/min).
