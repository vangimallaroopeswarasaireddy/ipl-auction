# IPL Auction — WebSocket & Real-Time Test Report

**Protocol Tested:** `ws` v8.18.1 over `/ws?token=<JWT>&roomId=<CODE>` inside isolated `pg-mem` HTTP+WS test harness (`npm run server:test`, `23/23` PASS).  
**Test Date:** 2026-12-20

## 1. Executed WebSocket Test Table

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| WS-01 | Auth | Unauthenticated WS upgrade rejected | Rejected with `401` | Passed | PASS | `backend.test.js` #3 (`2045.24ms`) |
| WS-02 | Bidding | Cross-platform Web/Android/iOS atomic `bid:place` + `bid:ack` + ledger sync | All clients receive identical snapshot & `bidSeq` | Passed | PASS | `backend.test.js` #3, `liveBiddingSync.test.js` #9-#11 |
| WS-03 | Concurrency | 3-participant rapid simultaneous WS bids + explicit `auction:pause`/`resume` idempotency | Deterministic winner, no stale overwrite | Passed | PASS | `liveBiddingSync.test.js` #11 (`673.07ms`) |
| WS-04 | Kick Isolation | Kicked participant's active WS socket closed immediately | Socket closed (`4003`), stops receiving room broadcasts | Fixed in `socketServer.js` (`closeUserRoomSockets`) -> **PASS** | PASS | `qaMasterSuite.test.js` `QA-SEC-04` (`544.02ms`) |
| WS-05 | Lifecycle | 5m waiting room expiry & creator-offline auto-close (`4010`) + reconnect cancels | Closes sockets cleanly, preserves history | Passed | PASS | `roomLifecycleAndPresence.test.js` #19-#20 |
| WS-06 | Presence | Multi-tab online status, F5 reconnect grace, `RECONNECTING` -> `OFFLINE` | One tab closing keeps user `online`; last tab enters grace | Passed | PASS | `roomLifecycleAndPresence.test.js` #21, #23 |
| WS-07 | Heartbeat | Stale WS cleanup, expired JWT close (`4001`), server crash zombie lease reconciliation | Stale sockets terminated, DB leases cleaned | Passed | PASS | `roomLifecycleAndPresence.test.js` #22 (`~384ms`) |
| WS-08 | Payload Cap | `WebSocketServer` `maxPayload` cap | Limit frame size to prevent OOM DoS | Added `maxPayload: 64 * 1024` in `socketServer.js:7` | PASS | Code verified + WS suite green |
| WS-09 | Live Feed | SSE `/api/auctions/activity/stream` pushed `SOLD` only, no Room ID, deduped | No `UNSOLD` or pending lots emitted | Passed (`pg-mem` + live `/` browser confirmed) | PASS | `integrationSuite.test.js` #7 + live `/` |
| WS-10 | Hardening | WS `Origin` check, per-IP connection cap, JWT moved off query string | Strict WS upgrade origin & ticket auth | Open P1/P2 backlog (requires client+server coordinated protocol change) | NOT TESTED | `socketServer.js:342-384` |
| WS-11 | Real Network | Cellular switching / NAT drop on physical Android/iOS devices | Seamless reconnect & snapshot resync | Requires physical mobile hardware | BLOCKED | No device attached |
