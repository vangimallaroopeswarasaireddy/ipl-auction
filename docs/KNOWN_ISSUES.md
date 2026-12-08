# Known Issues & Pre-Release Caveats (Section 16)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Open Non-Blocking Items & Environment Gaps

1. **Email SMTP / Production Password Reset Delivery:** `POST /api/auth/forgot-password` generates time-limited hashed reset tokens cleanly in `password_reset_tokens` and returns `devResetToken` in non-production environments. Production SMTP/transactional email transport (e.g., Resend / SES / Postmark) is not yet wired, so in production operators either connect an SMTP adapter or retrieve/rotate via admin controls until wired.
2. **Expo SDK 52 Build-Tooling `npm audit` Advisories:** `mobile/` reports 41 build-time CLI/Xcode advisories (`tar`, `@xmldom/xmldom`, `uuid`, `@expo/cli`) resolvable only via breaking upgrade to Expo SDK 57 (`npm audit fix --force`). Runtime JS bundles compiled into `.aab`/`.ipa` are unaffected.
3. **Server `zod` v3 Transitive Advisory:** `server/` reports `1` high advisory (`zod <4.6.6` unbounded collection memory allocation) mitigated on all endpoints via `.max()` bounds; upgrade cleanly to `zod v4` in a scheduled maintenance window.
4. **Embedded `pg-mem` vs External PostgreSQL & Simulators Locally:** All automated backend tests ran against `pg-mem@3.0.14` locally because `psql`, Docker daemon, Playwright browser binaries, Android Emulator, and macOS Xcode Simulator were absent in this Windows workspace. Run live DB migrations + staging smoke tests once your cloud database and domain are approved and provisioned.
5. **Legacy `cloudflare/` Directory Kept for Parity Test:** Retained strictly because `tests/sharedBackendAndBranding.test.js` imports legacy helper parity assertions; do **not** deploy `cloudflare/worker.js` to production.
