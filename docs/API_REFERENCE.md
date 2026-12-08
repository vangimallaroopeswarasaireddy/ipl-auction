# IPL Auction — Backend REST API & WebSocket Reference

Author & Owner: **Vangimalla Roopeswara Sai Reddy**  
Base Server Implementation: `server/src/app.js`, `server/src/routes/*`, `server/src/ws/socketServer.js`

---

## Base URLs & Headers

- **REST Base URL:**
  - Local Dev: `http://localhost:4000` (Vite Web proxies `/api/*` and `/ws` automatically to `http://localhost:4000`)
  - Android Emulator: `http://10.0.2.2:4000`
  - iOS Simulator: `http://localhost:4000`
  - Production: `https://api.iplauctionlive.com`
- **OpenAPI / Swagger UI:** `GET /api/docs` (spec JSON at `GET /api/openapi.json`)
- **WebSocket Endpoint:** `ws(s)://<host>/ws?token=<accessToken>&roomId=<roomId>`
- **Authentication Header:** `Authorization: Bearer <accessToken>`
- **Rate Limits:** Default global rate limit `180 req/min`, authentication endpoints tightened to `25 req/min`, WebSocket frame guard `60 frames / 10s`.

---

## 1. Health & Operational Endpoints

| Method | Path | Auth | Description |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Returns `{ ok, status, database, uptimeSeconds, ws: { connectedClients, activeRoomsSubscribed }, serverTime }` |
| `GET` | `/api/docs` | Public | Interactive Swagger/OpenAPI 3.0 documentation explorer |
| `GET` | `/api/openapi.json` | Public | OpenAPI 3.0.3 JSON specification |
| `GET` | `/metrics` | Bearer (`admin` / `moderator`) | Runtime HTTP request/WS/uptime telemetry metrics |

---

## 2. Authentication & Session Management (`/api/auth`)

Implemented in `server/src/routes/authRoutes.js`. Uses salted `scrypt` password hashing, short-lived JWT access tokens, and DB-backed SHA-256 hashed rotating refresh tokens (`refresh_tokens` table) with automatic family revocation on token reuse.

| Method | Path | Body / Params | Auth | Response |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | `{ email, password, displayName, favoriteTeam?, platform? }` | Public | `201 { accessToken, refreshToken, expiresAt, user }` |
| `POST` | `/api/auth/login` | `{ email, password, deviceInfo? }` | Public | `200 { accessToken, refreshToken, expiresAt, user }` |
| `POST` | `/api/auth/guest` | `{ displayName?, platform? }` | Public | `201 { accessToken, refreshToken, expiresAt, user }` |
| `POST` | `/api/auth/refresh` | `{ refreshToken }` | Public | `200 { accessToken, refreshToken, expiresAt, user }` |
| `POST` | `/api/auth/logout` | `{ refreshToken? }` | Optional | `200 { success: true }` |
| `GET` | `/api/auth/me` | — | Bearer | `200 { user, profile }` |
| `POST` | `/api/auth/change-password` | `{ currentPassword, newPassword }` | Bearer | `200 { accessToken, refreshToken, expiresAt, user }` (revokes old sessions) |
| `POST` | `/api/auth/forgot-password` | `{ email }` | Public | `200 { success, message, devResetToken? }` (`devResetToken` non-prod only) |
| `POST` | `/api/auth/reset-password` | `{ email, resetToken, newPassword }` | Public | `200 { success, message }` |

---

## 3. Catalog, Franchises & Players (`/api/catalog`, `/api/teams`, `/api/players`)

Implemented in `server/src/routes/catalogRoutes.js`.

