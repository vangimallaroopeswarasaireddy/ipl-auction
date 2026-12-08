# Frontend Architecture (`src/`)

**Author:** Vangimalla Roopeswara Sai Reddy  
**Stack:** React 19, Vite 6, React Router v7, Tailwind CSS v4, Lucide Icons, Framer Motion

---

## 1. Entry Point, Providers & Routing (`src/App.jsx`)

Top-level context composition:
```text
ThemeProvider -> BrowserRouter -> QuotaProvider -> ConnectionAlertProvider -> AuthProvider -> AuctionProvider
```

Code-split routes (`React.lazy` + `Suspense`):
- `/` — `LandingPage` (or `AdminPanel` when hostname starts with `admin.`)
- `/lobby/:id` — `Lobby` (team selection, AI bot management, solo conversion)
- `/auction/:id` — `AuctionRoom` (live WebSocket/solo bidding stage, TTS audio, timer sync)
- `/summary/:id` — `AuctionSummary` (final rosters, PNG squad export, AI tactical rating)
- `/players` — `PlayersDirectory`
- `/profile` — `ProfilePage` (preferences, notifications inbox, change password, franchise stats)
- `/guide`, `/about`, `/privacy`, `/terms`, `/credits`, `/admin`

---

## 2. State Management & Real-Time Flow

- **`AuthContext` (`src/contexts/AuthContext.jsx`):** Email/password auth, guest sessions, display name updates, `changePassword`, `forgotPassword`, and `resetPassword`.
- **`AuctionContext` (`src/contexts/AuctionContext.jsx`):** Connects to `/ws` via `connectRoomSocket()` for multiplayer auctions, normalizes snapshots (`normalizeBackendSnapshot`), synchronizes server clock drift (`getSyncedServerTime()`), and delegates `SOLO-*` device-local sessions to `localAuctionReducer`.
- **Shared Package (`shared/`):** Consumables (`IPL_PLAYERS`, `TEAMS`, `IPL_2027_RETENTIONS`, `getNextBidAmount`, `evaluateBotBid`) ensure web rules match the server and mobile apps.
