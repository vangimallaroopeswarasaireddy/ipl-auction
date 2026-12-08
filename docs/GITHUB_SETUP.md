# GitHub Repository Ownership & Setup Guide

**Repository Name:** `ipl-auction`  
**Project Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Repository Structure & Clean History

The workspace is structured as an independent multi-platform repository:
- `server/` — Owned Node.js + Express + `ws` backend & SQL migrations
- `shared/` — Shared domain logic (`@ipl-auction/shared`)
- `src/` — React 19 + Vite Web application
- `mobile/` — Expo (React Native + TypeScript) Android & iOS applications
- `deploy/` — Caddy & Nginx reverse proxy configs
- `docs/` — Architecture, API, setup, deployment, and security documentation

The original upstream source backup archive remains untouched outside this working tree, and `.gitignore` excludes `node_modules/`, `dist/`, `.env`, `.env.*` (keeping `.env.example`), `server/backups/`, `*.sql.gz`, `mobile/.expo/`, `mobile/dist/`, `*.jks`, `*.keystore`, `*.pem`, and `*.key`.

---

## 2. Create & Push Your Independent GitHub Repository

> [!IMPORTANT]
> Never push code to the upstream author's repository. Always verify `git remote -v` points strictly to your own account before pushing.

1. Sign in to your personal GitHub account and create a new empty repository named **`ipl-auction`** (do not initialize it with another README or license since `LICENSE` and `NOTICE` already exist locally).
2. Configure your personal Git author metadata (if not set globally):
   ```bash
   git config user.name "Vangimalla Roopeswara Sai Reddy"
   git config user.email "<your-github-email>"
   ```
3. Attach your personal remote and push `main`:
   ```bash
   git remote add origin https://github.com/vangimallaroopeswarasaireddy/ipl-auction.git
   git remote -v
   git push -u origin main
   ```

---

## 3. GitHub Actions CI & Security Hygiene

- [`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml) runs four automated verification jobs on pushes and PRs to `main`:
  1. `verify-backend` (`npm ci --prefix server && npm test --prefix server`)
  2. `verify-web` (`npm ci && npm run lint && npm test && npm run build`)
  3. `verify-mobile` (`npm ci --prefix mobile && npm run typecheck --prefix mobile && npm test --prefix mobile`)
  4. `docker-build-check` (`server/Dockerfile`)
- Verify tracked files never contain environment files before any push:
  ```bash
  git ls-files | grep -E "^\.env$|\.keystore$|\.jks$"
  ```
