# 07 — Auction Business Logic Audit

**Audit Date:** 2026-12-20  
**Overall Phase Status:** **PASS** (automated unit/integration tests pass; fixed Solo-mode `mgr.dispatch` crash, dead `PASS_LOT` dispatch, transient Neon `ECONNRESET` retries, and implemented 9 named AI bots with Zigzag bidding strategy)

---

## 1. Verified Rules & Engine Tests

| Area | Verification Suite | Status |
| :--- | :--- | :--- |
| Five auction modes (Mini 2027 ₹130 Cr, Mega ₹120 Cr, Classic XI ₹90 Cr, Sprint ₹60 Cr, Legends ₹100 Cr) | `sharedBackendAndBranding.test.js`, `miniAuctionRetentions.test.js` | **PASS** |
| Concurrent bidding, minimum increment, self-outbid rejection, expired timer rejection, duplicate player in squad rejection | `tests/auctionCorrectness.test.js`, `server/tests/integrationSuite.test.js` | **PASS** |
| Purse precision (`r2`), non-negative purse DB constraint, idempotent sale finalization | `tests/auctionCorrectness.test.js`, `server/tests/integrationSuite.test.js` | **PASS** |
| Unsold lot handling (no purse deduction, omitted from `SOLD` signings feed) | `tests/signingsFeed.test.js`, `server/tests/integrationSuite.test.js` | **PASS** |
| Partial write failure recovery, `advanceToNextPlayer` atomicity, stale recovery protection | `tests/auctionCorrectness.test.js` | **PASS** |
| Offline Solo mode + 9 named AI bots + two-tab lease lock + zero cloud calls | `tests/localSoloEngine.test.js`, `tests/botSimulation.test.js`, `tests/soloConnectionHandling.test.js` (`147/147` web tests pass) | **PASS** |
| Multiplayer room stays bot-free; `POST /api/auctions/:id/bots` assigns exact 9 named bots idempotently | `server/tests/integrationSuite.test.js` (`16/16` server tests pass) | **PASS** |
| Live server restart recovery & countdown synchronization | `server/tests/integrationSuite.test.js`, `tests/auctionCountdown.test.js` | **PASS** |
| Simultaneous 8-user bid race (`load_bench.mjs`) | Scratch benchmark (`pg-mem`) | **PASS** (`dbBidsCount=8`, `negativePurses=0`) |

---

## 2. Named AI Bots & Zigzag Bidding Audit (2026-12-20)

| AI Bot | Assigned Personality | Key Code |
| :--- | :--- | :--- |
| `Sai` | Zigzag strategist (`aggressive` ↔ `cautious` phase alternation) | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Santhosh` | Aggressive bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Vishnu` | Conservative bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Manish` | Balanced bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Shankar` | Specialist bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Karthik` | Strategic bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Jashwanth` | Competitive bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Rohan` | Budget-focused bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |
| `Phani` | Adaptive bidder | `shared/data/teams.js`, `shared/engine/botEngine.js` |

- **Unique Assignment & Idempotency:** `assignAiBotsToTeams` guarantees all 9 exact names are assigned to the 9 unclaimed franchises with zero duplicate names and zero duplicate teams, regardless of which franchise the human selects (`MI`, `CSK`, `LSG`, etc.). `server/src/services/auctionEngine.js` keeps normal multiplayer rooms bot-free unless the host invokes `Fill Bots`, using `ON CONFLICT (auction_id, team_id) DO NOTHING`.
- **Natural Activity & Lobby Entry:** Solo AI room creation starts in `'waiting'` status and opens `/lobby/SOLO-... ?server=local` so all 9 named bots and strategies are visible before starting. During live bidding, `BOT_THINKING` shows `<Name> (<TEAM>) is thinking...`, `BOT_BID`/`PLACE_BID` emit `placed a bid` / `increased the bid` / `passed on this player` / `has reached his bidding limit` messages and populate `recentBids` for Lot Bidding History, and `PASS_LOT` delegates cleanly to `SKIP_LOT`.
- **Constraints Enforced:** All 9 personalities (including Zigzag `aggressive`/`cautious` swings) strictly enforce self-outbid prevention, squad cap, overseas quota, soft role cap, remaining purse, and per-slot reserve (`₹0.30 Cr`, `₹0.45 Cr` for `Rohan`).

---

## 3. Bugs Found & Fixed
- **Bug (`BUG-SOLO-01`, P1):** Opening `/auction/SOLO-DRZBEW` threw `TypeError: mgr.dispatch is not a function` in `src/contexts/AuctionContext.jsx:354` — fixed by calling `mgr.updateState(action)` + regression test in `tests/soloConnectionHandling.test.js`.
- **Bug (`BUG-SOLO-02`, P2):** Clicking `PASS` in a local Solo AI room dispatched `PASS_LOT`, which hit `default: return state` in `localAuctionReducer.js` — fixed by aliasing `case 'PASS_LOT':` to `case 'SKIP_LOT':` + regression test in `tests/localSoloEngine.test.js`.
- **Bug (`BUG-NET-500`, P2):** Empty-body proxy `500` responses during `node --watch` restarts (`ECONNREFUSED`) and transient Neon idle TCP resets (`ECONNRESET`) surfaced raw `Request failed (500)` — added single read-only `SELECT` retry on transient socket errors in `server/src/db/pool.js` and a clearer `5xx` fallback message in `src/lib/backendClient.js`.

---

## 4. Verification Totals (2026-12-20)
- `npm run lint`: **PASS** (exit `0`)
- `npm test`: **`147/147` PASS** (`0` fail, `0` skipped, `2,776.49ms`)
- `npm run server:test`: **`16/16` PASS** (`0` fail, `0` skipped, `5,179.73ms`)
- `npm run build`: **PASS** (`2,246` modules, `15.26s`)
- `npm run mobile:typecheck`: **PASS** (exit `0`)

---

## 5. Remaining Gaps
- Live multi-user browser E2E against a dedicated staging DB (not run against the connected Neon DB) and `npm run server:test` coverage refresh after the new AI bot additions remain pending.
