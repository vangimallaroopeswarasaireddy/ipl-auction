# IPL Auction

> Multi-platform real-time IPL cricket auction simulator across **Web**, **Android**, and **iOS** sharing one unified backend and database.

**Live Demo:** [https://ipl-auction-web-fncs.onrender.com](https://ipl-auction-web-fncs.onrender.com)  
**API Health:** [https://ipl-auction-backend-fjc5.onrender.com/health](https://ipl-auction-backend-fjc5.onrender.com/health)  
**Android App:** [Download APK (v2.0.0)](https://expo.dev/artifacts/eas/9v27NXTuHws3xbu9h7_wTHBV90YAR7AvZg7cqqGu_9Q.apk) · [Build Page](https://expo.dev/accounts/ipl-auction/projects/ipl-auction/builds/51083080-5e92-414d-9885-bcbce9c5625a)

---

## Developer Identity & Ownership

- **Project Name:** IPL Auction
- **Creator & Developer:** Vangimalla Roopeswara Sai Reddy
- **Institution:** Amrita Vishwa Vidyapeetham, Chennai
- **Degree:** B.Tech Computer Science and Engineering
- **Graduation Year:** 2028
- **Project Type:** Full-Stack Web and Mobile Application

### NOTE FROM THE DEVELOPER

**Vangimalla Roopeswara Sai Reddy | Creator & Developer**

Welcome to my IPL Auction platform!

I'm a Computer Science and Engineering student passionate about cricket, software development, and building interactive applications.

This platform is designed to deliver an engaging cricket auction experience, allowing users to create teams, participate in bidding, manage budgets, and experience the excitement of an IPL-style auction.

I'm continuously working to improve the platform's performance, user experience, and features.

Thank you for using my project!

### WHAT POWERS THIS PLATFORM

- Interactive cricket auction experience
- Real-time bidding functionality, where supported
- Team and player management
- Auction budget tracking
- Modern web technology
- Continuous improvements

---

## Multi-Platform Ecosystem Architecture

All three client applications connect to your **own independent Node.js REST API, authenticated WebSocket server (`server/`), and owned PostgreSQL database**. A manager can register on a laptop browser, place live bids from an Android phone/tablet, and inspect synchronized auction results on an iPhone/iPad simultaneously without relying on any external upstream Firebase or Cloudflare accounts.

```mermaid
flowchart TB
    Web["Web App (React 19 + Vite + Tailwind CSS)"]
    Android["Android App (Expo / React Native + TypeScript)"]
    iOS["iOS App for iPhone & iPad (Expo / React Native + TypeScript)"]
    Shared["@ipl-auction/shared (Pure Rules, Bidding Math, AI Bots, 2027 Retentions, Branding)"]

    Web --> Shared
    Android --> Shared
    iOS --> Shared

    Web --> Backend["Independent Backend Server (server/: Express REST API + ws WebSockets + JWT/RBAC)"]
    Android --> Backend
    iOS --> Backend

    Backend --> Postgres["Owned PostgreSQL Database (18+ Relational Tables, Row Locks, Purse Ledger, Backups)"]
```

---

## Implemented Features

1. **Five Auction Modes**
   - **Mini Auction (IPL 2027):** ₹130.00 Cr cap with IPL 2027 retained cores & released star pools (unofficial fan simulation)
   - **Mega Auction:** ₹120.00 Cr purse, 15–25 squad limit, max 8 overseas players
   - **Classic XI:** ₹90.00 Cr purse, fast 11-player draft, max 4 overseas
   - **Mini Sprint:** ₹60.00 Cr purse, 5-player blitz, max 2 overseas
   - **All-Time Legends:** ₹100.00 Cr Hall-of-Fame legends draft
2. **Real-Time Live Bidding & Consensus Pass:** Authenticated WebSocket rooms (`server/src/ws/socketServer.js`), atomic PostgreSQL row-locked bidding (`SELECT ... FOR UPDATE`), duplicate-bid `clientRequestId` protection, and server clock-drift synchronization across Web, Android, and iOS.
3. **Offline Solo Mode vs Autonomous AI Bots:** Deterministic seeded local reducer (`localAuctionReducer`) backed by `localStorage` on Web and `AsyncStorage` on Android/iOS, syncing completed runs via `POST /api/auctions/solo/sync`.
4. **Owned Authentication & RBAC:** Google Sign-In (Web, backend-verified ID tokens), Email/Password registration/login (`scrypt` password hashing + rotating refresh tokens), and temporary Guest sessions synced with PostgreSQL profiles and `user`/`moderator`/`admin` role permissions.
5. **Dual Theme Support:** Dark Midnight Stadium & Light Daylight themes across Web and Mobile.
6. **Players Catalog & Teams Explorer:** Searchable/filterable PostgreSQL & shared player pool (`IPL_PLAYERS`), IPL 2027 retained squads, tactical scout squad rating (`POST /api/auctions/:id/ai-rating`), and squad poster export.
7. **Push Notifications (Android & iOS):** Device token persistence in PostgreSQL `push_tokens` + live auction start & outbid notifications via Expo Push API.

---

## Repository Structure

```text
ipl-auction/
├── server/               # Owned Node.js + Express + ws WebSocket server, PostgreSQL migrations & backups
├── shared/               # Single source of truth for rules, players, teams, retentions, AI bots & branding
├── src/                  # React 19 + Vite Web application
├── mobile/               # React Native + Expo + TypeScript Android & iOS applications
├── deploy/               # Caddy (auto-HTTPS) & Nginx reverse proxy configurations
├── tests/                # Automated Node test suites for rules, bots, solo engine & shared logic
├── docs/                 # Setup, deployment, database, API reference, infrastructure & mobile guides
├── docker-compose.yml    # Local & VPS containerized PostgreSQL + API + reverse proxy stack
├── render.yaml           # Free-tier Render Web Service + PostgreSQL Blueprint
├── public/               # Web static assets, favicon, robots.txt, sitemap.xml, llms.txt
├── LICENSE               # Apache License 2.0
└── NOTICE                # Original author attribution & license notice
```

---

## Quick Start

### 1. Start the Owned PostgreSQL & Backend Server (`server/`)

```bash
# Option A: Using Docker Compose (starts PostgreSQL 16 + API + runs migrations & seed)
docker compose up -d --build

# Option B: Direct Node.js + Local/Cloud PostgreSQL
cd server
npm install
cp .env.example .env      # Set DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET
npm run migrate
npm run seed
npm run dev               # Runs REST & WebSocket server at http://localhost:4000
```

### 2. Run the Web Application

```bash
npm install
cp .env.example .env      # Vite proxies /api and /ws -> http://localhost:4000 in dev
npm run dev               # Open http://localhost:5173
```

### 3. Run the Mobile Application (Android & iOS)

```bash
cd mobile
npm install
cp .env.example .env      # Set EXPO_PUBLIC_API_URL=http://10.0.2.2:4000 (Android) or http://localhost:4000 (iOS)
npm start
```

### 4. Run Automated Tests & Builds

```bash
# Backend PostgreSQL migrations, RBAC, REST & WebSocket bidding tests
npm run server:test

# Web, rules, bots, solo engine & shared tests
npm test

# Production web bundle
npm run build

# Mobile TypeScript validation & unit tests
npm run mobile:typecheck
npm run mobile:test
```

For full documentation, see:
- [`CHANGELOG.md`](CHANGELOG.md) — Release history & semantic changelog (`Keep a Changelog`)
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — Development workflow, testing rules & Apache-2.0 contribution standards
- [docs/GITHUB_SETUP.md](docs/GITHUB_SETUP.md) & [docs/SETUP.md](docs/SETUP.md) — Clean Git setup, local Postgres dev & CI/CD
- [docs/BACKEND_ARCHITECTURE.md](docs/BACKEND_ARCHITECTURE.md) & [docs/API_REFERENCE.md](docs/API_REFERENCE.md) — Independent Node/Express/Postgres architecture, OpenAPI `/api/docs` & REST endpoints
- [docs/WEBSOCKET_EVENTS.md](docs/WEBSOCKET_EVENTS.md) & [docs/DATABASE.md](docs/DATABASE.md) — Real-time bidding events, PostgreSQL ER diagram & migrations
- [docs/FRONTEND_ARCHITECTURE.md](docs/FRONTEND_ARCHITECTURE.md), [docs/DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md), [docs/API_INTEGRATION.md](docs/API_INTEGRATION.md) & [docs/WEBSOCKET_INTEGRATION.md](docs/WEBSOCKET_INTEGRATION.md) — Web SPA architecture, UI design tokens & live sync
- [docs/MOBILE_ARCHITECTURE.md](docs/MOBILE_ARCHITECTURE.md), [docs/ANDROID_SETUP.md](docs/ANDROID_SETUP.md), [docs/IOS_SETUP.md](docs/IOS_SETUP.md), [docs/MOBILE_API_INTEGRATION.md](docs/MOBILE_API_INTEGRATION.md) & [docs/MOBILE_BUILD_GUIDE.md](docs/MOBILE_BUILD_GUIDE.md) — Expo Android & iOS apps, `expo-secure-store` & store builds
- [docs/INFRASTRUCTURE_SETUP.md](docs/INFRASTRUCTURE_SETUP.md), [docs/DOMAIN_AND_DNS.md](docs/DOMAIN_AND_DNS.md), [docs/INFRASTRUCTURE.md](docs/INFRASTRUCTURE.md) & [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) — Domain (`iplauctionlive.com`), DNS, SSL & free-tier hosting
- [docs/SECURITY.md](docs/SECURITY.md), [docs/BACKUP_AND_RECOVERY.md](docs/BACKUP_AND_RECOVERY.md), [docs/UI_TEST_REPORT.md](docs/UI_TEST_REPORT.md) & [docs/MOBILE_TEST_REPORT.md](docs/MOBILE_TEST_REPORT.md) — Security controls, backup drills & test reports

Public Launch, Legal Drafts & Mobile Store Guides (Section 18):
- Live Web Routes: `/privacy` (Privacy Policy), `/terms` (Terms of Service), `/cookie-policy` (Cookie Policy & Consent Preferences), `/credits` (Photo, Font & Audio Credits), `/support` (Contact & Support), `/profile#danger-zone` (Self-Service Account Deletion).
- Legal Drafts (review before final binding publication): [docs/PRIVACY_POLICY_DRAFT.md](docs/PRIVACY_POLICY_DRAFT.md) | [docs/TERMS_AND_CONDITIONS_DRAFT.md](docs/TERMS_AND_CONDITIONS_DRAFT.md) | [docs/COOKIE_POLICY_DRAFT.md](docs/COOKIE_POLICY_DRAFT.md) | [docs/COMMUNITY_GUIDELINES.md](docs/COMMUNITY_GUIDELINES.md)
- [docs/LAUNCH_CHECKLIST.md](docs/LAUNCH_CHECKLIST.md) | [docs/FINAL_RELEASE_REPORT.md](docs/FINAL_RELEASE_REPORT.md) | [docs/RELEASE_NOTES.md](docs/RELEASE_NOTES.md)
- [docs/GOOGLE_PLAY_SUBMISSION.md](docs/GOOGLE_PLAY_SUBMISSION.md) | [docs/APP_STORE_SUBMISSION.md](docs/APP_STORE_SUBMISSION.md) | [docs/USER_GUIDE.md](docs/USER_GUIDE.md) | [docs/ADMIN_GUIDE.md](docs/ADMIN_GUIDE.md) | [docs/SUPPORT_AND_INCIDENT_RESPONSE.md](docs/SUPPORT_AND_INCIDENT_RESPONSE.md)

Post-Launch Maintenance, Monitoring & Roadmaps (Section 19):
- [docs/POST_LAUNCH_MAINTENANCE.md](docs/POST_LAUNCH_MAINTENANCE.md) | [docs/MONITORING_GUIDE.md](docs/MONITORING_GUIDE.md) | [docs/BUG_TRACKING.md](docs/BUG_TRACKING.md)
- [docs/SECURITY_MAINTENANCE.md](docs/SECURITY_MAINTENANCE.md) | [docs/DATABASE_MAINTENANCE.md](docs/DATABASE_MAINTENANCE.md) | [docs/USER_FEEDBACK_SYSTEM.md](docs/USER_FEEDBACK_SYSTEM.md)
- [docs/SCALABILITY_ROADMAP.md](docs/SCALABILITY_ROADMAP.md) | [docs/FUTURE_FEATURE_ROADMAP.md](docs/FUTURE_FEATURE_ROADMAP.md) | [docs/RELEASE_MANAGEMENT.md](docs/RELEASE_MANAGEMENT.md)

Verification, Readiness & Production Operations (Sections 16–17):
- [docs/SYSTEM_INTEGRATION_REPORT.md](docs/SYSTEM_INTEGRATION_REPORT.md) | [docs/FUNCTIONAL_TEST_REPORT.md](docs/FUNCTIONAL_TEST_REPORT.md) | [docs/SECURITY_TEST_REPORT.md](docs/SECURITY_TEST_REPORT.md)
- [docs/PERFORMANCE_TEST_REPORT.md](docs/PERFORMANCE_TEST_REPORT.md) | [docs/DATABASE_INTEGRITY_REPORT.md](docs/DATABASE_INTEGRITY_REPORT.md) | [docs/CROSS_PLATFORM_TEST_REPORT.md](docs/CROSS_PLATFORM_TEST_REPORT.md)
- [docs/KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md) | [docs/RELEASE_READINESS_REPORT.md](docs/RELEASE_READINESS_REPORT.md) | [docs/PRODUCTION_TEST_REPORT.md](docs/PRODUCTION_TEST_REPORT.md)
- [docs/CLOUD_PROVIDER_COMPARISON.md](docs/CLOUD_PROVIDER_COMPARISON.md) | [docs/PRODUCTION_ARCHITECTURE.md](docs/PRODUCTION_ARCHITECTURE.md) | [docs/DOMAIN_AND_DNS_SETUP.md](docs/DOMAIN_AND_DNS_SETUP.md)
- [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) | [docs/DATABASE_PRODUCTION_SETUP.md](docs/DATABASE_PRODUCTION_SETUP.md) | [docs/CI_CD_SETUP.md](docs/CI_CD_SETUP.md)
- [docs/SECURITY_DEPLOYMENT_CHECKLIST.md](docs/SECURITY_DEPLOYMENT_CHECKLIST.md) | [docs/MONITORING_AND_LOGGING.md](docs/MONITORING_AND_LOGGING.md) | [docs/ROLLBACK_PLAN.md](docs/ROLLBACK_PLAN.md)

Audit & Architecture Reports:
- [docs/PROJECT_AUDIT.md](docs/PROJECT_AUDIT.md) | [docs/EXISTING_FEATURES.md](docs/EXISTING_FEATURES.md) | [docs/CURRENT_ARCHITECTURE.md](docs/CURRENT_ARCHITECTURE.md)
- [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | [docs/DEPENDENCY_AND_SERVICE_AUDIT.md](docs/DEPENDENCY_AND_SERVICE_AUDIT.md) | [docs/POSTGRESQL_MIGRATION_PLAN.md](docs/POSTGRESQL_MIGRATION_PLAN.md)
- [docs/WEB_MOBILE_ARCHITECTURE.md](docs/WEB_MOBILE_ARCHITECTURE.md) | [docs/DEPLOYMENT_PLAN.md](docs/DEPLOYMENT_PLAN.md) | [docs/DEVELOPMENT_ROADMAP.md](docs/DEVELOPMENT_ROADMAP.md)

---

## Attribution & License

Licensed under the **Apache License, Version 2.0** (see [`LICENSE`](LICENSE) and [`NOTICE`](NOTICE)).

Originally based on the open-source CrickAuction codebase by Shaurya Upadhyay, customized, rebranded, modernized, and expanded to support Web, Android, and iOS by **Vangimalla Roopeswara Sai Reddy**.
