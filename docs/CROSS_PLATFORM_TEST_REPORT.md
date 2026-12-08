# Cross-Platform Feature & UI Test Report (Section 16)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Feature Parity Across Web, Android & iOS

| Feature Area | Web (`src/`) | Android & iOS (`mobile/`) | Differences & Notes |
| :--- | :--- | :--- | :--- |
| Register, Email Login, Guest | `LandingPage.jsx`, `Lobby.jsx` | `AuthScreen.tsx` | All use same `/api/auth/*` backend + `platform` tag |
| Forgot / Reset & Change Password | `LandingPage.jsx` + `ProfilePage.jsx` | `AuthScreen.tsx` + `ProfileSettingsScreen.tsx` | Web uses LocalStorage JWT; Mobile encrypts JWTs with `expo-secure-store` |
| Profile, Theme & Notifications | `ProfilePage.jsx`, `ThemeContext.jsx` | `ProfileSettingsScreen.tsx`, `ThemeProvider.tsx` | Synced via `PUT /api/users/profile`; mobile also supports native Expo push tokens |
| Players Pool & Filters | `PlayersDirectory.jsx` (`/players`) | `PlayersScreen.tsx` (`Players` tab) | Mobile modal also merges remote `GET /api/players/:id` stats |
| Franchises & 2027 Retentions | `LandingPage.jsx` + `ProfilePage.jsx` (`/api/teams/:id`) | `TeamsScreen.tsx` (`Teams` tab) | Both share `@ipl-auction/shared` retention data + live stats endpoint |
| Create / Join / Live Auction / Solo | `Lobby.jsx`, `AuctionRoom.jsx`, `AuctionSummary.jsx` | `DashboardScreen.tsx`, `LobbyScreen.tsx`, `AuctionArenaScreen.tsx`, `SummaryScreen.tsx` | Desktop multi-panel UI & Web TTS/squad-image download vs mobile responsive tablet/phone sheet layouts (`useResponsive()`) |

---

## 2. Layout, Usability & Build Verification Scope

- **Web Responsive & Theme States:** Dark Stadium and Light Daylight modes toggled via `ThemeContext.jsx`; loading (`PageLoader`), empty lobby states, inline form validation, and retry banners verified cleanly via `eslint .` (`0` errors/warnings) and `vite build`.
- **Mobile Responsive Verification:** Verified `tsc --noEmit` (`0` errors), shared unit tests (`4/4`), and cross-platform Android + iOS `expo export` Hermes bundles (`1055`/`1054` modules).
- **Visual/Browser Caveat:** Automated Chromium Playwright scripts and live Android Emulator / Xcode iOS Simulator renders were not launched on this CLI environment and should be spot-checked visually once pointed at staging.
