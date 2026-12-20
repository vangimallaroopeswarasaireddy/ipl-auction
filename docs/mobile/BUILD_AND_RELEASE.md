# Mobile Build & Store Release Guide

**App Name:** IPL Auction  
**Identifier (Android & iOS):** `app.iplauction.mobile`  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Cost Policy:** Free tools only — do not trigger paid builds or store submissions without explicit owner approval.

---

## 1. Local Verification & Bundle Export (Free / Offline)

```powershell
# TypeScript check
npm run mobile:typecheck

# Unit & shared-engine tests
npm run mobile:test

# Verify Android & iOS JS + Hermes bytecode export (no store upload, $0)
npx --prefix mobile expo export --platform android --platform ios --output-dir ./tmp-expo-export
```

## 2. EAS Build Profiles (`mobile/eas.json`)

| Profile | Output | Purpose |
| :--- | :--- | :--- |
| `development` | Dev Client (internal) | Debug on physical device with native modules |
| `preview-apk` | Android `.apk` (internal) | Free direct sideload testing on Android phones/tablets |
| `production` | Android `.aab` + iOS `.ipa` | Google Play & App Store Connect submission |

## 3. One-Time Free EAS Setup (Before First Cloud Build)

1. Create a free Expo account at https://expo.dev.
2. Run `npx eas init` inside `mobile/` to replace the placeholder `projectId` (`00000000-0000-0000-0000-000000000000`) in `mobile/app.config.ts` (or set `EXPO_PUBLIC_EAS_PROJECT_ID`).
3. Configure production environment variables in EAS:
   - `EXPO_PUBLIC_API_URL=https://api.iplauctionlive.com`
   - `EXPO_PUBLIC_WS_URL=wss://api.iplauctionlive.com`
4. Run preview/production builds only when approved:
   - Android APK (preview): `eas build --platform android --profile preview-apk`
   - Android AAB (store): `eas build --platform android --profile production`
   - iOS IPA (store, requires Apple Developer membership): `eas build --platform ios --profile production`

## 4. Google Play Console Checklist (Before Publishing)

- Verify `package`: `app.iplauction.mobile` and increment `versionCode` for each upload.
- Upload release `.aab` signed via Play App Signing.
- Complete Data Safety declaration (account email, display name, gameplay history, optional push token; no ads SDK inside mobile binary).
- Link published Privacy Policy (`https://www.iplauctionlive.com/privacy`), Terms, and account deletion URL.
- Upload phone & tablet screenshots, feature graphic, and app icon (`mobile/assets/icon.png`).
- **Do not claim official IPL, BCCI, or franchise affiliation.**

## 5. Apple App Store Connect Checklist (Before Publishing)

- Verify `bundleIdentifier`: `app.iplauction.mobile` and increment `buildNumber`.
- Confirm `ITSAppUsesNonExemptEncryption: false` and `supportsTablet: true`.
- Upload iPhone 6.7"/6.5" and iPad Pro 13"/12.9" screenshots.
- Verify Privacy Nutrition Label, Sign-In / account deletion flow (`Profile → Danger Zone`), and legal review of draft policies.
- Test TestFlight build on physical iPhone and iPad prior to submitting for review.
