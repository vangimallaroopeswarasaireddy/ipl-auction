# Privacy Policy — DRAFT FOR REVIEW (Section 18)

> [!WARNING]
> **STATUS: DRAFT FOR OPERATOR / LEGAL REVIEW ONLY.** Review and customize jurisdiction-specific clauses, hosting regions, and advertising settings with qualified counsel before publishing as binding legal terms.

**Application:** IPL Auction (Web, Android & iOS)
**Operator:** Vangimalla Roopeswara Sai Reddy
**Contact Email:** `contact@iplauctionlive.com`
**Effective Date (Upon Publication):** *Pending Public Launch Approval*

---

## 1. Overview
IPL Auction is an educational and fan-made multiplayer cricket auction simulation platform accessible on web browsers (`www.iplauctionlive.com`) and mobile apps (Android & iOS, bundle ID `app.iplauction.mobile`). This draft explains what information is processed when you use the platform and how you control or delete your data.

## 2. Information We Collect
1. **Account & Authentication Data:** When you register with email and password, we store your email address, chosen display name, a salted `scrypt` password hash (never your plaintext password), and hashed session refresh tokens (`SHA-256`). If you sign in as a **Guest**, only a temporary guest display name and ephemeral account identifier are created.
2. **Profile & Gameplay Preferences:** Favorite IPL franchise, Dark/Light theme preference, optional bio, notification toggle, and auction participation data (room codes, virtual team picks, virtual bids, room chat messages, and completed auction summaries).
3. **Device Push Tokens (Mobile Only, Opt-In):** If you enable live auction alerts on Android or iOS, an Expo push notification token (`push_tokens` table) is registered along with platform (`android`/`ios`).
4. **Support & Feedback Submissions:** When you submit a bug report or inquiry on [`/support`](../src/pages/SupportPage.jsx) or in Mobile Profile Settings, we record the message, category, rating, optional reply email, and display name in our `feedbacks` table.
5. **Security & Operational Logs:** Standard HTTP metadata (timestamps, IP address for rate limiting and `audit_logs` security events) with automatic redaction of tokens and passwords (`server/src/utils/logger.js`).

## 3. How We Use Information
- Operating real-time WebSocket bidding rooms and persisting franchise purses and squads in PostgreSQL.
- Preventing duplicate bids, enforcing room bans, rate-limiting brute-force logins, and protecting platform integrity.
- Sending optional mobile push notifications when you opt in.
- Responding to support, copyright/takedown requests, and platform bug reports.

## 4. Storage Locations & Local Device Data
- **Web App:** Stores session tokens (`ipl_auction_access_token`, `ipl_auction_refresh_token`), user summary cache, theme preference, onboarding dismissal flag (`ipl_auction_onboarding_dismissed_v1`), and **Offline Solo** saves inside your browser's `localStorage`.
- **Android & iOS App:** Stores JWT access and refresh tokens in encrypted platform storage (**`expo-secure-store`** — Android Keystore / iOS Keychain) and caches offline solo sessions and UI preferences in `AsyncStorage`.

## 5. Third-Party Services
- **Self-Hosted / Operator Infrastructure:** Primary backend API, WebSockets, and PostgreSQL database operate under the platform operator's hosting account.
- **Google Sign-In (`accounts.google.com`):** Web login loads Google Identity Services and verifies ID tokens server-side with `google-auth-library`.
- **Google Fonts (`fonts.googleapis.com`):** Open-source interface webfonts (`Inter`, `Geist Pixel`).
- **Wikimedia Commons (`commons.wikimedia.org`):** Player portrait photography (local SVG initials fallback when unavailable).
- **GitHub API (`api.github.com`):** Public repository star count in the navbar.
- **Giphy API (`api.giphy.com`, Optional):** Room chat GIF search only when `VITE_GIPHY_API_KEY` is configured.
- **Notification Delivery (Mobile Opt-In):** Expo Push Notification service when push tokens are active.
- **Cloudflare Web Analytics & Google AdSense (Optional, Consent-Gated):** Loaded only when operator env vars are configured **and** the user clicks **Accept** in the Cookie & Privacy banner.

## 6. Data Retention
- Registered accounts, profiles, feedback, and auction records persist in PostgreSQL until deleted; there is no automatic account purge timer configured today.
- Access tokens, refresh tokens, and password-reset codes expire according to server configuration (short-lived JWTs, configured refresh TTL, 15-minute reset tokens) and maintenance cleanup (`docs/DATABASE_MAINTENANCE.md`).
- Security audit entries retain minimal non-PII event metadata after account deletion (`actor_user_id` nulled).

## 7. Self-Service Account & Data Deletion (GDPR & Mobile Store Compliance)
You can permanently delete your account immediately without emailing support:
- **Web:** Sign in -> **Manager Profile (`/profile#danger-zone`)** -> **Delete My Account** (enter current password if set, or type `DELETE` for Google-only and guest accounts).
- **Android / iOS:** Open **Profile & Settings** tab -> **Danger Zone • Account Deletion** -> **Delete My Account**.
- **What Happens (`DELETE /api/users/me`):** Inside an atomic PostgreSQL transaction, the backend verifies your password/confirmation, deletes your `users` row, `user_profiles`, `user_roles`, `refresh_tokens`, `password_reset_tokens`, `notifications`, and `push_tokens`, and anonymizes `feedbacks`, `auction_participants`, `bids`, `auction_messages`, and `audit_logs` links/names. *Known schema note:* rooms where the user is `host_user_id` currently cascade-delete until an approved migration changes that FK to `ON DELETE SET NULL`.
- Alternatively, send a deletion request via [`/support`](../src/pages/SupportPage.jsx) or email `contact@iplauctionlive.com`.

## 8. Children's Privacy
IPL Auction is not directed toward children under age 13. We do not knowingly collect personal information from children under 13; contact `contact@iplauctionlive.com` to report and remove any underage account.

## 9. Changes & Contact
Updates to this draft will revise the effective date above. Questions, privacy requests, or photo attribution inquiries may be sent to **`contact@iplauctionlive.com`**.
