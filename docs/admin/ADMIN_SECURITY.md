# Admin Security Architecture

- **No Default Passwords:** Public `/register` auto-promotion removed (`QA-SEC-01`). Admin accounts are provisioned explicitly via `server/src/db/seed.js` with `ADMIN_EMAIL` + `ADMIN_PASSWORD`.
- **Backend RBAC Enforcement:** Every `/api/admin/*` route requires `authenticate` + role gate (`super_admin`, `admin`, `moderator`, `analyst`, `support`) + route-specific least-privilege `requirePermission(...)`.
- **Privilege Escalation Protections:**
  - `super_admin` permission matrix is immutable (`400 SUPER_ADMIN_PROTECTED`).
  - Non-`super_admin` actors cannot assign/remove `super_admin`, modify a `super_admin`, or grant permissions beyond their own set (`403 ESCALATION_BLOCKED`).
  - Self-demotion (`400 SELF_DEMOTION_BLOCKED`) and self-suspension (`400 SELF_SUSPEND_BLOCKED`) are blocked.
  - Role changes & suspensions revoke active refresh tokens immediately and invalidate the auth cache.
- **Input & Data Safety:** Zod schemas, `http(s)` / relative image URL check (blocking `javascript:`), CSV formula-injection neutralization (`=`, `+`, `-`, `@`), allowlisted settings keys, history-protected player hard deletion (`409`), and zero secrets/password hashes returned by APIs or System Health.
- **Immutable Audit Logs:** Every privileged mutation logs `actor_user_id`, `action`, `target_type`, `target_id`, `result`, `before_state`, `after_state`, and `ip_address`.
