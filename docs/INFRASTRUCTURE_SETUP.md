# Infrastructure Setup & Domain Configuration (`iplauctionlive.com`)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Selected Domain Architecture

Recommended available domain selected for the independent deployment: **`iplauctionlive.com`** (unregistered via public Verisign RDAP check at documentation time — purchase manually through your own Cloudflare Registrar / Porkbun / Namecheap account).

| Hostname | Role | Target Service |
| :--- | :--- | :--- |
| `www.iplauctionlive.com` / `iplauctionlive.com` | Primary Web SPA | Static CDN (Render Static / Vercel / Cloudflare Pages) or VPS Caddy |
| `api.iplauctionlive.com` | REST API + `/ws` WebSocket Server | Node.js `server/` (`render.yaml` / Docker Compose / VPS) |
| `admin.iplauctionlive.com` | Moderation & Admin Console | Routes directly to `<AdminPanel />` (`isAdminHost` in `src/App.jsx`) |

---

## 2. DNS Records

| Type | Name | Target / Value | Proxy / Notes |
| :--- | :--- | :--- | :--- |
| `A` or `CNAME` | `@` / `www` | Web host IP or CDN CNAME | Enables HTTPS via Let's Encrypt / CDN SSL |
| `CNAME` / `A` | `api` | Backend host (`<service>.onrender.com` or VPS IP) | Ensure WebSocket upgrades (`/ws`) are allowed |
| `CNAME` / `A` | `admin` | Same target as `www` | Serves admin UI when host starts with `admin.` |

---

## 3. Hosting Profiles (Zero-Cost vs VPS)

1. **Zero-Cost Cloud Blueprint (`render.yaml` + Neon/Render Postgres):**
   - `ipl-auction-db` PostgreSQL + `ipl-auction-api` Node service + `ipl-auction-web` static site.
   - Generate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` via `openssl rand -hex 32`.
   - Set `CORS_ORIGINS=https://www.iplauctionlive.com,https://iplauctionlive.com,https://admin.iplauctionlive.com`.
2. **Self-Hosted Container Stack (`docker-compose.yml` + `deploy/Caddyfile`):**
   - Runs PostgreSQL 16 on private bridge network `ipl_internal` alongside `server/` and Caddy automatic HTTPS.
   - Also see [`deploy/nginx.conf`](../deploy/nginx.conf) for explicit TLS 1.2/1.3 & 24h WebSocket timeout configuration.

---

## 4. PostgreSQL Security & Automated Backups

- **Transport Security:** Managed Postgres requires `DATABASE_SSL=true`.
- **Migrations & Seeding:** Run `npm run server:migrate` and `npm run server:seed`.
- **Snapshots & Restore Drills:**
  ```bash
  npm run server:backup
  node server/scripts/restore.js server/backups/<snapshot>.json.gz
  ```
