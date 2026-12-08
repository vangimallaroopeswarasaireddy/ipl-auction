# User Feedback & Continuous Product Loop (Section 19)

**Owner:** Vangimalla Roopeswara Sai Reddy  
**Database Storage:** PostgreSQL `feedbacks` table (`server/migrations/001_initial_schema.sql` lines 284–296)

---

## 1. Multi-Platform Intake Channels
1. **Web Floating Feedback Widget (`src/components/FeedbackModal.jsx`):** Available on Landing Hub (`/`), capturing category (`general`, `bug`, `feature`, `ui`), star rating (`1–5`), optional reply email, and details.
2. **Web Contact & Support Page (`src/pages/SupportPage.jsx` at `/support`):** Structured support ticket submission wired directly to `POST /api/feedback`.
3. **Mobile Help & Feedback Card (`mobile/src/screens/ProfileSettingsScreen.tsx`):** Cross-platform mobile form calling `submitUserFeedback()` against `POST /api/feedback`.
4. **GitHub Issues & Email:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction/issues` and `contact@iplauctionlive.com`.

---

## 2. Admin Triage Workflow (`/admin` Feedbacks Tab)
All submissions arrive immediately in PostgreSQL `feedbacks` (`status = 'new'`) and appear inside the Web Admin Panel (`/admin` -> **Feedbacks** tab):
- **Statuses:** `new` -> `in_progress` -> `resolved`, plus `starred` flag for prioritized roadmap items.
- **Categorization Metrics:** `OverviewTab.jsx` computes live average satisfaction score, 1–5★ distribution bars, and category breakdowns across `bug`, `feature`, `ui`, and `general`.
- **Internal Notes:** Operators save follow-up investigation notes via `PATCH /api/admin/feedbacks/:id`.
- **Privacy Compliance:** Account deletion (`DELETE /api/users/me`) automatically anonymizes historical feedback rows (`user_id = NULL`, `user_name = 'Deleted User'`, `email = NULL`) so product metrics stay intact with zero orphaned PII.

---

## 3. Closing the Loop with Users
1. Weekly review classifies top requested features into [`docs/FUTURE_FEATURE_ROADMAP.md`](FUTURE_FEATURE_ROADMAP.md).
2. Confirmed defects create regression tests + GitHub issues (`docs/BUG_TRACKING.md`).
3. Shipped improvements are summarized in [`CHANGELOG.md`](../CHANGELOG.md) and release notes.
