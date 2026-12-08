# Mobile Store Metadata & Pre-Submission Guide (`mobile/`)

**Application:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy  
**Android Package / iOS Bundle Identifier:** `app.iplauction.mobile` ([`app.config.ts`](app.config.ts))

> [!IMPORTANT]
> Do **not** submit builds to Google Play Console or Apple App Store Connect until production API deployment is verified and you explicitly approve store publication.

---

## 1. Verified Assets Present in `mobile/assets/`

- `icon.png` — Primary launcher & App Store icon source
- `adaptive-icon.png` — Android adaptive icon foreground (`#0A0D14` background)
- `splash-icon.png` — Launch splash graphic
- `favicon.png` — Web preview favicon

*(Note: Before store submission, capture live PNG screenshots from Android Emulator, Android Tablet, iPhone, and iPad builds showing Auth/Login, Auction Hub, Live Bidding Stage, Franchises & 2027 Retentions, Players Pool, and Profile & Settings.)*

---

## 2. Google Play Store & Apple App Store Listing Metadata

- **App Name:** IPL Auction — Live Cricket Bidding Simulator
- **Category:** Sports / Strategy Simulation *(Zero real-money wagering; 100% virtual tournament simulation purse)*
- **Developer Contact / Support URL:** `https://www.iplauctionlive.com` / `mailto:contact@iplauctionlive.com`
- **Privacy Policy URL:** `https://www.iplauctionlive.com/privacy`
- **iOS Encryption Declaration (`infoPlist.ITSAppUsesNonExemptEncryption`):** `false` (uses standard HTTPS/TLS & platform Keychain via `expo-secure-store`)
- **Required Permissions Justifications:**
  - `INTERNET` / `ACCESS_NETWORK_STATE`: REST & WebSocket room synchronization
  - `POST_NOTIFICATIONS` / `UIBackgroundModes: ["remote-notification"]`: Optional live room start and outbid alerts
