# Apple App Store Connect Submission Checklist & Guide (Section 18)

**Application:** IPL Auction (`app.iplauction.mobile`)  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Submission Status:** **PENDING USER APPROVAL — DO NOT SUBMIT AUTOMATICALLY**

---

## 1. App Configuration Verified in `mobile/app.config.ts`
- **Bundle Identifier:** `app.iplauction.mobile`
- **Version / Build:** `version: "2.0.0"`, `ios.buildNumber: "1"`
- **Tablet & Universal Support:** `ios.supportsTablet: true` (supports iPhone and iPad layouts via `useResponsive()`).
- **Export Compliance:** `ITSAppUsesNonExemptEncryption: false` (uses standard iOS TLS & Keychain via `expo-secure-store`).
- **Background Capability:** `UIBackgroundModes: ["remote-notification"]` for optional auction start & outbid notifications.
- **App Review Guideline 5.1.1(v) (Account Deletion):** Satisfied directly inside **Profile & Settings -> Danger Zone • Account Deletion** (`DELETE /api/users/me`), without requiring external email requests.

---

## 2. Build & Upload via EAS Build / Transporter (After Deploy Approval)
Requires an active Apple Developer Program account (`$99/yr`) and `https://api.iplauctionlive.com` live online:

```bash
cd mobile
# 1. Pre-flight check
npm run typecheck
npm test
npm run export:all

# 2. Build signed App Store archive (.ipa) on EAS cloud
npx eas-cli build --platform ios --profile production

# 3. Upload to TestFlight / App Store Connect
npx eas-cli submit --platform ios --latest
```

---

## 3. App Store Connect Privacy & Review Information
- **Privacy Policy URL:** `https://www.iplauctionlive.com/privacy`
- **Support URL:** `https://www.iplauctionlive.com/support`
- **Primary Category:** Sports (Secondary: Games -> Strategy or Simulation).
- **App Privacy ("Nutrition Label"):**
  - **Contact Info -> Email Address:** Linked to user account (App Functionality only, not tracking).
  - **Identifiers -> User ID & Device Push Token:** Linked for account sync and optional notifications (not used for cross-app tracking).
  - **No Tracking:** No IDFA (`NSUserTrackingUsageDescription` is not requested).
- **App Review Notes Checklist:**
  - State clearly that **IPL Auction uses 100% virtual tournament currency only (zero real-money betting/gambling)** and is an independent fan/student cricket simulation project.
  - Create a temporary demo account (`POST /api/auth/register`) on your live backend immediately before submitting and supply those reviewer credentials inside App Store Connect Review Notes (do **not** reuse your admin password).
  - Mention Guest Sign-In and self-service Account Deletion are available in one tap inside Profile & Settings.
- **Screenshots:** Capture iPhone `6.7"`/`6.5"` and iPad `12.9"`/`13"` screenshots from TestFlight pointing to the live backend (`mobile/STORE_METADATA.md`).
