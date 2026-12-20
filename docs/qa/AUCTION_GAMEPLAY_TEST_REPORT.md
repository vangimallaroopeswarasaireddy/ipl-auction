# IPL Auction — Auction Gameplay & Business Rules Test Report

**Engines Verified:** Authoritative backend (`server/src/services/auctionEngine.js`), shared rules (`shared/engine/auctionRules.js`, `auctionDisplay.js`, `auctionTransactions.js`, `localAuctionReducer.js`), Web & Mobile rule suites.  
**Test Date:** 2026-12-20

## 1. Executed Gameplay & Rule Test Matrix

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| GP-01 | Full Game | Human (`MI`) + 9 named AI bots in `sprint5` room, `fillBots` -> `start` -> `tickActiveAuctions` -> bid validation -> auto-settle -> `end` | All 10 unique teams, real AI bids, sold/unsold settle, exact purse (`60 Cr`) conservation, 0 duplicate results | **PASS** | PASS | `qaMasterSuite.test.js` `QA-GAME-01` (`396.22ms`) |
| GP-02 | 14-Scenario | Concurrency, constraints, disconnect/reconnect, countdown tick, sold/unsold, restart recovery | All 14 backend auction invariants hold | **PASS** | PASS | `integrationSuite.test.js` #5 (`850.25ms`) |
| GP-03 | Multi-Browser | Outbid recovery, error validation, pause/resume, late team claim, lot 2 advancement | Consistent state across clients | **PASS** | PASS | `liveBiddingSync.test.js` #9-#11 |
| GP-04 | Shared Rules | Concurrent optimistic retry, exact 2-decimal purse math, self-outbid rejection, expired timer rejection, squad-cap & overseas-cap enforcement, duplicate player guard | `147/147` web/shared unit tests pass | **PASS** | PASS | `npm test` (`2855.98ms`) |
| GP-05 | Mini 2027 | Retained squads, purse refunds on release, zero duplicates, flat 100-player unassigned order | `16/16` mini-retention tests pass | **PASS** | PASS | `tests/miniAuctionRetentions.test.js` inside `npm test` |
| GP-06 | Mobile Rules | Offline solo init, bidding increments, pause/resume, `PASS_LOT`, `recentBids`, snapshot ordering (`lotSeq`, `stateSeq`, `bidSeq`) | `6/6` mobile shared-engine tests pass | **PASS** | PASS | `npm run mobile:test` (`308.81ms`) |
| GP-07 | Bot-Free Lobby | Multiplayer room stays bot-free by default until host invokes `fillBots` | `0` bots on create; `9` bots after `fillBots` | **PASS** | PASS | `integrationSuite.test.js` #8 (`231.65ms`) |
| GP-08 | Live Mutate | `fillBots` / `removeBot` called while room is `active` | Rejected with `409 INVALID_STATE` | Fixed -> **PASS** | PASS | `qaMasterSuite.test.js` `QA-SEC-04` |
| GP-09 | Boundary | Human reserve-purse validation & `votePass` offline-human deadlock | Reserve purse enforced; offline human doesn't block pass | Not enforced yet for humans / offline pass (logged P2) | FAIL | `auctionEngine.js:1909,2165` |
| GP-10 | Live Browser | Full manual human+guest E2E game on live `localhost:5173` + Neon DB | End-to-end UI playthrough | **NOT TESTED** against live Neon DB to protect existing records; run on staging DB | NOT TESTED | Safety constraint |
