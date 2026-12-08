# Google Play Store Submission Checklist & Guide (Section 18)

**Application:** IPL Auction (`app.iplauction.mobile`)  
**Owner:** Vangimalla Roopeswara Sai Reddy  
**Submission Status:** **PENDING USER APPROVAL — DO NOT SUBMIT AUTOMATICALLY**

---

## 1. Pre-Submission Prerequisites Verified in Codebase
- [x] **Unique Application ID:** `app.iplauction.mobile` (`mobile/app.config.ts`).
- [x] **Version & Code:** `version: "2.0.0"`, `android.versionCode: 1` (`mobile/app.config.ts`).
- [x] **Declared Permissions (`mobile/app.config.ts`):** `NOTIFICATIONS`, `POST_NOTIFICATIONS`, `INTERNET`, `ACCESS_NETWORK_STATE` (minimal permissions only; no location, camera, microphone, or contacts).
- [x] **Signed HTTPS Backend:** Mobile client reads `EXPO_PUBLIC_API_URL` (`https://api.iplauctionlive.com` in production; must use HTTPS before Play production track).
- [x] **Google Play Account Deletion Compliance:** In-app self-service deletion implemented in `ProfileSettingsScreen.tsx` (**Danger Zone • Account Deletion** -> `DELETE /api/users/me`), plus Web deletion path documented at `https://www.iplauctionlive.com/profile`.

---

## 2. Build Signed Android App Bundle (`.aab`)
Once `EXPO_PUBLIC_API_URL` is deployed live and approved:

```bash
cd mobile
# 1. Verify TS, tests, and bundle compile
npm run typecheck
npm test
npm run export:all

# 2. Configure EAS credentials once and build signed production AAB
npx eas-cli build --platform android --profile production
```

*(EAS handles Google Play Upload Keystore generation securely under your Expo account. Keep keystore backups outside Git!)*

---

## 3. Google Play Console Store Listing Answers
- **App Name:** IPL Auction
- **Short Description:** Real-time IPL cricket auction simulator across Web, Android & iOS.
- **Category:** Sports (or Simulation / Strategy).
- **Content Rating Questionnaire:**
  - Simulated gambling? **No** — 100% free virtual franchise purse only; no prizes, deposits, or real-money wagering.
  - User interaction / chat? **Yes** (real-time room text chat & user-chosen display names -> include Privacy Policy & `/support` moderation contact).
- **Data Safety Form Summary:**
  - Collects: Email address & display name (account functionality), User IDs, App interactions/bids, Optional Push Notification device token (`expo_push_token`).
  - Data encrypted in transit? **Yes** (TLS 1.2/1.3 over HTTPS/WSS).
  - Can users request data deletion? **Yes** — In-app deletion (`Profile & Settings -> Delete My Account`) and Web (`https://www.iplauctionlive.com/profile`).
  - Data shared with third parties? **No** (push tokens sent only to Expo notification relay if user opts in).
- **Privacy Policy URL:** `https://www.iplauctionlive.com/privacy`
- **Support Email:** `contact@iplauctionlive.com`

---

## 4. Required Store Graphics & Rollout Plan
Before clicking **Send for Review** in Google Play Console:
1. Upload `512x512` PNG app icon (sourced cleanly from `mobile/assets/icon.png` / higher-res vector export) and `1024x500` feature graphic.
2. Upload verified live device screenshots (Phone + 7"/10" Tablet) from a real EAS preview APK pointing to `https://api.iplauctionlive.com` (`mobile/STORE_METADATA.md`).
3. Release first to **Internal Testing** (`5–10` testers) -> **Closed Testing** -> **Production staged rollout (`10% -> 50% -> 100%`)**.
