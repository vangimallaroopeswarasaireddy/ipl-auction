# IPL Auction v2.0.0 — Release Notes (Section 18)

**Release Candidate Version:** `2.0.0`  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy (B.Tech CSE 2028, Amrita Vishwa Vidyapeetham, Chennai)  
**Repository:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction`

---

## Highlights in `v2.0.0` (Independent Multi-Platform Edition)

### 1. Unified Independent Backend & Owned PostgreSQL (`server/`)
- Replaced legacy external cloud dependencies with an owned **Node.js 20 + Express + `ws` WebSocket server** and **PostgreSQL** schema (`server/migrations/001_initial_schema.sql` & `002_seed_roles_settings.sql`).
- Implemented ACID transactional row locks (`SELECT ... FOR UPDATE`), per-room auction mutex (`withRoomLock`), and idempotent bid tracking (`UNIQUE (auction_id, client_request_id)`).
- Added real-time server clock-drift sync (`ping`/`pong`), `is_online` connect/disconnect presence tracking, and automatic crash recovery (`auctions.live_state` + 500ms timer ticks).

### 2. Shared Cross-Platform Auction Engine (`@ipl-auction/shared`)
- Unified all 5 modes (**Mega ₹120 Cr**, **Mini 2027 ₹130 Cr**, **Classic XI ₹90 Cr**, **Mini Sprint ₹60 Cr**, **All-Time Legends ₹100 Cr**), real bidding steps (`+₹0.20 Cr` / `+₹0.25 Cr`), overseas/squad limits, and AI bot logic across **Web**, **Android**, and **iOS**.

### 3. Security, Privacy & Compliance Enhancements
- Enforced salted `scrypt` password hashing, short-lived JWTs (`15m`), rotating SHA-256 refresh tokens with reuse detection, and strict startup validation blocking dev secrets in `NODE_ENV=production`.
- Added **self-service permanent Account Deletion (`DELETE /api/users/me`)** directly in Web **Manager Profile (`/profile`)** and Mobile **Profile & Settings**, removing credentials/push tokens and scrubbing user links.
- Added privacy-safe aggregate platform KPIs in `GET /api/admin/overview` wired to `/admin`.

### 4. New Public Launch Experience Across Web & Mobile
- Dedicated Web **Contact & Support (`/support`)** page with `/api/feedback` ticket submission, maintainer contact details, copyright takedown links, and account deletion navigation.
- Dismissible **First Auction Quick Guide** (`OnboardingQuickGuide`) on both Web Landing Hub and Mobile Dashboard.
- Finalized **IPL Auction** branding across `shared/branding.js`, `index.html`, favicons, OG tags, and Expo Android/iOS config (`app.iplauction.mobile`), preserving `Apache-2.0` [`LICENSE`](../LICENSE) and [`NOTICE`](../NOTICE).

---

## Known Non-Blocking Items
See [`docs/KNOWN_ISSUES.md`](KNOWN_ISSUES.md) (notably external SMTP adapter configuration for emailed password-reset codes beyond dev/admin workflows, and pending live store/production verification after operator approval).
