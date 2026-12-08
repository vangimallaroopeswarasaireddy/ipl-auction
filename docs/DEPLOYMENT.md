# Production Deployment & Infrastructure Ownership Guide

Author & Owner: **Vangimalla Roopeswara Sai Reddy**

Deploy your independent **Node.js + WebSocket server (`server/`)**, **PostgreSQL database**, **Web SPA (`dist/`)**, and **Android/iOS mobile apps (`mobile/`)** completely under your own accounts.

---

## Step 1: Provision Owned PostgreSQL Database

Choose any PostgreSQL 15/16 provider under your account:
- **Free Tier:** [Neon](https://neon.tech) or [Render Managed Postgres](https://render.com) (`render.yaml` creates `ipl-auction-db` automatically)
- **Self-Hosted VPS:** `docker-compose.yml` runs `postgres:16-alpine` on private Docker network `ipl_internal`

Record your `DATABASE_URL`. For managed cloud PostgreSQL, set `DATABASE_SSL=true`.

---

## Step 2: Deploy the Independent Backend Server (`server/`)

### Option A: Zero-Config Blueprint on Render (`render.yaml`)

1. Fork/push this repository to your own GitHub account.
2. Create a new **Blueprint Instance** in Render connected to your repository (`render.yaml` provisions both `ipl-auction-db` PostgreSQL and `ipl-auction-api` Node Web Service).
- **Environment Variables:**
  - `CORS_ORIGINS=https://www.iplauctionlive.com,https://iplauctionlive.com`
  - `ADMIN_EMAIL=admin@iplauctionlive.com`
  - `ADMIN_PASSWORD=<strong-password>`

### Option B: Self-Hosted Ubuntu / Oracle Always-Free VPS with Auto-HTTPS (`Caddy`)

```bash
git clone https://github.com/vangimallaroopeswarasaireddy/ipl-auction.git
cd ipl-auction
npm ci && npm run build

# Provide production env secrets
export POSTGRES_PASSWORD=$(openssl rand -hex 24)
export JWT_ACCESS_SECRET=$(openssl rand -hex 32)
export JWT_REFRESH_SECRET=$(openssl rand -hex 32)
export DOMAIN_NAME=api.iplauctionlive.com
export CORS_ORIGINS=https://www.iplauctionlive.com

# Boot Postgres + Node API/WS + Caddy automatic Let's Encrypt SSL
docker compose --profile proxy up -d --build
```

Verify live health check:

```bash
curl -s https://api.iplauctionlive.com/health
# Expected: {"ok":true,"status":"healthy","database":"connected",...}
```

*(See [`deploy/nginx.conf`](../deploy/nginx.conf) if you prefer Nginx + Certbot instead of Caddy, and see [`docs/INFRASTRUCTURE.md`](INFRASTRUCTURE.md) for a full free-tier vs paid cost comparison and monitoring setup.)*

---

## Step 3: Deploy the Web Frontend

Deploy `dist/` to **Vercel**, **Cloudflare Pages**, **Render Static**, or serve via Caddy/Nginx:

- Build Command: `npm run build`
- Output Directory: `dist`
- Environment Variables:
  - `VITE_API_URL=https://api.iplauctionlive.com`
  - `VITE_ADMIN_EMAIL=admin@iplauctionlive.com`
  - `VITE_CONTACT_EMAIL=contact@iplauctionlive.com`
  - `VITE_APP_URL=https://www.iplauctionlive.com`
  - `VITE_GITHUB_REPO=vangimallaroopeswarasaireddy/ipl-auction`

---

## Step 4: Configure & Distribute Mobile Builds (Android & iOS)

Point `mobile/.env` (or EAS Secrets) at the **exact same** backend URL:

```env
EXPO_PUBLIC_API_URL=https://api.iplauctionlive.com
EXPO_PUBLIC_EAS_PROJECT_ID=your-eas-project-uuid
```

Follow [`docs/MOBILE_BUILD_GUIDE.md`](MOBILE_BUILD_GUIDE.md) to compile Android APK/AAB and Apple App Store binaries.

---

## Step 5: Backups, Monitoring & GitHub Ownership

1. **Automated Backups:** Run `npm run server:backup` cleanly on a daily schedule (outputs gzip-compressed, SHA-256 checksummed snapshots in `server/backups/`), and copy backups off-host regularly. Test restores with `node server/scripts/restore.js <backup-file.json.gz>`.
2. **Continuous Integration:** [`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml) automatically validates backend PostgreSQL tests, Web tests & Vite production builds, Mobile TypeScript checks, and Docker image builds.
3. **Transfer Git Remote Ownership:**

```bash
git remote set-url origin https://github.com/vangimallaroopeswarasaireddy/ipl-auction.git
git status
```
