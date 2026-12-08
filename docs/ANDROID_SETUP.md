# Android Setup & APK/AAB Build Guide (`mobile/`)

---

## 1. Environment Setup

1. Install dependencies:
   ```bash
   cd mobile
   npm install
   cp .env.example .env
   ```
2. Set `EXPO_PUBLIC_API_URL` in `mobile/.env`:
   - **Android Emulator:** `http://10.0.2.2:4000` (mapped to host `localhost:4000` in [`backendClient.ts`](../mobile/src/services/backendClient.ts))
   - **Physical Android Device / Release:** Your HTTPS API URL (e.g. `https://api.iplauctionlive.com`)
3. Configuration in [`mobile/app.config.ts`](../mobile/app.config.ts):
   - Package: `app.iplauction.mobile`
   - Permissions: `NOTIFICATIONS`, `POST_NOTIFICATIONS`, `INTERNET`, `ACCESS_NETWORK_STATE`
   - Plugins: `expo-secure-store`, `expo-notifications`

---

## 2. Running & Building Android

```bash
# Start Metro for Android
npm run android --prefix mobile

# EAS Sideloadable APK (preview-apk profile in mobile/eas.json)
cd mobile && eas build --platform android --profile preview-apk

# Play Store App Bundle (.aab)
cd mobile && eas build --platform android --profile production
```

For full signing and Play Console steps, see [`docs/MOBILE_BUILD_GUIDE.md`](MOBILE_BUILD_GUIDE.md).
