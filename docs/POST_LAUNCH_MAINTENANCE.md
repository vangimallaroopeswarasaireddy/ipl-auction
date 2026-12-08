# Post-Launch Maintenance Playbook (Section 19)

**Platform Owner:** Vangimalla Roopeswara Sai Reddy  
**Activation Gate:** Execute recurring production cadences once live hosting & domain (`iplauctionlive.com`) are deployed and approved. *(Before deployment, all local checks run against development/CI environments.)*

---

## 1. Operational Maintenance Cadence

| Cadence | Task | Commands / Surfaces | Owner Verification |
| :--- | :--- | :--- | :--- |
| **Daily (Automated / Quick Glance)** | Verify `/health` HTTP `200`, check `/admin` KPIs & new feedbacks | `curl -s https://api.iplauctionlive.com/health` + Web `/admin` | Zero `503 degraded` states; triage new `bug` reports within 24h |
| **Weekly (15 min)** | Review error logs, `/metrics` memory/WS headroom, `feedbacks` triage (`new` -> `in_progress` -> `resolved`), expired token cleanup | `GET /metrics`, `docker compose logs --since 7d server`, `npm run audit` check | Confirm backup artifact timestamps & clean CI status on `main` |
| **Monthly (60 min)** | Full dependency patch audit, staging DB backup restore drill, WebSocket & HTTP benchmark regression check, expired `refresh_tokens` / `password_reset_tokens` purge | `npm audit --omit=dev`, `node server/scripts/restore.js`, `node server/scripts/benchmark.js` | Scratch restore succeeds cleanly; `p95` bid & WS latencies stay healthy |
| **Quarterly / Seasonal** | IPL roster & 2027/upcoming season retention data refresh in `shared/data/`, additive SQL migration (`003_*.sql`), Expo/Android/iOS SDK patch release & store metadata check | Edit `shared/data/` + run full 3-platform test matrix (`lint`, `test`, `server:test`, `mobile:typecheck`, `mobile:test`) | Zero cross-platform parity regressions across Web, Android, and iOS |

---

## 2. Core Routine Checklist Before Any Code Change Lands in Production
1. Update pure auction rules, players, teams, or retentions in **`shared/` first** so Web, Server, Android, and iOS stay identical.
2. Run the full cross-platform regression suite locally (`npm run lint`, `npm test`, `npm run build`, `npm test --prefix server`, `npm run typecheck --prefix mobile`, `npm test --prefix mobile`).
3. Take a verified database backup (`npm run server:backup`) immediately prior to applying any new SQL migration (`00X_*.sql`).
4. Follow [`docs/RELEASE_MANAGEMENT.md`](RELEASE_MANAGEMENT.md) for staging validation and rollback readiness.
