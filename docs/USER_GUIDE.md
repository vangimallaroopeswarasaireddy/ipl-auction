# IPL Auction — End-User Guide (Web, Android & iOS) (Section 18)

**Welcome to IPL Auction** — an independent multi-platform cricket auction simulator across **Web (`www.iplauctionlive.com`)**, **Android**, and **iOS**.

---

## 1. Getting Started & Signing In
- **Email Account:** Register with your email, password, manager display name, and favorite franchise (`MI`, `CSK`, `RCB`, `KKR`, `SRH`, `RR`, `DC`, `PBKS`, `LSG`, `GT`). Your profile, theme, and cloud auction history sync automatically across Web, Android, and iOS.
- **Quick Guest Sign-In:** Play live rooms or offline mode without registering an email (guest sessions stay private to your device session).
- **First Auction Quick Guide:** Shown on the Dashboard / Create tab for new users with format highlights and bidding steps; dismiss once familiar with **Got it**.

---

## 2. Five Auction Modes & Real Bidding Rules (`@ipl-auction/shared`)

| Mode | Starting Purse | Squad Rules | Overview |
| :--- | :--- | :--- | :--- |
| **Mega Auction** | `₹120.00 Cr` | `15–25` players, max `8` overseas | Full modern pool sorted from Marquee sets onward |
| **Mini Auction (2027)** | `₹130.00 Cr` cap | Retained IPL 2027 cores pre-deducted | Bid exclusively for released & uncapped targets |
| **Classic XI** | `₹90.00 Cr` | `11` players, max `4` overseas | Fast-paced playing-XI strategy draft |
| **Mini Sprint** | `₹60.00 Cr` | `5` players, max `2` overseas | Express 5-pick blitz |
| **All-Time Legends** | `₹100.00 Cr` | `25` max squad, `8` overseas | Classic cricket icons draft |

- **Bid Increments:**
  - Bids **below ₹5.00 Cr** increase by **`+₹0.20 Cr`**.
  - Bids **at or above ₹5.00 Cr** increase by **`+₹0.25 Cr`**.
- **Consensus Pass / Sold:** Active managers can vote **Pass** to accelerate unsold players instead of waiting out the countdown timer. When all participating human/AI teams hold or pass on the top bid, the lot settles **SOLD** (or **UNSOLD** if zero bids).

---

## 3. Multiplayer vs. Offline Solo Mode
- **Multiplayer Live Rooms:** Create a Public or Private room (shared room code like `IPL-4K9A`). Share the code with friends on laptops, Android, or iOS. Reconnecting after a network drop restores exact timer & bid state automatically. Hosts can advance stalled lots, start/pause, end the room, or **Kick** disruptive players.
- **Offline Solo vs AI Bots:** Flip on **Offline Solo** to draft immediately against intelligent franchise bots tuned per role/remaining purse—zero internet needed! When back online, completed solo summaries can sync cleanly to your history.

---

## 4. Exploring Players, Ratings, Profile & Support
- **Player Pool (`/players` / Players tab):** Filter batters, bowlers, all-rounders, and wicket-keepers, inspect stats, or browse IPL 2027 retentions.
- **Post-Auction Summary & AI Squad Rating:** Inspect final squads, purse efficiency, and generate a **Tactical Scout Rating** + shareable squad card.
- **Profile & Settings (`/profile` / Profile tab):** Update display name, switch Dark Midnight / Light Daylight themes, manage mobile push alerts, change password, or permanently delete your account inside **Danger Zone**.
- **Need Help?** Visit [`/support`](../src/pages/SupportPage.jsx) (Web) or **Help & Feedback** in Mobile Profile Settings, or email `contact@iplauctionlive.com`.
