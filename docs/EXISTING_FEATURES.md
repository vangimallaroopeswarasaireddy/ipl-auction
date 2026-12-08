# IPL Auction — Existing Features Audit (`EXISTING_FEATURES.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy  
**Scope Audited:** End-to-end Web (`src/`), Backend (`server/`), Shared Engine (`shared/`), and Mobile (`mobile/`) features

---

## 1. Authentication & User Profiles

- **How it works today:**
  - **Web ([`AuthContext.jsx`](../src/contexts/AuthContext.jsx)) & Mobile ([`AuthContext.tsx`](../mobile/src/contexts/AuthContext.tsx)):** Support **Email/Password Registration**, **Email/Password Sign-In**, and **Guest Sign-In** backed by `server/src/routes/authRoutes.js` (`scrypt` salted password hashing, 15-minute JWT access tokens, 30-day SHA-256 hashed rotating refresh tokens).
  - **Mobile Fallback Guest Mode:** When `EXPO_PUBLIC_API_URL` is unset on Android/iOS, guest sign-in still works locally (`local_guest_<ts>`) to allow offline solo play.
  - **Synchronized User Profiles:** `user_profiles` stores `favorite_team_id`, `theme_preference` (`dark`/`light`), `notifications_enabled`, `preferred_platform`, `bio`, synced via `GET`/`PUT /api/users/profile`.

---

## 2. Game Modes, Franchises & 2027 Retentions

Implemented canonically in [`shared/branding.js`](../shared/branding.js), [`shared/data/teams.js`](../shared/data/teams.js), [`shared/data/retentions.js`](../shared/data/retentions.js), [`shared/data/players.js`](../shared/data/players.js), and [`shared/engine/auctionRules.js`](../shared/engine/auctionRules.js):

1. **Mini Auction (IPL 2027):** ₹130.00 Cr cap, 15–25 squad size, max 8 overseas, pre-loads official IPL 2027 retained squads (`IPL_2027_RETENTIONS`) via `calculateCustomTeamState()`, auctions the unassigned 100-player pool.
2. **Mega Auction:** ₹120.00 Cr purse, 15–25 squad size, max 8 overseas, randomized marquee/set player order (`generatePlayerOrder('mega')`).
3. **Classic XI (`sprint11`):** ₹90.00 Cr purse, exact 11-player playing XI, max 4 overseas.
4. **Mini Sprint (`sprint5`):** ₹60.00 Cr purse, 5-player blitz, max 2 overseas.
5. **All-Time Legends (`legends`):** ₹100.00 Cr purse, 15-player legend draft (`isLegend` players).

All 10 IPL franchises (`MI`, `CSK`, `RCB`, `KKR`, `DC`, `PBKS`, `RR`, `SRH`, `GT`, `LSG`) share identical colors, slogans, bot coach names, and retention deductions across Web, Android, and iOS.

---

## 3. Multiplayer Auction Rooms & Lobby Workflow

- **Create Room (`POST /api/auctions`):** Allocates unique 6-character code (`generateRoomCode()`), initializes host's franchise participant record and `team_purse_transactions` (`initial` + `retention_deduction`).
- **Public Lobby Directory (`GET /api/auctions/public`, `GET /api/auctions/stats`):** Lists active waiting public lobbies and platform room counts.
- **Join & Franchise Selection (`POST /api/auctions/:id/join`, `PATCH /api/auctions/:id/team`):** Enforces ban checks (`bannedUserIds`), allows seamless reconnect into live rooms, and lets waiting lobby managers switch unclaimed franchises cleanly.
- **Lobby Controls (`POST /api/auctions/:id/bots`, `DELETE /api/auctions/:id/bots/:participantId`, `POST /api/auctions/:id/kick`, `PATCH /api/auctions/:id/settings`):** Host can fill remaining seats with AI bots, remove individual bots, permanently kick/ban disruptive managers (freeing their franchise slot), adjust timer (`5..30`s) or privacy (`isPublic`), or cancel a waiting room.
- **Cloud-to-Solo Lobby Conversion:** If 1 human + bots clicks Start in Web `Lobby.jsx`, `convertLobbyToSolo()` converts the room cleanly to a local solo session *(currently needs legacy `rtdbInstance` cleanup; see `PROJECT_AUDIT.md`)*.

