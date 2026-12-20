# 19 — Final Regression Report

**Audit Date:** 2026-12-19  
**Node.js Runtime:** `v20.19.5` (`npm 10.9.4`)

---

## 1. Baseline vs Post-Fix Comparison

| Suite / Command | Initial Baseline | Final Post-Fix Run | Exit Code | Delta / Notes |
| :--- | :--- | :--- | :---: | :--- |
| `npm run lint` | Pass | **Pass** | `0` | Final re-run after `.sr-only` & browser fixes; zero errors/warnings |
| `npm run build` | Pass (`5.81s`, `2,246` modules) | **Pass** (`4.25s`, `2,246` modules) | `0` | Final re-run after `.sr-only` & browser fixes (`dist/`) |
| `npm test` | `142/142` (`0` fail) | **`143/143`** (`0` fail, `0` skipped, `0` cancelled) | `0` | Added `BUG-SOLO-01` regression test (`tests/soloConnectionHandling.test.js`) |
| `npm run server:test` | `14/15` under `--experimental-test-coverage` (`fetch failed` flake at `roomLifecycleAndPresence.test.js:601`); `5/5` standalone | **`15/15`** (`0` fail, `0` skipped, `0` cancelled) | `0` | Re-run after `authLimiter` fix (`5.28s` total) |
| Live Browser Read-Only QA (`http://localhost:5173/`) | 4 visual/a11y/rate-limit issues found | **PASS** (5/5 targeted re-checks verified) | — | Light Mode `/`, `/privacy`, `/cookie-policy`, `Tab` skip link (`191.1×32px`), `390x844` scroll cue, `862x800` navbar pill |
| `npm run mobile:typecheck` | Pass | **Pass** | `0` | Unchanged since last mobile edit (`tsc --noEmit`) |
| `npm run mobile:test` | `4/4` pass | **`4/4`** (`0` fail, `0` skipped, `0` cancelled) | `0` | Unchanged since last mobile edit |
| `npx expo export` (Android + iOS offline) | — | **Pass** (`3.26 MB` Android, `3.25 MB` iOS `.hbc`) | `0` | Unchanged since export |
| Isolated `pg-mem` Auth Matrix & Load Bench (`scratch/load_bench.mjs`) | — | **Pass** (`16/16` unauth `401`, `5/5` user `403`, `8/8` concurrent bids `0` negative purses) | `0` | See `12-PERFORMANCE-LOAD-AUDIT.md` |

---

## 2. Regressions Observed
- **None introduced by audit fixes.**
- **Existing intermittent test flake noted (`BUG-TEST-01`):** `server/tests/roomLifecycleAndPresence.test.js:601` failed once with `fetch failed` under `--experimental-test-coverage` load, then passed standalone (`5/5`) and in full `npm run server:test` (`15/15`).
