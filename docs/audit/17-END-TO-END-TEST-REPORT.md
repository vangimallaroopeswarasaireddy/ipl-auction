# 17 — End-to-End User Journey Test Report

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (automated API/WS journeys PASS against isolated `pg-mem`; browser live E2E writes skipped to avoid mutating the connected Neon DB)

---

## 1. Journey Matrix

| Journey | Scope | Mode / Environment | Status | Evidence |
| :--- | :--- | :--- | :---: | :--- |
| **A: New user** (register → login → create room → bid → results) | Backend API + WS | Automated (`pg-mem`) | **PASS** | `server/tests/backend.test.js`, `integrationSuite.test.js` |
| **B: Guest user** (guest sign-in → join → disconnect → reconnect) | Backend API + WS | Automated (`pg-mem`) | **PASS** | `server/tests/roomLifecycleAndPresence.test.js` |
| **C: Host & participants** (multi-user room, bids, purse, sold/unsold, restart) | Backend API + WS | Automated (`pg-mem`) | **PASS** | `integrationSuite.test.js`, `liveBiddingSync.test.js`, `load_bench.mjs` (`8` concurrent users) |
| **D: Network interruption** (`ONLINE` → `RECONNECTING` → `OFFLINE`, F5 grace, heartbeat timeout, expired JWT `4001`) | Backend WS | Automated (`pg-mem`) | **PASS** | `roomLifecycleAndPresence.test.js` (`5/5` standalone; `15/15` full suite; 1 earlier coverage-load flake noted) |
| **E: Security** (`401` unauth on 16 routes, `403` user on 5 admin/write routes, CORS `403`, rate-limit `429`) | Backend API | Automated (`pg-mem`) | **PASS** | `load_bench.mjs`, `integrationSuite.test.js` |
| **F: Mobile (Android & iOS)** | Bundle compile + logic | Offline Hermes export + unit tests | **PARTIAL** | `expo export` exit `0` (Android `3.26 MB`, iOS `3.25 MB`), `mobile:test` `4/4`; real device/emulator runtime `NOT TESTED` / iOS `BLOCKED` |
| **G: Account deletion** (password user, Google-only user `DELETE`, guest `DELETE`, anonymization of `feedbacks`, `auction_participants`, `bids`, `auction_messages`) | Backend API + DB | Automated (`pg-mem`) | **PASS** *(caveat)* | `backend.test.js`, `integrationSuite.test.js` *(known schema caveat: `auctions.host_user_id ON DELETE CASCADE` deletes hosted rooms — `BUG-DB-01`)* |
| **Browser read-only public routes, Light/Dark, skip link, tablet/mobile viewports** | Web UI | Live `http://localhost:5173/` | **PASS** | Host-verified origin `http://localhost:5173`, screenshot `final_step_83.png` |
| **Browser authenticated end-to-end multiplayer auction** | Web UI + Neon | Live DB | **NOT TESTED** | Intentionally skipped to avoid creating test data in connected Neon DB |
