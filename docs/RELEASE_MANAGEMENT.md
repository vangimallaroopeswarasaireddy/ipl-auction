# Release Management & Versioning Policy (Section 19)

**Versioning Standard:** Semantic Versioning (`MAJOR.MINOR.PATCH`) synchronized across root `package.json`, `server/package.json`, `mobile/package.json`, and `mobile/app.config.ts` (`version: "2.0.0"`).

---

## 1. Branching & Release Workflow
- `main`: Protected integration branch; every push/PR runs `.github/workflows/ci-deploy.yml` (`verify-backend`, `verify-web`, `verify-mobile`, `docker-build-check`).
- `feat/*` & `fix/*`: Short-lived feature or bugfix branches merged via PR cleanly after passing all checks.
- **Release Tagging:** Tag verified milestones cleanly as `v2.0.0`, `v2.0.1`, etc., updating [`CHANGELOG.md`](../CHANGELOG.md) and [`docs/RELEASE_NOTES.md`](RELEASE_NOTES.md).

---

## 2. Release Promotion Gates (Dev -> Staging -> Production)

| Gate | Required Checks | Sign-Off Artifact |
| :--- | :--- | :--- |
| **1. Local & CI Gate** | `npm run lint` (`0` issues), `npm test --prefix server`, `npm test`, `npm run build`, `npm run typecheck --prefix mobile`, `npm test --prefix mobile`, offline `expo export --platform android --platform ios` | Clean CI green check |
| **2. Staging & Schema Gate** | Apply SQL migrations cleanly (`npm run server:migrate`), inspect `/health` + `/metrics`, run smoke bid across Web & Preview Mobile build | Verified backup taken (`npm run server:backup`) |
| **3. Web / Backend Deploy** | Manual approval via GitHub Actions `production` environment (`workflow_dispatch`) or host redeploy; verify `GET /health` & `/api/players` | Live HTTPS `200 ok` |
| **4. Mobile Store Track** | Bump `android.versionCode` / `ios.buildNumber` inside `mobile/app.config.ts`, build via EAS `production`, distribute via Play Internal Testing / iOS TestFlight before `100%` rollout | Explicit owner approval |

---

## 3. Fast Rollback Summary (`docs/ROLLBACK_PLAN.md`)
- **Application Rollback:** Redeploy previous Docker image tag / Git commit SHA or rollback static Web host deployment in one click.
- **Database Rollback:** Restore pre-migration checksummed snapshot using `node server/scripts/restore.js server/backups/<pre-release>.json.gz` cleanly inside one ACID transaction.
- **Mobile Emergency Hotfix:** Submit urgent EAS native patch build (or OTA JS update if native modules unchanged) and update Play Console / App Store expedited review notes if severity is P0.
