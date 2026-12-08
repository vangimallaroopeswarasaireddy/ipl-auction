# Changelog — IPL Auction

All notable engineering milestones and releases for **IPL Auction** (maintained by **Vangimalla Roopeswara Sai Reddy**, Amrita Vishwa Vidyapeetham, Chennai) are tracked here following [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and Semantic Versioning (`MAJOR.MINOR.PATCH`).

---

## [Unreleased]
- Pending operator approval for live domain registration (`iplauctionlive.com`), cloud PostgreSQL & Node deployment, and signed EAS Google Play / Apple App Store submissions.
- Future enhancements tracked in [`docs/FUTURE_FEATURE_ROADMAP.md`](docs/FUTURE_FEATURE_ROADMAP.md) and [`docs/SCALABILITY_ROADMAP.md`](docs/SCALABILITY_ROADMAP.md).

---

## [2.0.0] — Pre-Launch Candidate (Independent Multi-Platform Platform)

### Added
- **Independent Backend (`server/`):** Express REST API + authenticated WebSocket hub (`ws`) backed by an owned 23-table PostgreSQL schema (`server/migrations/001_initial_schema.sql`, `002_seed_roles_settings.sql`), ACID `FOR UPDATE` room locks, per-room async mutex (`withRoomLock`), and idempotent bid protection (`clientRequestId`).
- **Shared Cross-Platform Engine (`shared/` / `@ipl-auction/shared`):** Unified player catalog, IPL 2027 retentions, 5 simulation formats (**Mega ₹120 Cr**, **Mini 2027 ₹130 Cr**, **Classic XI ₹90 Cr**, **Mini Sprint ₹60 Cr**, **All-Time Legends ₹100 Cr**), deterministic bidding increments (`+₹0.20 Cr` / `+₹0.25 Cr`), squad/overseas caps, AI bot simulation, and centralized branding constants (`shared/branding.js`).
- **Native Mobile Clients (`mobile/`):** Expo React Native + TypeScript Android and iOS apps (`app.iplauction.mobile`) featuring `expo-secure-store` token storage, live WebSocket bidding arena, offline solo vs bots, notification inbox & push registration (`push_tokens`).
- **Self-Service Account Deletion (`DELETE /api/users/me`):** Transactional deletion across `users`, `user_profiles`, `user_roles`, `refresh_tokens`, `password_reset_tokens`, `notifications`, and `push_tokens` with PII anonymization in `feedbacks` and `audit_logs`, exposed in Web **Manager Profile (`/profile`)** and Mobile **Profile & Settings**.
- **Public Launch Pages & Onboarding:** Added Web **Contact & Support (`/support`)** page connected to `POST /api/feedback`, privacy-safe aggregate KPIs in `GET /api/admin/overview` wired into `/admin`, and dismissible **First Auction Quick Guide** cards across Web and Mobile.
- **Launch, Store & Operations Documentation (`docs/`):** Authored architecture, API reference (`/api/openapi.json` & `/api/docs`), Docker/Render/Caddy/Nginx deploy configs, checksummed backup/restore scripts, legal drafts, Play/App Store submission checklists, incident runbooks, and Section 19 maintenance roadmaps.

### Security & Hardening
- Enforced unique `>= 32`-char `JWT_ACCESS_SECRET` & `JWT_REFRESH_SECRET` startup checks when `NODE_ENV=production`.
- Added salted `scrypt` password hashing, `15m` JWT access tokens, SHA-256 rotating refresh tokens with reuse revocation, strict `zod` request schemas, `helmet`, `CORS_ORIGINS` allowlisting, HTTP rate limits (`180/min` global, `25/min` auth), and WS frame throttling (`60 frames / 10s`).
- Hardened `deploy/nginx.conf` security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, HSTS) and gated `.github/workflows/ci-deploy.yml`.

### Attribution & Licensing
- Preserved **Apache License 2.0** ([`LICENSE`](LICENSE)) and upstream **CrickAuction** attribution for **Shaurya Upadhyay** ([`NOTICE`](NOTICE)).
