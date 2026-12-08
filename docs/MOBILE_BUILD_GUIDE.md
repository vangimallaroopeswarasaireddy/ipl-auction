# Mobile Build & Store Distribution Guide (Android APK/AAB & iOS App Store)

The `mobile/` application is built with **Expo (React Native + TypeScript)** and shares business rules directly with the web app via `shared/`.

---

## 1. Pre-Build Verification Checklist

From `mobile/`:

```bash
# TypeScript strict validation
npm run typecheck

# Mobile engine & cross-platform parity tests
npm test

# Verify JS production bundles compile cleanly for BOTH Android & iOS
npx expo export --platform android --platform ios
```

Ensure `mobile/.env` contains valid `EXPO_PUBLIC_API_URL` (pointing to your hosted `server/` backend so Web, Android, and iOS share one database) and optional `EXPO_PUBLIC_EAS_PROJECT_ID` values.

---

## 2. Building Android APK (Direct Install) & AAB (Google Play Store)

### Option A: Expo Application Services (EAS Build — Recommended)

Install EAS CLI once:

```bash
npm install -g eas-cli
eas login
cd mobile
eas build:configure
```

Build a sideloadable **APK** (for testing on Android phones & tablets):

```bash
eas build --platform android --profile preview-apk
```

Build a signed **AAB** (required for Google Play Store upload):

```bash
eas build --platform android --profile production
```

Submit to Google Play Console:

```bash
eas submit --platform android --latest
```

### Option B: Local Android Build via Android Studio / Gradle

Requires JDK 17 + Android SDK (`android-35`) configured in `ANDROID_HOME`.

```bash
cd mobile

# 1. Generate native android/ Gradle project from app.config.ts
npx expo prebuild --platform android

# 2. (Release Play Store signing) Generate an upload keystore
keytool -genkeypair -v -storetype PKCS12 -keystore ipl-auction-release.keystore -alias ipl-auction -keyalg RSA -keysize 2048 -validity 10000

# 3. Build Release APK or AAB
cd android
./gradlew assembleRelease     # Outputs android/app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease       # Outputs android/app/build/outputs/bundle/release/app-release.aab
```

*(On Windows PowerShell use `.\gradlew.bat assembleRelease` and `.\gradlew.bat bundleRelease`.)*

---

## 3. Building & Submitting for iOS (iPhone & iPad / Apple App Store)

iOS native compilation requires Apple's Xcode toolchain. You can build either via **EAS Cloud Build (from Windows, macOS, or Linux)** or directly on **macOS with Xcode**.

### Option A: EAS Cloud Build + App Store Connect (Works from Windows)

Prerequisites: Active Apple Developer Program membership.

```bash
cd mobile

# Build signed iOS .ipa archive for App Store Connect
eas build --platform ios --profile production

# Upload directly to App Store Connect / TestFlight
eas submit --platform ios --latest
```

EAS handles provisioning profiles, distribution certificates, and APNs push notification keys interactively during setup.

### Option B: Local macOS + Xcode Build

1. Generate native iOS project:

```bash
cd mobile
npx expo prebuild --platform ios
cd ios && pod install
```

2. Open `ios/IPLAuction.xcworkspace` in Xcode:
   - Select **Signing & Capabilities** -> pick your Apple Developer Team (`Bundle Identifier: app.iplauction.mobile`).
   - Confirm **Push Notifications** and **Background Modes > Remote notifications** capabilities are active.
   - Supported destinations cover both **iPhone** and **iPad** (`supportsTablet: true` in `app.config.ts`).
3. Set build scheme to **Any iOS Device (arm64)** -> **Product > Archive**.
4. In Xcode Organizer, click **Distribute App > App Store Connect** to push to TestFlight and submit for App Review.

---

## 4. Push Notifications Setup (Android & iOS)

1. Run `eas credentials` to configure:
   - **Android:** Firebase Cloud Messaging (FCM v1 service account key)
   - **iOS:** Apple Push Notification service (APNs `.p8` key)
2. Ensure the owned Node.js + PostgreSQL backend (`/api/notifications/tokens` and auction dispatch triggers) is deployed and reachable via `EXPO_PUBLIC_API_URL`.
3. Enable alerts inside the **Profile & Settings** tab on a physical Android or iOS device.
