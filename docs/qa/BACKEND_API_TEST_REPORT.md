# IPL Auction — Backend API Test Report

**Environment:** Isolated `pg-mem` + real HTTP (`fetch` on `127.0.0.1:0`) via `npm run server:test` (`23/23` PASS, `5724.51ms`) + read-only probes against live `localhost:4000` (Neon PostgreSQL).  
**Test Date:** 2026-12-20

## 1. Executed Test Results

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| API-01 | Health | Live `GET /health` | `200`, `status: ok`, DB latency reported | `200`, `status: ok`, `dbLatencyMs: 257`, `ws.connectedClients: 0` | PASS | `Invoke-RestMethod http://localhost:4000/health` |
| API-02 | Public Read | Live `GET /api/auctions/public`, `/stats`, `/teams`, `/players?limit=5` | `200` on all public endpoints | All returned `200` | PASS | Live read-only probe |
| API-03 | Auth Gate | Live `GET /api/users/profile` & `/api/admin/overview` unauth | `401 Unauthorized` | Both returned `401` | PASS | Live read-only probe |
| API-04 | Auth | Google auth register/login/invalid token/no silent email link | `201`/`200`/`401`/`409` (`ACCOUNT_LINK_REQUIRED`) | Passed in `backend.test.js` #1 | PASS | `npm run server:test` #1 (`1083.25ms`) |
| API-05 | Auth | Public `/register` with `ADMIN_EMAIL` when `ADMIN_PASSWORD` unset | `403` on `/api/admin/overview` | Baseline **FAIL** (`200`); fixed -> **PASS** (`403`) | PASS | `qaMasterSuite.test.js` `QA-SEC-01` (`961.69ms`) |
| API-06 | Auth | `/logout` revokes refresh token; subsequent `/refresh` fails | `200` then `401` | Passed | PASS | `qaMasterSuite.test.js` `QA-API-01` (`375.77ms`) |
| API-07 | Auth | Production JWT secret validation, CORS, guest pw-change block, 429 rate limit | Throws on weak/duplicate prod secrets; `429` on burst | Passed | PASS | `integrationSuite.test.js` #4 (`998.79ms`) |
| API-08 | Users | `GET`/`PUT /api/users/profile` + `has_password` flag | `200`, safe fields only | Passed | PASS | `QA-API-01` |
| API-09 | Users | `DELETE /api/users/history/:id` active vs completed room | `409` waiting/active; `200` after end | Fixed (`409` -> `200`) | PASS | `QA-SEC-03` (`309.28ms`) |
| API-10 | Users | `POST`/`DELETE /api/notifications/tokens` | `200` register & delete | Passed | PASS | `QA-API-01` |
| API-11 | Users | Self-service `DELETE /api/users/me` | `200`, anonymizes user records | Passed in `pg-mem` *(note: hosted-auction cascade FK remains open P1)* | PARTIAL | `integrationSuite.test.js` #6 (`523.15ms`) |
| API-12 | Solo Sync | `POST /api/auctions/solo/sync` valid `SOLO-*`, bad prefix, victim room ID | `201` on `SOLO-QA01`; `400` bad prefix; `403` victim overwrite | Baseline **FAIL** (`201` overwrite); fixed -> **PASS** | PASS | `QA-SEC-02` (`288.56ms`) & `QA-API-01` |
| API-13 | Rooms | `POST /api/auctions/:id/leave` (host vs guest) | Host `400`; guest `200` | Passed | PASS | `QA-API-01` |
| API-14 | Rooms | `POST /api/auctions/:id/messages` outsider chat | `403 FORBIDDEN` | Baseline **FAIL** (`201`); fixed -> **PASS** (`403`) | PASS | `QA-SEC-04` (`544.02ms`) |
| API-15 | Rooms/Bots | `POST /bots` & `DELETE /bots/:id` mid-auction | `409 INVALID_STATE` | Fixed & verified | PASS | `QA-SEC-04` |
| API-16 | Catalog/Admin | Non-admin denied `/admin/settings`, `/admin/audit-logs`, `POST /players`; admin CRUD succeeds | User `403`; admin `200`/`201` | Passed | PASS | `QA-API-01` |
| API-17 | SSE Stream | `GET /api/auctions/activity/stream` | `SOLD`-only, no `auctionId`, dedupe | Passed | PASS | `integrationSuite.test.js` #7 (`416.48ms`) |
| API-18 | OpenAPI | Live Swagger/OpenAPI drift vs `65` endpoints | All routes documented | `9` routes missing from `openApiSpec.js` (P3) | PARTIAL | Static audit |
| API-19 | Auth | Real SMTP email delivery for `/forgot-password` | Email delivered in prod | No email provider wired (`devResetToken` dev-only) | BLOCKED | `server/src/routes/authRoutes.js:762-803` |
