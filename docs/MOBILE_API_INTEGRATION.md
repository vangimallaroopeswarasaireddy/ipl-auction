# Mobile API, Secure Storage & Real-Time Integration (`mobile/src/services/`)

---

## 1. Secure Token Storage (`backendClient.ts`)

- Access tokens (`ipl_auction_mobile_access_token`) and rotating refresh tokens (`ipl_auction_mobile_refresh_token`) are stored encrypted via **`expo-secure-store`** (Android Keystore / iOS Keychain), with automatic migration from legacy `AsyncStorage` keys and safe `AsyncStorage` fallback only on Web/non-SecureStore environments.
- `apiFetch()` automatically attaches `Authorization: Bearer <token>` and `X-IPL-Auction-Client: ipl-auction-android | ipl-auction-ios`, refreshes expired tokens transparently once on `401`, and syncs `serverTimeOffsetMs`.

---

## 2. Live Bidding WebSocket (`connectRoomSocket`)

- Connects to `/ws?token=<accessToken>&roomId=<roomId>`, handles automatic token refresh before reconnect, reconnects with exponential backoff (`1s` -> `10s`), and sends 15s `ping` keepalives.

---

## 3. Feature Endpoint Mapping (`directoryApi.ts` & `AuthContext.tsx`)

- **Auth:** `/api/auth/login`, `/api/auth/register`, `/api/auth/guest`, `/api/auth/forgot-password`, `/api/auth/reset-password`, `/api/auth/change-password`.
- **Profile & Alerts:** `/api/users/profile`, `/api/notifications`, `/api/notifications/:id/read`, `/api/notifications/tokens`, `/api/feedback`.
- **Catalog & Stats:** `/api/teams/:id`, `/api/players/:id`, `/api/auctions/public`, `/api/users/history`, `/api/auctions/solo/sync`, `/api/auctions/:id/ai-rating`.