---

## 4. Real-Time Live Bidding, Timer & Settlement Engine

- **Bid Increment Rules (`getNextBidAmount`):** Deterministic tier steps (+₹0.20 Cr up to ₹5 Cr, +₹0.25 Cr from ₹5–10 Cr, +₹0.50 Cr above ₹10 Cr).
- **Server-Authoritative Validation & Row Locking (`auctionEngine.js -> placeBid`):**
  - Rejects bids when paused/expired, self-outbids (`highBidderId === bidderActorId`), insufficient remaining purse, or squad/overseas constraint violations (`getSquadConstraintError`).
  - Deduplicates repeated clicks via `UNIQUE (auction_id, client_request_id)` in PostgreSQL `bids`.
- **WebSocket Synchronization (`/ws`):** Broadcasts `room:snapshot`, `auction:started`, `bid:placed`, `lot:pass_voted`, `lot:sold`, `lot:unsold`, `lot:advanced`, `auction:paused`, `auction:completed`, `participant:kicked`, and `chat:message` with `serverTime` timestamps for client clock-drift alignment.
- **Consensus Pass (`POST /api/auctions/:id/pass`) & Host Pause/End (`POST /api/auctions/:id/pause`, `POST /api/auctions/:id/end`):** Allows unanimous human pass voting to accelerate stale lots, pause/resume preserving `pausedRemainingMs`, and early completion.
- **Voice Auctioneer & Live Chat (`AuctionRoom.jsx`, `TextChat.jsx`):** Browser SpeechSynthesis announcer + Giphy/text room chat + confetti celebrations.

---

## 5. Offline Solo Mode & AI Bots Engine

- **Bot Valuation (`shared/engine/botEngine.js -> evaluateBotBid`):** Evaluates player rating, base price, role balance, remaining budget buffer, and random clutch bluffing (`createSeededRng`). Runs server-side in `tickActiveAuctions()` for cloud bots and client-side in `createSoloBotLoop` / `localAuctionReducer` for Offline Solo.
- **Device-Local Solo Mode (`SOLO-XXXXXX`):** Runs completely offline in `localStorage` (Web) or `AsyncStorage` (Android/iOS) with two-tab `BroadcastChannel`/lease lock protection (`acquireSoloRoomLock`) and optional fast-forward simulation (`FAST_FORWARD`). Completed solo rooms sync once to PostgreSQL (`POST /api/auctions/solo/sync`) when signed in.

---

## 6. Post-Auction Summary, Tactical Squad Rating, History & Admin

- **Auction Summary & Poster Export (`AuctionSummary.jsx`, `SummaryScreen.tsx`):** Displays final rosters, purse spent, overseas count, department balance (`computeSquadDepartmentBalance`), and PNG roster poster export (`html-to-image` on Web).
- **Tactical Scout Rating (`SquadRating.jsx`, `GET/POST /api/auctions/:id/ai-rating`):** Evaluates qualified squads (`>= minPlayers`), disqualifies incomplete squads, persists `{ winner, teams, departmentRatings, generatedAt }` into PostgreSQL `auctions.ai_analysis`.
- **Players Pool Directory (`PlayersDirectory.jsx`, `PlayersScreen.tsx`):** Search, role/origin filter, retention viewer, and rating display (`role`, `type`, `rating`, `basePrice`).
- **History, Feedback & Admin Control Hub (`AdminPanel.jsx`):** User auction history (`GET`/`DELETE /api/users/history`), public feedback submission (`POST /api/feedback`), and role-protected admin overview, room deletion, and feedback moderation (`/api/admin/*`).
- **Push Notifications (Mobile):** Device permissions & Expo token registration (`POST /api/notifications/tokens`) + server-side dispatch on auction start / outbid alerts.
