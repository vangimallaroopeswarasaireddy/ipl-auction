# CI/CD Pipeline Setup (`ci-deploy.yml`)

**Owner:** Vangimalla Roopeswara Sai Reddy
**Repository:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction`

---

## 1. Automated Verification Workflow ([`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml))

Runs automatically on every `push` and `pull_request` to `main`, and on manual `workflow_dispatch`:

1. **`verify-backend`:** `npm ci --prefix server` -> `npm test --prefix server` (`backend.test.js` + `integrationSuite.test.js`).
2. **`verify-web`:** `npm ci` -> `npm audit --omit=dev --audit-level=high` -> `npm run lint` -> `npm test` (`143` tests) -> `npm run build` (`vite build`).
3. **`verify-mobile`:** `npm ci --prefix mobile` -> `npm run typecheck --prefix mobile` -> `npm test --prefix mobile` -> `npm run export:all --prefix mobile` (offline Metro/Hermes compile check for Android & iOS).
4. **`docker-build-check`:** Depends on `verify-backend` & `verify-web`; validates `server/Dockerfile` build without pushing.
5. **`deploy-preparation` (`push` to `main` or manual `workflow_dispatch` + GitHub `production` Environment):** Runs after all 4 verification jobs succeed (and reviewer approval if enabled on the `production` environment); packages `dist/` artifact cleanly for deployment using repository variables/secrets.

---

## 2. Secret & Variable Management

- **Repository Variables (Non-Secret):** `VITE_API_URL`, `VITE_APP_URL`, `VITE_ADMIN_EMAIL`, `VITE_CONTACT_EMAIL`.
- **GitHub Secrets (`Settings -> Secrets and variables -> Actions`):** Store `DEPLOY_WEBHOOK_URL` / `SSH_PRIVATE_KEY` / `EXPO_TOKEN` strictly in encrypted GitHub Secrets once cloud hosting is confirmed. Never place credentials in code or YAML files.
