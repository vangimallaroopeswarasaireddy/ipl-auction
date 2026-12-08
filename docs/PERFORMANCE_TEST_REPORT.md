# Performance Test Report (Section 16)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Environment:** Windows 11 x64 (`win32`), Node.js `v20.19.5`, embedded SQL engine `pg-mem@3.0.14` (local loopback)

> All backend numbers below were measured directly by executing `node server/scripts/benchmark.js`. External managed PostgreSQL network latency and physical mobile device cold-start timings remain to be measured in staging/device testing.

---

## 1. Backend API & WebSocket Benchmark (`node server/scripts/benchmark.js`)

**Scenario Scale:** `10` registered managers across Web/Android/iOS platforms, `10` concurrent WebSocket subscribers in active room, `5` simultaneous active rooms.

| Metric | Requests | Min (ms) | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `GET /health` | 100 | 0.65 | 1.04 | 0.86 | 1.89 | 2.46 | 2.49 |
| `GET /api/players?limit=50` | 100 | 4.01 | 5.06 | 4.85 | 6.23 | 8.86 | 11.89 |
| `POST /api/auctions/:id/bid` (atomic tx) | 20 | 8.80 | 10.28 | 9.69 | 11.68 | 17.95 | 17.95 |
| WebSocket 10-client fanout RTT (`bid:placed`) | 20 | 8.14 | 9.80 | 9.27 | 10.70 | 17.64 | 17.64 |

- **Server Process Memory:** RSS started at `118.49 MB` and ended at `125.91 MB` (`heapUsedEnd: 56.23 MB`).
- **WebSocket Reconnection & Presence:** Reconnect uses exponential backoff (`1s` capped at `10s`) in both `src/lib/backendClient.js` and `mobile/src/services/backendClient.ts`, with 15s client heartbeat pings syncing server clock offsets.

---

## 2. Web & Mobile Build Output Sizes

- **Web Vite Production Bundle (`npm run build` — `vite v6.4.6` in `5.38s`):**
  - `2241` modules transformed cleanly with route-level code splitting:
  - Core entry chunk `index-*.js`: `350.71 kB` (`79.64 kB` gzip)
  - `react-vendor-*.js`: `233.36 kB` (`74.67 kB` gzip)
  - Lazy route chunks: `AuctionRoom` `86.41 kB`, `AdminPanel` `62.93 kB`, `Lobby` `46.45 kB`, `AuctionSummary` `45.07 kB`, `ProfilePage` `14.75 kB`.
- **Mobile Hermes Export (`npx expo export --platform android --platform ios`):**
  - Android Hermes bytecode (`index-*.hbc`): `3.22 MB` (`1139` modules bundled in `9280ms`)
  - iOS Hermes bytecode (`index-*.hbc`): `3.21 MB` (`1144` modules bundled in `12493ms`)
