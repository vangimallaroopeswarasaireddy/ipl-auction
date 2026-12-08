# Support & Incident Response Runbook (Section 18)

**Platform Owner:** Vangimalla Roopeswara Sai Reddy  
**Support Channels:** [`/support`](../src/pages/SupportPage.jsx) | Mobile **Profile -> Help & Feedback** | Email: `contact@iplauctionlive.com` | GitHub Issues: `https://github.com/vangimallaroopeswarasaireddy/ipl-auction/issues`

---

## 1. User Support Categories & Target Triage SLA
*(Targets reflect solo student/indie maintainer capacity — never guarantee enterprise 24/7 phone SLAs until staffed.)*

| Severity | Examples | Target Initial Triage | Escalation Path |
| :--- | :--- | :--- | :--- |
| **P0 — Outage / Security Breach** | API `/health` returning `503`, PostgreSQL unreachable, credential leak, WebSocket crash loop | Immediate (upon alert) | Inspect server logs + DB health; rollback/restart; rotate leaked secrets |
| **P1 — Core Auction Failure** | Live bids rejecting falsely, lot timer stuck, purse calculation mismatch across clients | `< 24 hours` | Reproduce via `npm test --prefix server`, check `auctions.live_state` & recent deploys |
| **P2 — Account / Bug / Mobile UI** | Password reset help, notification failure, Android/iOS layout bug | `1–3 business days` | Inspect `/admin` Feedbacks inbox & email reporter |
| **P3 — Feature Idea / Photo Takedown** | Feature suggestion, UI polish, image attribution update (`PhotoCredits`) | `2–5 business days` | Honor takedown edits promptly via `shared/data/players.js` + redeploy |

---

## 2. Diagnostic Triage Flow for Live Issues

1. **Check Service & DB Availability:**
   ```bash
   curl -s https://api.iplauctionlive.com/health
   ```
   Verify `status: "ok"`, `dbLatencyMs`, and `ws.connectedClients`. A `503` status indicates PostgreSQL connectivity failed on `SELECT 1`.
2. **Check Admin Metrics (Bearer Token Required):**
   Query `GET /metrics` for `memoryMb`, `uptimeSec`, `activeAuctions`, and `ws` room counts.
3. **Inspect Redacted Logs & Database Audit Trail:**
   - VPS container logs: `docker compose logs -f --tail=200 server` (sensitive fields are auto-redacted by `server/src/utils/logger.js`).
   - Query `audit_logs` in PostgreSQL to trace unexpected room deletions or auth anomalies.

---

## 3. Common Incident Playbooks
- **WebSocket Disconnection Spike:** Clients automatically reconnect with `1s -> 10s` exponential backoff and request `room:snapshot`. Verify TLS proxy (`deploy/Caddyfile` or `deploy/nginx.conf`) timeout headers (`proxy_read_timeout 86400s` in Nginx) and server memory headroom.
- **Database Corruption or Accidental Room Removal:** Stop write traffic if widespread, confirm latest archive in `server/backups/` (`npm run server:backup`), verify SHA-256, and restore using `node server/scripts/restore.js <archive>.json.gz` (see `docs/ROLLBACK_PLAN.md`).
- **Rate-Limit Lockout (`429 RATE_LIMITED` / `AUTH_RATE_LIMITED`):** Legitimate users behind shared college/office NAT triggering 25 auth attempts/minute will auto-clear after the `60s` window (`RATE_LIMIT_WINDOW_MS`). Confirm proxy sends `X-Forwarded-For` cleanly (`app.set('trust proxy', 1)`).
- **Privacy / Account Deletion Inquiry:** Direct users to self-service deletion (`/profile#danger-zone` or Mobile Profile Settings), or confirm removal via `/support` + `contact@iplauctionlive.com`.
