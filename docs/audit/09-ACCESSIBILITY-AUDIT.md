# 09 — Accessibility Audit

**Audit Date:** 2026-12-19  
**Standard Referenced:** WCAG 2.2 AA (automated static scans + live contrast calculation + live keyboard/focus browser test; **full screen-reader testing with NVDA/VoiceOver NOT TESTED**)  
**Overall Phase Status:** **PARTIAL**

---

## 1. Verified Accessibility Checks

| Check | Evidence | Status |
| :--- | :--- | :---: |
| Image `alt` attributes (`src/**/*.jsx`) | Single-line & multi-line regex scan: `0` `<img>` missing `alt` | **PASS** |
| Icon-only `<button>` `aria-label` | Static scan: `0` missing after fixing `TextChat.jsx`, `Lobby.jsx`, `ProfilePage.jsx` | **PASS** |
| Modal ARIA & `Escape` key | `6/7` modals have `role="dialog"`, `aria-modal="true"`, and `Escape` (`ConnectionAlertModal.jsx` has dialog ARIA without Escape intentionally as blocking error screen) | **PASS** |
| Keyboard accordion (`FeedbacksTab.jsx`) | Added `role="button"`, `tabIndex={0}`, `aria-expanded`, `Enter`/`Space` | **PASS** (code scan) |
| Visible `:focus-visible` outlines | Global unlayered rule in `src/index.css`; verified live in browser (`Tab` shows yellow/blue high-contrast focus ring) | **PASS** |
| **Skip to main content** link | Moved to top of `App.jsx` and removed conflicting unlayered `.sr-only` override from `src/index.css`. Verified live on `http://localhost:5173/` (`Tab` once focuses white top-left pill, `{ x: 12, y: 12, width: 191.10, height: 31.99 }`) | **PASS** |
| Light Mode WCAG contrast | Fixed hardcoded `#08090b` `PageBackground` mid-stop; mapped `.text-slate-100`, `.text-gray-100`, `.text-gray-200`, `.text-*-200/300/400` in `src/index.css` (`5.48:1`–`7.09:1` AA-PASS computed in Node.js). Verified live on `/`, `/privacy`, `/cookie-policy` | **PASS** |
| Dark Mode contrast | Fixed legal/footer/auth/chat/feedback/support/credits muted tokens (`gray-400` `7.65:1` AA-PASS). **Open:** `AuctionRoom.jsx` retains 28 `text-gray-500` (`4.02:1` AA-FAIL) occurrences | **PARTIAL** |
| Reduced motion support | `@media (prefers-reduced-motion: reduce)` verified in `src/index.css:309-322` | **PASS** |
| Screen reader (NVDA/VoiceOver/TalkBack) & axe-core full scan | Not executed | **NOT TESTED** |
| Legal page header theme toggle | `/privacy`, `/terms`, `/cookie-policy`, `/credits` inherit theme from `/` without a toggle inside their breadcrumb headers | **PARTIAL** (minor UX note) |
