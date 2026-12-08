# IPL Auction — Operator & Administrator Guide (Section 18)

**Platform Owner:** Vangimalla Roopeswara Sai Reddy  
**Admin Portal Route:** `/admin` (`www.iplauctionlive.com/admin` or `admin.iplauctionlive.com`)  
**API Endpoints Covered:** `/api/admin/*`, `/metrics`, `/health`

---

## 1. Admin Account & Role Bootstrap
Admin credentials are configured solely via server environment variables (`server/src/config.js` + `server/src/db/seed.js`) — never committed to source control:
- `ADMIN_EMAIL` (default `admin@iplauctionlive.com`)
- `ADMIN_PASSWORD` (set a strong unique secret on deployment; required to bootstrap the initial `admin` user during `npm run server:seed`)

Authorized roles (`server/migrations/002_seed_roles_settings.sql`):
- **`admin`:** Full system access (auctions, feedbacks, user role management, catalog edits, `/metrics`, and `audit_logs`).
- **`moderator`:** Room moderation (`DELETE /api/admin/auctions/:id`) and feedback workflow triage (`/api/admin/feedbacks`).

---

## 2. Using the Web Admin Portal (`/admin`)
Sign in using an account carrying the `admin` role in PostgreSQL (`user_roles`). Once authenticated:
1. **Top KPI Cards (`GET /api/admin/overview`):**
   - **Platform Users:** Total registered/guest accounts, **24h active logins** (`last_login_at >= now - 24h`), and total participant seats claimed.
   - **Platform Auctions:** Live waiting/active/paused vs completed rooms.
   - **User Feedbacks & Total Bids:** Total feedbacks submitted alongside platform-wide bids recorded in PostgreSQL.
   - **Avg Satisfaction Score:** Calculated across feedback ratings (`1–5 ★`).
2. **Overview Tab:** Visual star distribution bars and category breakdown (`general`, `bug`, `feature`, `ui`).
3. **Feedbacks Tab:** Search by email/note, filter by category/status (`new`, `in_progress`, `resolved`, `starred`), star important items, attach internal `adminNote` triage notes (`PATCH /api/admin/feedbacks/:id`), and remove spam entries.
4. **Auctions Tab:** Filter live vs completed rooms and remove stalled or policy-violating rooms (`DELETE /api/admin/auctions/:id`).
5. **Players Tab:** Inspect full `IPL_PLAYERS` stats and ratings catalog.

---

## 3. CLI & API Operational Tasks

```bash
# Check server & DB health (public telemetry)
curl -s https://api.iplauctionlive.com/health

# Fetch protected runtime telemetry (requires Admin Bearer JWT)
curl -H "Authorization: Bearer <ADMIN_ACCESS_TOKEN>" https://api.iplauctionlive.com/metrics

# Run database migrations cleanly (idempotent)
npm run server:migrate

# Create verified checksummed snapshot before risky operations
npm run server:backup

# Restore from snapshot inside a single atomic transaction
node server/scripts/restore.js server/backups/<backup-file>.json.gz
```

---

## 4. Auditing & Compliance Actions
- **Security Audit Trail:** Query PostgreSQL `audit_logs` for `auth.change_password`, `auth.forgot_password`, `auction.create`, `admin.auction.delete`, `account.delete` (anonymized), and `feedback.submit`.
- **Self-Service Deletion Requests:** Users delete accounts directly via `/profile` or Mobile Settings; manual takedown requests arriving at `contact@iplauctionlive.com` should be verified and processed inside PostgreSQL/Admin controls.
- **Role Assignments:** Only grant `moderator` or `admin` roles to trusted operators via database seed or `/api/admin/roles`.
