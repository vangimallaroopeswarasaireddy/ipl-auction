# 15 — Documentation & Repository Quality Audit

**Audit Date:** 2026-12-19  
**Overall Phase Status:** **PARTIAL** (core README, OpenAPI spec, and legal drafts updated; 6 broken legacy links in historical docs and stray root artifacts remain)

---

## 1. Automated Relative-Link Scan (`README.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `docs/*.md` — 71 docs)

Found **6 broken relative links** pointing to removed legacy Firebase files:
- `docs/DEVELOPMENT_ROADMAP.md` -> `../src/lib/seed.js`
- `docs/PROJECT_AUDIT.md` -> `../src/lib/seed.js`
- `docs/SECURITY_AUDIT.md` -> `../database.node.rules.json`
- `docs/SECURITY_AUDIT.md` -> `../database.rules.json`
- `docs/SECURITY_AUDIT.md` -> `../firestore.rules` (2 occurrences)

---

## 2. Documents Updated in This Session
- `README.md` — replaced `official IPL 2027` wording with unofficial fan simulation note, added Google Sign-In mention, added direct Web route links (`/privacy`, `/terms`, `/cookie-policy`, `/credits`, `/support`, `/profile#danger-zone`).
- `server/src/docs/openApiSpec.js` — added `/api/auth/google`, `DELETE /api/users/me`, `POST/PATCH /api/players`, and room `kick`, `settings`, `bots`, `messages` routes.
- `docs/PRIVACY_POLICY_DRAFT.md` — synced third-party integrations, Google-only deletion flow, data retention reality, and `host_user_id` cascade note.
- `docs/audit/01`–`20` — created in this audit pass.

---

## 3. Repository Quality Findings
- **P1 — Uncommitted working tree (~75 modified/untracked files)** including migrations `004`–`007`.
- **P2 — Stray root files/folders:** `guest-response.json` (gitignored, still on disk), `glisse/` (unrelated repository), `-files env .pem .key` (3,146 bytes), `npm` (0 bytes).
- **P3 — Large docs corpus (71 markdown files):** Full line-by-line review of all historical reports not yet performed; consider archiving superseded Section 11–19 snapshots.
- **License & Attribution:** `LICENSE` (Apache-2.0) and `NOTICE` (Shaurya Upadhyay / CrickAuction attribution + Vangimalla Roopeswara Sai Reddy modifications) verified intact.
