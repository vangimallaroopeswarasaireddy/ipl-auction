# Domain & DNS Setup Guide (Section 17)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Prepared Candidate Domain:** `iplauctionlive.com` *(awaiting user confirmation before purchase — not registered automatically)*

---

## 1. Domain Selection & Ownership Rules

- **Primary Candidate:** `iplauctionlive.com` (previously verified available via Verisign RDAP `404`).
- Register strictly under your **personal registrar account and email** (e.g., Cloudflare Registrar, Porkbun, or Namecheap) with WHOIS privacy and registrar lock enabled.

---

## 2. DNS Record Layout

| Hostname | Purpose | Record Type | Target Value | SSL / HTTPS Handling |
| :--- | :--- | :--- | :--- | :--- |
| `iplauctionlive.com` (`@`) | Apex redirect to `www.` | `A` or `ALIAS` | Web host / reverse proxy IP | 301 Permanent Redirect -> `https://www.iplauctionlive.com` |
| `www.iplauctionlive.com` | React Web Application | `CNAME` or `A` | Static host CDN target or VPS IP | Auto-TLS (Caddy Let's Encrypt / Edge CDN cert) |
| `api.iplauctionlive.com` | Node REST API + `/ws` WebSockets | `CNAME` or `A` | Backend host (`onrender.com` / `blr1` IP) | TLS 1.2/1.3 + HTTP/1.1 Upgrade enabled for `/ws` |
| `admin.iplauctionlive.com` | Admin Panel (`isAdminHost` in `src/App.jsx`) | `CNAME` or `A` | Same web host as `www.` | Redirects `/` directly to `<AdminPanel />` with strict RBAC JWT auth |

---

## 3. Reverse Proxy & Renewal Governance

- Pre-configured templates ready in [`deploy/Caddyfile`](../deploy/Caddyfile) (automatic Let's Encrypt issuance + renewal) and [`deploy/nginx.conf`](../deploy/nginx.conf) (`certbot --nginx` + fixed `X-Content-Type-Options nosniff`).
- Enable **auto-renew** on the registrar account and document renewal dates in your personal password manager.
