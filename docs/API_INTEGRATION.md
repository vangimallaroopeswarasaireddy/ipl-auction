# Web Frontend API Integration (`src/lib/backendClient.js`)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. HTTP Client & Automatic Token Rotation

All REST requests flow through [`apiFetch`](../src/lib/backendClient.js):
- Base URL comes from `VITE_API_URL` (empty string uses Vite dev proxy to `http://localhost:4000`).
- Sends `Authorization: Bearer <accessToken>` on every authenticated request.
- On `HTTP 401`, serializes a single single-flight call to `POST /api/auth/refresh`, persists the rotated `accessToken` + `refreshToken`, and retries the original request once cleanly.
- Parses optional `serverTime` from JSON responses to keep local countdown timers aligned with the server clock.

---

## 2. Integrated Flows

- **Auth & Password Management:** `/api/auth/register`, `/api/auth/login`, `/api/auth/guest`, `/api/auth/change-password`, `/api/auth/forgot-password`, `/api/auth/reset-password`.
- **Profile, Inbox & Team Insights (`src/pages/ProfilePage.jsx`):** `/api/users/profile`, `/api/notifications`, `/api/notifications/:id/read`, `/api/teams/:id`.
- **Public Lobbies, History & AI Ratings (`src/lib/directoryApi.js`):** `/api/auctions/public`, `/api/auctions/stats`, `/api/users/history`, `/api/auctions/solo/sync`, `/api/auctions/:id/ai-rating`.
