# IPL Auction — Unified Web, Android & iOS Architecture (`WEB_MOBILE_ARCHITECTURE.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy

---

## 1. Shared Domain Package (`shared/`)

Both the Web SPA (`src/`) and Expo Mobile App (`mobile/`) share one canonical engine via `shared/`:
- **Rules & Financial Math ([`auctionRules.js`](../shared/engine/auctionRules.js), [`auctionDisplay.js`](../shared/engine/auctionDisplay.js)):** `getNextBidAmount`, `getSquadConstraintError`, `calculateCustomTeamState`, `r2` decimal precision, `generatePlayerOrder`.
- **AI Bidding Engine ([`botEngine.js`](../shared/engine/botEngine.js), [`botSimulation.js`](../shared/engine/botSimulation.js)):** `evaluateBotBid` shared simultaneously by the backend live ticker (`server/src/services/auctionEngine.js`) and client offline solo loops (`localAuctionReducer.js`).
- **Master Datasets ([`players.js`](../shared/data/players.js), [`retentions.js`](../shared/data/retentions.js), [`teams.js`](../shared/data/teams.js), [`branding.js`](../shared/branding.js)):** Canonical 10 franchises, IPL 2027 retentions, player attributes (`role`, `type`, `rating`, `basePrice`), and developer identity metadata.

---

## 2. Backend REST & Real-Time WebSocket Architecture (`server/`)

```mermaid
sequenceDiagram
    participant Web as Web Browser
    participant Mob as Android / iOS App
    participant API as Express REST + ws Hub
    participant DB as PostgreSQL (ACID)

    Web->>API: GET /ws?token=JWT&roomId=AB12CD
    Mob->>API: GET /ws?token=JWT&roomId=AB12CD
    API-->>Web: room:snapshot (serverTime)
    API-->>Mob: room:snapshot (serverTime)

    Mob->>API: POST /api/auctions/AB12CD/bid { amount, clientRequestId }
    API->>DB: BEGIN -> SELECT ... FOR UPDATE (auctions)
    API->>DB: Validate purse, limits, increment -> INSERT bids -> UPDATE live_state
    DB-->>API: COMMIT
    API-->>Mob: 200 OK (snapshot)
    API-->>Web: WS bid:placed (serverTime + fresh snapshot)
    API-->>Mob: WS bid:placed (serverTime + fresh snapshot)
```

### Real-Time Design Properties
- **Unified Wire Protocol (`/ws`):** Uses standard RFC 6455 WebSockets (`ws`) supported natively by browsers and React Native (`global.WebSocket`) with zero extra vendor SDK overhead.
- **Heartbeat & Clock Offset Calibration:** Clients ping `{"type":"ping"}` every 15s and update `serverTimeOffsetMs = msg.serverTime - Date.now()` on every REST and WS frame so auction countdown rings match within milliseconds across Web, Android, and iOS.
- **Idempotency + Fallback:** Mutations (`placeBid`, `votePass`, `selectTeam`) accept `clientRequestId` over REST or WS; exponential reconnect backoff (`1s -> 2s -> 4s -> 10s`) restores subscriptions seamlessly on cellular handoffs.

---

## 3. React Native + Expo Mobile Architecture (`mobile/`)

- **Universal Form-Factor UI (`ThemeProvider.tsx`):** `useResponsive()` detects tablet viewports (`>= 768px` width for iPad & Android tablets) to render split-pane desktop-like dashboards/arenas, while phones receive thumb-friendly single-column tabs; supports runtime Dark/Light mode persisted to AsyncStorage & PostgreSQL.
- **Navigation (`App.tsx`):** Native Stack + Bottom Tabs (`Dashboard`, `Players`, `Teams`, `ProfileSettings`) + live screens (`LobbyScreen`, `AuctionArenaScreen`, `SummaryScreen`) + `AuthScreen`.
- **Network Resilience & Offline Solo:**
  - `NetworkContext.tsx` (`@react-native-community/netinfo`) surfaces live offline indicators and reconnect triggers.
  - Device-local Offline Solo mode stores full auction states in `AsyncStorage` (`localStorageEngine.ts`) and uploads finished results via `POST /api/auctions/solo/sync` once connectivity returns.
- **Push Notifications (`notifications.ts`):** Registers Android notification channels (`auction-alerts`), obtains Expo push tokens synced to PostgreSQL `push_tokens`, and triggers local/remote alerts when lots start or users are outbid.
- **Native Packaging Readiness (`app.config.ts`, `eas.json`):** Configured with bundle ID `app.iplauction.mobile` (`supportsTablet: true` on iOS; `NOTIFICATIONS`, `INTERNET` permissions on Android) ready for EAS `preview-apk`, Google Play AAB (`production`), and App Store IPA distribution once EAS credentials & domain env vars are connected.
