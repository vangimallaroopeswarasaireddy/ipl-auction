# System Integration Report (Section 16)

**Project:** IPL Auction  
**Owner:** Vangimalla Roopeswara Sai Reddy (Amrita Vishwa Vidyapeetham, Chennai — B.Tech CSE 2028)  
**Verified Backend Stack:** Node.js 20 + Express + `ws` WebSocket Server + PostgreSQL (`server/`, shared via `@ipl-auction/shared`)

> Note: Rather than duplicating business logic in a second Python FastAPI codebase, all platforms share the single authoritative `server/` Node.js + Express + `ws` + PostgreSQL backend implemented in Sections 12–15.

---

## 1. Cross-Platform Component Integration Matrix

| Component | Endpoint / Mechanism | Integration Status | Evidence Source |
| :--- | :--- | :--- | :--- |
| **React 19 Web App (`src/`)** | Vite `/api` + `/ws` proxy / `VITE_API_URL` (`src/lib/backendClient.js`) | Integrated & built | `npm run build` (`vite build`), `src/contexts/AuthContext.jsx`, `AuctionContext.jsx` |
| **Android App (`mobile/`)** | `EXPO_PUBLIC_API_URL` (`http://10.0.2.2:4000` dev) + `expo-secure-store` | Compiled & tested (`tsc`, `expo export --platform android`) | `mobile/src/services/backendClient.ts`, `mobile/app.config.ts` |
| **iOS App (`mobile/`)** | `EXPO_PUBLIC_API_URL` (`http://localhost:4000` dev) + `expo-secure-store` | Compiled & tested (`tsc`, `expo export --platform ios`) | `mobile/src/services/backendClient.ts`, `mobile/app.config.ts` |
| **Backend Server (`server/`)** | Express REST `/api/*`, OpenAPI `/api/docs`, `/metrics`, `/health` | Verified (4 integration tests) | `server/tests/backend.test.js`, `server/tests/integrationSuite.test.js` |
| **PostgreSQL Database (`server/migrations/`)** | SQL migrations `001`–`003`, ACID `withTransaction` + `FOR UPDATE` | Verified against `pg-mem` (live external `psql` not present locally) | `server/migrations/*.sql`, `server/src/db/pool.js` |
| **WebSocket Live Sync (`server/src/ws/socketServer.js`)** | `ws(s)://<host>/ws?token=...&roomId=...` | Verified (`bid:place`, `bid:placed`, `room:snapshot`, online status & restart recovery) | `server/tests/integrationSuite.test.js` |
| **Authentication & RBAC (`authRoutes.js`, `auth.js`)** | Register, login, guest, rotating refresh tokens, forgot/reset/change password | Verified end-to-end across Web, Android, iOS platform tags | `server/tests/backend.test.js`, `server/tests/integrationSuite.test.js` |
| **Notification Service (`userRoutes.js`, `mobile/src/services/notifications.ts`)** | `notifications` table outbid/start alerts + Expo push token registration | In-app notifications API verified; Expo remote APNs/FCM push requires physical device build | `server/tests/integrationSuite.test.js`, `mobile/src/screens/ProfileSettingsScreen.tsx` |
