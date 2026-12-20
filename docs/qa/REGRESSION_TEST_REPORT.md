# IPL Auction — Regression Test Report

**Test Date:** 2026-12-20  
**Scope:** Re-execution of all automated backend, web/shared, mobile, lint, and production build suites after applying all fixes in [BUG_FIX_LOG.md](./BUG_FIX_LOG.md).

## 1. Executed Regression Summary

| Test ID | Suite / Command | Expected | Actual | Duration | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| REG-01 | `npm run server:test` (`backend`, `integrationSuite`, `roomLifecycleAndPresence`, `liveBiddingSync`, `qaMasterSuite`) | `23/23` pass, exit `0` | **`23/23` pass, `0` fail** | `5724.51ms` | PASS |
| REG-02 | `npm test` (14 web & shared unit suites) | `147/147` pass, exit `0` | **`147/147` pass, `0` fail** | `2855.98ms` | PASS |
| REG-03 | `npm run mobile:test` (`mobile/tests/mobileSyncAndLogic.test.mjs`) | `6/6` pass, exit `0` | **`6/6` pass, `0` fail** | `308.81ms` | PASS |
| REG-04 | `npm run mobile:typecheck` (`tsc --noEmit`) | Exit `0` | **Exit `0`** | — | PASS |
| REG-05 | `npm run lint` (`eslint .`) | Exit `0`, `0` errors | **Exit `0`, `0` errors, `0` warnings** | — | PASS |
| REG-06 | `npm run build` (`vite build`) | Exit `0`, clean dist | **`2246` modules transformed, exit `0`** | `4.26s` | PASS |
| REG-07 | Offline Expo Export (`android` + `ios`, `EXPO_OFFLINE=1`) | Clean Android & iOS `.hbc` bundles | **Exit `0`** — iOS `1145` modules (`5556ms`, `3.29 MB` `.hbc`), Android `1146` modules (`8660ms`, `3.3 MB` `.hbc`), `43` assets | `20s` | PASS |
| REG-08 | Post-fix live browser UI re-test (`http://localhost:5173/`) | All 6 UI fixes verified live | **`6/6` PASS** (`/` Light hero & Cookie dialog, `/profile`, `/support`, `/admin`, `/players` empty/Clear/Escape, `375px` Feedback FAB) | — | PASS |

**Total Automated Unit / Integration Tests Verified Post-Fix:** **`176 / 176` PASS** (`23` server + `147` web/shared + `6` mobile), `0` failed.  
*(Note: Permanent regression test suite `server/tests/qaMasterSuite.test.js` was wired into `server/package.json` `"test"` script so all 7 QA checks run on every future CI/local run.)*
