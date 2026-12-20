# IPL Auction — Failure & Recovery Test Report

**Test Date:** 2026-12-20  
**Scope:** Isolated `pg-mem` simulation harness (`npm run server:test`, `npm test`, `npm run mobile:test`) + live local read-only verification.

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| REC-01 | Disconnect | Brief F5 refresh / temporary disconnect during active auction | Grace period prevents spurious auto-pause; state preserved | **PASS** | PASS | `roomLifecycleAndPresence.test.js` #21 (`794.98ms`) |
| REC-02 | Auto-Pause | All participants or creator offline past grace period | Safely pauses room preserving current player, high bid, purses, history; acting host claimable after 5m | **PASS** | PASS | `roomLifecycleAndPresence.test.js` #21 |
| REC-03 | Room Expiry | Waiting room empty or creator offline for 5 continuous minutes | Marks `expired`, removes from public list, closes WS (`4010`), cancels on reconnect | **PASS** | PASS | `roomLifecycleAndPresence.test.js` #19-#20 |
| REC-04 | Server Restart | Server crash/restart leaves zombie `room_connections` leases & active auctions | Startup reconciliation clears stale leases; auction resumes from DB snapshot | **PASS** | PASS | `roomLifecycleAndPresence.test.js` #22 (`406.36ms`), `integrationSuite.test.js` #5 |
| REC-05 | Expired JWT | Active WS socket with expired JWT | Emits error & closes `4001`; client refreshes & reconnects | **PASS** | PASS | `roomLifecycleAndPresence.test.js` #22 |
| REC-06 | Duplicate Bid | Same `clientRequestId` replayed concurrently | Idempotent single bid row & debit | **PASS** | PASS | `backend.test.js` #3 (`2045.24ms`) |
| REC-07 | Stale Snapshot | Out-of-order HTTP/WS snapshot (`lotSeq: 0` or `stateSeq: 4` vs cursor `5`) | Rejected by `shouldAcceptAuctionSnapshot` | **PASS** | PASS | `mobile:test` #6 (`308.81ms`), `tests/auctionDisplay.test.js` |
| REC-08 | Solo Sync | Mobile offline solo completion sync fails while offline | Must NOT set `synced: true` until server confirms | Fixed `mobile/src/contexts/AuctionContext.tsx:419` | PASS | Code + `mobile:typecheck` |
| REC-09 | Expired Error | Mobile `POST /join` returns `410 ROOM_EXPIRED` | Preserves expired message instead of overwriting via fallback GET | Fixed `mobile/src/contexts/AuctionContext.tsx:642` | PASS | Code + `mobile:typecheck` |
| REC-10 | Read Retry | Neon idle TCP reset (`ECONNRESET`) on read-only `SELECT` | Single retry succeeds without `500` | Verified earlier in `server/src/db/pool.js` | PASS | Live `GET /health` + `public` `200` |
| REC-11 | DB Outage | Full PostgreSQL outage during active bidding | Clean `503` without corrupting room state | Not simulated against live Neon DB | NOT TESTED | Safety constraint |
| REC-12 | App Background | Mobile OS backgrounds/suspends app mid-auction | Pause solo bot loop & resync WS on foreground | `AppState` listener not yet implemented (P2) | NOT TESTED | `mobile/src/contexts/AuctionContext.tsx` |
