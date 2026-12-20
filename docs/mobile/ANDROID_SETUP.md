# Android Setup Guide

**Application ID:** `app.iplauction.mobile`  
**Framework:** Expo SDK 52 (`newArchEnabled: true`)

---

## 1. Prerequisites (Free Tools Only)

- Node.js `v20.x` (`npm 10+`)
- Android Studio (with Android SDK Platform 35 + Android Emulator AVD) or a physical Android phone with **Expo Go**
- Optional: free Expo account for EAS CLI (`npx eas-cli`)

## 2. Environment Variables

Copy `mobile/.env.example` to `mobile/.env`:

```env
EXPO_PUBLIC_API_URL=http://10.0.2.2:4000
EXPO_PUBLIC_WS_URL=ws://10.0.2.2:4000
EXPO_PUBLIC_EAS_PROJECT_ID=
```

- **Android Emulator:** Use `http://10.0.2.2:4000` (maps to host `localhost:4000`).
- **Physical Android Phone (same Wi-Fi):** Use your PC's LAN IP (e.g. `http://192.168.1.10:4000` and `ws://192.168.1.10:4000`), and ensure Windows Firewall allows port `4000`.
- **Production:** Use your HTTPS backend URL (`https://api.iplauctionlive.com` and `wss://api.iplauctionlive.com`).

## 3. Running Locally

```powershell
# 1. Start the shared backend (from repo root)
npm run server:dev

# 2. Install mobile deps (first time only)
npm install --prefix mobile

# 3. Start Metro bundler
npm run mobile:start

# 4. Launch on Android Emulator or Expo Go
npm run mobile:android
```

## 4. Platform Configuration Verified in `mobile/app.config.ts`

- Package name: `app.iplauction.mobile`
- Adaptive icon: `./assets/adaptive-icon.png` (`#0A0D14` background)
- Splash icon: `./assets/splash-icon.png` (`#0A0D14`, `contain`)
- Permissions: `NOTIFICATIONS`, `POST_NOTIFICATIONS`, `INTERNET`, `ACCESS_NETWORK_STATE`
- Secure token storage plugin: `expo-secure-store`
- Push notification channel: `auction-alerts` (high importance, gold accent `#D4AF37`)
- Android hardware back-button confirmation inside active/paused `AuctionArenaScreen` (`BackHandler`).

## 5. Known Android Limitations

- Local alerts work on Android Emulator; remote FCM push tokens require a physical device + configured `EXPO_PUBLIC_EAS_PROJECT_ID` (from a free Expo project).
- Cleartext `http://` traffic works in development builds; production release builds must use `https://` / `wss://`.
