# 14 — DevOps & Deployment Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **BLOCKED** (no production deployment, DNS changes, or remote CI runs permitted/available offline; config drift issues documented & partially fixed)

---

## 1. Inspected Deployment Artifacts

| File | Findings | Status |
| :--- | :--- | :--- |
| `.github/workflows/ci-deploy.yml` | Runs `verify-backend`, `verify-web` (includes `npm audit --omit=dev --audit-level=high`), `verify-mobile` (includes `export:all`), `docker-build-check`, and manual-approval `deploy-preparation`. **Updated** to pass `VITE_GOOGLE_CLIENT_ID`. **Risk:** `npm ci` in `verify-web` may fail until `package-lock.json` is regenerated without `firebase`. | **PARTIAL** |
| `render.yaml` | Defines free-tier Postgres + `ipl-auction-api` + static `ipl-auction-web`. **Updated** with `DATABASE_SSL_REJECT_UNAUTHORIZED: "true"`, `GOOGLE_CLIENT_ID`, and `VITE_GOOGLE_CLIENT_ID`. | **PARTIAL** |
| `docker-compose.yml` | Postgres 16 + API + optional Caddy TLS proxy (`--profile proxy`). Enforces non-empty secrets via `:?`. | **PASS** (static inspection; Docker build `NOT TESTED`) |
| `server/Dockerfile` | Multi-manifest copy, `npm ci --omit=dev`, non-root `USER node`, `/health` check, auto-migrate + seed + start. | **PASS** (static inspection; image build `NOT TESTED`) |
| `wrangler.toml` vs `cloudflare/wrangler.toml` | **CONFLICT:** Root `wrangler.toml` uses auto-generated name `floral-bird-d0b6`; `cloudflare/wrangler.toml` contains `REPLACE_WITH_YOUR_D1_DATABASE_ID`. | **FAIL** (needs operator cleanup) |
| `public/_headers` | **Updated** with `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`. | **PASS** (file verified; live edge headers `BLOCKED`) |
| `deploy/Caddyfile` & `deploy/nginx.conf` | TLS, HSTS, WS upgrade headers, SPA fallback configured. Missing `Permissions-Policy` (`Caddyfile` + `nginx.conf`) and `Referrer-Policy` (`nginx.conf`). | **PARTIAL** |
| Live DNS / HTTPS (`iplauctionlive.com`), Render, Neon, Cloudflare | Cannot reach or verify externally from offline sandbox; no deployment performed. | **BLOCKED** |
