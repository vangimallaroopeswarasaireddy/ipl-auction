# Admin Roles & Permissions Matrix

| Role | Scope | Key Permissions |
| :--- | :--- | :--- |
| `super_admin` | Full unrestricted platform governance | All 23 permissions + immutable role/matrix guard |
| `admin` | Full operational management | All operational permissions (`admins.manage` reserved for `super_admin` by default) |
| `moderator` | Room/auction/feedback moderation | `dashboard.read`, `users.read`, `auctions.read`, `auctions.moderate`, `rooms.read`, `rooms.moderate`, `ai.read`, `audit.read`, `feedback:manage` |
| `analyst` | Read-only analytics & reporting | `dashboard.read`, `analytics.read`, `players.read`, `teams.read`, `auctions.read`, `ai.read`, `reports.read`, `reports.export`, `system.read` |
| `support` | Limited user & room support | `dashboard.read`, `users.read`, `rooms.read`, `auctions.read`, `feedback:manage` |
| `user` | Standard player (denied `/api/admin/*`) | `auctions:play` |

All permissions are defined in `permissions` / `role_permissions` tables (`002_seed_roles_settings.sql` + `008_admin_platform.sql`) and verified server-side on every request.
