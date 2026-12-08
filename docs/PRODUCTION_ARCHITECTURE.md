# Production Architecture (`iplauctionlive.com` Candidate)

**Project:** IPL Auction — Multi-Platform Cricket Auction Platform  
**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Unified Multi-Platform Topology

```mermaid
flowchart TB
    Users["Users (Web Browsers / Android / iOS)"] --> DNS["Owned DNS (iplauctionlive.com / chosen domain)"]
    DNS -->|"www. / admin."| WebCDN["Static Web CDN (dist/ + HTTPS)"]
    DNS -->|"api."| Proxy["Reverse Proxy (Caddy / Nginx + TLS 1.3 + /ws Upgrade)"]
    Users -->|"Mobile REST + WSS"| Proxy
    Proxy --> API["Owned Node.js Backend Cluster (server/: Express REST + ws)"]
    API -->|"Private VPC / TLS + FOR UPDATE"| DB["Owned PostgreSQL 16 Database"]
    API -->|"Scheduled Backups"| Backups["Off-Site Encrypted Backups (.json.gz / pg_dump)"]
```

- **Shared Backend Principle:** Web (`www.`), Admin (`admin.`), Android (`app.iplauction.mobile`), and iOS (`app.iplauction.mobile`) all communicate solely with `https://api.<your-domain>` and `wss://api.<your-domain>/ws`.
- **Single Rule Engine (`shared/`):** Compiled directly into the Web SPA, Mobile bundles, and Node backend container (`server/Dockerfile`) so bidding increments, overseas caps, and 2027 retentions cannot drift across clients.
