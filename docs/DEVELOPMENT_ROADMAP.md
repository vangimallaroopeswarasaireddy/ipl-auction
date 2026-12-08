# IPL Auction — Phased Development Roadmap (`DEVELOPMENT_ROADMAP.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy

---

## Phase Status Overview

| Phase | Scope | Current Status |
| :--- | :--- | :--- |
| **Phase 0** | Codebase audit, architecture documentation, domain check, secret hygiene | **Completed (Section 11)** |
| **Phase 1 (Section 12 — Immediate Stabilization)** | Fix `LandingPage.jsx` broken `no-undef` server calls, resolve all ESLint errors, lock `/metrics` & WS ban checks, remove unused Firebase/AdSense leftovers | **Next (Immediate)** |
| **Phase 2 — Domain, GitHub & Managed Infrastructure Setup** | Register user's chosen domain, push clean repo to user's GitHub account, provision Postgres + `server/` + `www.`/`api.`/`admin.` subdomains | **Pending user domain & account setup** |
| **Phase 3 — Production Security & Reliability Hardening** | Move mobile token storage from `AsyncStorage` to `expo-secure-store`, add password reset / email verification endpoints, add Postgres advisory locks on auction ticker for horizontal scaling | **Planned** |
| **Phase 4 — Mobile Native Builds & Store Release** | Build Android signed preview `.apk` + Play Store `.aab`, iOS TestFlight `.ipa` via EAS (`eas.json`), configure Expo Push credentials | **Planned** |
| **Phase 5 — Feature Evolution** | Live spectator mode, player auction stats charts, custom league creation presets, multi-round accelerated auction pools | **Backlog** |

---

## Exact Next Steps for Section 12 (Stabilization & Pre-Deploy Code Cleanup)

Execute in exact order before provisioning cloud deployment:

1. **Fix `LandingPage.jsx` Runtime Crash (`no-undef`):**
   - Replace lines 245–260 in [`src/pages/LandingPage.jsx`](../src/pages/LandingPage.jsx#L245-L260) (`getAvailableServers` / `isServerAvailable`) cleanly so LandingPage mounts with zero exceptions and passes ESLint.
2. **Backend Security & Route Hardening (`server/`):**
   - Gate `GET /metrics` in [`server/src/app.js`](../server/src/app.js#L86) behind `auth.authenticate` + `auth.requireRole('admin', 'moderator')`.
   - Enforce `isProd` strict origin matching in CORS config (disable wildcard `http://localhost:` allowance in `NODE_ENV=production`).
   - Verify `bannedUserIds` in `server/src/ws/socketServer.js` during WebSocket handshake / `room:join`.
   - Remove unused `_next` / `isOverseasPlayer` lint warnings cleanly in `validate.js` & `auctionEngine.js`.
3. **Clean Legacy Artifacts & Unused Packages:**
   - Remove dead [`src/lib/seed.js`](../src/lib/seed.js) and hardcoded upstream AdSense slot IDs in [`src/components/AdSlot.jsx`](../src/components/AdSlot.jsx#L4-L10).
   - Remove unused `firebase` dependency from root `package.json` & `mobile/package.json` (and refactor `src/lib/lobbyConversion.js` + `src/lib/firebase.js` + `tests/soloConnectionHandling.test.js` if dropping Firebase shims cleanly), plus upgrade mobile JWT refresh persistence to `expo-secure-store`.
   - Update [`NOTICE`](../NOTICE#L17) line 17 to match the Node.js + PostgreSQL architecture while preserving Apache 2.0 original author attribution.
   - Bring `npm run lint` to **0 errors**.
4. **Domain & Ownership Configuration Cutover:**
   - Apply user's selected domain from [`docs/DOMAIN_AND_DNS.md`](DOMAIN_AND_DNS.md) across `index.html`, `public/robots.txt`, `public/sitemap.xml`, `shared/branding.js`, `deploy/Caddyfile`, `deploy/nginx.conf`, and `.env.example`.
5. **Re-Verify All Suites & Push to User's GitHub Repository:**
   - Re-run `npm run lint`, `npm test`, `npm run build`, `npm run server:test`, `npm run mobile:typecheck`, `npm run mobile:test`, and `npx expo export --platform android --platform ios`.
