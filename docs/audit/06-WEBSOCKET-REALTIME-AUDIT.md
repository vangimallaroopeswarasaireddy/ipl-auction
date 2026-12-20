# 06 — WebSocket & Real-Time Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (`liveBiddingSync.test.js`, `roomLifecycleAndPresence.test.js`, and 8-client `load_bench.mjs` pass standalone; 1 intermittent `fetch failed` flake observed once under `--experimental-test-coverage` run)

---

## 1. Inspected Implementation (`server/src/ws/socketServer.js`, 677 lines)

- JWT authentication verified on upgrade (`4001` close code for expired/invalid JWTs).
- Room eligibility check (`checkRoomJoinEligibility`) rejects missing rooms (`4004`), banned users (`4003`), and expired/offline rooms (`4010`).
- Ping/pong heartbeat intervals (`wsHeartbeatIntervalMs=10s`, `wsHeartbeatTimeoutMs=25s`), durable `room_connections` leases (`45s`, synced every `10s`), and reconnect grace (`4s`).
- Global activity listener fans out committed `SOLD` events to SSE (`GET /api/auctions/activity/stream`).

---

## 2. Verified Real-Time Tests

| Test Scenario | Source | Result |
| :--- | :--- | :--- |
| Cross-platform WS auth + atomic bidding + Web/Android/iOS purse sync | `integrationSuite.test.js` | **PASS** |
| Multi-browser bidding sync, outbid recovery, error validation, lot advance | `liveBiddingSync.test.js` | **PASS** |
| WS `bid:ack`, pause/resume sync, late team claim, `UNSOLD` omission | `liveBiddingSync.test.js` | **PASS** |
| 3-participant rapid simultaneous WS `bid:place`, pause/resume idempotency, brief disconnect & refresh recovery | `liveBiddingSync.test.js` | **PASS** |
| 5-min waiting room expiry, reconnect cancel, reject expired joins | `roomLifecycleAndPresence.test.js` | **PASS** |
| Creator offline auto-close, multi-tab support, restart persistence | `roomLifecycleAndPresence.test.js` | **PASS** |
| Active auction F5 grace, unattended auto-pause, acting host claim after 5m | `roomLifecycleAndPresence.test.js` | **PASS** |
| Heartbeat timeout, stale WS cleanup, expired JWT `4001`, crash reconciliation | `roomLifecycleAndPresence.test.js` | **PASS** (standalone `408ms`; **flaked once** under `--experimental-test-coverage` with `fetch failed` at line 601) |
| Two lobby users presence: `ONLINE` -> `RECONNECTING` -> `OFFLINE` + legacy column repair | `roomLifecycleAndPresence.test.js` | **PASS** |
| 8-way simultaneous bid race + 8 WS subscribers (`load_bench.mjs`) | Scratch benchmark | **PASS** (`8/8` HTTP `200`, `dbBidsCount=8`, `negativePurses=0`, all 8 WS sockets received broadcasts) |

---

## 3. Gaps & Coverage
- `server/src/ws/socketServer.js` coverage: **73.26% lines, 51.77% branches, 63.41% functions**. Uncovered error/ban/expiry close paths should get direct unit tests.
- Multi-instance Redis/Postgres pub/sub fan-out is not implemented (single-instance in-memory `rooms` Map; `room_connections` leases handle crash/restart state only).
- Real mobile cellular network switching and background/foreground OS suspension were **NOT TESTED**.