| Method | Path | Body / Params | Auth | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/catalog` | — | Public | Returns `{ modes, teams, players, retentions }` |
| `GET` | `/api/teams` | — | Public | All 10 IPL franchise configurations |
| `GET` | `/api/teams/:id` | Path `id` | Public | Franchise details, 2027 retentions & PostgreSQL stats |
| `GET` | `/api/players` | `?q=&role=&origin=&pool=&limit=&offset=` | Public | Searchable, filterable, paginated PostgreSQL player catalog |
| `GET` | `/api/players/:id` | Path `id` | Public | Single player profile + statistics row |
| `POST` | `/api/players` | Player payload | Admin (`admin`) | Insert a custom player into catalog |
| `PATCH` | `/api/players/:id` | Partial player fields | Admin (`admin`) | Update player base price, role, rating, or retention info |

---

## 4. User Profile, History, Push Tokens & Feedback (`/api/users`, `/api/notifications`, `/api/feedback`)

Implemented in `server/src/routes/userRoutes.js`.

| Method | Path | Body / Params | Auth | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/users/profile` | — | Bearer | User profile (`favorite_team_id`, `theme_preference`, `notifications_enabled`, `preferred_platform`, `bio`) |
| `PUT` | `/api/users/profile` | `{ displayName?, favoriteTeam?, themePreference?, notificationsEnabled?, preferredPlatform?, bio? }` | Bearer | Synchronize profile preferences across Web, Android & iOS |
| `GET` | `/api/users/history` | — | Bearer | User's past and active auction sessions + squads |
| `DELETE` | `/api/users/history/:participantId` | Path `participantId` | Bearer | Delete an owned history entry |
| `GET` | `/api/notifications` | — | Bearer | User's recent in-app notifications (`LIMIT 40`) |
| `PATCH` | `/api/notifications/:id/read` | Path `id` | Bearer | Mark notification read |
| `POST` | `/api/notifications/tokens` | `{ token, platform, deviceName?, enabled? }` | Bearer | Register Android/iOS Expo Push token |
| `DELETE` | `/api/notifications/tokens` | `?token=` or `{ token }` | Bearer | Unregister / disable device push token |
| `POST` | `/api/feedback` | `{ category?, rating?, message, email?, userName? }` | Optional | Store platform feedback into PostgreSQL `feedbacks` table |

---

## 5. Auctions & Real-Time Bidding (`/api/auctions`)

Implemented in `server/src/routes/auctionRoutes.js` and `server/src/services/auctionEngine.js`.  
All bidding mutations use `SELECT ... FOR UPDATE` row locks inside ACID transactions (`withTransaction`), verify franchise purses and overseas/squad caps server-side, prevent self-outbids and duplicate `clientRequestId` submissions, record immutable rows in `bids`, `auction_results`, and `team_purse_transactions`, and broadcast snapshots to all WebSocket subscribers.

