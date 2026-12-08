# IPL Auction — Architecture Analysis (`CURRENT_ARCHITECTURE.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy

This document compares the **original `HEAD` upstream Firebase/Cloudflare architecture** against the **current unified PostgreSQL + WebSocket codebase**, highlighting transition boundaries and remaining cleanup targets.

---

## 1. Original Baseline Architecture (`HEAD` / `ipl-auction.zip`)

In the original repository:
1. **Frontend (`src/`):** Single-platform React 19 + Vite SPA containing hardcoded CrickAuction branding, AdSense IDs (`ca-pub-2952599241278941`), and Firebase SDK calls (`firebase/auth`, `firebase/firestore`, `firebase/database`).
2. **State Authority Problem:** Live bidding relied on client-side Firebase RTDB transactions (`runTransactionRtdb`) executing inside the browser rather than a trusted backend server, forcing `database.rules.json` to grant `.write: "auth != null"` on `/live` and `/teams`.
3. **Multi-Database Split Brain:** Data was fragmented across three stores:
   - Firebase Auth (`shaurya01836` project `ipl-auction-1cdbc`)
   - Firebase Firestore (`auctions`, `teams`, `feedbacks`)
   - 1–7 Firebase Realtime Database nodes + Cloudflare D1 SQLite (`cloudflare/worker.js`)

---

## 2. Current Unified Architecture (Post-Section 9/10 Migration)

```mermaid
flowchart LR
    Web["Web App (React 19 + Vite 6)<br/>src/lib/backendClient.js"]
    Android["Android App (Expo / RN)<br/>mobile/src/services/backendClient.ts"]
    iOS["iOS App (Expo / RN)<br/>mobile/src/services/backendClient.ts"]
    Shared["@ipl-auction/shared<br/>Rules • Retentions • AI Bots • Branding"]

    Web --> Shared
    Android --> Shared
    iOS --> Shared

    Web -->|"HTTPS REST + WSS /ws"| Server["Independent Node.js Server (server/)<br/>Express 4 + ws + Zod + RateLimit"]
    Android -->|"HTTPS REST + WSS /ws"| Server
    iOS -->|"HTTPS REST + WSS /ws"| Server

    Server -->|"pg Pool + Row Locks"| PG["Owned PostgreSQL 16 Database<br/>18+ Tables + Purse Ledger"]
    Server -.->|"Optional Push Relay"| Expo["Expo Push API"]
```

---

## 3. Component Boundaries

### A. Shared Domain Layer (`shared/`)
Zero-dependency pure ESM JavaScript (+ TypeScript declarations in `index.d.ts`) imported directly by Web Vite, Backend Node.js (`../../../shared/index.js`), and Mobile Metro (`metro.config.js` watches parent `shared/`). Guarantees identical bid step calculations, salary caps, retention states, and bot bidding logic on every tier.

### B. Independent Backend (`server/`)
- **Entry (`server/src/index.js`) & App (`server/src/app.js`):** Configures `helmet`, dynamic `CORS_ORIGINS`, JSON body limit (`1mb`), IP rate limiters (`/api` + `/api/auth`), `GET /health`, `GET /metrics`, REST routers, HTTP server upgrade handling for `/ws`, and a periodic 750ms auction tick loop (`tickActiveAuctions`).
- **Database Access (`server/src/db/pool.js`):** `pg` connection pool + explicit `withTransaction()` wrapper (`BEGIN` / `COMMIT` / `ROLLBACK`).
- **Auction Engine (`server/src/services/auctionEngine.js`):** Server-authoritative state machine replacing client-side Firebase transactions; writes relational rows to `auctions`, `auction_participants`, `bids`, `auction_results`, `team_purse_transactions`, and `auction_messages`, then emits real-time events via `socketServer.js`.

### C. Web (`src/`) & Mobile (`mobile/`) Clients
- **Cloud Mode:** Communicate exclusively over REST (`backendClient`) + WebSockets (`/ws`) with JWT access tokens auto-refreshed on `401`.
- **Offline Solo Mode:** Runs deterministically on-device via `localAuctionReducer` + `localStorage` (Web) / `AsyncStorage` (Mobile), completely isolated from cloud sockets, syncing only on completion via `POST /api/auctions/solo/sync`.

---

## 4. Remaining Architectural Gaps Requiring Section 12 Resolution

1. **Legacy Artifacts Still Present in Tree:** `firestore.rules`, `database.rules.json`, `database.node.rules.json`, `cloudflare/*`, `firebase.json`, `src/lib/seed.js`, and Firebase packages in `package.json` / `mobile/package.json`.
2. **`LandingPage.jsx` Broken Imports:** Removed `src/lib/firebase.js` server helpers still referenced on lines 245–254 of `LandingPage.jsx` (`no-undef` error caught by ESLint).
3. **Server Tick Scaling Architecture:** `setInterval(tickActiveAuctions, 750)` runs inside a single Node process today. Moving to horizontal multi-instance hosting later requires PostgreSQL advisory locks (`pg_try_advisory_lock`) or a dedicated worker/queue so two server instances do not double-tick the same lot.
4. **Unprotected `/metrics` Endpoint:** `GET /metrics` in `server/src/app.js` is currently readable without admin/token authentication.
