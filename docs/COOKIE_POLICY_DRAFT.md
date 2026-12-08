# Cookie & Local Storage Policy — DRAFT FOR REVIEW (Section 18)

> [!WARNING]
> **STATUS: DRAFT FOR OPERATOR / LEGAL REVIEW ONLY.** Verify regional ePrivacy / GDPR consent banner text if enabling third-party ad networks before public launch.

**Application:** IPL Auction Web & Mobile  
**Contact:** `contact@iplauctionlive.com`

---

## 1. How IPL Auction Uses Browser & Device Storage
IPL Auction prioritizes lightweight local storage over invasive third-party tracking:

| Storage Key / Mechanism | Category | Purpose | Platform |
| :--- | :--- | :--- | :--- |
| `ipl_auction_access_token`, `ipl_auction_refresh_token`, `ipl_auction_auth_user` | Strictly Necessary | Keep your authenticated Web session active and refresh JWTs automatically (`src/lib/backendClient.js`). | Web (`localStorage`) |
| `expo-secure-store` tokens (`ipl_auction_mobile_*`) | Strictly Necessary | Encrypted Keystore/Keychain storage for mobile JWT tokens (`mobile/src/services/backendClient.ts`). | Android & iOS |
| Theme preference & `ipl_auction_onboarding_dismissed_v1` / `ipl_auction_mobile_onboarding_dismissed_v1` | Functional Preference | Remember Dark/Light mode and whether you dismissed the First Auction Quick Guide. | Web & Mobile |
| Offline Solo auction state keys | Functional Gameplay | Save offline AI bot auctions locally so you can resume without network connectivity. | Web (`localStorage`) & Mobile (`AsyncStorage`) |
| Google AdSense (Optional, disabled unless configured) | Optional Advertising | Only loaded if the operator configures non-empty `VITE_ADSENSE_CLIENT` and ad-slot IDs; governed by `CookieConsent.jsx`. | Web only |

## 2. Managing or Clearing Storage
- **Web Browsers:** Clear site storage or cookies anytime via your browser's Privacy/Site Settings, or sign out / delete your account via `/profile`.
- **Personalized Ad Opt-Out (If Ads Enabled):** Use Google Ads Settings (`https://adssettings.google.com`) or decline optional consent in the site banner.
- **Mobile Apps:** Uninstall the app or choose **Sign Out** / **Delete My Account** inside **Profile & Settings** to purge `SecureStore` and `AsyncStorage` entries.
