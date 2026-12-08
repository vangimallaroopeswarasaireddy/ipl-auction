# Real-Time WebSocket Events Protocol (`server/src/ws/socketServer.js`)

---

## 1. Connection & Security

- **Endpoint:** `ws(s)://<host>/ws?token=<JWT_ACCESS_TOKEN>&roomId=<OPTIONAL_ROOM_ID>`
- **Handshake Verification:** Unauthenticated upgrades (missing, expired, or invalid JWT) are rejected cleanly at upgrade with `HTTP 401 Unauthorized`.
- **Ban Enforcement:** On initial connection with `roomId` and on `room:join`, `isUserBannedInRoom(roomId, user.id)` checks both `auctions.settings.bannedUserIds` and `auction_participants.is_banned`. Banned users receive `{ type: 'error', code: 'BANNED', error: '...' }` and close code `4003`.
- **Rate Limit & Heartbeat:** Each socket tracks up to **60 frames per 10s** (`RATE_LIMIT` error above threshold) plus 30s server `ping`/`pong` keepalive pruning dead connections.

---

## 2. Client -> Server Messages

| Event `type` | Payload | Action |
| :--- | :--- | :--- |
| `ping` | `{}` | Returns `{ type: 'pong', serverTime }` for clock-drift sync |
| `room:join` | `{ roomId }` | Subscribes socket (unless banned) and emits immediate `room:snapshot` |
| `bid:place` | `{ roomId, amount?, clientRequestId? }` | Runs ACID transactional `placeBid()` and broadcasts state update |
| `lot:pass` | `{ roomId }` | Records pass vote for current lot via `votePass()` |
| `chat:send` | `{ roomId, text }` | Stores chat message and broadcasts `chat:message` to room subscribers |

---

## 3. Server -> Client Broadcast Events

| Event `type` | Trigger | Payload Shape |
| :--- | :--- | :--- |
| `pong` | Heartbeat response | `{ type: 'pong', serverTime }` |
| `room:snapshot` | Initial subscribe / `room:join` | `{ type: 'room:snapshot', roomId, serverTime, data }` |
| `room:updated` | Team selection, leave, settings, start, bots | `{ type: 'room:updated', roomId, serverTime, data }` |
| `bid:placed` | Atomic validated bid accepted | `{ type: 'bid:placed', roomId, serverTime, data }` |
| `lot:sold` | Lot finalized with winning team | `{ type: 'lot:sold', roomId, serverTime, data }` |
| `lot:unsold` | Lot finalized with no winning bids | `{ type: 'lot:unsold', roomId, serverTime, data }` |
| `lot:paused` | Host pauses active timer | `{ type: 'lot:paused', roomId, serverTime, data }` |
| `lot:resumed` | Host resumes paused lot timer | `{ type: 'lot:resumed', roomId, serverTime, data }` |
| `chat:message` | New room chat message | `{ type: 'chat:message', roomId, serverTime, data }` |
| `participant:kicked` | Host removes/bans participant | `{ type: 'participant:kicked', roomId, serverTime, data }` |
| `auction:completed` | Auction completed or ended early | `{ type: 'auction:completed', roomId, serverTime, data }` |
| `error` | Validation, ban (`BANNED`), or rate limit | `{ type: 'error', code, error }` |
