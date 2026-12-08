# Design System Overview (`THEME.md` & Mobile Theme)

**Owner:** Vangimalla Roopeswara Sai Reddy

---

## 1. Visual Identity & Themes

- **Web Design Specification:** Full token table, layered glass surfaces (`#0c0d10` base cards, `#0e1015` elevated tiles, subtle `white/[0.02]` insets), typography hierarchy, and atmospheric depth rules live in [`THEME.md`](../THEME.md).
- **Dark & Light Mode Switching:**
  - **Web (`src/contexts/ThemeContext.jsx`):** Persists mode under `ipl_auction_theme`, toggles `data-theme` and `.dark`/`.light` root classes, updates `<meta name="theme-color">`, and syncs with `/api/users/profile`.
  - **Mobile (`mobile/src/theme/ThemeProvider.tsx`):** Mirrors midnight dark and daylight light palettes across Android/iOS views and syncs `theme_preference` with PostgreSQL.
- **Franchise Palettes (`shared/data/teams.js`):** All 10 IPL franchises share canonical colors, crests (`public/logos/*.svg` & `TeamCrestBadge`), slogans, and AI bot coach personas.
