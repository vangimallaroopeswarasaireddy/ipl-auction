# Mobile Architecture (`mobile/`)

**Author:** Vangimalla Roopeswara Sai Reddy  
**Stack:** Expo SDK 52, React Native 0.76.7, TypeScript, React Navigation 7, `expo-secure-store`, `expo-notifications`, AsyncStorage, `@react-native-community/netinfo`

---

## 1. Navigation Topology (`mobile/App.tsx`)

- **Unauthenticated Stack:** `AuthScreen` (Email Sign In, Create Account, Forgot/Reset Password, Guest Mode).
- **Authenticated Tabs (`MainTabs`):**
  - `AuctionHub` (`DashboardScreen`) — Create Room, Solo AI Mode, Join by Code, Public Lobbies, History
  - `Players` (`PlayersScreen`) — Filterable catalog + Player Detail modal (`GET /api/players/:id` stats merge)
  - `Teams` (`TeamsScreen`) — All 10 IPL franchises, bot coaches, 2027 retentions & live stats (`GET /api/teams/:id`)
  - `Profile` (`ProfileSettingsScreen`) — Display name, favorite franchise, theme toggle, notifications inbox, Change Password, feedback form, developer attribution
- **Room Stack:** `LobbyScreen` -> `AuctionArenaScreen` -> `SummaryScreen`

---

## 2. Shared Cross-Platform Logic

All bidding rules, purse caps, overseas limits, AI bot evaluations, and IPL 2027 retention data import directly from `../../../shared/index.js` (`@ipl-auction/shared`).
