# IPL Auction — Public Launch Readiness Checklist (Section 18)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy (B.Tech CSE Batch of 2028, Amrita Vishwa Vidyapeetham, Chennai)  
**Target Domain Architecture:** `www.iplauctionlive.com` (Web), `api.iplauctionlive.com` (API & WebSockets), `admin.iplauctionlive.com` (Admin Portal)  
**Mobile Package / Bundle ID:** `app.iplauction.mobile` (`mobile/app.config.ts`)  
**Current Gate Status:** **PRE-LAUNCH VERIFIED LOCALLY — AWAITING USER APPROVAL TO DEPLOY & SUBMIT**

> [!IMPORTANT]
> No public website deployment, domain purchase, paid cloud provisioning, or Google Play / App Store submission has been executed automatically. Proceed through Section 6 only after explicit operator approval.

---

## 1. Branding & Identity Sign-Off
- [x] Official project name **IPL Auction** applied across Web (`index.html`, `Navbar.jsx`, Footer), Mobile (`mobile/app.config.ts`), Backend (`server/src/app.js`), and `shared/branding.js`.
- [x] Creator attribution (`Vangimalla Roopeswara Sai Reddy`, Amrita Vishwa Vidyapeetham, Chennai, B.Tech CSE 2028) verified consistently without removing original author notices ([`NOTICE`](../NOTICE), `Apache-2.0` [`LICENSE`](../LICENSE)).
- [x] `shared/branding.js`, `src/`, and `public/` updated to owned GitHub repository `vangimallaroopeswarasaireddy/ipl-auction` and contact address `contact@iplauctionlive.com`.
- [x] Visual assets verified in repo: `public/favicon.svg`, `public/og-image.png`, `public/logos/`, `mobile/assets/icon.png`, `mobile/assets/adaptive-icon.png`, `mobile/assets/splash-icon.png`, `mobile/assets/favicon.png`.

## 2. Web Application Verification (`src/`)
- [x] Landing hub, Create/Join/History tabs, and dismissible **First Auction Quick Guide** (`src/components/OnboardingQuickGuide.jsx`) verified.
- [x] Authentication flows wired: Email registration, email login, forgot/reset password, change password, guest session, and **self-service Account Deletion** (`src/pages/ProfilePage.jsx` Danger Zone).
- [x] Multi-page navigation verified in `src/App.jsx` & Footer: `/`, `/players`, `/guide`, `/about`, `/profile`, `/support`, `/admin`, `/privacy`, `/terms`, `/credits`, `/lobby/:id`, `/auction/:id`, `/summary/:id`.
- [x] Production Vite build verified (`npm run build`: `vite v6.4.6`, `2243` modules, zero lint errors).

## 3. Backend & PostgreSQL Verification (`server/`)
- [x] Owned Node.js + Express + `ws` server verified (`npm test --prefix server`: `5/5` integration tests passing on `pg-mem@3.0.14`).
- [x] Production secret enforcement verified (`server/src/config.js` rejects missing or default dev JWT secrets).
- [x] Privacy-safe aggregate admin analytics (`GET /api/admin/overview` returning `totalUsers`, `activeUsers24h`, `totalAuctions`, `activeAuctions`, `completedAuctions`, `totalParticipants`, `totalBids`, `totalFeedbacks`) verified.
- [x] Self-service account deletion (`DELETE /api/users/me`) transactionally scrubs PII, revokes tokens, anonymizes feedback/audit records, and verifies password/guest confirmation.
- [x] Checksummed backup & transactional restore scripts ready (`server/scripts/backup.js`, `server/scripts/restore.js`).
- [ ] Run `npm run server:migrate && npm run server:seed` against the live production PostgreSQL instance after provisioning.

## 4. Android & iOS Mobile Verification (`mobile/`)
- [x] TypeScript strict check passes (`npm run typecheck --prefix mobile`: 0 errors).
- [x] Shared engine & rule parity tests pass (`npm test --prefix mobile`: `4/4` passing).
- [x] Offline Hermes production bundles export cleanly (`npx expo export --platform android --platform ios` -> Android `3.23 MB`, iOS `3.22 MB`).
- [x] In-app **First Auction Quick Guide** (`OnboardingQuickGuide.tsx`) and **Danger Zone Account Deletion** (`ProfileSettingsScreen.tsx`) implemented.
- [ ] Capture live Android Phone, Android Tablet, iPhone, and iPad store screenshots once pointed at production API (see `mobile/STORE_METADATA.md`).

## 5. Legal Drafts & Store Compliance Review Gate
- [ ] Operator / legal review completed for:
  - [`docs/PRIVACY_POLICY_DRAFT.md`](PRIVACY_POLICY_DRAFT.md)
  - [`docs/TERMS_AND_CONDITIONS_DRAFT.md`](TERMS_AND_CONDITIONS_DRAFT.md)
  - [`docs/COOKIE_POLICY_DRAFT.md`](COOKIE_POLICY_DRAFT.md)
  - [`docs/COMMUNITY_GUIDELINES.md`](COMMUNITY_GUIDELINES.md)
- [ ] Production SMTP / transactional email adapter wired if external password-reset emails are required beyond admin-assisted recovery (see `docs/KNOWN_ISSUES.md`).

## 6. Operator-Approved Production Go-Live Sequence
1. Purchase domain under owner registrar account and apply DNS records (`docs/DOMAIN_AND_DNS_SETUP.md`).
2. Provision production PostgreSQL + backend hosting (`render.yaml` or `docker-compose.yml` + `deploy/Caddyfile` / `deploy/nginx.conf`).
3. Populate real production secrets (`JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `ADMIN_PASSWORD`, `CORS_ORIGINS`, `VITE_API_URL`, `EXPO_PUBLIC_API_URL`) — never commit `.env` files.
4. Execute live smoke verification matrix (`docs/PRODUCTION_TEST_REPORT.md` items 1–13) and verify `GET /health` + `GET /metrics`.
5. Build signed `.aab` / `.ipa` with EAS (`docs/GOOGLE_PLAY_SUBMISSION.md`, `docs/APP_STORE_SUBMISSION.md`) and submit only after explicit owner approval.
