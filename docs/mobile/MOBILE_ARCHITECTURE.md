# IPL Auction Mobile Architecture (Android & iOS)

**Project:** IPL Auction (v2.0.0)  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Stack:** React Native `0.76.7` + Expo SDK `~52.0.37` + TypeScript `~5.3.3` + React Navigation v7  

---

## 1. Repository Layout (Adapted to Existing Monorepo)

Rather than duplicating business logic or creating a separate backend, `mobile/` sits beside the web app (`src/`), shared engine (`shared/`), and authoritative Node.js/Express/WebSocket/PostgreSQL backend (`server/`):

```text
ipl-auction/
├── shared/                     # Shared JS business rules, player catalog, 9 AI bots & Zigzag engine
│   ├── data/                   # teams.js (AI_BOT_ROSTER), players.js, retentions.js, slogans.js
│   └── engine/                 # auctionRules, auctionDisplay, botEngine, botSimulation, localAuctionReducer
├── server/                     # Authoritative Express REST + WebSocket + PostgreSQL backend
├── src/                        # React 19 + Vite web client
└── mobile/                     # Single Expo + React Native + TypeScript codebase (Android & iOS)
    ├── App.tsx                 # Providers + Auth/MainTabs/Stack navigation
    ├── app.config.ts           # Expo app metadata, bundle IDs, icons, splash, permissions
    ├── eas.json                # Development, preview APK, and production AAB/iOS build profiles
    └── src/
        ├── config/env.ts       # Static EXPO_PUBLIC_* runtime configuration
        ├── theme/              # ThemeProvider (Dark/Light + tablet/iPad breakpoints)
        ├── contexts/           # NetworkContext, AuthContext, AuctionContext
        ├── services/           # backendClient (SecureStore + WS), directoryApi, localStorageEngine, notifications
        ├── components/         # OnboardingQuickGuide, PlayerAvatar, TeamCrestBadge
        └── screens/            # Auth, Dashboard, Lobby, AuctionArena, Summary, Players, Teams, ProfileSettings
```

---

## 2. Navigation Flow

- **Unauthenticated Stack:** `AuthScreen` (Welcome, Sign In, Register, Guest, Forgot Password / Reset Code, Theme toggle, 13+ Terms & Privacy links).
- **Authenticated Bottom Tabs (`MainTabs`):**
  1. `AuctionHub` → `DashboardScreen` (Create Multiplayer / Backend AI Auction / Offline Solo, Join by Code, Public Lobbies, Recent & Solo Sessions)
  2. `Players` → `PlayersScreen` (Browse & filter shared IPL player catalog)
  3. `Teams` → `TeamsScreen` (10 IPL franchises, 2027 retentions, AI coaches)
  4. `Profile` → `ProfileSettingsScreen` (Display name, favorite team, dark/light theme, push alerts, password change, inbox, feedback, account deletion, developer & legal links)
- **Room Stack Screens:** `LobbyScreen` → `AuctionArenaScreen` → `SummaryScreen`

---

## 3. Shared Business Rules & State Sync

- **Single Source of Truth:** All cloud Multiplayer and **AI Auction (Backend)** rooms validate every bid, increment, purse deduction, squad/overseas limit, pause/resume, and expiration atomically inside `server/` (PostgreSQL + WebSockets).
- **Offline Solo Mode:** Device-only practice (`SOLO-...` rooms in `AsyncStorage`) reuses the exact same `shared/engine/localAuctionReducer.js`, `shared/engine/botEngine.js`, and `shared/engine/soloSessionHelpers.js` as the web app with zero network writes.
- **Snapshot Ordering:** `shouldAcceptAuctionSnapshot()` guards both WebSocket and HTTP responses against out-of-order/stale updates using `stateSeq`/`bidSeq`.
- **Responsive Design:** `useResponsive()` (`width >= 768` tablet, `width >= 1024` large tablet) adapts Android phones, Android tablets, iPhone, and iPad layouts cleanly (`supportsTablet: true`).

---

## 4. Security Architecture

- Access and rotating refresh JWTs are stored exclusively in **`expo-secure-store`** (Keychain on iOS, Keystore on Android), with one-time migration from legacy `AsyncStorage`.
- Zero database credentials, JWT signing secrets, or API keys are bundled in `mobile/`.
- `X-IPL-Auction-Client` identifies `ipl-auction-ios` / `ipl-auction-android`.
- Duplicate bid protection uses unique `clientRequestId` values on both WebSocket (`bid:place`) and REST (`POST /api/auctions/:id/bid`) paths, plus timeout reconciliation against `GET /api/auctions/:id`.
