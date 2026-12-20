# AI Bot Management Guide

- **Component:** `src/components/admin/AiBotsView.jsx`
- **Endpoints:** `GET /api/admin/ai-bots`, `PATCH /api/admin/ai-bots/:botName`
- **Database Table:** `ai_bot_configs` (migration `008_admin_platform.sql`)
- **Exact 9 Named Bots:** `Sai` (Zigzag strategist), `Santhosh` (Aggressive bidder), `Vishnu` (Conservative bidder), `Manish` (Balanced bidder), `Shankar` (Specialist bidder), `Karthik` (Strategic bidder), `Jashwanth` (Competitive bidder), `Rohan` (Budget-focused bidder), `Phani` (Adaptive bidder).
- **Capabilities:** Real PostgreSQL stats (`appearances`, `bidsPlaced`, `playersWon`, virtual `virtualSpentCr`), enable/disable switch, difficulty (`easy`/`medium`/`hard`), and `maxCapPercent` (`0.10`–`0.65`) — all changes audited.
- **Safety & Live Wiring:** `server/src/services/auctionEngine.js` `tickActiveAuctions()` queries `ai_bot_configs` and the global `ai_bots_enabled` setting (with safe fallback for pre-`008` databases), skips AI bidding when globally disabled or when an individual bot is disabled, and scales `effectiveBudget` using `difficulty` (`easy`: `0.85`, `medium`: `1.0`, `hard`: `1.05`) and `max_cap_percent`. Verified end-to-end in `server/tests/adminPlatform.test.js` #4 (`ai_bots_enabled: false` -> `0` bids; all 9 disabled -> `0` bids; `Sai` re-enabled -> `Sai` places a real bid). Admin controls never fabricate bids or bypass the authoritative auction engine.
