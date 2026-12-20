# 12 — Performance & Load Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (local bundle sizes and isolated `pg-mem` micro-benchmark measured; real Neon Postgres / production multi-room load testing `BLOCKED`/`NOT TESTED`)

---

## 1. Web Production Bundle Sizes (`vite build`, 5.81s, 2,246 modules)

| Chunk | Raw Size | Gzipped |
| :--- | :--- | :--- |
| `dist/assets/react-vendor-BGB-Z7OG.js` | `233.36 kB` | `74.67 kB` |
| `dist/assets/index-Bp4sNKlY.js` | `172.14 kB` | `48.77 kB` |
| `dist/assets/icons-motion-DLyRrriQ.js` | `162.18 kB` | `49.53 kB` |
| `dist/assets/players-data-DlkBi2Qy.js` | `157.35 kB` | `26.50 kB` *(excluded from modulePreload)* |
| `dist/assets/index-Cf5ELVlL.css` | `147.57 kB` | `21.55 kB` |
| `dist/assets/AuctionRoom-CRN8X69O.js` | `113.69 kB` | `29.03 kB` |
| `dist/assets/AdminPanel-BakmXN81.js` | `64.10 kB` | `13.83 kB` |
| `dist/assets/Lobby-D0KfoGTv.js` | `47.34 kB` | `11.59 kB` |
| `dist/assets/AuctionSummary-DOyBJJzZ.js` | `45.10 kB` | `11.85 kB` |
| `dist/assets/CookiePolicy-B2EMw8FL.js` | `10.77 kB` | `3.31 kB` |

*(Backend applies built-in `gzip` middleware to JSON responses ≥ 1 KB.)*

---

## 2. Isolated Local Benchmark (`scratch/load_bench.mjs`, `pg-mem`, 127.0.0.1)

> [!NOTE]
> Measured against an **isolated in-memory `pg-mem` server** (NOT production Neon/Render). Real network RTT and PostgreSQL lock contention will add latency.

| Measurement | Observed Value |
| :--- | :--- |
| Server RSS Memory (start → after 8-user race) | `108.7 MB` → `129.8 MB` |
| `GET /health` (50 sequential) | `p50: 3.86 ms`, `p95: 17.79 ms`, `max: 63.21 ms` |
| `GET /health` (20 concurrent) | `p50: 44.45 ms`, `p95: 48.72 ms`, `20/20 HTTP 200` |
| `GET /api/teams` | `3,061 bytes`, `12.28 ms` |
| `GET /api/catalog` | `4,343 bytes`, `5.94 ms` |
| `GET /api/players?limit=200` | `103,875 bytes` (`~101 KB` raw), `49.93 ms` |
| 7 simultaneous room joins (`POST /api/auctions/:id/join`) | `7/7 HTTP 200`, `max: 359.07 ms` |
| 8-way simultaneous bid race (`clientRequestId`, auto-increment) | `8/8 HTTP 200`, `total: 395.15 ms`, `dbBidsCount: 8`, `negativePurses: 0`, WS broadcasts received by all 8 clients (`9–17` msgs each including initial/join events) |
| Live Neon DB probe (`GET http://localhost:4000/health`) | `dbLatencyMs: 279` (`status: ok`) |

---

## 3. Bottlenecks & Recommendations
- **No multi-room load test (50–500 concurrent users) executed** — do not claim horizontal scalability until tested against staging PostgreSQL.
- `GET /api/auctions/activity/stream` (SSE) has no explicit cap on simultaneous open streams per instance.
- `players-data` chunk (`157 KB` raw) is properly excluded from `modulePreload`, keeping initial landing bundle smaller.
- Performance DB indexes added in untracked `server/migrations/007_performance_indexes.sql` (`idx_bids_auction_recent`, `idx_results_sold_feed`) have not been benchmarked with live Postgres `EXPLAIN ANALYZE` in this session.
