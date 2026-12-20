# IPL Auction — Android Application Test Report

**Identifier:** `app.iplauction.mobile` (`mobile/app.config.ts`)  
**Stack:** Expo SDK `~52.0.37`, React Native `0.76.7`, TypeScript `~5.3.3`, `newArchEnabled: true`  
**Host Toolchain:** Windows, JDK `17.0.15.6`, Android SDK (`Pixel_35` AVD, `android-35`, `build-tools 35.0.0`, `36.1.0`), `adb` attached devices: `0`.  
**Test Date:** 2026-12-20

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| AND-01 | TypeScript | `npm run mobile:typecheck` (`tsc --noEmit`) | Exit `0` | **Exit `0`** (post-fix) | PASS | `task-5362` |
| AND-02 | Shared Engine | `npm run mobile:test` (solo init, increments, caps, 9 AI bots, Zigzag, snapshot ordering) | `6/6` pass | **`6/6` pass** (`308.81ms`) | PASS | `task-5362` |
| AND-03 | Hermes Bundle | Offline `expo export --platform android` (`EXPO_OFFLINE=1`) | Clean Android `.hbc` bundle | **`1146` modules (`8660ms`), `3.3 MB` `.hbc`, `43` assets**, exit `0` | PASS | `task-5376` (`expo-export-qa`) |
| AND-04 | Expo Config | `npx expo config --type public` | Valid `app.iplauction.mobile` config, `POST_NOTIFICATIONS` | Valid config printed, exit `0` | PASS | Phase 2 output |
| AND-05 | Code Fixes | `PlayerAvatar` URI reset, `AuctionContext` solo `results` + deferred `synced` + `410` preserve, Light `accent: '#92400E'`, `ProfileSettingsScreen` `try/catch` | Compiles cleanly & fixes root causes | Applied & verified via `tsc` + Hermes export | PASS | `BUG_FIX_LOG.md` |
| AND-06 | Gradle APK / Emulator | Boot `Pixel_35` AVD & run interactive APK UI QA | Screens, `BackHandler`, keyboard, WS reconnect on Android 15 | **NOT TESTED** — offline sandbox / no Gradle build executed / no physical device attached | NOT TESTED | `adb devices`: empty |
| AND-07 | Physical Device | Phone & tablet QA (small 360dp phone, standard phone, landscape tablet) | Safe layout, `>= 48dp` targets, gesture nav | Requires physical Android hardware | BLOCKED | No device attached |
| AND-08 | Push (FCM) | Expo Push Token registration & delivery | Valid token & received alert | `eas.projectId` is placeholder `00000000-0000-0000-0000-000000000000` | BLOCKED | `mobile/app.config.ts:54` |
| AND-09 | UI Defects | Known open mobile defects from audit | Google Sign-In UI, `KeyboardAvoidingView`, `useSafeAreaInsets` tab bar, `ErrorBoundary`, `AppState`, `accessibilityLabel`/`LiveRegion`, light-mode pastel badge colors, monochrome notification icon | Logged in [FRONTEND_AUDIT.md](../frontend/FRONTEND_AUDIT.md) | PARTIAL | Static audit |
