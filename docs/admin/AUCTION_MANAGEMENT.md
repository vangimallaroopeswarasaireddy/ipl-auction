# Auction & Room Management Guide

- **Component:** `src/components/admin/AuctionsRoomsView.jsx` (`mode="auctions"` | `mode="rooms"`).
- **Endpoints:** `GET /api/admin/auctions`, `GET /api/admin/auctions/:id`, `POST /api/admin/auctions/:id/moderate`, `DELETE /api/admin/auctions/:id`, `GET /api/admin/rooms`, `POST /api/admin/rooms/:id/close`.
- **Auction Details:** Participants, teams, online status, remaining purses, squad counts, recent bids, and finalized results.
- **Moderation Safeguards:**
  - Live bids, player ownership, and purses cannot be arbitrarily edited from the UI.
  - `rooms/:id/close` blocks closing `active` auctions directly (must pause/moderate under Auctions first).
  - Deleting or closing rooms notifies and closes active WebSocket sockets cleanly and writes immutable audit events.
