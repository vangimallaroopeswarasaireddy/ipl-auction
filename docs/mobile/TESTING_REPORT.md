# Mobile Testing Report

**Project:** IPL Auction (`v2.0.0`)  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Mobile App:** `mobile/` (Expo SDK `~52.0.37`, React Native `0.76.7`, TypeScript `~5.3.3`, identifier `app.iplauction.mobile`)  
**Host Environment:** Windows (PowerShell 5.1, Node.js `v20.19.5`)  
**Report Date:** 2026-12-20  

> **Verification Policy:** Only checks that were actually executed with exit code `0` are marked **PASS**. Items requiring an Android emulator, physical device, macOS/Xcode, or a disposable staging database are explicitly marked **BLOCKED** or **NOT TESTED**.

---

## 1. Automated Verification Summary

| Check | Command | Result | Exact Evidence |
| :--- | :--- | :--- | :--- |
| Mobile TypeScript Check | `npm run mobile:typecheck` | **PASS** | Exit code `0` (verified after all `.ts`/`.tsx` edits; only `mobile/tests/mobileSyncAndLogic.test.mjs` changed afterward) |
| Mobile Unit & Shared Engine Tests | `npm run mobile:test` | **PASS** | `6/6` passed, `0` failed (`324.10ms`) |
| ESLint (workspace) | `npm run lint` | **PASS** | Exit code `0` |
| Web & Shared Unit Tests | `npm test` | **PASS** | `147/147` passed, `0` failed (`3572.97ms`) |
| Backend Integration Suite | `npm run server:test` | **PASS** | `16/16` passed, `0` failed (`7563.14ms`) |
| Web Production Build | `npm run build` | **PASS** | `2246` modules transformed, built in `6.45s` |
| Offline Expo Export (Android Hermes) | `npx expo export --platform android --platform ios` (`EXPO_OFFLINE=1`) | **PASS** | `1146` modules (`15845ms`), `_expo/static/js/android/index-f0588a658f0d152d07c8b66c4afb0bb2.hbc` (`3.3 MB`) |
| Offline Expo Export (iOS Hermes) | `npx expo export --platform android --platform ios` (`EXPO_OFFLINE=1`) | **PASS** | `1145` modules (`18490ms`), `_expo/static/js/ios/index-ed6b8fd187804f10170e34f8e381148e.hbc` (`3.29 MB`), `43` bundled assets, `metadata.json` (`5.11 kB`) |

Expo export artifact directory (outside workspace):  
`C:\Users\roope\.gemini\antigravity\brain\97adef5c-7fc7-456a-9225-1c2e402cbead\scratch\expo-export-v2` (duration `1m25s`, exit code `0`).

---

## 2. Mobile Test Coverage (`mobile/tests/mobileSyncAndLogic.test.mjs`)

| # | Test Case | Status | Duration |
| :--- | :--- | :--- | :--- |
| 1 | Offline solo initialization creates synchronized 10-team league using shared engine | **PASS** | `2.88ms` |
| 2 | Bidding & purse calculations enforce exact shared increments and caps across platforms | **PASS** | `0.76ms` |
| 3 | Mini-2027 retention math matches web rules and bot engine respects budget limits | **PASS** | `0.46ms` |
| 4 | Multi-server `EXPO_PUBLIC` config connects to same RTDB nodes as web | **PASS** | `0.63ms` |
| 5 | Named AI bots: exact 9 names (`Sai`–`Phani`), Zigzag oscillation, waiting lobby start, `PASS_LOT`, and `recentBids` | **PASS** | `2.43ms` |
| 6 | Snapshot ordering (`lotSeq`, `stateSeq`, `bidSeq`), room code normalization, and bid timeout error formatting match backend contract | **PASS** | `0.54ms` |

**Note on Test #6 Fix:** Initial run failed because mock snapshots omitted `lotSeq`, and `shouldAcceptAuctionSnapshot` in `shared/engine/auctionDisplay.js` intentionally gates `stateSeq` comparisons behind `prevCursor.lotSeq > 0 || next.lotSeq > 0`. Adding `lotSeq: 1` (plus an explicit `stale_lot` assertion for `lotSeq: 0`) verified the actual shared ordering contract without altering production code.

---

## 3. Defects Found & Fixed During Mobile Audit

