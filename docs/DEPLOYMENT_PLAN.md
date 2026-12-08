# IPL Auction — Independent Cloud Deployment Plan (`DEPLOYMENT_PLAN.md`)

**Project Name:** IPL Auction  
**Owner & Developer:** Vangimalla Roopeswara Sai Reddy

---

## 1. Environment Separation Strategy

| Environment | Purpose | API & WS Origin | Web Origin | Database |
| :--- | :--- | :--- | :--- | :--- |
| **Development (`local`)** | Feature dev & automated testing | `http://localhost:4000` (Vite proxies `/api` & `/ws`; Android uses `10.0.2.2:4000`) | `http://localhost:5173` | Local Postgres 16 (`docker-compose.yml`) or `pg-mem` tests |
| **Production (`prod`)** | Live public Web, Android & iOS | `https://api.<your-domain>` | `https://www.<your-domain>` (`admin.<your-domain>`) | Owned Managed Postgres / Self-hosted Postgres with SSL & backups |

---

## 2. Hosting Options Comparison (Free-Tier First vs Affordable Scale)

| Provider Architecture | Free-Tier Allowance | Limitations, Cold-Starts & Quotas | Future Monthly Cost |
| :--- | :--- | :--- | :--- |
| **Option 1: Render Free + Neon Free Postgres** *(Configured in [`render.yaml`](../render.yaml))* | \$0/mo Web Service (750 hrs), Free Static Site, Neon 0.5 GB Postgres storage | Render Free services **sleep after 15 min idle** (~30–50s wake latency on first WS connect); Neon free compute autosuspends after 5 min idle | Render Starter API **\$7/mo** + Managed Postgres **\$7/mo** (or Neon Launch ~**\$19/mo** scale tier) |
| **Option 2: Fly.io + Neon / Supabase Free Postgres** | Fly usage allowance + Supabase/Neon 500 MB DB | Credit card verification required upfront on Fly; 160 GB/mo free egress limit | **\$5–\$10/mo** for 1–2 always-on shared VMs |
| **Option 3: Oracle Cloud Always Free ARM VPS + Caddy + Docker Compose** | Up to **4 ARM OCPUs, 24 GB RAM, 200 GB SSD, 10 TB/mo egress** forever at \$0 | Self-managed Linux OS patching, UFW/Security List firewall rules (`80/443`), Oracle identity card check during signup | **\$0/mo** within Always Free quota |
| **Option 4: Vercel / Cloudflare Pages (Web) + Railway Hobby (API + Postgres)** | Static Web hosting \$0 (100 GB bandwidth Vercel / unlimited requests CF Pages) | Railway trial expires after \$5 free credit; Hobby plan charges usage + base fee | **\$5/mo** Hobby base + actual CPU/RAM/DB usage (~**\$6–\$12/mo**) |

**Recommended Progression:** Start on **Render Free (`render.yaml`) + Neon Free Postgres** (or **Oracle Always Free VPS** using `docker-compose.yml --profile proxy`) at \$0 cost; upgrade backend + Postgres first when concurrent live rooms require zero cold-start sleep.

---

## 3. GitHub Repository & Automated CI/CD Pipeline

1. Create personal repository `https://github.com/<your-username>/ipl-auction` and update git origin (`git remote set-url origin ...`).
2. Existing workflow [`.github/workflows/ci-deploy.yml`](../.github/workflows/ci-deploy.yml) runs on every push/PR to `main`:
   - `verify-backend`: `npm ci --prefix server` + `npm test --prefix server`
   - `verify-web`: `npm ci` + `npm test` + `npm run build`
   - `verify-mobile`: `npm ci --prefix mobile` + `npm run typecheck --prefix mobile` + `npm test --prefix mobile`
   - `docker-build-check`: builds `server/Dockerfile` from repo context cleanly
3. Add deploy webhooks/SSH deploy job only after configuring your personal GitHub Actions repository secrets (`DEPLOY_WEBHOOK_URL` or `VPS_HOST` + `VPS_SSH_KEY`).

---

## 4. Production Verification Checklist (Must Pass Before Declaring Deployed)

- [ ] Registered custom domain resolves `www.`, `api.`, and `admin.` with valid TLS certificates (`HTTPS 200`, `HSTS`).
- [ ] `GET https://api.<your-domain>/health` returns `200 OK` with live PostgreSQL `dbLatencyMs`.
- [ ] Unauthenticated `GET wss://api.<your-domain>/ws` fails with `401 Unauthorized`; authenticated Web, Android & iOS clients bid and receive `bid:placed` broadcasts simultaneously.
- [ ] Daily backup script writes valid `.json.gz` archive and test restore passes against staging Postgres.
- [ ] Zero references to original developer project IDs, domains, or Firebase credentials remain active.
