# Web Frontend WebSocket Integration (`src/lib/backendClient.js` & `src/contexts/AuctionContext.jsx`)

---

## 1. Connection & Reconnection (`connectRoomSocket`)

- Opens `wss://<host>/ws?token=<accessToken>&roomId=<roomId>` when entering `/lobby/:id` or `/auction/:id` for non-local rooms.
- Refreshes the JWT automatically before reconnecting if the access token expired while backgrounded.
- Uses exponential backoff (`1s` -> capped at `10s`) on unexpected socket closures (`onConnectionChange('reconnecting')`) and notifies `ConnectionAlertContext` if offline.
- Sends heartbeat `{ type: 'ping' }` every 15s and adjusts `serverTimeOffsetMs` from `pong` and server broadcast `serverTime` timestamps.

---

## 2. Event Consumption in `AuctionContext`

- `room:snapshot`, `room:updated`, `bid:placed`, `lot:sold`, `lot:unsold`, `lot:paused`, `lot:resumed`, and `auction:completed` flow through `normalizeBackendSnapshot()` so participant lists, purses, countdown `timerEndsAt`/`pausedRemainingMs`, and chat messages render consistently without duplicate client state.
- `error` frames with `code: 'BANNED'` surface ban redirects cleanly back to the landing hub.
