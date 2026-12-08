# IPL Auction — Independent Domain & DNS Setup Guide

**Project Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Subdomain Architecture

Once you register your chosen domain under your personal registrar account & email, configure three primary endpoints:

| Hostname | Target Role | Served By |
| :--- | :--- | :--- |
| `www.<your-domain>` (plus apex redirect `<your-domain>` -> `www.`) | Public Web Application | Static SPA (`dist/` on Vercel/Cloudflare Pages/Render) or Caddy/Nginx VPS |
| `api.<your-domain>` | REST API + Real-Time WebSockets (`/ws`) + `/health` | Independent Node.js Server (`server/`, port `4000` behind TLS proxy) |
| `admin.<your-domain>` | Admin Control Dashboard (`AdminPanel` auto-routed at `/`) | Same Web SPA build with hostname-aware routing + `VITE_ADMIN_EMAIL` / JWT RBAC |

Reverse-proxy TLS templates supporting this exact 3-subdomain topology are ready in [`deploy/Caddyfile`](../deploy/Caddyfile) and [`deploy/nginx.conf`](../deploy/nginx.conf).

---

## 2. Registry-Checked Domain Availability (Snapshot: 2026-12-08)

Direct ICANN/Registry RDAP checks (`rdap.verisign.com`, `pubapi.registry.google`, `rdap.nixiregistry.in`):

| Candidate Domain | Status on 2026-12-08 | Notes |
| :--- | :--- | :--- |
| `iplauctionlive.com` | Unregistered (`RDAP 404`) | Strong `.com` for live multiplayer play |
| `iplauctionarena.com` | Unregistered (`RDAP 404`) | Clean `.com` matching "Auction Arena" terminology |
| `iplauctionhub.com` | Unregistered (`RDAP 404`) | Memorable `.com` for Web + Mobile ecosystem |
| `iplauctionsim.com` | Unregistered (`RDAP 404`) | Explicitly frames it as a tactical cricket simulator |
| `iplauction.app` | Unregistered (`RDAP 404`) | Enforces HTTPS by HSTS preload; great for cross-platform apps |
| `iplauction.dev` | Unregistered (`RDAP 404`) | Developer-focused `.dev` domain with forced HTTPS |
| `iplauctionhub.in` | Unregistered (`RDAP 404`) | Indian TLD suited for student/India projects |
| `vrsriplauction.com` | Unregistered (`RDAP 404`) | Portfolio-branded (`VRSR`) `.com` |
| `crichammer.app` / `cricbidlive.com` | Unregistered (`RDAP 404`) | Trademark-neutral cricket auction brand alternatives |
| `iplauction.com` / `iplauction.in` | **Registered (`RDAP 200`)** | Already taken; avoid |

> **Important Note:** Domains containing `IPL` may carry third-party trademark considerations if monetized publicly; for non-commercial student portfolios or safer long-term branding, `crichammer.app`, `cricbidlive.com`, or `vrsriplauction.com` avoid trademark conflicts while keeping your project title as **IPL Auction**. Availability can change at any time — verify live at your registrar checkout (Cloudflare Registrar, Porkbun, or Namecheap) before registering.

---

## 3. Required DNS Records (After Selecting & Registering Your Domain)

Replace `<VPS_IP>` or `<HOSTING_CNAME>` with your chosen host target:

| Type | Name / Host | Value | Purpose |
| :--- | :--- | :--- | :--- |
| `A` / `ALIAS` | `@` | `<VPS_IP>` or Web Host IP | Apex domain redirect -> `https://www.<your-domain>` |
| `CNAME` or `A` | `www` | `<WEB_HOST_CNAME>` or `<VPS_IP>` | Web frontend application |
| `CNAME` or `A` | `admin` | `<WEB_HOST_CNAME>` or `<VPS_IP>` | Dedicated Administration Portal |
| `CNAME` or `A` | `api` | `<API_HOST_CNAME>` or `<VPS_IP>` | Node.js REST API + WebSockets (`/ws`) |
| `TXT` | `@` | Registrar/SPF/DMARC (optional) | Domain verification & email protection |

*(If proxying through Cloudflare DNS, ensure WebSockets support is enabled and SSL/TLS mode is set to **Full (Strict)**.)*

---

## 4. SSL/TLS & Environment Sync After Domain Registration

1. **Caddy VPS:** Export `ROOT_DOMAIN=<your-domain>` and run `docker compose --profile proxy up -d --build`. Caddy automatically provisions Let's Encrypt TLS certs for `@`, `www`, `api`, and `admin`.
2. **Backend (`server/.env`):** Set:
   ```env
   APP_BASE_URL=https://api.<your-domain>
   CORS_ORIGINS=https://www.<your-domain>,https://admin.<your-domain>,https://<your-domain>
   ```
3. **Web (`.env` / Host Env):** Set:
   ```env
   VITE_API_URL=https://api.<your-domain>
   VITE_APP_URL=https://www.<your-domain>
   ```
4. **Mobile (`mobile/.env` / EAS Secrets):** Set:
   ```env
   EXPO_PUBLIC_API_URL=https://api.<your-domain>
   ```
5. **Web SEO Files:** Update canonical URLs inside `index.html`, `public/robots.txt`, `public/sitemap.xml`, and `shared/branding.js` (`APP_DOMAIN`) to match `https://www.<your-domain>`.
