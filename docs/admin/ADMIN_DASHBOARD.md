# Admin Dashboard Guide

- **Component:** `src/components/admin/AdminDashboardView.jsx`
- **Endpoint:** `GET /api/admin/dashboard` (`dashboard.read` permission)
- **14 Real KPIs:** Registered Users, Active Users (24h), New Users (7d), Total Players, Active Players, Active Teams, Total Rooms, Live Rooms, Waiting Rooms, Completed Auctions, Sold Events, Unsold Events, Purse Transactions, Pending Moderation Reports (plus WebSocket connected clients banner).
- **Operational Feeds:** Active & Waiting Rooms, Recent Admin Activity, Recent Registrations, Latest Catalog Players.
- **States Handled:** Skeleton loading cards, empty-state messages, error alert with Retry button, manual Refresh control.
- Zero hardcoded or sample numbers — every value is queried from PostgreSQL.
