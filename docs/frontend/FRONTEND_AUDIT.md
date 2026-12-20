# IPL Auction — Phase 1 Frontend Audit (`docs/frontend/FRONTEND_AUDIT.md`)

**Project:** IPL Auction (`v2.0.0`)  
**Repository:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction`  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Audit Date:** 2026-12-20  
**Scope Inspected (Read-Only):** `src/` (all 15 pages, all components, 5 contexts, 3 hooks, libs, `index.css`, `App.jsx`, `main.jsx`), `mobile/` (20 source files, configs, assets, `mobile/tests/`), `shared/`, `public/` (28 files), `tests/` (14 files), `vite.config.js`, `index.html`, `package.json`, `server/src/routes/authRoutes.js` (to verify auth contracts), and `docs/`.

> **Audit Rule:** Only verified code, line numbers, file sizes, asset metadata, and computed contrast values read directly from the repository are recorded below. No application source code was modified in Phase 1.

---

## 1. Executive Summary

| Severity | Web (`src/`) | Mobile (`mobile/`) & Shared / Assets / Tests | Total Key Findings |
| :--- | ---: | ---: | ---: |
| **CRITICAL** | 4 | 3 | **7** |
| **HIGH** | 18 | 12 | **30** |
| **MEDIUM** | 18 | 9 | **27** |
| **LOW** | 12 | 5 | **17** |

### Top Critical Findings at a Glance
1. **Broken Light Mode ("Daylight") contrast across Web & Mobile**:
   - **Web (`src/index.css:338-468`)**: 288 hardcoded hex colors and 26 unique `bg-[#...]` opacity variants exist in JSX, but CSS overrides only target 5 exact classes (`#0c0d10`, `#0a0a0b`, `#050505`, `#0d0d17`, `#0a0b0e`) while forcing `.text-white { color: #0f172a !important }` — leaving dark text on dark surfaces across `AuctionRoom`, `ProfilePage`, `SupportPage`, `Lobby`, `LandingPage`, modals, `TextChat`, `AdminPanel`, and `CookieConsent`.
   - **Mobile (`mobile/src/theme/ThemeProvider.tsx` & screens)**: Hardcoded dark-mode pastel/amber/green/red text on light cards produces **1.07:1 – 2.77:1** WCAG AA failures (`AuctionArenaScreen.tsx`, `LobbyScreen.tsx`, `AuthScreen.tsx`, `DashboardScreen.tsx`, `PlayersScreen.tsx`, `ProfileSettingsScreen.tsx`).
2. **Broken destructive & persistence actions on Web**:
   - `LandingPage.jsx:618-625`: Regular users (and `SOLO-` rooms) call **admin-only** `DELETE /api/admin/auctions/:id`; errors are silently swallowed while `ConfirmDialog` falsely claims deletion removes the room for everyone.
   - `AdminPanel.jsx:460-485`: `handleUpdateFeedback` sends only `{ status }`; `adminNote` and `isStarred` vanish on reload.
   - `AdminPanel.jsx:487-510`: `handleDeleteFeedback` swallows DELETE errors with `.catch(() => {})` and reports `'Feedback entry removed.'`.
3. **Zero UI, component, hook, context, or E2E frontend tests** across both `tests/` (`14` pure Node unit files, `151` `test()` calls; `147/147` passing in current root test runner) and `mobile/tests/` (`6/6` pure `shared/index.js` tests, `0` imports from `mobile/src/*`).
4. **Placeholder `eas.projectId`** (`00000000-0000-0000-0000-000000000000`, `mobile/app.config.ts:54`) blocks real EAS cloud builds and APNs/FCM push token registration.

---

## 2. Explicit Product Decision Points (Confirm Before Phase 2–4 Edits)

1. **Authentication UI Parity (Web vs Mobile vs Previous Request):**
   - **Backend (`server/src/routes/authRoutes.js`)** exposes `POST /google`, `/register`, `/login`, `/guest`, `/refresh`, `/logout`, `GET /me`, `/change-password`, `/forgot-password`, `/reset-password` (note: `/forgot-password` generates a `devResetToken` **only when `!config.isProd`**; no email delivery provider is configured).
   - **Web UI** (`LandingPage.jsx:834-921`, `Lobby.jsx:431-504`) currently renders **only Google Sign-In + Guest Login** (per prior user request); `AdminPanel.jsx:589-631` has the only email/password form, and `ProfilePage.jsx:216` still shows contradictory copy mentioning *"email account"*.
   - **Mobile UI** (`AuthScreen.tsx:25-78,167-302`) renders **Email Login, Register, Guest, Forgot Password, and Reset Password**, while `loginWithGoogleIdToken` in `mobile/src/contexts/AuthContext.tsx:218-220` is a stub that throws.
   - **Decision Needed:** Confirm whether Web should keep Google + Guest only, or offer Email/Password + Register tabs alongside Google Sign-In (and clarify Forgot Password behavior without an email provider).
2. **Legacy Cleanup Scope:** Confirm removal/archival of stale Firebase/RTDB/Supabase/CrickAuction compatibility stubs (`src/lib/firebase.js`, `mobile/src/services/firebase.ts`, `ConnectionAlertContext.jsx`, `QuotaContext.jsx`, `crickauction_*` storage keys) after migrating remaining callers.

---

## 3. Complete Route & Screen Inventory

### Web Routes (`src/App.jsx:67-126` — 17 `<Route>` entries)

| Route | Component | Layout / Chrome | Status & Key Gaps |
| :--- | :--- | :--- | :--- |
| `/` | `isAdminHost ? AdminPanel : LandingPage` | `Navbar` + `Footer20` | Combined landing + authenticated hub; no standalone `/dashboard` |
| `/admin`, `/admin/:tab` | `AdminPanel` | Custom admin chrome | Tabs: `overview`, `feedbacks`, `auctions`, `players`; no Forgot Password/Google Sign-In |
| `/players` | `PlayersDirectory` | `Navbar` | Missing empty state, Clear Filters, and breadcrumb |
| `/profile` | `ProfilePage` | `Navbar` | Not linked in `Navbar`; duplicate `PUT /api/users/profile` |
| `/support` | `SupportPage` | `Navbar` | `min-w-[250px]` overflows at `320px`; duplicates `FeedbackModal` |
| `/guide` | `GameGuide` | Minimal header (no `Navbar`) | Conflicting min-squad rules (`18` vs `15` vs `5`), stale `"CRICK-8J1V"` example |
| `/about` | `AboutUs` | Minimal header (no `Navbar`) | Hardcoded contact info instead of `shared/branding.js` |
| `/privacy`, `/cookie-policy`, `/terms` | Legal pages | Minimal header (no `Navbar`) | `"Status: Working draft"` banners; `PrivacyPolicy.jsx:191` leaks SQL table names |
| `/credits`, `/photo-credits` | `PhotoCredits` | Minimal header (no `Navbar`) | Duplicate route aliases |
| `/lobby/:id` | `Lobby` | Custom header | No `<h1>`, `max-md` typo, hidden mobile scrollbar clips admin controls |
| `/auction/:id` | `AuctionRoom` | Fixed `auction-room-shell` | **2,949 lines**; header overflow at 320–375px; broken team gradients; dead `searchQuery` |
| `/summary/:id` | `AuctionSummary` | Custom header (no `Navbar`/`Footer`) | No empty states; eager offscreen poster DOM; AdSense consent bypass |
| `*` | `NotFound` | Custom chrome | Legacy `#ff5500` orange styling, no `Navbar` |

**Missing Web Pages/Navigation:** No **Teams Explorer** (`/teams`), no mobile hamburger/drawer menu in `Navbar.jsx` (below `1024px`, only `Players`, Theme toggle, and `GithubStarButton` remain; `Logout` is hidden `< 640px`), no `Profile` link in `Navbar.jsx`.

### Mobile Navigation (`mobile/App.tsx:22-98`)
- Unauthenticated Stack: `Auth` (`AuthScreen`, 503 lines).
- Authenticated Stack: `MainTabs` (`AuctionHub` -> `DashboardScreen`, `Players` -> `PlayersScreen`, `Teams` -> `TeamsScreen`, `Profile` -> `ProfileSettingsScreen`) + `Lobby` (`LobbyScreen`, 441 lines), `AuctionArena` (`AuctionArenaScreen`, 912 lines), `Summary` (`SummaryScreen`, 368 lines).
- **Missing vs Web:** No Google Sign-In UI, no in-app legal/guide/about/support screens (external `Linking.openURL` only), no unauthenticated browsing of Players/Teams, no deep linking (`linking` prop missing on `NavigationContainer` despite `scheme: 'iplauction'`), no `ErrorBoundary`, no `AdminPanel` equivalent, no AI Squad Rating UI (`generateAuctionAiRating` unused), no sound/haptics/confetti/poster export, no kick/settings/leave/settle API integration.

---

## 4. Detailed Findings by Audit Category

### A. Critical Functional & Persistence Bugs

| ID | Platform | File & Line | Evidence | Recommended Fix | Verification |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `FA-01` | Web | `src/pages/LandingPage.jsx:618-625`, `src/lib/directoryApi.js:325,337-339`, `LandingPage.jsx:2009` | `handleDeleteHistory` calls admin-only `DELETE /api/admin/auctions/:id` for normal users & `SOLO-` rooms; swallows errors; dialog claims *"permanently removes... for everyone"*. | Route local `SOLO-` deletes to `deleteLocalSoloRoom`, call user-scoped `DELETE /api/users/history/:participantId` for non-admin history, surface errors, and fix confirmation copy. | Regular user deletes own history row (200) and `SOLO-` room without calling admin endpoint; error banner shown on failure. |
| `FA-02` | Web | `src/pages/AdminPanel.jsx:460-485`, `FeedbacksTab.jsx:263,289` | `handleUpdateFeedback` sends only `{ status }`; `adminNote` and `isStarred` stay only in React state & session cache and vanish on refresh. | Send `{ status, adminNote, isStarred }` (or confirm backend schema/endpoint) and revert optimistic state on API error. | Reload `/admin/feedbacks` after editing note/star; persisted values remain. |
| `FA-03` | Web | `src/pages/AdminPanel.jsx:487-510` | `handleDeleteFeedback` uses `.catch(() => {})`, deletes row locally anyway, and shows `'Feedback entry removed.'`. | Await DELETE response; only remove row and show success on `2xx`; display error banner on failure. | Mock `500` on DELETE -> row remains and error alert renders. |
| `FA-04` | Web | `src/index.css:338-468` (288 hex literals, 26 `bg-[#...]` variants) | Overrides only 5 exact dark classes; opacity variants (`bg-[#0c0d10]/90`) and `#0e1015`, `#0c0c0c`, `#000000`, `#111318`, `#0d0d0e`, `#1a1a1a` stay dark while `.text-white` becomes `#0f172a !important`. | Replace raw hex utility classes with semantic CSS variable tokens (`--surface-*`, `--text-*`, `--border-*`) defined for both `Midnight Stadium` (dark) and `Daylight` (light). | Visual inspection across all 15 web pages & modals in Light & Dark modes; `>= 4.5:1` contrast. |
| `FA-05` | Mobile | `AuctionArenaScreen.tsx:339,439,455,813,836`, `LobbyScreen.tsx:393,401`, `AuthScreen.tsx:471,479`, `DashboardScreen.tsx:489`, `PlayersScreen.tsx:336`, `ProfileSettingsScreen.tsx:619`, `ThemeProvider.tsx:52` | Light mode uses dark-theme pastel/amber/green/red text on white/slate surfaces (**1.07:1 – 2.77:1** WCAG failures); `ThemeProvider` `accent` `#D97706` on `#E9EEF7` is **2.74:1**. | Add semantic status tokens (`infoText`, `warningText`, `successText`, `dangerText`, `accentStrong`, `surfaceTinted*`) to `DARK_PALETTE` and `LIGHT_PALETTE` with `>= 4.5:1` contrast. | Automated contrast check confirms all text/bg pairs `>= 4.5:1` in both themes. |
| `FA-06` | Mobile | `mobile/app.config.ts:54`, `mobile/src/services/notifications.ts:66` | Placeholder `eas.projectId` (`00000000-0000-0000-0000-000000000000`) prevents real Expo Push Token registration and EAS cloud builds. | Run free `npx eas init` (requires owner Expo login) and configure `EXPO_PUBLIC_EAS_PROJECT_ID`. | Physical device registers valid Expo push token and receives test notification. |
| `FA-07` | Both | `tests/` & `mobile/tests/` | Zero UI/component/context/WS-reconnect/a11y/E2E tests (`mobileSyncAndLogic.test.mjs` never imports `mobile/src/*`). | Add React Testing Library / Vitest (web), Jest + RNTL (mobile), and Playwright E2E smoke tests. | Executed test reports cover rendering, forms, modals, navigation, and live sync. |

### B. High-Severity Functional, State, UI & Integration Issues

| ID | Platform | File & Line | Evidence | Recommended Fix |
| :--- | :--- | :--- | :--- | :--- |
| `FA-08` | Web | `src/pages/AuctionRoom.jsx:1677,2892` | Dynamic `buyerTeam.color.replace('bg-', 'from-')` fails Tailwind v4 purge — only `from-blue-600` (MI) exists in compiled CSS; 9 teams lose gradients on Sold cards. | Use inline CSS gradient from canonical `TEAM_THEME[id].primary` or explicit static safelist map. |
| `FA-09` | Web | `src/pages/AuctionRoom.jsx:106,704-708,2438-2540` | `const [searchQuery] = useState('')` has no setter and no search input inside Players Roster overlay. | Add setter and accessible search input in roster overlay (plus buying-team display on sold rows). |
| `FA-10` | Web | `src/pages/AdminPanel.jsx:283-292` & `LandingPage.jsx:290,393-409` / `directoryApi.js:78-86` | `Promise.all` catches & substitutes empty arrays/nulls (`AdminPanel` never shows error state; `publicRoomsError` is unreachable dead code). | Surface API error states explicitly with Retry buttons instead of swallowing failures into fake empty/zero dashboards. |
| `FA-11` | Web | `src/pages/AuctionRoom.jsx:2636-2644,165` | `Apply Timer Settings` lacks loading state, `try/catch`, feedback, and close; `newTimerValue` never syncs with external changes. | Add pending state, error/success toast, `useEffect` sync, and close-on-save. |
| `FA-12` | Web | `src/pages/Lobby.jsx:264-297`, `src/lib/lobbyConversion.js:19-127` | Single-human+bots start passes legacy `rtdbInstance: null`, calls admin-only `deleteAuctionRecord`, then navigates to new `SOLO-*` room. | Simplify cloud AI room flow to run directly on backend or add explicit authorized cancel endpoint. |
| `FA-13` | Web | `src/pages/PlayersDirectory.jsx:209-286` & `AuctionSummary.jsx:419,509` | Blank grid/list with zero empty states when search returns 0 players or auction has 0 sales/squads. | Add reusable `<EmptyState />` with "Clear filters" / recovery CTA. |
| `FA-14` | Web | `src/pages/LandingPage.jsx:825-933` & `Lobby.jsx:426-511` | Auth gateway UI duplicated verbatim; 6 editorial/legal pages duplicate sticky header + scroll-spy TOC shell. | Extract `<AuthGateway />` and `<EditorialLayout />` reusable components. |
| `FA-15` | Web | `src/components/Navbar.jsx:8-14,69-76,94` | No mobile menu/drawer `< 1024px`, no `/profile` link, Logout hidden `< 640px`, missing `aria-current="page"`. | Add responsive drawer `< 1024px`, Profile link, mobile Sign Out, and `aria-current`. |
| `FA-16` | Web | `src/pages/AuctionRoom.jsx:1320-1423,1217-1243`, `ProfilePage.jsx:282-304`, `SupportPage.jsx:99`, `CookieConsent.jsx:57` | Non-wrapping `h-14` admin header, `grid-cols-5` pickers, and `min-w-[250px]` overflow at `320–375px`; `CookieConsent` overlaps mobile bottom nav & FAB; 7 invalid `xs:` Tailwind classes (`PlayersTab.jsx:89`, `AdminPanel.jsx:734`, `AuctionRoom.jsx:1885,2018,2019,2052`, `LandingPage.jsx:1488`). | Define `--breakpoint-xs: 30rem` or replace with valid breakpoints; make pickers `grid-cols-2 sm:grid-cols-5`; add overflow-safe header menu; offset `CookieConsent` above bottom nav. |
| `FA-17` | Web | 10+ overlays (`Lobby.jsx:1079,1185,1231`, `AuctionRoom.jsx:2438,2560,2736,2766,2795`, `PlayersDirectory.jsx:303`) | Missing `role="dialog"`, `aria-modal`, Escape close, Tab focus trap, and focus restoration; missing `<h1>` on `Lobby`, `AdminPanel`, `AuctionRoom`; hover-only kick buttons (`Lobby.jsx:1048`, `AuctionRoom.jsx:2755`); 15+ icon-only buttons without `aria-label`. | Standardize on a shared accessible `<Modal />` with focus trap/restore + Escape, fix heading levels, make kick buttons focus/touch accessible, add `aria-label`s. |
| `FA-18` | Web | `AuctionRoom.jsx` (2,949L), `LandingPage.jsx` (2,027L), `AuctionContext.jsx` (1,378L), `Lobby.jsx` (1,345L), `AdminPanel.jsx` (954L), `AuctionSummary.jsx` (831L) | Massive monoliths; `AuctionContext` re-renders entire router on every chat/bid/socket change; `AuctionSummary` eagerly renders hidden share posters; `IPL_PLAYERS.find()` inside loops; duplicate API calls (`AdminPanel` `/overview`, `ProfilePage` `PUT /api/users/profile`). | Split `AuctionContext` into stable actions + room/chat slices, build `Map` lookup for players, lazy-render share posters only on export click, deduplicate requests, modularize pages. |
| `FA-19` | Web | `src/components/SquadRating.jsx:224-242` & `src/lib/directoryApi.js:483` | `generateAuctionAiRating` drops `mode`/`teams` and swallows errors, silently rendering local heuristic text with no badge distinguishing it from real AI. | Send full required payload or surface errors clearly; display explicit *"Rule-Based Estimate"* badge when fallback runs. |
| `FA-20` | Web | `src/lib/backendClient.js:29-31,386` | JWT access/refresh tokens in `localStorage` (XSS exposure); JWT sent in WS query string `?token=...` (proxy/access log exposure). | Plan HttpOnly cookie or short-lived WS ticket migration (coordinate with backend; keep existing contract intact during UI phases). |
| `FA-21` | Mobile | `mobile/src/contexts/AuctionContext.tsx:398-433,528-546,595-613,271,642-659` | Local solo mapping omits `results` (`SummaryScreen` shows `0` Unsold, contradicting earlier `TESTING_REPORT.md:52`); premature `next.synced = true` mutation swallows sync failures; `socketConnected` initializes `true`; `410 ROOM_EXPIRED` overwritten by generic error. | Include `results` in solo mapper, persist `synced: true` only after successful API response, init `socketConnected: false`, preserve `ROOM_EXPIRED` state. |
| `FA-22` | Mobile | `mobile/src/components/PlayerAvatar.tsx:26` | `failed` state never resets when `uri` prop changes — recycled `FlatList` rows permanently render initials after any prior failed image. | Reset `failed` via `useEffect(() => setFailed(false), [uri])` (or key `<Image>` by `uri`). |
| `FA-23` | Mobile | Accessibility sweep across `mobile/src/` | Across 63 `TouchableOpacity`, 3 `Switch`, 16 `TextInput`: only `8` `accessibilityLabel`, `3` `accessibilityRole` (all `'link'`), `0` `accessibilityState`, `0` `accessibilityHint`, `0` `accessibilityLiveRegion`, `0` `hitSlop`, `0` `maxFontSizeMultiplier`; 15+ touch targets `< 44pt`; color-only status dot on `AuctionArenaScreen.tsx:658-674`. | Add full RN a11y props, `accessibilityLiveRegion="polite"` for bids/countdown/SOLD/errors, `hitSlop` or `minHeight/minWidth: 44`, `maxFontSizeMultiplier`, text status labels. |
| `FA-24` | Mobile | `mobile/App.tsx:32-38,82`, `DashboardScreen`, `LobbyScreen`, `AuctionArenaScreen`, `PlayersScreen`, `ProfileSettingsScreen` | Missing `ErrorBoundary`, missing `NavigationContainer` `linking`, missing `AppState` background pause/resync, hardcoded `tabBarStyle` ignoring `useSafeAreaInsets()`, missing `KeyboardAvoidingView` on 5 of 6 input screens (`AuthScreen` Android uses `undefined`), missing `BackHandler` on `LobbyScreen`. | Add root `ErrorBoundary`, deep-link config, `AppState` hook, `useSafeAreaInsets()` tab bar & sheets, `KeyboardAvoidingView` wrapper, and `BackHandler`. |
| `FA-25` | Mobile | `mobile/src/services/backendClient.ts` (599L) & `directoryApi.ts` (267L) & `OnboardingQuickGuide.tsx` | Near-verbatim duplicates of `src/lib/backendClient.js`, `src/lib/directoryApi.js`, and `src/components/OnboardingQuickGuide.jsx`. | Extract platform-agnostic API/WS/snapshot cores into `shared/` with thin web/mobile storage adapters. |
| `FA-26` | Mobile | `DashboardScreen.tsx:333,382-437`, `LobbyScreen.tsx:100+`, `SummaryScreen.tsx`, `PlayersScreen.tsx`, `TeamsScreen.tsx`, `ProfileSettingsScreen.tsx:100+` | Join errors show inside Create card; `SummaryScreen` lacks error/empty/expired states; `PlayersScreen` lacks `ListEmptyComponent` & detail spinner; `handleSaveName` lacks `try/catch`; `NetworkContext` not wired to instant WS reconnect; silent `.slice()` truncations with no "View All". | Add dedicated inline errors, empty/loading/retry views, `try/catch`, `NetInfo` WS trigger, and "View All" / delete controls. |
| `FA-27` | Shared | `shared/data/teams.js:231` | `SRH` `#FFFFFF` on `#FF822A` is **2.48:1** (FAIL); `PBKS` **4.39:1** & `RR` **4.21:1** (AA-Large only). | Switch `SRH` badge foreground to dark `#111827` (or darken badge bg) and tune `PBKS`/`RR` fills to achieve `>= 4.5:1`. |
| `FA-28` | Web/Mobile | `src/lib/firebase.js`, `ConnectionAlertContext.jsx`, `QuotaContext.jsx`, `src/lib/auctionServers.js`, `mobile/src/services/firebase.ts`, `mobile/tests/mobileSyncAndLogic.test.mjs:102-112` | Stale Firebase/RTDB/Supabase/D1/Groq/`crickauction_*` leftovers; `ConnectionAlertContext` still intercepts `@firebase/database` warnings; `mobileSyncAndLogic.test.mjs` still tests fake RTDB URLs. | Replace dead RTDB alerts with real backend WS/HTTP health messaging and clean up unused legacy modules after owner confirmation. |

### C. Medium-Severity Findings (Selected Highlights)

- **Design Tokens & Typography:**
  - `src/index.css:1` duplicates Google Fonts already preloaded in `index.html:70-81`; `--color-ipl-blue` and `--color-ipl-dark` are both `#0b0e1e` (vs `#0a0e1a` meta theme-color vs `#0a0b0e` bg top).
  - **209 occurrences** of `text-[6px]`–`text-[8.5px]` in Web JSX; **`0` custom fonts** loaded on Mobile (`fontFamily` count: `0`); **`86` hardcoded hex colors** + `31` `rgba()` literals outside `ThemeProvider.tsx`.
  - Mobile dark palette (`#080B12`, `#F5B301`, `#2563EB`) diverges from Web dark (`#0a0b0e`, `#d4af37`, monochrome white/black CTA) and `app.config.ts` splash (`#0A0D14`).
  - Legacy `#ff5500` orange leaks in `NotFound.jsx` and `FeedbackModal.jsx`; `LSG` color differs across `TEAMS`, `TEAM_THEME`, and confetti; `AuctionRoom.jsx` slogan `'IPL 2026!'` vs `'IPL 2025!'`.
  - Undefined Tailwind classes: `font-primary`, `no-scrollbar`, `py-0.2`, `max-md` typo (`Lobby.jsx:424`).
  - Inconsistent modal z-index ladder (`z-50` up to `z-[99999]`) and border radii (`rounded-md` to `rounded-[3.5rem]`).
- **Performance:**
  - `mobile/src/screens/AuctionArenaScreen.tsx:122`: `setInterval(..., 200)` re-renders the entire 912-line screen 5×/sec; `0` `React.memo` across `mobile/src/`; `ScrollView` `.map()` instead of `FlatList` in `SummaryScreen`/`TeamsScreen`/`LobbyScreen`/`AuctionArenaScreen`; eager barrel imports of `shared/data/players.js` (230.9 KB) and `retentions.js` (55.7 KB).
  - Web `AuctionRoom.jsx:2489,2515` unvirtualized roster with no `loading="lazy"`; unmemoized message regex filtering; `AuctionSummary` bundle/DOM churn; `index.css:284` applies `transform: translateZ(0)` to all `[class*="backdrop-blur"]` elements.
- **Responsive & Assets:**
  - `public/og-image.png` is `1920x1080` (`Format8bppIndexed`) vs `index.html:26-27` declaring `1200x630`.
  - Missing `manifest.json`/`site.webmanifest`, `apple-touch-icon.png`, PNG favicons (`16`, `32`, `192`, `512`).
  - `mobile/assets/adaptive-icon.png` is byte-identical to `icon.png`, `favicon.png` is byte-identical to `splash-icon.png`, and monochrome Android `notification-icon.png` is missing.
  - `sitemap.xml`, `robots.txt`, and `llms.txt` omit `/cookie-policy`, `/credits`, `/photo-credits`, `/support`.
  - `mobile` `tabBarStyle`, `LobbyScreen` `teamSlot` (`48.5%` at 320px), `DashboardScreen` header overflow, `TeamsScreen`/`SummaryScreen` `48.8%` wrap at `768px`, and `AuctionArenaScreen` `quickRow` non-wrapping buttons.
- **Security & Privacy:**
  - `src/pages/AuctionSummary.jsx:66-73` pushes AdSense unconditionally without checking cookie consent.
  - `src/components/TextChat.jsx:177-185` renders arbitrary `http://` `.gif` URLs inside `<img>` without `https://` / host validation.
  - `VITE_ADMIN_EMAIL` exposed in public bundle (`AdminPanel.jsx`, `Footer20`, `adminAuth.js`).
  - Internal tech names leaked in user-facing copy (`"PostgreSQL Real-Time Feed"`, `"saved to PostgreSQL"`, `"server-1"`, SQL schema table names in `PrivacyPolicy.jsx`).
  - Missing `Content-Security-Policy` header in `public/_headers`.
- **Feature & Copy Gaps:**
  - Duplicate modals/forms/pickers across Web (`ConfirmDialog` vs `DeleteConfirmModal`, `PlayerDetailModal` vs `PlayersDirectory` modal, `FeedbackModal` vs `SupportPage`, 5 team pickers, duplicate Share button in `AuctionSummary`).
  - `AuctionRoom.jsx:384` & mobile `AuctionArenaScreen.tsx:127` silently fall back to `IPL_PLAYERS[0]` when `playerId` is missing.
  - `mobile/src/services/backendClient.ts:227,567` shows `'Bid request timed out.'` for all REST/WS timeouts.
  - `DashboardScreen.tsx:282` hardcodes AI bot names string instead of importing `AI_BOT_ROSTER`.
  - `LandingPage.jsx:1408,1554,1632,1665` pass `SyntheticEvent` as `force` parameter.

### D. Low-Severity Cleanup Items
- Orphaned files: `src/components/community/CommunityBanner.jsx`, `src/lib/auctionServerDirectory.js`.
- Dead/unused exports & code: `availableServers = []` (`LandingPage.jsx:265`), unused `useNavigate()`/`summaryReloadKey` (`AuctionSummary.jsx:45,61`), `window.confirm` (`AuctionRoom.jsx:2755`), `useEffect` without deps (`FeedbackModal.jsx:34-41`), uncleaned `setTimeout` timers across Web & Mobile, `api_key=undefined` Giphy fetch (`TextChat.jsx:81-109`), `animate-pulse` stuck on loaded GIFs, `window.open` missing `'noopener,noreferrer'` (`Lobby.jsx:377`), index keys in React lists, missing `<MotionConfig reducedMotion="user">`, tables lacking `<caption>`/`scope="col"`, global hidden scrollbars (`src/index.css:106-116`), non-standard `.mpeg` extension on `public/unsold1.mpeg`, placeholder `public/ads.txt`.
- Docs drift: `docs/FRONTEND_ARCHITECTURE.md` still describes email/password Web auth; `docs/audit/11-MOBILE-PLATFORM-AUDIT.md` & `16-TEST-COVERAGE-REPORT.md` list `4/4` mobile tests (now `6/6`); `docs/mobile/TESTING_REPORT.md:52` incorrectly lists offline solo Unsold results as populated (fix tracked in `FA-21`).

---

## 5. Existing Good Practices to Preserve

- Code-splitting in `src/App.jsx` (`React.lazy` + `Suspense`) and `vite.config.js` (`players-data`, `icons-motion`, `react-vendor` manual chunks, `players-data` excluded from `modulePreload`).
- Authoritative backend PostgreSQL + WebSocket snapshot ordering (`shouldAcceptAuctionSnapshot`, `lotSeq`/`stateSeq`/`bidSeq`, server clock sync) shared in `shared/engine/auctionDisplay.js`.
- Exact 9 named AI bots (`Sai`, `Santhosh`, `Vishnu`, `Manish`, `Shankar`, `Karthik`, `Jashwanth`, `Rohan`, `Phani`) + Zigzag strategy already wired via `shared/data/teams.js` & `shared/engine/botEngine.js`.
- Mobile `expo-secure-store` token storage, `NetInfo` context, `BackHandler` on `AuctionArenaScreen`, `newArchEnabled: true`, `supportsTablet: true`.
- Global `prefers-reduced-motion` CSS rule (`src/index.css:322-335`), skip-to-content link (`src/App.jsx:51-56`), and visible keyboard focus outlines (`src/index.css:82-103`).

---

## 6. Recommended Phased Remediation Order

1. **Phase 2 — Design System & Tokens:** Create unified `Midnight Stadium` (dark) & `Daylight` (light) CSS tokens (`src/index.css`) + mobile palette/spacing/typography tokens (`mobile/src/theme/tokens.ts`), fix `SRH`/`PBKS`/`RR` badge contrast (`shared/data/teams.js`), remove duplicate Google Fonts `@import`, unify brand gold (`#d4af37`) and surface hierarchy, fix `og-image.png` / `manifest.json` / `adaptive-icon.png` / `notification-icon.png`.
2. **Phase 3 — Web Layout, Navigation & Shared UI Primitives:** Add accessible `<Modal />`, `<Button />`, `<EmptyState />`, `<ErrorState />`, `<StatusBadge />`, `<AuthGateway />`, `<EditorialLayout />`; add responsive mobile nav drawer, `/profile` link, and `aria-current` to `Navbar.jsx`; add `<MotionConfig reducedMotion="user">`; fix `CookieConsent` positioning and invalid `xs:` breakpoints.
3. **Phase 4–6 — Critical Web Bug Fixes & Core Flows:** Fix `FA-01`–`FA-03` (`handleDeleteHistory`, `AdminPanel` feedback save/delete/error states), auth decision alignment, `Lobby` + `AuctionRoom` dynamic sold gradients, dead `searchQuery`, header overflow, timer settings UX, `window.confirm` -> `ConfirmDialog`, kick button accessibility, split monolithic contexts/pages.
4. **Phase 7–9 — AI, Players, Teams, Results, Profile:** Add `/teams` Teams Explorer, Players empty state + Clear Filters, Summary empty states + lazy poster rendering + AdSense consent gate, `SquadRating` fallback label, deduplicate `ProfilePage` PUT request.
5. **Phase 10–12 — Mobile Parity, A11y, Perf & Shared Extraction:** Fix `FA-21`–`FA-26` (light mode contrast, solo `results` + `synced`, `PlayerAvatar` reset, `ErrorBoundary`, deep linking, `AppState`, `useSafeAreaInsets`, `KeyboardAvoidingView`, `NetInfo` WS trigger, mobile a11y + `44pt` targets, isolate `AuctionArenaScreen` countdown timer, extract `backendClient`/snapshot helpers into `shared/`).
6. **Phase 13–15 — Testing & Final Docs:** Add Vitest + React Testing Library (web), Jest + RNTL (mobile), Playwright E2E smoke tests, fix remaining lint/a11y/perf issues, and publish `docs/frontend/*.md` reports with verified evidence.
