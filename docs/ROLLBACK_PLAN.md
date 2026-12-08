# Production Rollback & Incident Recovery Plan (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Trigger Thresholds

Initiate immediate rollback if any of the following occur within 15 minutes of deployment:
- `GET /health` returns HTTP `503` or fails 3 consecutive probes.
- Spike in `HTTP 5xx` responses or failed WebSocket handshakes (`/ws`).
- Broken authentication, bid rejection regression, or failed SQL migration.

---

## 2. Fast Rollback Procedures

### Application Rollback (Zero Data Mutation)
- **Render / Cloud PaaS:** Click **"Rollback to Previous Deploy"** in the Render Service Events dashboard (restores prior container/build within ~60s).
- **VPS Docker Compose:**
  ```bash
  git checkout <PREVIOUS_KNOWN_GOOD_COMMIT>
  docker compose up -d --build server
  curl -s https://api.<domain>/health
  ```
- **Static Web CDN:** Re-activate previous immutable deployment alias in Vercel / Cloudflare Pages / Render Static.
- **Mobile Builds:** Pause phased rollout / halt store promotion in Google Play Console & App Store Connect; users remain on prior stable APK/IPA.

---

## 3. Database Migration & Snapshot Rollback

1. **Before Every Production Migration:** Always capture a pre-deploy snapshot first:
   ```bash
   npm run server:backup
   ```
2. **If a Schema Migration Corrupts Runtime State:**
   ```bash
   # Verify snapshot checksum & restore cleanly inside a single transaction
   node server/scripts/restore.js server/backups/ipl-auction-backup-<predeploy-ts>.json.gz
   ```
3. **Post-Rollback Verification:** Re-check `GET /health`, test login + room snapshot load + dummy bid inside a private room, and record incident notes in your release log.
