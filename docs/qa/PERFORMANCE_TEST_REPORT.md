# IPL Auction — Performance Test Report

**Environment:** Windows (Node `v20.19.5`, Vite `6.4.6`, local `http://localhost:4000` -> Neon PostgreSQL).  
**Test Date:** 2026-12-20

## 1. Measured Build, Bundle & Latency Metrics

| Metric | Measured Value | Notes / Source |
| :--- | :--- | :--- |
| Web production build time (`vite build`) | **`4.26s`** (`2246` modules) | Post-fix build (`task-5368`) |
| `react-vendor` JS chunk | `233.36 kB` (`74.67 kB` gzip) | Split via `vite.config.js` |
| `index` entry JS chunk | `175.06 kB` (`49.72 kB` gzip) | Eager bundle (`LandingPage`) |
| `icons-motion` JS chunk | `162.18 kB` (`49.53 kB` gzip) | `framer-motion` + `lucide-react` |
| `players-data` JS chunk | `157.35 kB` (`26.50 kB` gzip) | Excluded from `modulePreload` |
| `index.css` stylesheet | `150.48 kB` (`21.79 kB` gzip) | Duplicate Google Fonts `@import` removed |
| `AuctionRoom` lazy chunk | `115.38 kB` (`29.55 kB` gzip) | Monolithic `2,949`-line page |
| `AdminPanel` / `Lobby` / `AuctionSummary` | `64.09 kB` / `48.28 kB` / `45.26 kB` | Route-lazy chunks |
| `PlayersDirectory` / `ProfilePage` / `SupportPage` | `12.03 kB` / `18.37 kB` / `9.39 kB` | Route-lazy chunks |
| Live backend DB ping (`GET /health`) | **`257 ms`** | Remote Neon PostgreSQL RTT |
| `npm run server:test` (`23` tests, `pg-mem`) | **`5724.51 ms`** | Includes migrations + seeding per harness |
| `npm test` (`147` tests) | **`2855.98 ms`** | Web + shared unit suites |
| `npm run mobile:test` (`6` tests) | **`308.81 ms`** | Shared mobile logic |

## 2. Performance Findings Table

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| PERF-01 | Web Fonts | Duplicate stylesheet loading | Single Google Fonts load | Removed duplicate `@import url(...)` from `src/index.css:1` (preload in `index.html:70-81`) | PASS | `src/index.css` |
| PERF-02 | Bundle Split | Route lazy-loading & `players-data` deferred | Non-home routes split into async chunks | Confirmed `30+` split chunks in `dist/assets/` | PASS | `vite build` output |
| PERF-03 | Web Monoliths | `AuctionRoom` (2,949L), `LandingPage` (2,024L), `AuctionContext` (1,378L) | Modular slices prevent broad re-renders | Open P2 refactor (`AuctionContext` re-renders router on chat/bid) | PARTIAL | Static audit |
| PERF-04 | Summary Posters | Offscreen share poster DOM + eager `<img>` for all 10 teams | Render lazily only on export click | Currently renders eagerly on mount (P2) | FAIL | `AuctionSummary.jsx:680-786` |
| PERF-05 | Roster Overlay | Unvirtualized player list & `IPL_PLAYERS.find()` in loops | Virtualized/lazy list + `Map` lookup | Open P2 optimization | FAIL | `AuctionRoom.jsx:1594,2489` |
| PERF-06 | Mobile Timer | `setInterval(..., 200)` calls `setSecondsLeft` inside 912-line `AuctionArenaScreen` | Isolated timer child component | Re-renders entire arena 5×/sec (P2) | FAIL | `AuctionArenaScreen.tsx:122` |
| PERF-07 | Mobile Lists | `ScrollView` `.map()` in `SummaryScreen`/`TeamsScreen` & unmemoized `calculateCustomTeamState` | `FlatList` + `useMemo` + `React.memo` | `0` `React.memo` usages (P2) | FAIL | Mobile audit |
| PERF-08 | Load Test | Multi-user sustained load test (100+ concurrent WS clients on staging PG) | Measure p95 latency & memory | Not executed (`psql`/staging server unavailable) | NOT TESTED | Environment limit |
