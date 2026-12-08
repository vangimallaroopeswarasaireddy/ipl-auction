# Community Guidelines & Acceptable Use Policy (Section 18)

**Platform:** IPL Auction (Web, Android & iOS)  
**Enforcement Contacts:** [`/support`](../src/pages/SupportPage.jsx) | `contact@iplauctionlive.com`

---

## 1. Fair Play & Sportsmanship
1. **Play Cleanly in Public Lobbies:** Bid honestly and vote **Pass** fairly when you no longer want a player. Do not join public rooms solely to stall timers or sabotage other franchises' drafts.
2. **One Human per Slot:** Do not register multiple browser tabs or automated scripts to impersonate multiple competing managers in the same public lobby.
3. **Host Authority:** Room hosts may pass stalled lots, end completed rooms, or **Kick** disruptive participants from a private room (`BAN` prevents immediate re-entry).

## 2. Chat & Profile Safety
Display names, room bios, feedback messages, and live auction text chat must **never** include:
- Hate speech, slurs, harassment, or targeted abuse toward players, fans, or other managers.
- Personally identifiable information (phone numbers, home addresses, private credentials).
- Commercial spam, phishing URLs, or links promoting real-money gambling/betting sites.

## 3. Prohibited Technical Abuse (Acceptable Use Policy)
Users may **not**:
- Flood REST APIs or WebSocket rooms with scripted bid bots (automated limits enforce `180 req/min` HTTP global limit, `25 req/min` `/api/auth`, and `60 frames / 10s` per WS socket).
- Attempt SQL injection, JWT forgery, parameter tampering, or unauthorized scraping of private rooms.
- Access `/admin` routes or administrative APIs without authorized `admin`/`moderator` roles.

## 4. Reporting & Enforcement Actions
- **Report Issues:** Use the **Support** page (`/support`) or email `contact@iplauctionlive.com` with the room code and approximate timestamp.
- **Escalation Path:** Moderators and administrators may delete abusive rooms, disable offending accounts (`is_active = false`), or permanently ban repeat offenders, logged inside `audit_logs`.
- **Security Vulnerabilities:** Please report security bugs privately to `contact@iplauctionlive.com` rather than disclosing them publicly.
