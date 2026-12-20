# Player Management Guide

- **Component:** `src/components/admin/PlayerManagementView.jsx`
- **Endpoints:** `GET/POST /api/admin/players`, `PATCH /api/admin/players/:id`, `POST /api/admin/players/bulk-status`, `POST /api/admin/players/:id/archive`, `POST /api/admin/players/:id/restore`, `DELETE /api/admin/players/:id`, `POST /api/admin/players/import`, `GET /api/admin/players/export`, `GET /api/admin/players/import-jobs`.
- **Web Admin Features:** Multi-select bulk action bar (`Set Active`, `Set Unavailable`, `Archive`, `Restore`, `Clear`), in-modal delete confirmation dialog, editable player career statistics (`matches`, `runs`, `wickets`, `strikeRate`, `economy`) in Add/Edit modal, and `Import History` jobs toggle.
- **Validation & Safety:**
  - Strict Zod schema validating role enum, `basePriceCr` (`0.1`–`25`), `overallRating` (`40`–`100`), `http(s)://` or relative image URLs (`javascript:` rejected with `400`).
  - Case-insensitive duplicate detection on `(name, country)` (`409 DUPLICATE_PLAYER`).
  - Hard deletion checks `bids` and `auction_results`; referenced players return `409 PLAYER_HAS_HISTORY` guiding admins to Archive instead.
  - Bulk CSV Import supports `dryRun: true` preview with row-level errors and automatic duplicate skipping (never overwrites existing records), logging completed runs into `player_import_jobs`.
  - CSV Export neutralizes formula-injection prefixes (`=`, `+`, `-`, `@`).
