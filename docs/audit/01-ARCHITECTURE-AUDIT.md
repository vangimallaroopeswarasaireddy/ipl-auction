# 01 — Architecture Audit

**Repository:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction`  
**Project:** IPL Auction (v2.0.0)  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PASS** (architecture inspected and verified locally; live cloud topology `BLOCKED` offline)

---

## 1. Actual Platform Architecture

IPL Auction is a monorepo-style full-stack platform serving **Web**, **Android**, and **iOS** from a single Node.js/Express/`ws`/PostgreSQL backend plus a shared domain package:

```text
Web (React 19 + Vite 6 + Tailwind v4, src/)
Android / iOS (Expo ~52 / React Native 0.76 + TypeScript, mobile/)
        │
        ├── @ipl-auction/shared (shared/: pure rules, bidding math, teams, players, retentions, AI bots, branding)
        ▼
Backend (server/: Node.js 20, Express 4, ws 8, Zod, Helmet, JWT + scrypt, Google Auth Library)
        │
        ▼
PostgreSQL (server/migrations/001–007: ACID row-locked transactions, purse ledger, presence leases)
```

- **Secondary / legacy directories verified present:**
  - `cloudflare/` (`worker.js`, `schema.sql`, `wrangler.toml`) — optional D1 worker artifact alongside a conflicting root `wrangler.toml` (`floral-bird-d0b6`).
  - `deploy/` (`Caddyfile`, `nginx.conf`) — reverse-proxy configs for VPS/Docker hosting.
  - `src/lib/firebase.js` & `mobile/src/services/firebase.ts` — compatibility stubs (no active Firebase SDK imports).

---

## 2. Entry Points & Key Subsystems

| Layer | Entry Point / Key Modules | Notes |
| :--- | :--- | :--- |
| Web SPA | `src/main.jsx`, `src/App.jsx` | Lazy-loaded routes (`/`, `/players`, `/guide`, `/about`, `/support`, `/profile`, `/privacy`, `/cookie-policy`, `/terms`, `/credits`, `/photo-credits`, `/admin`, `/lobby/:id`, `/auction/:id`, `/summary/:id`, `*`). |
| Web State & API | `src/contexts/AuthContext.jsx`, `src/contexts/AuctionContext.jsx`, `src/lib/backendClient.js`, `src/lib/directoryApi.js` | Rotating JWT REST client + authenticated room WebSocket client; local Solo mode backed by `localSoloStore.js` + `soloAuctionSession.js`. |
| Backend Server | `server/src/index.js`, `server/src/app.js`, `server/src/config.js` | Runs migrations + seed on boot, startup presence reconciliation, adaptive auction tick scheduler (`450ms`/`1500ms`/`4000ms`), graceful `SIGINT`/`SIGTERM` shutdown. |
| Auction Engine | `server/src/services/auctionEngine.js` (2,987 lines) | Transactional PostgreSQL bidding (`SELECT ... FOR UPDATE`), lot settlement, room lifecycle expiry, creator offline auto-close, acting-host claim, AI rating. |
| WebSocket Hub | `server/src/ws/socketServer.js` (677 lines) | JWT auth on upgrade, room eligibility checks, ping/pong heartbeats, DB connection leases (`room_connections`), activity fan-out to SSE. |
| Mobile App | `mobile/App.tsx`, `mobile/app.config.ts`, `mobile/src/contexts/{Auth,Auction,Network}Context.tsx` | Shares `shared/` rules and `server/` REST+WS API; uses `expo-secure-store` for tokens and `AsyncStorage` for offline solo saves. |
| Shared Package | `shared/index.js`, `shared/branding.js`, `shared/data/*.js`, `shared/engine/*.js` (22 files) | Single source of truth for rules, 10 franchises, 460 players, 2027 retentions, bot heuristics, and branding. |
| CI/CD & Infra | `.github/workflows/ci-deploy.yml`, `render.yaml`, `docker-compose.yml`, `server/Dockerfile`, `public/_headers` | Separate backend, web, mobile, Docker build, and manual-approval production jobs. |

---

## 3. Data, Auth & Auction Flows

1. **Auth Flow:** Web exposes Google Sign-In (`POST /api/auth/google` verified server-side via `google-auth-library`) + Guest (`POST /api/auth/guest`). Backend also provides Email/Password (`register`, `login`, `change-password`, `forgot-password`, `reset-password`), used by Mobile `AuthScreen.tsx`. Sessions use 15m JWT access tokens + rotating SHA-256-hashed refresh tokens (`refresh_tokens`).
2. **Multiplayer Auction Flow:** `POST /api/auctions` creates a room -> `join`/`team` assigns unique franchise slot -> WS connects to `/ws?token=...&roomId=...` -> host calls `start` -> `bid` (REST or WS `bid:place`) runs inside an ACID transaction with `FOR UPDATE` row lock + `client_request_id` idempotency -> server broadcasts committed snapshot to room + SSE `activity` stream (committed `SOLD` signings only).
3. **Offline Solo Flow:** `localAuctionReducer` + `createSoloStateManager` + `createSoloBotLoop` run locally in browser `localStorage` (two-tab lease lock) / mobile `AsyncStorage`, syncing completed runs via `POST /api/auctions/solo/sync`.

---

## 4. Dependency Audit Summary

- **Root `package.json`:** `"firebase": "^12.18.0"` was removed from `package.json`, **but `package-lock.json` line `3043` still contains `"node_modules/firebase"`** (`npm install` online is required to resync the lockfile before `npm ci` runs in CI).
- **Server `server/package.json`:** Clean minimal runtime deps (`cors`, `dotenv`, `express`, `express-rate-limit`, `google-auth-library`, `helmet`, `jsonwebtoken`, `pg`, `ws`, `zod`) + `pg-mem` dev dep. No email-sending or payment SDKs.
- **Mobile `mobile/package.json`:** Expo `~52.0.37`, React `18.3.1`, React Native `0.76.7`, `expo-secure-store`, `expo-notifications`, `@react-native-community/netinfo`, `AsyncStorage`.
- **Vulnerability scan (`npm audit`):** **BLOCKED** (sandbox has no network access).

---

## 5. Architecture Risks Identified

1. **P1 — Uncommitted repository drift:** `git status` shows ~75 modified/untracked files including migrations `004`–`007`, new test suites, `GoogleSignInButton.jsx`, `CookiePolicy.jsx`, `HowAuctionWorksModal.jsx`, and `wrangler.toml`.
2. **P1 — Schema cascade on host account deletion:** `auctions.host_user_id` uses `ON DELETE CASCADE` (`server/migrations/001_initial_schema.sql:128`), deleting hosted rooms for other participants when the creator deletes their account.
3. **P1 — Conflicting Cloudflare configs:** Root `wrangler.toml` (`floral-bird-d0b6`) conflicts with `cloudflare/wrangler.toml` (`REPLACE_WITH_YOUR_D1_DATABASE_ID`).
4. **P2 — Stray root workspace artifacts:** `guest-response.json` (saved auth JSON keys `['accessToken','refreshToken','expiresAt','user']`, now gitignored), `glisse/` (unrelated repository), `-files env .pem .key`, and empty `npm` file.
5. **P2 — Web vs Mobile Auth UI divergence:** Web uses Google Sign-In + Guest; Mobile uses Email/Password + Guest + Password Reset.
6. **P2 — Monolithic service module:** `server/src/services/auctionEngine.js` is 2,987 lines; stable but raises maintenance complexity.
7. **P3 — No `node_modules` cleanup / `npm audit` run offline** and placeholder `eas.projectId` fallback (`00000000-...`) in `mobile/app.config.ts:54`.
