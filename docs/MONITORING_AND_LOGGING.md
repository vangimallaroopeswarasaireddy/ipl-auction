# Production Monitoring, Logging & Alerting Guide (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Built-In Observability Endpoints

| Endpoint | Auth | Response Signals | Recommended Poll Cadence |
| :--- | :--- | :--- | :--- |
| `GET /health` | Public | `status: "ok"`, `dbLatencyMs`, `uptimeSec`, `ws.connectedClients`, `ws.activeRoomsSubscribed` (`503 degraded` if Postgres `SELECT 1` fails) | Every `60s` via external monitor (UptimeRobot / Better Stack) |
| `GET /metrics` | Bearer (`admin` / `moderator`) | `uptimeSec`, `memoryMb` (`rss`), `users`, `activeAuctions`, `totalBids`, `ws` client & room counts | Every `60s`–`300s` via private cron/monitoring check |

---

## 2. Structured Application Logging & Audit Trails

- **JSON Logger (`server/src/utils/logger.js`):** Emits newline-delimited JSON to `stdout`/`stderr` with automatic redaction (`[REDACTED]`) for `password`, `passwordHash`, `accessToken`, `refreshToken`, `authorization`, `jwt`, and `token`.
- **PostgreSQL `audit_logs` Table:** Permanently records security and moderation events (`auth.change_password`, `auth.forgot_password`, `auction.create`, `admin.auction.delete`, `feedback.submit`, role edits).

---

## 3. Operational Inspection & Alerting Rules

- **Inspect Live Logs (VPS Docker):** `docker compose logs -f --tail=200 server caddy`
- **Alert Conditions to Configure:**
  1. `/health` non-200 or `dbLatencyMs > 500ms` across 2 consecutive checks -> Pager/Email alert.
  2. Server container RSS memory > 80% host/container limit -> Investigate pool / WebSocket load.
  3. Daily backup cron non-zero exit or missing `.json.gz` artifact -> Verify storage disk space & permissions.
