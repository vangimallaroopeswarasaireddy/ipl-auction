# Platform Scalability & Architecture Growth Roadmap (Section 19)

**Baseline Architecture:** Single-region Node.js 20 (`Express` + `ws`) + Managed/Container PostgreSQL 15/16 + Static Vite Web SPA / Expo Hermes Mobile Bundles.

> Every scaling tier below preserves one strict invariant: **`server/` + PostgreSQL remains the single source of truth** across Web, Android, and iOS. Do not scale prematurely before real concurrency metrics require it.

---

## Stage 1 — Launch Tier (`0–500` Concurrent WS Users / `0–50` Live Rooms)
- **Setup:** Single Node.js backend container (`1 vCPU / 512MB–1GB RAM`, e.g. Render or DigitalOcean Bangalore `blr1`) + PostgreSQL (`DB_POOL_MAX=20`).
- **Why It Holds:** `node server/scripts/benchmark.js` measures sub-`12ms` p95 `POST /bid` & 10-client WS fanout; in-memory `withRoomLock` + PostgreSQL row locks serialize bids per room with minimal CPU overhead.
- **Web Caching:** Serve `dist/` behind CDN/Cloudflare/Vercel edge (`public, max-age=31536000, immutable` on `/assets/*`).

## Stage 2 — Regional Growth Tier (`500–5,000` Concurrent WS Users)
1. **Separate Web & DB Compute:** Upgrade PostgreSQL pool (`DB_POOL_MAX=40`), add **PgBouncer** transaction pooling in front of PostgreSQL, and index/partition archival `bids` & `audit_logs` tables if table sizes exceed tens of millions of rows.
2. **In-Memory Player/Team Cache Tuning:** Serve read-heavy `/api/players` & `/api/teams` responses with ETags and HTTP `Cache-Control` headers.
3. **Dedicated Timer Worker Isolation:** Split `tickActiveAuctions()` 500ms sweep into a lightweight leader-elected background job (`LEADER_LOCK` via PostgreSQL advisory lock `pg_try_advisory_lock`) so API request latency never stalls.

## Stage 3 — Multi-Instance Horizontal Scale (`5,000+` Concurrent WS Users)
Currently `server/src/services/auctionEngine.js` holds a local in-memory `roomLocks` Map (`withRoomLock`) and `server/src/ws/socketServer.js` broadcasts to local `ws` sockets on one Node process. To add multiple horizontal API containers behind a load balancer:
1. **Add Redis Pub/Sub + Distributed Room Lock (`REDIS_URL`):**
   - Replace per-process `withRoomLock` with Redis Redlock or PostgreSQL advisory locks (`pg_advisory_xact_lock(hashtext(roomId))` already fits inside `withTransaction`!).
   - Replace direct `wsHub.broadcastToRoom()` calls with a Redis Pub/Sub adapter so users connected to Container A receive instant bid broadcasts triggered on Container B.
2. **PostgreSQL Read Replicas:** Route read-only analytics (`/api/admin/overview`, public directory `/api/players`, completed summaries) to a read replica while keeping bidding writes strictly on the primary node.
3. **Regional Edge Routing:** Keep DB & WS cluster in Mumbai/Bangalore (`ap-south-1` / `blr1`) for lowest latency to primary Indian users.
