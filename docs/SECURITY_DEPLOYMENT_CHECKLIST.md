# Security & HTTPS Production Deployment Checklist (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## Pre-Launch Verification Gates

- [ ] **HTTPS / TLS Enforced:** All `http://` requests redirect `301` to `https://` (`Caddyfile` / `nginx.conf`); `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy` headers active.
- [ ] **Production Secrets Rotated:** Unique 64-char `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` configured (server refuses startup in `NODE_ENV=production` if `< 32` chars, equal, or containing `dev_only_`/`change_me`).
- [ ] **Strict CORS Allowlist:** `CORS_ORIGINS` contains ONLY exact production domains (`https://www.<domain>`, `https://<domain>`, `https://admin.<domain>`); localhost wildcards automatically disabled when `NODE_ENV=production`.
- [ ] **Database Hardening:** PostgreSQL port `5432` firewalled from public internet; `DATABASE_SSL=true` enabled on managed cloud Postgres; dedicated credentials active.
- [ ] **Authentication & RBAC:** `ADMIN_EMAIL` & strong `ADMIN_PASSWORD` seeded once; `/api/admin/*` and `/metrics` restricted to `admin`/`moderator` roles; brute-force rate limit (`AUTH_RATE_LIMIT_MAX=25/min`) and global limit (`180/min`) enabled.
- [ ] **WebSocket & Firewall:** VPS UFW/Security Group allows only `22` (SSH key-only), `80`, and `443`; backend port `4000` bound behind reverse proxy; unauthenticated `/ws` upgrades blocked with `401`.
- [ ] **Dependency Audit:** Root Web dependencies confirmed `0` vulnerabilities via `npm audit --omit=dev`; `mobile/` & `server/` advisories documented in [`KNOWN_ISSUES.md`](KNOWN_ISSUES.md).
- [ ] **Mobile Signing & Secrets:** `mobile/` stores JWTs inside Android Keystore / iOS Keychain via `expo-secure-store`; `.jks`/`.keystore`/`.p8` excluded from Git via `.gitignore`.
