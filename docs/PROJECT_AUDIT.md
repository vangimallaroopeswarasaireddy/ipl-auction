# IPL Auction — Complete Technical Project Audit (`PROJECT_AUDIT.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy (B.Tech CSE, Graduation Year: 2028 — Amrita Vishwa Vidyapeetham, Chennai)  
**Baseline Audited:** `HEAD` (`CrickAuction` / `ipl-auction.zip`) vs Current Multi-Platform Working Tree  
**Audit Date:** 2026-12-08

---

## 1. Executive Summary

The codebase originated from the Apache-2.0 licensed React + Vite web application **CrickAuction** (`HEAD`), originally wired to Firebase Authentication, Firestore, 7 Firebase Realtime Database nodes, Cloudflare Workers + D1 SQLite, and AdSense slots owned by Shaurya Upadhyay (`shaurya01836`).

Sections 1–10 introduced:
- A shared cross-platform domain package ([`shared/`](../shared/))
- A unified React Native + Expo TypeScript client for Android & iOS ([`mobile/`](../mobile/))
- An independent Node.js + Express + `ws` WebSocket server & PostgreSQL schema ([`server/`](../server/))
- Docker Compose, Caddy/Nginx reverse-proxy configs, CI checks, and backup/restore tooling

However, this technical audit discovered **specific runtime regressions, ESLint errors, residual legacy Firebase/Cloudflare artifacts, unauthenticated metrics/legacy endpoints, and unlinked external configurations** that MUST be resolved systematically before production release (Section 12).

---

## 2. Repository Structure Overview

| Directory / Area | Purpose | Current State |
| :--- | :--- | :--- |
| [`shared/`](../shared/) | Single source of truth for rules, budgets, 2027 retentions, players, teams, bot AI, reducer, branding | **Clean & active** (`index.js`, `index.d.ts`, `branding.js`, `data/*`, `engine/*`) |
| [`src/`](../src/) | React 19 + Vite 6 + Tailwind v4 Web application | **Migrated to `backendClient.js`**, but has a critical `no-undef` regression in `LandingPage.jsx` and legacy shims |
| [`mobile/`](../mobile/) | Expo SDK 52 + React Native 0.76 TypeScript Android & iOS app | **Migrated to `backendClient.ts`**, passes `tsc --noEmit` and Expo export |
| [`server/`](../server/) | Independent Express REST + `ws` WebSocket backend + PostgreSQL migrations & scripts | **Functional in `pg-mem` tests**, minor lint unused vars and `/metrics` access exposure |
| [`cloudflare/`](../cloudflare/) | Legacy Cloudflare Worker (`worker.js`), D1 `schema.sql`, `wrangler.toml` | **Retained only for `sharedBackendAndBranding.test.js` parity**, unsafe if deployed as-is |
| [`tests/`](../tests/) | 12 root Node test files + `server/tests/backend.test.js` + `mobile/tests/mobileSyncAndLogic.test.mjs` | **Passing** (`141/141` root, `2/2` server, `4/4` mobile) |
| Root Firebase / Legacy files | `firestore.rules`, `database.rules.json`, `database.node.rules.json`, `.firebaserc`, `src/lib/seed.js` | **Security hazard (`database.node.rules.json`) & legacy clutter** — deprecate safely after final cutover |

---

## 3. Critical Bugs, Code Quality & Architectural Issues Found

