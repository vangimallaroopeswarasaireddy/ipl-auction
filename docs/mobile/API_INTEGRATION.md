# Mobile API & WebSocket Integration Contract

All mobile REST requests go through `mobile/src/services/backendClient.ts` (`apiFetch`) with automatic `Authorization: Bearer <accessToken>`, `X-IPL-Auction-Client: ipl-auction-android|ios`, 10s request timeout, and rotating 401 refresh via `POST /api/auth/refresh`.

---

## 1. REST Endpoints Used

| Feature | Method & Path | Notes |
| :--- | :--- | :--- |
| Register | `POST /api/auth/register` | Creates user + returns access/refresh JWT |
| Login | `POST /api/auth/login` | `deviceInfo: mobile-android\|ios` |
| Guest Sign-In | `POST /api/auth/guest` | Real DB guest session when `EXPO_PUBLIC_API_URL` is set |
| Refresh Token | `POST /api/auth/refresh` | Single-flight rotating refresh |
| Session Check | `GET /api/auth/me` | Hydrates current user & `hasPassword` |
| Logout | `POST /api/auth/logout` | Revokes refresh token |
| Password Reset | `POST /api/auth/forgot-password` / `reset-password` | 8-char reset code flow |
| Change Password | `POST /api/auth/change-password` | Rotates tokens |
| Public Rooms | `GET /api/auctions/public` | Cached 10s in `AsyncStorage` |
| Create Room | `POST /api/auctions` | Normal (`isPublic: true/false`, 0 bots) or AI Cloud (`isPublic: false` + `/bots`) |
| Fill 9 Named AI Bots | `POST /api/auctions/:id/bots` | Adds `Sai`, `Santhosh`, `Vishnu`, `Manish`, `Shankar`, `Karthik`, `Jashwanth`, `Rohan`, `Phani` idempotently |
| Remove Bot | `DELETE /api/auctions/:id/bots/:participantId` | Host only |
| Join / Fetch Room | `POST /api/auctions/:id/join`, `GET /api/auctions/:id` | Returns `auction`, `participants`, `messages`, `recentBids`, `results` |
| Claim Team | `PATCH /api/auctions/:id/team` | Prevents duplicate assignments |
| Start Auction | `POST /api/auctions/:id/start` | Host only, ≥ 2 teams |
| Place Bid | `POST /api/auctions/:id/bid` | Fallback when WS unavailable; idempotent via `clientRequestId` |
| Vote Pass | `POST /api/auctions/:id/pass` | Multi-human pass consensus |
| Pause / Resume | `POST /api/auctions/:id/pause` | Host only (`action: pause\|resume`) |
| Claim Acting Host | `POST /api/auctions/:id/claim-host` | After 5m creator disconnect |
| End Early | `POST /api/auctions/:id/end` | Host only |
| Chat | `POST /api/auctions/:id/messages` | Fallback when WS offline |
| AI Squad Rating | `POST /api/auctions/:id/ai-rating` | Server-computed department scores |
| User History & Profile | `GET /api/users/history`, `GET/PUT /api/users/profile` | Syncs favorite team, theme, notifications |
| Delete Account | `DELETE /api/users/me` | Password for password accounts; `confirm: "DELETE"` for Guest/Google |
| Push Tokens & Inbox | `POST/DELETE /api/notifications/tokens`, `GET /api/notifications`, `PATCH /api/notifications/:id/read` | Expo push registration |
| Catalog | `GET /api/teams/:id`, `GET /api/players/:id` | Details sheets |
| Feedback | `POST /api/feedback` | In-app support/feedback |

---

## 2. WebSocket Protocol (`/ws`)

- Connection URL: `${WS_BASE_URL}/ws?token=<JWT>&roomId=<ID>&platform=android|ios`
- Heartbeat: client sends `{ type: "ping" }` every 15s; closes with code `4002` if no `pong` in 35s.
- Automatic JWT refresh: refreshes token 60s before expiry via `{ type: "auth:refresh", token }`.
- Reconnect backoff: exponential `1s → 2s → 4s → 8s → 10s`, immediately re-syncing `GET /api/auctions/:id` upon reconnect.
- Terminal close codes (`4010` expired/cancelled, `4003` forbidden, `4004` not found) stop reconnects cleanly.
- Fast-path request/ack frames:
  - `bid:place` → `bid:ack` / `error` (matched by `clientRequestId`, 4.5s timeout, automatic REST fallback + DB reconciliation on timeout)
  - `auction:pause` → `pause:ack` / `error`
  - `chat:send` → broadcast `chat:message`
- Server broadcast events: `room:snapshot`, `room:updated`, `presence:updated`, `auction:started`, `auction:paused`, `room:expired`, `participant:kicked`, `chat:message`.

---

## 3. Error Handling

- Empty-body `5xx` proxy/server failures surface `"Backend server temporarily unavailable (500). Please retry in a moment."` instead of a cryptic `Request failed (500)`.
- `401` triggers one single-flight refresh before retrying; failed refresh clears tokens cleanly.
- `409` conflict codes (`BID_TOO_LOW`, `OUTBID_BY_HIGHER_BID`, `LOT_CLOSED`, `AUCTION_PAUSED`, `AUCTION_ENDED`) trigger automatic `GET /api/auctions/:id` resync.
