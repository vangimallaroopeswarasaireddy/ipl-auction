# IPL Auction — UI/UX, Responsive & Accessibility Test Report

**Test Date:** 2026-12-20  
**Scope:** Web (`localhost:5173`, `375px`/`768px`/`1280px`/`1440px`, Dark & Light modes) + static WCAG/a11y audit of Web & Mobile.

| Test ID | Module | Scenario | Expected Result | Actual Result | Status | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| UX-01 | Responsive | Horizontal overflow check (`375px`, `768px`, `1280px`, `1440px`) on 5 routes | Zero horizontal overflow | `0/20` overflows | PASS | Live browser QA |
| UX-02 | Theme (Web) | Light ("Daylight") mode on `/`, Cookie dialog, `/profile`, `/support`, `/admin` | Readable dark-on-light contrast, clear CTA fill | Post-fix **PASS** on all 5 views | PASS | Live post-fix browser QA |
| UX-03 | Theme (Shared) | `SRH` franchise badge contrast (`shared/data/teams.js:231`) | `>= 4.5:1` WCAG AA | Changed `#FFFFFF` -> `#111827` on `#FF822A` (**`7.32:1` AAA**, up from `2.48:1` fail) | PASS | `shared/data/teams.js:231` |
| UX-04 | Theme (Mobile) | Mobile Light mode `accent` token (`ThemeProvider.tsx:52`) | `>= 4.5:1` on white & `#E9EEF7` | Changed `#D97706` -> `#92400E` (`> 6:1`) | PASS | `ThemeProvider.tsx:52` |
| UX-05 | Keyboard / Dialog | `/players` modal `role="dialog"`, `aria-modal`, `Escape`, backdrop click | Full dialog close & role semantics | Post-fix **PASS** (`Escape` closes, focus returns) | PASS | Live post-fix browser QA |
| UX-06 | Navigation A11y | `Navbar.jsx` `aria-current="page"` & Sign Out `aria-label`; `FeedbackModal` FAB `aria-label` | Programmatic labels present | Added & linted (`0` errors) | PASS | `Navbar.jsx`, `FeedbackModal.jsx` |
| UX-07 | Minor Leftover | Desktop Feedback pill `"Feedback"` text in Light Mode (`text-white/70` on white pill) | High-contrast dark label on light pill | Minor visual defect remains on `>= sm` light mode | FAIL | Post-fix browser note |
| UX-08 | Minor Leftover | `/players` search icon slightly low vertically around `~862px` width | Vertically centered | Minor visual defect (no `'S'` overlap) | PARTIAL | Post-fix browser note |
| UX-09 | Web A11y Backlog | Remaining 10+ overlays missing focus traps; missing `<h1>` on `Lobby`/`AdminPanel`/`AuctionRoom`; hover-only kick buttons; 7 invalid `xs:` classes; `209` `text-[6-8.5px]` micro-labels | Full WCAG 2.1 AA compliance | Documented in [FRONTEND_AUDIT.md](../frontend/FRONTEND_AUDIT.md) | PARTIAL | Static audit |
| UX-10 | Mobile A11y | `accessibilityLabel` (`8/63` touchables), `accessibilityLiveRegion` (`0`), touch targets `< 44pt`, `KeyboardAvoidingView` on 5 screens, `useSafeAreaInsets` tab bar | Full iOS HIG / Material a11y | Open P1/P2 backlog | FAIL | Mobile audit |
