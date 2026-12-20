# 16 — Automated Test Coverage Report

**Audit Date:** 2026-12-19  
**Coverage Tool:** Node.js v20.19.5 built-in `--experimental-test-coverage`  
**Overall Phase Status:** **PARTIAL** (strong shared/auction engine coverage; weak frontend network client, admin write routes, and WS error-branch coverage)

---

## 1. Suite Totals

| Suite | Command | Lines | Branches | Functions | Pass / Fail |
| :--- | :--- | :---: | :---: | :---: | :---: |
| Web / Shared (`./tests`) | `node --experimental-test-coverage --env-file-if-exists=.env --test ./tests` | **89.70%** | **78.45%** | **81.82%** | Baseline `142/142`; Post-fix `143/143` *(added `BUG-SOLO-01`)* |
| Backend (`server/tests/*.test.js`) | `node --experimental-test-coverage --test server/tests/*.test.js` | **85.16%** | **67.83%** | **74.76%** | Coverage run `14/15` *(transient `fetch failed` flake in `roomLifecycleAndPresence.test.js:601`)*; Re-run `npm run server:test` **`15/15`** |
| Mobile (`mobile/tests/`) | `npm run mobile:test` | Not instrumented | Not instrumented | Not instrumented | `4/4` pass |
| Browser E2E / Playwright | Not configured in repo | — | — | — | Manual read-only QA run separately (see `03` / `17`) |

*(Node's table outputs `line % | branch % | funcs %`; statement-level percentages are not emitted separately by Node v20 text reporter.)*

---

## 2. Critical Coverage Gaps (Lowest-Covered Important Modules)

| File | Line % | Branch % | Funcs % | Risk / Gap |
| :--- | :---: | :---: | :---: | :--- |
| `src/lib/backendClient.js` | `10.68%` | `25.00%` | `0.00%` | REST retry/refresh/WS client largely untested by unit tests |
| `src/lib/directoryApi.js` | `22.18%` | `44.83%` | `12.00%` | Directory/SSE normalization partially untested |
| `cloudflare/worker.js` | `31.23%` | `46.48%` | `29.63%` | Secondary worker endpoints mostly uncovered |
| `server/src/utils/logger.js` | `46.00%` | `83.33%` | `66.67%` | Redaction helpers not exercised (tests run `silent: true`) |
| `server/src/db/pool.js` | `49.06%` | `66.67%` | `50.00%` | Expected since tests inject `pg-mem` instead of `pg.Pool` |
| `src/lib/localSoloStore.js` | `54.67%` | `67.24%` | `55.56%` | Two-tab lease edge paths partially covered |
| `server/src/routes/catalogRoutes.js` | `58.17%` | `46.15%` | `55.56%` | `GET /players/:id`, `POST /players`, `PATCH /players/:id` happy paths uncovered |
| `server/src/routes/adminRoutes.js` | `61.72%` | `60.00%` | `16.67%` | Only `/admin/overview` tested; write/list endpoints uncovered |
| `shared/engine/soloSessionHelpers.js` | `66.79%` | `58.54%` | `75.00%` | Pacing/celebration edges uncovered *(partially addressed by `BUG-SOLO-01` regression test)* |
| `server/src/routes/userRoutes.js` | `68.90%` | `62.50%` | `50.00%` | Profile PUT, history, notifications CRUD uncovered |
| `server/src/ws/socketServer.js` | `73.26%` | `51.77%` | `63.41%` | Ban/expiry/error WS close paths uncovered |
| `server/src/services/auctionEngine.js` | `77.40%` | `56.83%` | `71.43%` | Several admin/lifecycle/error branches uncovered |

---

## 3. High-Value Tests Recommended Next
1. Unit tests for `src/lib/backendClient.js` token refresh queue and WS reconnect backoff.
2. Integration tests covering `POST /api/auth/logout`, `POST/PATCH /api/players`, `PATCH /api/admin/users/:id/role` (`200` + `404`), and `PUT /api/users/profile`.
3. Investigate & harden `roomLifecycleAndPresence.test.js:601` transient `fetch failed` (likely ephemeral socket reuse or timing race under `--experimental-test-coverage` load).
4. Add Playwright E2E suite against an isolated test DB (never production Neon).
