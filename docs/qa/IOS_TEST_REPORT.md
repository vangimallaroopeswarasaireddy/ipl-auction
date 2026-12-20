# IPL Auction — iOS Application Test Report

**Identifier:** `app.iplauction.mobile` (`mobile/app.config.ts`, `supportsTablet: true`, `ITSAppUsesNonExemptEncryption: false`)  
**Stack:** Expo SDK `~52.0.37`, React Native `0.76.7`, TypeScript `~5.3.3`, `newArchEnabled: true`  
**Host OS:** Windows (macOS / Xcode unavailable).  
**Test Date:** 2026-12-20

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| IOS-01 | TypeScript | `npm run mobile:typecheck` (`tsc --noEmit`) | Exit `0` | **Exit `0`** (post-fix) | PASS | `task-5362` |
| IOS-02 | Shared Engine | `npm run mobile:test` (shared auction & AI rules) | `6/6` pass | **`6/6` pass** (`308.81ms`) | PASS | `task-5362` |
| IOS-03 | Hermes Bundle | Offline `expo export --platform ios` (`EXPO_OFFLINE=1`) | Clean iOS `.hbc` bundle | **`1145` modules (`5556ms`), `3.29 MB` `.hbc`, `43` assets**, exit `0` | PASS | `task-5376` (`expo-export-qa`) |
| IOS-04 | Expo Config | `npx expo config --type public` | `bundleIdentifier: app.iplauction.mobile`, `supportsTablet: true`, `ITSAppUsesNonExemptEncryption: false` | Valid config printed, exit `0` | PASS | Phase 2 output |
| IOS-05 | Code Fixes | `PlayerAvatar` URI reset, `AuctionContext` solo `results` + deferred `synced` + `410` preserve, Light `accent: '#92400E'`, `ProfileSettingsScreen` `try/catch` | Compiles cleanly | Applied & verified via `tsc` + iOS Hermes export | PASS | `BUG_FIX_LOG.md` |
| IOS-06 | iOS Simulator | Compile native `.app` & test iPhone/iPad layouts in Xcode Simulator | Native navigation, Safe Area, keyboard, gestures | **BLOCKED** — requires macOS with Xcode; host is Windows | BLOCKED | OS: Windows |
| IOS-07 | Physical Device | TestFlight QA on physical iPhone & iPad | Full live auction, push, tablet split layout | **BLOCKED** — requires Apple Developer membership + macOS/EAS | BLOCKED | No Apple account / device |
| IOS-08 | Push (APNs) | Expo Push Token registration & APNs delivery | Valid token & received alert | `eas.projectId` is placeholder `00000000-0000-0000-0000-000000000000` | BLOCKED | `mobile/app.config.ts:54` |
| IOS-09 | UI Parity | Open iOS-relevant audit gaps | `useSafeAreaInsets` on `tabBarStyle` & bottom-sheet modals, `KeyboardAvoidingView` on 5 screens, deep linking (`linking` prop), `AppState` resync, Google Sign-In UI, a11y props & Dynamic Type `maxFontSizeMultiplier` | Logged in [FRONTEND_AUDIT.md](../frontend/FRONTEND_AUDIT.md) | PARTIAL | Static audit |