| Method | Path | Body / Params | Auth | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/auctions/stats` | — | Public | `{ totalCount, activeCount }` |
| `GET` | `/api/auctions/public` | — | Public | Active waiting public rooms (`LIMIT 30`) |
| `POST` | `/api/auctions` | `{ auctionType, isPublic?, teamId?, bidTimerSec?, customRetainedIds? }` | Bearer | Create new multiplayer room + host franchise + purse ledger entry |
| `POST` | `/api/auctions/solo/sync` | Solo summary snapshot | Bearer | Persist completed device-local Solo Auction history to PostgreSQL |
| `GET` | `/api/auctions/:id` | Path `id` | Optional | Authoritative snapshot `{ serverTime, auction, participants, messages, recentBids, results }` |
| `POST` | `/api/auctions/:id/join` | `{ teamId? }` | Bearer | Join room (blocks banned users, idempotent reconnect, optional team claim) |
| `POST` | `/api/auctions/:id/leave` | — | Bearer | Leave waiting room (non-host) before auction starts |
| `PATCH` | `/api/auctions/:id/team` | `{ teamId }` | Bearer | Claim or switch franchise while waiting in lobby |
| `POST` | `/api/auctions/:id/kick` | `{ participantId?, userId? }` | Host | Kick & ban non-host participant, freeing their franchise slot |
| `PATCH` | `/api/auctions/:id/settings` | `{ isPublic?, bidTimerSec?, status? }` | Host | Update privacy, bid timer (`5..30`s), or cancel waiting lobby |
| `POST` | `/api/auctions/:id/bots` | — | Host | Fill unclaimed franchise slots with autonomous AI bots |
| `DELETE` | `/api/auctions/:id/bots/:participantId` | Path ids | Host | Remove a bot franchise from lobby |
| `POST` | `/api/auctions/:id/start` | — | Host | Generate player order and launch live lot #1 (`status: 'active'`) |
| `POST` | `/api/auctions/:id/bid` | `{ amount?, clientRequestId? }` | Bearer | Place atomic validated bid (idempotent by `clientRequestId`) |
| `POST` | `/api/auctions/:id/pass` | — | Bearer | Cast consensus pass vote on active lot |
| `POST` | `/api/auctions/:id/pause` | — | Host | Toggle live lot pause / resume preserving remaining timer |
| `POST` | `/api/auctions/:id/end` | — | Host | Complete auction early and persist squad evaluations |
| `POST` | `/api/auctions/:id/messages` | `{ text }` | Bearer | Send room chat message (`chat:message` WS broadcast) |
| `GET` | `/api/auctions/:id/ai-rating` | Path `id` | Optional | Fetch cached squad tactical rating `{ analysis }` |
| `POST` | `/api/auctions/:id/ai-rating` | `{ force? }` | Host | Run tactical squad analysis across completed teams & persist to `ai_analysis` |

---

## 6. Role-Based Admin Endpoints (`/api/admin`)

Implemented in `server/src/routes/adminRoutes.js`. Requires authenticated user with `admin` or `moderator` RBAC role (plus permission checks per action).

| Method | Path | Body / Params | Required Role / Permission |
| :--- | :--- | :--- | :--- |
| `GET` | `/api/admin/overview` | — | `admin` / `moderator` |
| `GET` | `/api/admin/auctions` | — | `admin` / `moderator` |
| `DELETE` | `/api/admin/auctions/:id` | Path `id` | Permission `auctions:moderate` |
| `GET` | `/api/admin/feedbacks` | — | `admin` / `moderator` |
| `PATCH` | `/api/admin/feedbacks/:id` | `{ status }` | Permission `feedback:manage` |
| `DELETE` | `/api/admin/feedbacks/:id` | Path `id` | Permission `feedback:manage` |
| `GET` | `/api/admin/users` | — | `admin` |
| `PATCH` | `/api/admin/users/:id/role` | `{ role }` | `admin` |
| `GET` | `/api/admin/settings` | — | `admin` / `moderator` |
| `PATCH` | `/api/admin/settings` | `{ key, value, description? }` | `admin` (`settings:manage`) |
| `GET` | `/api/admin/audit-logs` | — | `admin` / `moderator` |

---

## 7. Real-Time WebSocket Protocol (`/ws`)

Implemented in `server/src/ws/socketServer.js`.  
Upgrade requests MUST present `?token=<JWT access token>` (unauthenticated upgrades fail with `HTTP 401`).

### Client -> Server Frames

- `{ "type": "ping" }` — Heartbeat & clock drift sync
- `{ "type": "room:join", "roomId": "<roomId>" }` — Subscribe socket to room & receive immediate `room:snapshot`
- `{ "type": "bid:place", "roomId": "<roomId>", "amount?": 4.5, "clientRequestId": "<uuid>" }`
- `{ "type": "lot:pass", "roomId": "<roomId>" }`
- `{ "type": "chat:send", "roomId": "<roomId>", "text": "Great pick!" }`

### Server -> Client Frames

All server events include `serverTime` (epoch milliseconds) so Web, Android, and iOS synchronize countdown timers within milliseconds.

- `pong`: `{ type: "pong", serverTime }`
- `room:snapshot` / `room:updated`: full room snapshot `{ serverTime, data: { auction, participants, messages, recentBids, results } }`
- `auction:started`, `bid:placed`, `lot:pass_voted`, `lot:sold`, `lot:unsold`, `lot:advanced`, `auction:paused`, `auction:completed`: authoritative snapshots broadcast simultaneously to all connected Web, Android, and iOS clients in that room
- `participant:kicked`: `{ type: "participant:kicked", roomId, serverTime, data: { participantId, userId, teamId } }`
- `chat:message`: `{ type: "chat:message", roomId, serverTime, data: { id, sender, senderId, teamId, type, text, timestamp } }`
- `error`: `{ type: "error", code, error }`
