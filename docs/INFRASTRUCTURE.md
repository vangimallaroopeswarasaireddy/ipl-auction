# IPL Auction — Independent Infrastructure & Hosting Architecture

Author & Owner: **Vangimalla Roopeswara Sai Reddy**

---

## 1. Unified Platform Topology

Web, Android, and iOS clients no longer depend on third-party Firebase or Cloudflare D1 accounts controlled by the original upstream template. Every platform connects to infrastructure created, configured, and owned exclusively by you:

```text
  WEB APP (React + Vite)
            │
  ANDROID APP (Expo / RN) ──▶ HTTPS REST API (/api/*) + WSS WebSockets (/ws)
            │                             │
  iOS APP (Expo / RN)                     ▼
                             NODE.JS BACKEND SERVER (server/)
                                          │
                                          ▼
                             OWNED POSTGRESQL DATABASE
```

Offline Solo vs AI Bot mode remains 100% functional on-device (`localStorage` / `AsyncStorage`) and syncs finished sessions to PostgreSQL (`POST /api/auctions/solo/sync`) when connected.

---

## 2. Hosting Options Evaluation (Free-Tier First vs Low-Cost Production)

You do **not** need a paid cloud server on day one. Below is an honest comparison of reliable free and low-cost options:

| Option | Stack Split | Free Tier / Cost | Quotas, Sleep & Limitations | Best For |
| :--- | :--- | :--- | :--- | :--- |
| **A. Render Free + Neon Free Postgres** | Render Web Service (`render.yaml`) + Neon PostgreSQL + Render Static / Vercel Web | **\$0 / mo** | Render Free web services spin down after **15 min** of HTTP/WS inactivity (cold start ~30–50s); 750 free instance hrs/mo; Neon Free provides **0.5 GB** storage & autosuspends idle compute. | Portfolio demos, testing across Web/Android/iOS without a credit card. |
| **B. Fly.io + Supabase/Neon Free Postgres** | Containerized `server/Dockerfile` on Fly.io + managed Postgres | **\$0–\$5 / mo** | Always-warm tiny VM (`shared-cpu-1x` 256MB), native sticky WebSockets, **160 GB/mo** outbound bandwidth; card required on signup even for free allowance. | Low-latency always-on WebSockets without 15-minute cold sleep. |
| **C. Oracle Cloud Always Free ARM VPS + Caddy + Docker Compose** | Single VM running `docker-compose.yml` (`postgres` + `server` + `caddy` SSL + built `dist/`) | **\$0 / mo forever** | Generous ARM VM (up to 4 OCPUs / 24 GB RAM / 200 GB block storage). Requires OS patching, domain DNS (`A` record), and firewall port `80/443` setup; Oracle identity check on account creation. | Zero sleep, full root ownership, unlimited concurrent WebSockets at \$0 cost. |
| **D. Railway / Render Starter Upgrade** | Render Starter API (\$7/mo) + Managed Postgres (\$7/mo) or Railway Hobby (\$5/mo usage) | **\$5–\$14 / mo** | Zero cold starts, automated daily point-in-time DB backups, managed TLS & metrics dashboard. | Smooth production upgrades when traffic grows. |

---

## 3. SSL/TLS, Custom Domain & Reverse Proxy Setup

Two production-ready reverse proxy configurations live under [`deploy/`](../deploy/):

1. **Caddy (Recommended for VPS — Zero-Config Auto HTTPS):** [`deploy/Caddyfile`](../deploy/Caddyfile) automatically issues and renews Let's Encrypt TLS certificates, configures HSTS/security headers, upgrades `/ws` WebSockets, proxies `/api/*` + `/health`, and serves the static Web `dist/` bundle.
2. **Nginx + Certbot:** [`deploy/nginx.conf`](../deploy/nginx.conf) provides explicit TLS 1.2/1.3 termination, `Upgrade` / `Connection` headers with 24h WebSocket read/send timeouts, and immutable caching headers for `/assets/*`.

### Recommended DNS Layout

- `www.iplauctionlive.com` / `iplauctionlive.com` -> Web frontend (Vercel, Cloudflare Pages, Render Static, or VPS reverse proxy)
- `api.iplauctionlive.com` -> Your owned Node.js + WebSocket server (`VITE_API_URL=https://api.iplauctionlive.com`, `EXPO_PUBLIC_API_URL=https://api.iplauctionlive.com`)
- `admin.iplauctionlive.com` -> Admin Dashboard host (`admin.` subdomain routes directly to `<AdminPanel />`)

---

## 4. Security Checklist & Ownership Boundaries

- **Credentials Hygiene:** Never commit `.env`, `server/.env`, `mobile/.env`, or database URLs. Rotate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` per environment using `openssl rand -hex 32`.
- **Database Network Security:** Keep `DATABASE_URL` restricted inside private container networks (`docker-compose.yml` -> `ipl_internal`) or enforce TLS (`DATABASE_SSL=true`) + IP allowlists when hosting PostgreSQL remotely.
- **Role-Based Access Control:** Admin endpoints require signed JWT + DB `admin`/`moderator` role (`user_roles`). Configure `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `server/.env` once to bootstrap your admin account safely via `npm run server:seed`.
- **SQL Injection & Input Validation:** All queries use parameterized `$1, $2...` bindings, and all HTTP request bodies pass strict `zod` schemas (`server/src/middleware/validate.js`).

---

## 5. Monitoring, Backups & Disaster Recovery

1. **Liveness Monitoring:** Poll `GET https://api.iplauctionlive.com/health` every 60s using an external monitor (UptimeRobot, Better Stack, or Prometheus). It actively verifies live `SELECT 1` PostgreSQL connectivity (`database: "connected"`) and active WebSocket client/room counts.
2. **Structured JSON Logs & Audit Trails:** All HTTP requests, WebSocket errors, kicks, admin deletions, and feedback submissions are emitted as structured JSON logs to `stdout`/`stderr` and security-sensitive events are persisted in PostgreSQL `audit_logs`.
3. **Automated Backups:** Run `npm run server:backup` on a daily cron or GitHub Actions schedule to save SHA-256 checksummed `.json.gz` snapshots under `server/backups/` (or run `pg_dump` to off-server encrypted storage such as Cloudflare R2 / S3).
4. **Restore Drill:** Regularly test restoring a snapshot against a staging PostgreSQL container using `node server/scripts/restore.js <snapshot.json.gz>`.
