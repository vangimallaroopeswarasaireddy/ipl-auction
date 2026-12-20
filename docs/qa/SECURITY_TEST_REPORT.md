# IPL Auction — Security Test Report

**Scope:** Safe local/isolated tests on `pg-mem` + static security review of `src/`, `mobile/`, `server/`, `shared/`, `public/`, CI/CD. Zero external attacks or secret disclosures.  
**Test Date:** 2026-12-20

## 1. Executed & Audited Security Test Table

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| SEC-01 | Auth (P0) | Register `ADMIN_EMAIL` when `ADMIN_PASSWORD` is empty | Must NOT grant admin (`403` on `/api/admin/overview`) | Baseline **FAIL** (`200`); fixed `authRoutes.js:369` -> **PASS** (`403`) | PASS | `qaMasterSuite.test.js` `QA-SEC-01` |
| SEC-02 | IDOR (P0) | `POST /api/auctions/solo/sync` targets victim room ID | Reject (`400`/`403`), victim stays `waiting` | Baseline **FAIL** (`201` overwrite); fixed `auctionEngine.js:2591` -> **PASS** (`400`) | PASS | `qaMasterSuite.test.js` `QA-SEC-02` |
| SEC-03 | Integrity (P1) | `DELETE /api/users/history/:id` on waiting/active room | Reject (`409 AUCTION_ACTIVE`) | Fixed `userRoutes.js:136` -> **PASS** (`409`) | PASS | `qaMasterSuite.test.js` `QA-SEC-03` |
| SEC-04 | AuthZ (P1) | Outsider `POST /api/auctions/:id/messages` | Reject (`403 FORBIDDEN`) | Baseline **FAIL** (`201`); fixed `auctionEngine.js:2565` -> **PASS** (`403`) | PASS | `qaMasterSuite.test.js` `QA-SEC-04` |
| SEC-05 | WS AuthZ (P1) | Kicked participant WS connection terminated | Socket closed (`4003`) | Fixed `socketServer.js` + `auctionEngine.js:1576` -> **PASS** | PASS | `qaMasterSuite.test.js` `QA-SEC-04` |
| SEC-06 | SQLi (P1) | Crafted table/column identifier in `restoreSnapshotObject` | Rejected before SQL runs | Baseline **FAIL** (executed `DROP TABLE users`); fixed `restore.js:20-50` -> **PASS** | PASS | `qaMasterSuite.test.js` `QA-SEC-05` |
| SEC-07 | Auth (P2) | Refresh token `SELECT ... FOR UPDATE` row lock | Concurrent refresh safe | Fixed `authRoutes.js:546` -> **PASS** | PASS | `npm run server:test` |
| SEC-08 | WS DoS (P2) | Frame `maxPayload` cap | Limit payload size | Added `maxPayload: 64 * 1024` in `socketServer.js:7` | PASS | Code + `npm run server:test` |
| SEC-09 | RBAC | Regular user tries `/admin/*`, `POST /players`; unauth WS rejected | `403` / `401` | Passed | PASS | `QA-API-01`, `backend.test.js` #2-#3 |
| SEC-10 | Prod Secrets | Weak/duplicate prod JWT secrets rejected; strict CORS; rate limit `429` | Throws / blocks / `429` | Passed | PASS | `integrationSuite.test.js` #4 |
| SEC-11 | Admin UI (P1) | `AdminPanel` feedback DELETE failure swallowing | Errors surfaced, row retained | Removed `.catch(() => {})` in `AdminPanel.jsx:492` | PASS | Code + ESLint + build |
| SEC-12 | Git Secrets | `.env`, `server/.env`, `mobile/.env` untracked | Only `*.example` in git | Verified | PASS | `git ls-files` |
| SEC-13 | Tokens (P1) | Web JWT stored in `localStorage` & passed in WS `?token=` query string | HttpOnly cookies / short-lived WS ticket | Open P1 architectural item | FAIL | `src/lib/backendClient.js:29,386` |
| SEC-14 | Private ACL (P1) | `GET /auctions/:id`, `POST /join`, WS join check `is_public` | Private rooms enforce membership/invite | Open P1 item | FAIL | `auctionRoutes.js:234-262`, `socketServer.js:51` |
| SEC-15 | Account Del (P1) | `auctions.host_user_id ON DELETE CASCADE` destroys hosted rooms | Preserve or transfer hosted rooms | Open P1 migration item | FAIL | `001_initial_schema.sql:128` |
| SEC-16 | Seed Admin (P0*) | `seed.js` promotes existing account matching `ADMIN_EMAIL` unconditionally | Require explicit flag / password verification | Logged as P0-related backlog when `ADMIN_PASSWORD` is configured | NOT TESTED | `server/src/db/seed.js:59-92` |
| SEC-17 | Consent/XSS (P2) | `AuctionSummary.jsx:66` AdSense bypass; `TextChat.jsx:177` unvalidated `http://` `.gif` URL; missing CSP in `public/_headers` | Consent gate, `https://` allowlist, CSP | Open P2 items | FAIL | Static audit |
| SEC-18 | Dependencies | `npm audit` on root & `server/` | Check CVEs | Sandbox returned `403 Forbidden` on `registry.npmjs.org` | BLOCKED | `npm audit` exit `1` |
