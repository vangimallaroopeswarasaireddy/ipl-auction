# Production Deployment Guide (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Hold Gate:** Do **not** execute live deployment or billing commands until domain & cloud provider confirmation is given.

---

## 1. Pre-Deployment Preparation Checklist

1. Confirm domain (`iplauctionlive.com` or preferred domain) and registrar DNS access.
2. Confirm cloud hosting choice from [`CLOUD_PROVIDER_COMPARISON.md`](CLOUD_PROVIDER_COMPARISON.md) (Render + Neon `$0–$13/mo` or DigitalOcean `blr1` `~$21/mo`).
3. Generate independent cryptographic secrets:
   ```bash
   openssl rand -hex 32   # Use unique values for JWT_ACCESS_SECRET and JWT_REFRESH_SECRET
   ```

---

## 2. Backend & PostgreSQL Deployment Steps

### Path A: Render Blueprint + Managed/Neon PostgreSQL
1. Push your local `main` branch to your personal `ipl-auction` GitHub repo.
2. Connect [`render.yaml`](../render.yaml) as a Render Blueprint (or override `DATABASE_URL` with Neon connection string + `DATABASE_SSL=true`).
3. Set required environment secrets in dashboard (`NODE_ENV=production`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CORS_ORIGINS`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`).

### Path B: Docker Compose + Caddy Auto-HTTPS (DigitalOcean `blr1` / VPS)
```bash
git clone https://github.com/vangimallaroopeswarasaireddy/ipl-auction.git
cd ipl-auction
npm ci && npm run build
docker compose --profile proxy up -d --build
```
Verify `/health` returns `{"status":"ok","environment":"production",...}`.

---

## 3. Web & Mobile Production Cutover

- **Web:** Build `npm run build` with `VITE_API_URL=https://api.<domain>`, `VITE_APP_URL=https://www.<domain>`, `VITE_ADMIN_EMAIL=<your-email>`.
- **Android / iOS (`mobile/`):** Set `EXPO_PUBLIC_API_URL=https://api.<domain>` in EAS Secrets (`eas.json` already defines `preview-apk` & `production` profiles), build APK/AAB (`eas build --platform android --profile preview-apk` / `production`) and iOS archive (`eas build --platform ios --profile production`). Do not submit to Play Store / App Store until staging verification passes and you approve release.
