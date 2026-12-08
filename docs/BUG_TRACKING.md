# Bug Tracking & Triage Workflow (Section 19)

**Primary Issue Tracker:** `https://github.com/vangimallaroopeswarasaireddy/ipl-auction/issues`  
**In-App User Intake:** [`/support`](../src/pages/SupportPage.jsx) & Landing Feedback FAB -> `POST /api/feedback` -> PostgreSQL `feedbacks` -> [`/admin`](../src/pages/AdminPanel.jsx) Feedbacks Tab

---

## 1. End-to-End Bug Lifecycle

```mermaid
flowchart LR
    Intake["Report Arrives (/support, Mobile Help, Email, GitHub Issues)"] --> Triage["Admin/Maintainer Triages & Assigns Severity (P0-P3)"]
    Triage --> Repro["Minimal Reproduction + Failing Regression Test Added"]
    Repro --> Fix["Fix Implemented in shared/ / server/ / src/ / mobile/"]
    Fix --> Verify["Full Suite Passes (lint, server:test, web test, mobile checks)"]
    Verify --> Release["Merged & Deployed + Admin Feedback Marked resolved"]
```

---

## 2. Severity Classification & Target Action

| Level | Criteria | Examples | Target Fix Window |
| :--- | :--- | :--- | :--- |
| **P0 — Critical** | Security vulnerability, data loss, crash loop, or live bidding completely down | `/health` `503`, purse deduction failure, unauthorized admin route bypass | Immediate hotfix + emergency patch release |
| **P1 — High** | Broken core workflow without clean workaround | Mobile WS reconnect freeze, sold player missing in summary, login broken | `24–48 hours` |
| **P2 — Medium** | Non-fatal UI defect, Edge case rule glitch, single-browser layout bug | Filter glitch in `/players`, dark/light contrast mismatch, minor toast typo | Next scheduled minor/patch release (`1–2 weeks`) |
| **P3 — Low** | Cosmetic tweak, copy edit, feature wishlist | Animation polish, extra stat column request | Tracked in roadmap / backlog |

---

## 3. Standard Bug Report Template (GitHub Issues & Feedback Notes)
When logging a confirmed bug from `/admin` `feedbacks` into GitHub Issues, include:
- **Platform & Version:** Web (`browser + OS`), Android (`OS + Expo/app version`), or iOS (`iOS/iPadOS version`), plus app release (`2.0.0`).
- **Category / Room Context:** Mode (`mega`, `mini`, `sprint11`, `sprint5`, `legends`), Solo vs Live Multiplayer, sanitized room code.
- **Exact Reproduction Steps:** Numbered steps from clean login/launch.
- **Observed vs Expected Behavior:** Error code/status returned (`code`, `message`), console/server log excerpt (secrets redacted).
- **Mandatory Verification Rule:** Every P0/P1 fix **must** add or extend a regression test in `tests/`, `server/tests/`, or `mobile/tests/` before closing.
