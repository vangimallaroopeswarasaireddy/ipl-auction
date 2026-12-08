# iOS Setup & App Store Build Guide (`mobile/`)

---

## 1. Configuration & Prerequisites

- **Target Configuration (`mobile/app.config.ts`):**
  - `supportsTablet: true` (iPhone & iPad responsive layouts via `useResponsive()`)
  - `bundleIdentifier: app.iplauction.mobile`
  - `infoPlist.ITSAppUsesNonExemptEncryption: false`
  - `UIBackgroundModes: ['remote-notification']`
  - Keychain security enabled via `expo-secure-store` plugin
- **Backend URL (`mobile/.env`):**
  - **iOS Simulator (macOS):** `http://localhost:4000`
  - **Physical iOS Device / TestFlight / App Store:** Your HTTPS backend URL (`https://api.iplauctionlive.com`)

---

## 2. Running & Building iOS

```bash
# Run on iOS Simulator (macOS + Xcode required)
npm run ios --prefix mobile

# Build signed IPA via Expo EAS Cloud Build (works from Windows, Linux, or macOS)
cd mobile && eas build --platform ios --profile production
eas submit --platform ios --latest
```

For Apple Developer certificates and TestFlight checklists, see [`docs/MOBILE_BUILD_GUIDE.md`](MOBILE_BUILD_GUIDE.md).
