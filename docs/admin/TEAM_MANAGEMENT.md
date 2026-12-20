# Team Management Guide

- **Component:** `src/components/admin/TeamManagementView.jsx`
- **Endpoints:** `GET/POST /api/admin/teams`, `PATCH /api/admin/teams/:id`, `POST /api/admin/teams/:id/archive`, `POST /api/admin/teams/:id/restore`.
- **Features:** Search by ID/name, add/edit franchises (`shortName`, `fullName`, `botCoachName`, `primaryColor`, `accentColor`, `textColor`, `logoPath`, `slogan`), color pickers, archive/restore without altering completed auction records, and live PostgreSQL stats (`appearances`, `totalPlayersSigned`, virtual `totalSpentCr`).
- **Permissions:** `teams.read` (view), `teams.manage` (mutate). Every mutation writes an audit record with `beforeState`/`afterState`.