### A. Blocking Runtime Bug (Found via `npm run lint`)
1. **`LandingPage.jsx` Undefined Server Helpers (`no-undef`):**
   - **Location:** [`src/pages/LandingPage.jsx`](../src/pages/LandingPage.jsx#L245-L254)
   - **Defect:** `getAvailableServers()` and `isServerAvailable()` are still invoked at component initialization (`useMemo` and `useState`), but their imports were removed when migrating away from `src/lib/firebase.js`. Rendering `LandingPage` in a browser will throw `ReferenceError: getAvailableServers is not defined`.
   - **Fix in Section 12:** Replace lines 245–260 of `LandingPage.jsx` with clean `DEFAULT_AUCTION_SERVER` / single independent backend server selection.

### B. Dead Code, Lint Errors & React Anti-Patterns (`npm run lint` -> 53 problems: 39 errors, 14 warnings)
2. **Synchronous `setState` in `useEffect` (`react-hooks/set-state-in-effect`):**
   - [`src/components/AdSlot.jsx`](../src/components/AdSlot.jsx#L45) and [`src/components/AuctionActivityFeed.jsx`](../src/components/AuctionActivityFeed.jsx#L75).
3. **Unused Imports & Variables:**
   - [`server/src/middleware/validate.js`](../server/src/middleware/validate.js#L33) (`_next` unused in Express error handler signature? Keep 4-arg handler or configure ESLint ignore pattern `argsIgnorePattern: '^_'`).
   - [`server/src/services/auctionEngine.js`](../server/src/services/auctionEngine.js#L15) (`isOverseasPlayer` imported unused).
   - [`src/pages/AuctionRoom.jsx`](../src/pages/AuctionRoom.jsx#L84-L86) (`passCurrentLot`, `skipCurrentPlayerSolo`, `isTimerPaused`, `t1`), [`src/pages/AuctionSummary.jsx`](../src/pages/AuctionSummary.jsx#L45-L88) (`navigate`, `setSummaryReloadKey`, `_`), [`src/pages/Lobby.jsx`](../src/pages/Lobby.jsx#L317) (`handleGoogleSignIn`), [`src/pages/LandingPage.jsx`](../src/pages/LandingPage.jsx#L20-L565) (`getAuctionServer`, `publicRoomsError`, `fetchAuctionStats`, `handleGoogleSignIn`).
   - Empty `catch {}` blocks flagged by `no-empty` in `SquadRating.jsx`, `directoryApi.js`, and `AuctionSummary.jsx`.
4. **Unused Legacy Script [`src/lib/seed.js`](../src/lib/seed.js):**
   - Still imports `firebase/firestore` and writes mock `auctions/playerId: "p1"`. Never imported by any active page or test.
5. **Hardcoded Legacy AdSense Slot IDs:**
   - [`src/components/AdSlot.jsx`](../src/components/AdSlot.jsx#L4-L10) contains hardcoded numeric slot IDs (`6078587405`, `2911895830`, `6494103537`, `8939145929`, `1476385035`) carried over from upstream `HEAD` alongside `ca-pub-2952599241278941`.

### C. Duplicate Code & Compatibility Shims
- `src/data/*` and `src/lib/{auctionDisplay,auctionRules,auctionServers,auctionTransactions,botEngine,botSimulation,connectionAlerts,quota,roomCodes,serverSessions,adminAuth}.js` act as **re-export wrappers** around `shared/` so existing imports and tests work identically without logic duplication.
- **Exception requiring cleanup in Section 12:** [`src/lib/lobbyConversion.js`](../src/lib/lobbyConversion.js#L4) still imports `ref, set` directly from `firebase/database` and [`src/lib/firebase.js`](../src/lib/firebase.js) exists solely as a guard stub for `tests/soloConnectionHandling.test.js` and `tests/localSoloEngine.test.js`.

---

## 4. Attribution, Branding & Domain Audit

| Asset / Reference | Status | Required Action |
| :--- | :--- | :--- |
| Upstream License & Notices (`LICENSE`, `NOTICE`, `AboutUs.jsx`, `footer-20.jsx`, `README.md`) | Apache-2.0 `LICENSE` intact; Shaurya Upadhyay attribution preserved in `NOTICE` and footer/about | Update line 17 of `NOTICE` (`Firebase and Cloudflare` -> `Node.js REST/WebSocket + PostgreSQL`) once legacy shims are removed |
| Developer Identity (`Vangimalla Roopeswara Sai Reddy`, Amrita Chennai, B.Tech CSE 2028) | Present in `shared/branding.js`, `AboutUs.jsx`, `footer-20.jsx`, `DevNote.jsx`, `README.md`, `mobile/app.config.ts` | Audited and verified clean |
| GitHub Remote (`git remote -v`) | Currently `https://github.com/Shaurya01836/ipl-auction.git` | **Do not push upstream**; repoint to user's new `ipl-auction` repo |
| Domain References (`iplauction.app` placeholder vs legacy `crickauction.in`) | `crickauction.in` removed; `iplauction.app` still set as placeholder in `index.html`, `public/robots.txt`, `public/sitemap.xml`, `shared/branding.js` | Replace with user's registered domain (`www.<domain>`, `api.<domain>`, `admin.<domain>`) |
| Legacy localStorage fallback keys (`crickauction_*`) | Read-only migration fallback in `SquadRating.jsx`, `AuctionRoom.jsx`, `LandingPage.jsx` | Harmless backward read; can remain or deprecate cleanly |
