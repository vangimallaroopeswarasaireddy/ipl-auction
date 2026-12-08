# Contributing to IPL Auction

Thank you for contributing to **IPL Auction**, created and maintained by **Vangimalla Roopeswara Sai Reddy** (B.Tech CSE, Batch of 2028, Amrita Vishwa Vidyapeetham, Chennai).

---

## Development Setup

1. Install dependencies across workspaces:
   ```bash
   npm install
   npm install --prefix server
   npm install --prefix mobile
   ```
2. Copy environment templates (never commit real secrets or `.env*` files):
   - `cp .env.example .env`
   - `cp server/.env.example server/.env`
   - `cp mobile/.env.example mobile/.env`
3. Start PostgreSQL & run migrations:
   ```bash
   npm run server:migrate
   npm run server:seed
   npm run server:dev
   ```
4. Start Web (`npm run dev`) or Mobile (`npm start --prefix mobile`).

---

## Pull Request & Code Quality Standards

- **Shared Domain Logic First:** Put pure auction math, player/team catalogs, retention schedules, AI bot heuristics, and branding constants in `shared/` so Web, Server, Android, and iOS remain synchronized.
- **No Secret Leakage:** Never commit `.env`, API keys, `.jks`/`.keystore`/`.pem` certificates, or database dump files under `server/backups/`.
- **Clean Linting & TypeScript:**
  - `npm run lint` must exit with **0 errors and 0 warnings**.
  - `npm run mobile:typecheck` must pass cleanly.
- **Required Pre-PR Verification:**
  ```bash
  npm run lint
  npm test
  npm run build
  npm run server:test
  npm run mobile:typecheck
  npm run mobile:test
  ```
- **Licensing & Attribution:** Contributions are licensed under the **Apache License, Version 2.0** (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)). Preserve original copyright headers and notices.
