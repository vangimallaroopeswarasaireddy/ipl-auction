# CI/CD Pipeline Setup (`ci-deploy.yml`)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Automated Verification Workflow ([`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml))

Runs automatically on every `push` and `pull_request` to `main`:

1. **`verify-backend`:** `npm ci --prefix server` -> `npm test --prefix server` (runs `backend.test.js` + `integrationSuite.test.js` covering RBAC, concurrency, constraints, and restart recovery).
2. **`verify-web`:** `npm ci` -> `npm run lint` (`0` errors/warnings required) -> `npm test` (`143` automated tests) -> `npm run build` (`vite build`).
3. **`verify-mobile`:** `npm ci --prefix mobile` -> `npm run typecheck --prefix mobile` (`tsc --noEmit`) -> `npm test --prefix mobile`.
4. **`docker-build-check`:** Depends on `verify-backend` & `verify-web`; verifies `server/Dockerfile` compiles cleanly without pushing unapproved artifacts.

---

## 2. Secret Management & Production Deployment Gate

- **No Secrets in Source:** Never hardcode `.env`, `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, or keystore passwords in source files or workflow YAML.
- **GitHub Secrets / Cloud Secrets:** Add production deploy hooks (SSH deploy key, Render Deploy Hook URL, or EAS Token `EXPO_TOKEN`) strictly under **Repository Settings -> Secrets and variables -> Actions** and configure a GitHub `production` environment requiring manual reviewer approval before any deploy step triggers.
