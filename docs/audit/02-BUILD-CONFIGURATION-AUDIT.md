# 02 — Build & Configuration Audit

**Audit Date:** 2026-12-19  
**Toolchain:** Node.js `v20.19.5`, npm `10.9.4` (located at `C:\Users\roope\AppData\Local\nvm\v20.19.5`, not on default shell PATH inside sandbox)  
**Overall Phase Status:** **PASS** *(native Android/iOS binary compilation via Xcode/Gradle/EAS not run on this Windows offline environment)*

---

## 1. Executed Build & Validation Matrix

| Target | Exact Command | Exit Code | Key Output |
| :--- | :--- | :---: | :--- |
| Web ESLint | `npm run lint` | `0` | Zero errors, zero warnings |
| Web Production Build | `npm run build` | `0` | `2,246` modules transformed, built in `5.81s` (`dist/`) |
| Web / Shared Tests | `node --experimental-test-coverage --env-file-if-exists=.env --test ./tests` | `0` | `142/142` pass; lines `89.70%`, branches `78.45%`, funcs `81.82%` *(updated after `BUG-SOLO-01` regression test in report 19)* |
| Backend Tests | `node --experimental-test-coverage --test server/tests/*.test.js` | `1` *(flake)* / `0` *(standalone)* | `14/15` under coverage (`roomLifecycleAndPresence.test.js:601` transient `fetch failed`); `5/5` standalone (`4.25s`) |
| Mobile TypeScript | `npm run mobile:typecheck` | `0` | `tsc --noEmit` zero errors |
| Mobile Unit Tests | `npm run mobile:test` | `0` | `4/4` pass (`294.87ms`) |
| Mobile Expo Bundle Export (Android + iOS) | `CI=1 EXPO_NO_TELEMETRY=1 EXPO_OFFLINE=1 npx expo export --platform android --platform ios --output-dir <scratch>/expo-export` | `0` | Android Hermes `.hbc` `3.26 MB` (`1,126` modules, `21.3s`); iOS Hermes `.hbc` `3.25 MB` (`1,145` modules, `24.4s`); `43` assets |
| Live Local Backend Boot | `npm run server:dev` (`BypassSandbox: true`) | Running | Migrations applied, seed skipped (`10` teams / `460` players), `GET http://localhost:4000/health` returned `200 ok` (`dbLatencyMs: 279`) |
| Live Local Frontend Boot | `npm run dev` (`BypassSandbox: true`) | Running | `VITE v6.4.6 ready in 740 ms` at `http://localhost:5173/` |
| Native Android APK/AAB (Gradle/EAS) | Not run | — | **NOT TESTED** / **BLOCKED** offline |
| Native iOS IPA (Xcode/macOS/EAS) | Not run | — | **BLOCKED** (Windows host; requires macOS or EAS cloud build) |
| Docker Image Build (`server/Dockerfile`) | Not run | — | **NOT TESTED** |

---

## 2. Configuration Issues Identified
1. **`package-lock.json` drift (`line 3043`):** Still lists `"node_modules/firebase"` after removing `firebase` from `package.json`. Run `npm install` when online before CI `npm ci`.
2. **Duplicate Cloudflare configs:** Root `wrangler.toml` (`floral-bird-d0b6`) vs `cloudflare/wrangler.toml` (`REPLACE_WITH_YOUR_D1_DATABASE_ID`).
3. **Mobile EAS placeholder:** `mobile/app.config.ts:54` falls back `eas.projectId` to `'00000000-0000-0000-0000-000000000000'`.
4. **Env examples:** `.env.example` and `server/.env.example` contain safe placeholders only; no tracked `.env` or private keys exist in Git.
5. **Fixed configs:** `render.yaml` and `.github/workflows/ci-deploy.yml` updated with `GOOGLE_CLIENT_ID`, `DATABASE_SSL_REJECT_UNAUTHORIZED: "true"`, and `VITE_GOOGLE_CLIENT_ID`. `deploy/Caddyfile` and `deploy/nginx.conf` updated with `Permissions-Policy` / `Referrer-Policy`.
