# iOS Setup Guide (iPhone & iPad)

**Bundle Identifier:** `app.iplauction.mobile`  
**Tablet Support:** Enabled (`supportsTablet: true`)  
**Framework:** Expo SDK 52 (`newArchEnabled: true`)

---

## 1. Prerequisites

- Node.js `v20.x` (`npm 10+`)
- **macOS with Xcode 16+** is required for local iOS Simulator builds and App Store submission (`xcodebuild`).
- **On Windows:** You can still typecheck, run unit tests, export iOS Hermes JS bundles (`npx expo export --platform ios`), and preview on a physical iPhone/iPad via **Expo Go** or cloud-build using EAS free tier when approved.

## 2. Environment Variables

Copy `mobile/.env.example` to `mobile/.env`:

```env
EXPO_PUBLIC_API_URL=http://localhost:4000
EXPO_PUBLIC_WS_URL=ws://localhost:4000
EXPO_PUBLIC_EAS_PROJECT_ID=
```

- **iOS Simulator (macOS):** `http://localhost:4000` works directly.
- **Physical iPhone / iPad (same Wi-Fi):** Use your development computer's LAN IP (`http://<LAN_IP>:4000`).
- **Production:** Always use `https://api.iplauctionlive.com` and `wss://api.iplauctionlive.com` (Apple ATS requires HTTPS/WSS in production).

## 3. Running Locally (macOS)

```bash
# 1. Start the shared backend (from repo root)
npm run server:dev

# 2. Install mobile deps (first time only)
npm install --prefix mobile

# 3. Start Metro / launch iOS Simulator
npm run mobile:start
npm run mobile:ios
```

## 4. Platform Configuration Verified in `mobile/app.config.ts`

- Bundle Identifier: `app.iplauction.mobile`
- Build Number: `1` (bump for every TestFlight/App Store upload)
- `supportsTablet: true` (responsive iPad two-column layouts in `DashboardScreen`, `LobbyScreen`, `AuctionArenaScreen`, `SummaryScreen`)
- `ITSAppUsesNonExemptEncryption: false`
- `UIBackgroundModes: ['remote-notification']`
- Safe-area insets via `react-native-safe-area-context` (`SafeAreaProvider` / `SafeAreaView`)
- Secure JWT storage in iOS Keychain via `expo-secure-store`

## 5. Known iOS Limitations

- Native Xcode iOS Simulator and physical iPhone/iPad QA cannot run on Windows and remain `BLOCKED` on this host.
- Remote APNs push tokens require a physical iOS device and Apple Developer account configuration.
