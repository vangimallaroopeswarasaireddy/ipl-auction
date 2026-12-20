# Admin Mobile Guide (Android & iOS)

- **Screen:** `mobile/src/screens/AdminScreen.tsx`
- **Navigation:** Registered as `Admin` inside `mobile/App.tsx` authenticated stack. Accessible via a role-gated **"Admin Console"** card inside `ProfileSettingsScreen.tsx` when `user.roles` includes `super_admin`, `admin`, `moderator`, `analyst`, or `support`.
- **Supported Mobile Admin Tabs:**
  1. `OVERVIEW` — 8 KPI cards (`Users`, `Active (24h)`, `Players`, `Teams`, `Live Rooms`, `Completed`, `Sold Events`, `WS Clients`).
  2. `PLAYERS` — Live search, **`+ Add`** / **`Edit`** player modal (`POST /api/admin/players`, `PATCH /api/admin/players/:id` with validation on name and base price `0.1`–`25` Cr), and archive/restore toggle against PostgreSQL `/api/admin/players`.
  3. `TEAMS` — Franchise appearances, signings, and virtual spending.
  4. `AUCTIONS` — Room monitor with status badges.
  5. `AI` — All 9 named AI bots with difficulty, personality, bids, and acquisitions.
  6. `AUDIT` — Recent immutable audit log events.
- **Security:** Uses the same `expo-secure-store` JWT and backend-enforced `/api/admin/*` APIs. Complex bulk operations (CSV import/export, permission matrix, full analytics charts) live in the primary Web Admin Console.
