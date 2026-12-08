# Production Monitoring & Observability Guide (Section 19)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Activation Status:** Monitoring endpoints & structured loggers are **built into `server/`**, ready to point external uptime probes at once production hosting is deployed (`docs/DEPLOYMENT_GUIDE.md`). *(No live production monitor is running prior to launch approval.)*

---

## 1. Built-In Observability Surfaces (`server/src/`)

| Surface | Route / Module | Authentication | Key Telemetry Exposed |
| :--- | :--- | :--- | :--- |
| **Health Probe** | `GET /health` | Public (`200 ok` / `503 degraded`) | `status`, `service`, `environment`, `dbLatencyMs`, `uptimeSec`, `ws` (`connectedClients`, `activeRoomsSubscribed`), `timestamp` |
| **Runtime Metrics** | `GET /metrics` | Bearer JWT (`admin` / `moderator`) | `uptimeSec`, `memoryMb` (RSS), `users`, `activeAuctions`, `totalBids`, `ws` statistics |
| **Admin KPI Summary** | `GET /api/admin/overview` | Bearer JWT (`admin` / `moderator`) | `totalUsers`, `activeUsers24h`, `totalAuctions`, `activeAuctions`, `completedAuctions`, `totalParticipants`, `totalBids`, `totalFeedbacks` |
| **Redacted JSON Logs** | `server/src/utils/logger.js` | Host / Container `stdout`/`stderr` | Structured JSON entries with automatic `[REDACTED]` scrubbing for credentials & tokens |

---

## 2. Recommended External Monitoring Setup (Free / Low-Cost Post-Launch)
1. **Uptime & SSL Expiry Checks:** Point **UptimeRobot** or **Better Stack** (free tier, 1–5 min interval) at:
   - `https://www.iplauctionlive.com` (HTTP `200`)
   - `https://api.iplauctionlive.com/health` (Assert HTTP `200` + JSON keyword `"ok"`)
   - Enable SSL certificate expiry alerts (`14 days` & `3 days` warning) on `www`, `api`, and `admin`.
2. **Error Tracking (Optional Future Enhancement):** Wire **Sentry** (`@sentry/node` on backend + `@sentry/react` on Web + `sentry-expo` on Mobile) strictly behind optional `SENTRY_DSN` env vars so local/offline builds remain zero-dependency.

---

## 3. Alert Thresholds & Baseline Performance Reference
Local benchmark baseline (`node server/scripts/benchmark.js`, single Node process on `pg-mem@3.0.14`):
- `GET /health`: avg `1.04 ms` (`p95: 1.89 ms`)
- `GET /api/players`: avg `5.06 ms` (`p95: 6.23 ms`)
- `POST /api/auctions/:id/bid`: avg `10.28 ms` (`p95: 11.68 ms`)
- `10`-client concurrent WS fanout: avg `9.80 ms` (`p95: 10.70 ms`)

Recommended production alert triggers:
- `/health` non-200 for `>= 2` consecutive polls -> P0 alert.
- `dbLatencyMs > 500 ms` sustained -> Inspect managed Postgres connection pool (`DB_POOL_MAX`, network region latency).
- Process RSS `memoryMb > 80%` container RAM (e.g., `> 400 MB` on a `512 MB` instance) -> Restart cleanly & inspect WS client retention.
- `HTTP 429` or `HTTP 5xx` spikes in proxy logs -> Review rate limits / faulty deploy (`docs/ROLLBACK_PLAN.md`).
