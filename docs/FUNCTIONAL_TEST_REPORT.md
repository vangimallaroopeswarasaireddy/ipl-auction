# Functional & Auction Engine Test Report (Section 16)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Automated Test Command:** `npm test` (`143 passed, 0 failed`) and `npm test --prefix server` (`4 passed, 0 failed`)

---

## 1. Auction Engine 14-Scenario Verification Matrix (`server/tests/integrationSuite.test.js`)

| # | Scenario | Observed Behavior & Assertion | Result |
| :--- | :--- | :--- | :--- |
| 1 | One user placing a bid | Opening bid sets `currentBid`, `highBidderTeamId`, resets `timerEndsAt` | Pass |
| 2 | Simultaneous bids from multiple users | `withRoomLock` + `SELECT ... FOR UPDATE` serializes concurrent requests; only one succeeds at equal target bid | Pass |
| 3 | Two teams bidding on same player | Second team outbids first; outbid notification queued in PostgreSQL `notifications` | Pass |
| 4 | Invalid bid submissions | Unjoined viewer (`403 NO_FRANCHISE`), negative/non-finite rejected | Pass |
| 5 | Bid below minimum allowed increment | Rejected with `400 BID_TOO_LOW` showing exact required minimum | Pass |
| 6 | Team with insufficient purse | **Bug discovered & fixed:** added budget check in `getSquadConstraintError()`; bids above remaining purse now return `400 CONSTRAINT_VIOLATION` | Pass |
| 7 | Simultaneous duplicate bid (`clientRequestId`) | **Bug discovered & fixed:** moved `dupCheck` inside `FOR UPDATE` lock; 2 concurrent identical keys store exactly 1 row (`{ duplicate: true }`) | Pass |
| 8 | User disconnecting mid-auction | Closing last room WS marks participant `is_online = FALSE` while preserving team, squad, and high bid | Pass |
| 9 | User reconnecting mid-auction | Reconnecting WS restores `is_online = TRUE` and delivers authoritative `room:snapshot` | Pass |
| 10 | Auction countdown reaching zero | `tickActiveAuctions()` settles expired bidding lot cleanly | Pass |
| 11 | Player marked as sold | Debits purse transactionally once (`bid_debit`), appends squad, creates `auction_results` row | Pass |
| 12 | Player remaining unsold | Unbid expired lot sets `status: 'unsold'`, `final_price_cr: 0`, zero purse deduction | Pass |
| 13 | Auction room ending early / closing | `/end` completes auction, persists `completed_at` and ratings, keeps all purses `>= 0` | Pass |
| 14 | Backend restarting mid-auction | Shutting down HTTP/WS instance #1 and booting instance #2 on shared DB preserves live lot, bids, and settlement (`getNextUnsoldPlayerIndex` final-lot `undefined` check also fixed) | Pass |
