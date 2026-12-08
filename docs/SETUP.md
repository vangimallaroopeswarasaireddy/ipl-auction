# Setup & Local Development Guide

This guide walks through setting up the **IPL Auction** monorepo locally with your **own PostgreSQL database and Node.js + WebSocket server** serving Web, Android, and iOS from one unified codebase.

---

## Prerequisites

- **Node.js 20+** and **npm 10+**
- **PostgreSQL 16** (either via Docker Desktop / `docker compose up postgres`, local Postgres installer, or a free managed database such as Neon / Supabase Postgres)
- **Android Studio / Android SDK** (optional for local Android emulation/builds)
- **Xcode on macOS** (optional for local iOS Simulator/Archive builds; EAS Cloud Build can compile iOS binaries remotely)

---

## 1. Set Up PostgreSQL & Independent Backend (`server/`)

```bash
cd server
npm install
cp .env.example .env
```

Edit `server/.env`:
- Set `DATABASE_URL` (e.g., `postgres://ipl_admin:your_password@localhost:5432/ipl_auction`, or your Neon/Supabase connection string with `DATABASE_SSL=true`)
- Set unique development secrets for `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET`
- Optionally set `ADMIN_EMAIL` and `ADMIN_PASSWORD` so seeding creates your admin account automatically

Apply migrations, seed catalog + RBAC roles, and start the server:

```bash
npm run migrate
npm run seed
npm run dev     # Starts REST API + WebSocket server at http://localhost:4000
```

Alternatively, boot both PostgreSQL 16 and the server container with Docker Compose from the repository root:

```bash
# Set POSTGRES_PASSWORD, JWT_ACCESS_SECRET, and JWT_REFRESH_SECRET in your environment
docker compose up -d --build
```

Run backend verification tests (executes SQL migrations, RBAC, token rotation, REST & WebSocket bidding, and backup/restore roundtrip using an embedded Postgres engine — no external server needed):

```bash
npm test
```

---

## 2. Configure & Run the Web App

From the repository root:

```bash
npm install
cp .env.example .env
```

In local development, `vite.config.js` proxies `/api/*` and `/ws` directly to `http://localhost:4000`, so `VITE_API_URL` can remain empty in `.env`. Set `VITE_ADMIN_EMAIL` to match your admin account email.

```bash
npm run dev       # Start Vite dev server at http://localhost:5173
npm test          # Run Web/shared automated test suite
npm run build     # Build production static bundle in dist/
```

---

## 3. Configure & Run Android / iOS App (`mobile/`)

```bash
cd mobile
npm install
cp .env.example .env
```

Configure `mobile/.env` to point at your backend server:
- **Android Emulator:** `EXPO_PUBLIC_API_URL=http://10.0.2.2:4000`
- **iOS Simulator:** `EXPO_PUBLIC_API_URL=http://localhost:4000`
- **Physical Phone on Wi-Fi:** `EXPO_PUBLIC_API_URL=http://<your-computer-LAN-IP>:4000` (and add that origin/LAN access cleanly)
- Optional: set `EXPO_PUBLIC_EAS_PROJECT_ID` for remote Expo push notifications

Start Expo:

```bash
npm start         # Press 'a' for Android, 'i' for iOS Simulator, or scan QR in Expo Go
npm run typecheck # Verify strict TypeScript diagnostics
npm test          # Run mobile logic parity tests
```

---

## 4. Independent GitHub Repository & Secret Safety

Before creating your own repository and pushing source code:

1. Create a brand-new repository named `ipl-auction` under **your own GitHub account** (via GitHub.com).
2. Verify no `.env` files, API secrets, database passwords, or Android/iOS signing keystores are staged:
   ```bash
   git status
   ```
3. Point `origin` to your repository instead of the original upstream repo:
   ```bash
   git remote set-url origin https://github.com/vangimallaroopeswarasaireddy/ipl-auction.git
   git remote -v
   ```
4. Configure GitHub Actions ([`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml)) so every push verifies backend PostgreSQL tests, Web tests & production Vite builds, Mobile TypeScript checks, and the backend Dockerfile.

---

## 5. Ongoing Maintenance Guide

- **Add/Update Players & Retentions:** Update [`shared/data/players.js`](../shared/data/players.js) or [`shared/data/retentions.js`](../shared/data/retentions.js), run `npm test`, and re-run `npm run server:seed` to upsert players into PostgreSQL across Web, Android, and iOS.
- **Database Schema Changes:** Never edit applied migration files; add a new sequentially numbered file under `server/migrations/` (e.g., `003_add_feature.sql`) and run `npm run server:migrate`.
- **Rotate JWT Secrets:** Generate new 64-char secrets (`openssl rand -hex 32`), update `JWT_ACCESS_SECRET` / `JWT_REFRESH_SECRET` in `server/.env` or your host settings, and restart the server.
- **Monitor Server & Database Health:** Poll `/health` regularly, inspect structured JSON logs, and test restore drills as documented in [`docs/BACKUP_AND_RECOVERY.md`](BACKUP_AND_RECOVERY.md).
- **Security Hardening & Domain Updates:** Follow [`docs/SECURITY.md`](SECURITY.md) and [`docs/DOMAIN_AND_DNS.md`](DOMAIN_AND_DNS.md).
