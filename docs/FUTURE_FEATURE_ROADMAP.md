# Future Feature & AI Evolution Roadmap (Section 19)

**Maintainer:** Vangimalla Roopeswara Sai Reddy (`IPL Auction`)

---

## Phase 1 — Near-Term Polish (`v2.1.0`)
1. **Transactional Email Adapter (`POST /api/auth/forgot-password`):** Plug in optional Resend / Postmark / Amazon SES transport driven by `SMTP_HOST` / `EMAIL_API_KEY` env vars so password resets deliver securely without admin intervention.
2. **Right to Match (RTM) Card Mechanic:** Optional authentic IPL Mega Auction RTM workflow where the original franchise can match the final winning bid during a `10s` post-hammer confirmation window.
3. **Private Room Moderator Tools & Custom Purse Presets:** Allow room hosts to configure custom starting purse, max squad size, max overseas limit, and custom timer duration (`10s–45s`) right in Lobby creation.
4. **CSV / JSON Draft Export on Web & Mobile:** One-tap export of final auction squads and bid-by-bid ledgers directly from `/summary/:id`.

## Phase 2 — Competitive Social & League Features (`v2.2.0`)
1. **Multi-Match Mock Seasons & Tournament Ladders:** Play friendly simulated head-to-head seasons using drafted squads (`squadRating` attributes + playing-XI submission).
2. **Persistent Custom Friend Leagues & Watchlists:** Save pre-auction player shortlists ("Priority Targets") synced across Web, Android, and iOS via PostgreSQL before the room starts.
3. **Spectator Mode & Live Commentary Feed:** Allow spectators to watch public mega-rooms read-only without consuming team slots.

## Phase 3 — Smarter AI Bidding & Assistant Features (`v2.3.0+`)
1. **Adaptive Persona AI Bots:** Upgrade `@ipl-auction/shared/engine/botEngine.js` with archetype strategies (e.g., *Top-Heavy Superstars*, *Death-Bowling Specialists*, *Value Moneyball*), counter-bidding aggressively when another human franchise runs low on Indian wk/all-rounder depth.
2. **Server-Backed AI Tactical Assistant (`GROQ_API_KEY` Integration):** Optional real-time draft advisor inside the room recommending target bid ceilings based on remaining purse vs unfilled role slots.
3. **Scheduled Seasonal Retention Sync & Expo SDK Maintenance Window:** Periodic `shared/data/` updates for new IPL auction cycles and scheduled dependency modernization (`zod v4`, Expo SDK `57+`).