| File | Issue Found | Fix Applied |
| :--- | :--- | :--- |
| `mobile/src/contexts/AuctionContext.tsx` | Offline solo `placeBid` omitted `bidderId`, causing `localAuctionReducer` to silently ignore bids. | Passed `bidderId: user.uid` to `PLACE_BID`. |
| `mobile/src/contexts/AuctionContext.tsx` | `startAuction` returned early for `SERVER_LOCAL`. | Dispatched `START_AUCTION` for local solo rooms. |
| `mobile/src/contexts/AuctionContext.tsx` | Local solo rooms started directly in `active`, dropping `results`, `recentBids`, and bot personality metadata. | Defaulted `initialStatus: 'waiting'`, added `results` to `AuctionRoomState`, and forwarded `recentBids`, `personalityKey`, and `personalityLabel`. |
| `mobile/src/contexts/AuctionContext.tsx` | No backend-authoritative AI Auction Room mode existed on mobile. | Added `createAiCloudRoom` (`POST /api/auctions` with `isPublic: false` followed by `POST /api/auctions/:id/bots`). |
| `mobile/src/services/directoryApi.ts` & `mobile/src/screens/DashboardScreen.tsx` | History rows exposed `auction_id` while UI read `h.roomId` (`undefined`). | Mapped `roomId: item.roomId` in `fetchUserHistory()` and used `h.roomId || h.auction_id` in `DashboardScreen`. |
| `mobile/src/services/backendClient.ts` | Empty-body `5xx` errors surfaced generic failure messages. | Added clear `5xx` fallback message (`"Backend server temporarily unavailable (500). Please retry in a moment."`). |
| `mobile/src/screens/LobbyScreen.tsx`, `AuctionArenaScreen.tsx`, `SummaryScreen.tsx` | Missing bot personality labels, `thinkingBot` indicator, Android `BackHandler` exit confirm, destructive action confirms, lot bidding history, and summary Unsold/Top Buys/Left purse views. | Added all controls, labels, `AI_BOT_ROSTER` strategies modal, and summary tabs (`Squads`, `Top Buys`, `Unsold`). |

---

## 4. Untested / Blocked Platform Matrix

These items were **not** executed in this Windows CLI environment and must be verified before store release:

| Target / Scenario | Status | Reason / Prerequisite |
| :--- | :--- | :--- |
| Android Emulator UI & navigation QA | **NOT TESTED** | No Android emulator session run in this environment. |
| Physical Android phone & tablet QA (phones + landscape tablets, `BackHandler`, keyboard avoidance) | **NOT TESTED** | Requires physical Android hardware with Expo Go or `preview-apk` build. |
| iOS Simulator build & UI QA (iPhone & iPad) | **BLOCKED** | Requires macOS with Xcode; host OS is Windows. |
| Physical iPhone & iPad QA (Safe Area, gestures, tablet split layout, haptics) | **BLOCKED** | Requires macOS/Xcode or TestFlight/Apple Developer account. |
| Live mobile-to-backend E2E gameplay (auth, create/join room, WS live bids, pause/resume, AI bots, results, history) | **NOT TESTED** | Avoided mutating the live Neon PostgreSQL database connected in `server/.env`; run against a disposable staging DB before release. |
| Push notifications (Expo Push Token registration & delivery) | **BLOCKED** | `mobile/app.config.ts` retains placeholder `eas.projectId` (`00000000-0000-0000-0000-000000000000`) until one-time free `npx eas init` is run. |
| EAS cloud builds (`.apk`, `.aab`, `.ipa`) & store submissions | **NOT RUN** | Requires owner approval, Expo account login, and (for iOS store builds) Apple Developer membership. |

---

## 5. Related Mobile Documentation

- [MOBILE_ARCHITECTURE.md](file:///C:/VRSR/ipl/ipl-auction/docs/mobile/MOBILE_ARCHITECTURE.md)
- [ANDROID_SETUP.md](file:///C:/VRSR/ipl/ipl-auction/docs/mobile/ANDROID_SETUP.md)
- [IOS_SETUP.md](file:///C:/VRSR/ipl/ipl-auction/docs/mobile/IOS_SETUP.md)
- [API_INTEGRATION.md](file:///C:/VRSR/ipl/ipl-auction/docs/mobile/API_INTEGRATION.md)
- [BUILD_AND_RELEASE.md](file:///C:/VRSR/ipl/ipl-auction/docs/mobile/BUILD_AND_RELEASE.md)
