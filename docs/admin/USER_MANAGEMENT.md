# User Management Guide

- **Component:** `src/components/admin/UserManagementView.jsx`
- **Endpoints:** `GET /api/admin/users`, `GET /api/admin/users/:id`, `PATCH /api/admin/users/:id/role`, `POST /api/admin/users/:id/suspend`, `POST /api/admin/users/:id/reactivate`.
- **Privacy:** Password hashes, refresh tokens, and reset tokens are never selected or returned.
- **Moderation Safety:** Suspending requires a reason (`>= 3` chars), sets `is_active = FALSE`, revokes active refresh tokens, invalidates the auth cache, and logs an audit entry. Admins cannot suspend or demote themselves; only `super_admin` can modify or assign `super_admin`.
