# IPL Auction — Dependencies & Third-Party Service Audit (`DEPENDENCY_AND_SERVICE_AUDIT.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy

---

## 1. Previous Developer Infrastructure & Account Dependencies

| Dependency | Baseline Reference (`HEAD` / Upstream) | Current Status in Working Tree | Action Required |
| :--- | :--- | :--- | :--- |
| **GitHub Origin Remote** | `https://github.com/Shaurya01836/ipl-auction.git` | Still configured in `.git/config` | **Repoint** to user's own `ipl-auction` GitHub repo (never push code upstream) |
| **Firebase Project (`ipl-auction-1cdbc`)** | `.firebaserc` default project + local `.firebase/hosting.ZGlzdA.cache` | `.firebaserc` unlinked to placeholder; `.firebase/` cache deleted; runtime SDK stripped from live `src/` & `mobile/src/` | Remove `.firebaserc` and `firebase.json` during Section 12 cleanup if Firebase Hosting is retired |
| **Upstream Admin Account** | `shaurya01836@gmail.com` in `HEAD:firestore.rules` | Replaced by PostgreSQL RBAC + `ADMIN_EMAIL` / `VITE_ADMIN_EMAIL` | Ensure operator configures personal email in `server/.env` & `.env` |
| **Original Production Domain** | `https://crickauction.in/` (`HEAD:index.html`, `public/robots.txt`) | Replaced temporarily with `https://iplauction.app/` placeholder (Wait: `iplauction.app` checked unregistered `RDAP 404`) | **Replace** all canonical URLs with user's newly registered domain (`www.<domain>`) |
| **Upstream Google AdSense Publisher & Slots** | `ca-pub-2952599241278941` (`HEAD:index.html`, `HEAD:AdSlot.jsx`) + hardcoded slot IDs `'6078587405'`, `'2911895830'`, `'6494103537'`, `'8939145929'`, `'1476385035'` | `ca-pub` removed from `AdSlot.jsx` (`DEFAULT_CLIENT_ID = ''`), `public/ads.txt` cleared, **`AdSlot.jsx` still contains hardcoded slot IDs** | Clear/parameterize fallback slot constants in `AdSlot.jsx` in Section 12 |
| **Upstream CI Workflow** | `.github/workflows/fantasy-update.yml` (called missing `scripts/autoUpdateFantasy.js` with `VITE_FIREBASE_*` & `CRICKET_API_KEY`) | Removed and replaced by `.github/workflows/ci-deploy.yml` | Audited & resolved |
| **Cloudflare Worker + D1 SQLite** | `cloudflare/worker.js`, `cloudflare/schema.sql`, `cloudflare/wrangler.toml` (`REPLACE_WITH_YOUR_D1_DATABASE_ID`) | Bypassed by Web & Mobile runtime (now targeting `server/`), retained solely for `tests/sharedBackendAndBranding.test.js` | Optionally archive/remove `cloudflare/` once worker tests are migrated to `server/` coverage |
| **Third-Party Optional Keys** | `VITE_GIPHY_API_KEY`, `VITE_CRICKET_API_KEY`, `GROQ_API_KEY`, `EXPO_ACCESS_TOKEN`, `VITE_CF_ANALYTICS_TOKEN` | All empty/optional; core auctions & tactical scout ratings operate independently without paid keys | Configure only optional keys owned by you |

---

## 2. NPM Dependency Inventory & Cleanup Opportunities

### A. Root Web Package (`package.json`)
| Package | Version | Status / Finding |
| :--- | :--- | :--- |
| `react` / `react-dom` | `^19.2.4` | Current; React 19 triggers stricter `eslint-plugin-react-hooks` checks (`set-state-in-effect`) in 2 legacy components |
| `react-router-dom` | `^7.13.2` | Active SPA routing (`vite.config.js` chunks cleanly) |
| `vite` / `@vitejs/plugin-react` | `^6.0.0` (`6.4.1`) / `^4.3.4` (`4.7.0`) | Up-to-date Vite 6 toolchain |
| `tailwindcss` / `@tailwindcss/vite` | `^4.2.2` | Current Tailwind v4 |
| `framer-motion`, `lucide-react`, `canvas-confetti`, `html-to-image` | Current (`12.38`, `1.0.1`, `1.9.4`, `1.11.13`) | Active UI & poster export deps |
| **`firebase`** | **`^12.11.0`** | **No longer imported by live Web app bundle** (`src/lib/firebase.js` is now a zero-SDK stub); only `src/lib/lobbyConversion.js` and dead `src/lib/seed.js` import `firebase/*`. **Recommend removing** after refactoring `lobbyConversion.js` in Section 12! |

### B. Independent Backend (`server/package.json`)
| Package | Version | Role |
| :--- | :--- | :--- |
| `express` | `^4.21.2` | HTTP router & REST API |
| `ws` | `^8.18.1` | Authenticated room WebSocket server |
| `pg` | `^8.13.3` | Official PostgreSQL client & connection pool |
| `jsonwebtoken` | `^9.0.2` | JWT signing & verification |
| `zod` | `^3.24.2` | Runtime request body validation |
| `cors`, `helmet`, `express-rate-limit`, `dotenv` | `^2.8.5`, `^8.0.0`, `^7.5.0`, `^16.4.7` | CORS policy, security headers, rate limits, env loader |
| `pg-mem` *(devDependency)* | `^3.0.14` | Embedded PostgreSQL compatibility test runner |

### C. Mobile Package (`mobile/package.json`)
| Package | Version | Status / Finding |
| :--- | :--- | :--- |
| `expo` / `react-native` / `react` | `~52.0.37` / `0.76.7` / `18.3.1` | Cohesive Expo SDK 52 LTS stack |
| `@react-native-async-storage/async-storage`, `@react-native-community/netinfo`, `expo-notifications`, `expo-device`, `expo-constants` | Active | Used by auth, solo offline persistence, network reconnect, and push tokens |
| **`firebase`, `expo-auth-session`, `expo-crypto`, `expo-web-browser`** | `^11.4.0`, `~6.0.3`, `~14.0.2`, `~14.0.2` | **Unused after Firebase Auth/Google removal.** Removing them trims APK/IPA binary size & eliminates legacy `node_modules`. Add **`expo-secure-store`** in Section 12 to encrypt refresh tokens in OS Keychain/Keystore! |
