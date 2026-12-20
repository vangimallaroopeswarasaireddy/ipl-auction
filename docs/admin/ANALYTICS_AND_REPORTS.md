# Analytics & Reports Guide

- **Components:** `src/components/admin/AnalyticsView.jsx`, `ReportsExportView` in `OperationsViews.jsx`.
- **Endpoints:** `GET /api/admin/analytics?days=1|7|30|90|365`, `GET /api/admin/reports/:type?format=json|csv`.
- **Real Metrics:** DAU/WAU/MAU, registered vs guest breakdown, registration/auction daily trend bars, completion rate, avg duration, highest/lowest/avg virtual sold price, role/country breakdown, team virtual spending, AI vs human bidding/acquisitions.
- **Reports (8):** `users`, `players`, `teams`, `auctions`, `sold-players`, `unsold-players`, `ai-performance`, `admin-activity`. Supports preview table, formula-safe CSV download (`reports.export` required), and browser print-to-PDF.
- **Transparency:** All purse figures are explicitly labelled as **virtual INR Crore (Cr) values**, not real revenue.
