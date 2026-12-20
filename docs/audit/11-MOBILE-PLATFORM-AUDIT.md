# 11 — Mobile Platform Audit (Android & iOS)

**Audit Date:** 2026-12-19  
**Framework:** Expo `~52.0.37` / React Native `0.76.7` / React `18.3.1` / TypeScript  
**Overall Phase Status:** **PARTIAL** (TypeScript, unit tests, and offline Android/iOS Hermes bundle exports PASS; physical/emulator runtime testing & EAS builds `BLOCKED`/`NOT TESTED`)

---

## 1. Verified Checks

| Check | Command / Evidence | Status |
| :--- | :--- | :--- |
| Expo config (`mobile/app.config.ts`) | `name: 'IPL Auction'`, `slug: 'ipl-auction'`, `scheme: 'iplauction'`, `bundleIdentifier`/`package`: `app.iplauction.mobile`, `expo-secure-store` & `expo-notifications` plugins | **PASS** *(note `eas.projectId` placeholder)* |
| TypeScript typecheck | `npm run mobile:typecheck` (`tsc --noEmit`, exit `0`) | **PASS** |
| Shared engine / logic unit tests | `npm run mobile:test` (`4/4` pass, `294.87ms`) | **PASS** |
| Android Hermes JS bundle compilation | `expo export --platform android` (`1,126` modules, `3.26 MB` `.hbc`, exit `0`) | **PASS** |
| iOS Hermes JS bundle compilation | `expo export --platform ios` (`1,145` modules, `3.25 MB` `.hbc`, exit `0`) | **PASS** |
| Secure token storage | `expo-secure-store` used in `mobile/src/services/backendClient.ts` with legacy migration | **PASS** (code inspected) |
| Google-only account deletion parity | Fixed `mobile/src/services/backendClient.ts` & `ProfileSettingsScreen.tsx` to accept `DELETE` when `hasPassword === false` | **PASS** (typecheck verified; device test `NOT TESTED`) |
| Legal, Privacy & Credits links | Added `Linking.openURL` links in `ProfileSettingsScreen.tsx` & 13+ notice in `AuthScreen.tsx` | **PASS** (typecheck verified; device test `NOT TESTED`) |
| Android emulator / device runtime QA | Not executed | **NOT TESTED** |
| iOS Simulator / device runtime QA & IPA | Windows host (requires macOS / EAS cloud build) | **BLOCKED** |
| Live push notifications (APNs/FCM/Expo) | Requires real device token & network | **BLOCKED** |

---

## 2. Mobile Issues & Notes
1. **Auth UI parity:** Mobile `AuthScreen.tsx` exposes Email/Password + Guest + Password Reset, while Web exposes Google Sign-In + Guest.
2. **Placeholder `eas.projectId`:** `mobile/app.config.ts:54` falls back to `'00000000-0000-0000-0000-000000000000'`. Set `EXPO_PUBLIC_EAS_PROJECT_ID` before EAS builds.
3. **No `mobile/app.json`:** Project intentionally uses dynamic `mobile/app.config.ts` (correct Expo pattern).
