# Cloud Provider Comparison & Recommendation (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Target Latency Region:** India (Chennai / Bengaluru / Mumbai)

> [!NOTE]
> Every table below explicitly distinguishes **published list rates** observed at research time from **estimated monthly totals** (which vary with bandwidth overages, backups, and 18% GST for India-billed hyperscaler invoices). Do not create paid cloud resources without explicit approval.

---

## 1. Provider Comparison Matrix

| Provider | Compute Tier (Published Rate) | PostgreSQL Tier (Published Rate) | India Region & WS Support | Estimated Monthly Cost (Non-Sleep 24/7) | Operational Pros & Trade-Offs |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **DigitalOcean App Platform / Droplet (`blr1`)** | Basic Droplet: `$4/mo` (512MB), `$6/mo` (1GB / 1 vCPU), `$12/mo` (2GB) | Managed PG Single-Node `$15/mo` (1GB) or HA `$30+/mo`; internal VPC free | **Yes (`blr1` Bengaluru)**, native Docker + WS | **`~$21/mo` est.** (`$6` Droplet + `$15` Managed PG) or **`~$6–$8/mo` est.** self-managed Postgres on 1 Droplet (+20% backups) | **Lowest latency in India**, predictable flat monthly cap, full TLS + firewall |
| **Render + Neon Postgres** | Hobby `$0`, Starter Web `$7/mo` (512MB, always-on), Free `$0` sleeps after 15m | Render Basic-256MB `~$6/mo` (Free DB expires in 30 days) **or** Neon Free (`$0`, 1GB, 100 CU-hrs/mo, scales to zero after 5m idle) | Nearest Singapore (`sin`) / US / EU, native WS + `render.yaml` | **`$0` est.** (demo w/ cold starts) or **`~$7/mo` est.** (Starter Web + Neon Free) or **`~$13/mo` est.** (Starter + Render Basic PG) | Easiest zero-DevOps Git deploy (`render.yaml` already included); Free tier cold-start ~50s |
| **Railway** | Hobby `$5/mo` base credit + `~$20/vCPU/mo` & `~$10/GB/mo` | Volume `$0.15/GB/mo`; small 24/7 Postgres averages `~$10–$15/mo` | US / EU / Singapore POPs, native WS | **`~$15–$25/mo` est.** | Fast Git-to-container DX; usage spikes if traffic climbs |
| **Fly.io** | Pay-per-second microVM machines | Managed Fly Postgres `~$4–$15/mo` entry / `$38+/mo` HA | Edge PoPs (`bom`/`sin`/`maa`), sticky WS | **`~$10–$22/mo` est.** | Strong edge routing; card required upfront |
| **AWS (`ap-south-1` Mumbai)** | EC2 / Lightsail / ECS (`m`/`t`-series; 4vCPU/16GB `~₹14–15k/mo` on-demand; credits trial limited to ~6mo) | RDS `db.t4g.micro` `~$11–$12/mo` Single-AZ + `gp3` `$0.115/GB-mo` + `Multi-AZ ~2x` + 18% GST | **Yes (`ap-south-1` Mumbai)** | **`~$22–$45+/mo` est.** (+ ALB / NAT / GST) | Enterprise compliance & IAM; higher ops setup & egress/tax surprise risk |
| **Google Cloud (`asia-south1` Mumbai / `asia-south2` Delhi)** | Cloud Run pay-per-request serverless (generous free request allowance) or `n2-standard-4` `~₹13,200/mo` | Cloud SQL Postgres has **no permanent Always-Free tier** + 18% GST | **Yes (`asia-south1` / `asia-south2`)** | **`~$20–$40+/mo` est.** with Cloud SQL | Serverless compute scales to zero, but Cloud SQL incurs constant hourly spend |
| **Microsoft Azure (`Central India` Pune / `South India` Chennai)** | App Service / `B2s` VM (`~₹3,100–3,200/mo` 2 vCPU) | Azure Database for PostgreSQL Flexible Server + 18% GST | **Yes (Pune & Chennai)** | **`~₹4,000+/mo` (`~$48+`) est.** | Strong enterprise AD/VNet integration; overkill cost for initial launch |

---

## 2. Recommended Architecture (Staged Path)

1. **Recommended Free/Low-Cost Portfolio & Staging Path (`$0` -> `~$7/mo` est.):**
   - **Frontend SPA:** Render Static (`render.yaml`) / Cloudflare Pages / Vercel Free (`$0/mo` static edge CDN + SSL).
   - **Backend (`server/` Node + WS):** Render Web Service (`$0` Hobby Free for initial testing -> upgrade to **`$7/mo` Starter** to eliminate 15m sleep & WebSocket drops).
   - **Database:** **Neon PostgreSQL Free** (`$0/mo`, 1 GB storage, 100 CU-hrs/mo) with TLS (`DATABASE_SSL=true`) — avoids Render Free Postgres's 30-day deletion limit.
2. **Recommended India Low-Latency Production Path (`~$21/mo` est.):**
   - **DigitalOcean Bengaluru (`blr1`):** `1 GB` Droplet (`$6/mo`) or App Platform container (`server/` + Caddy auto-HTTPS) connected over private VPC to **DigitalOcean Managed PostgreSQL Single-Node (`$15/mo`)** (or HA `$30/mo` for tournaments), paired with Cloudflare DNS & CDN at `$0`.
