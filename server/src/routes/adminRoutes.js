import express from 'express';
import { z } from 'zod';
import { withTransaction } from '../db/pool.js';
import { asyncHandler, HttpError, validateBody } from '../middleware/validate.js';
import { invalidateUserAuthCache, recordAuditLog } from '../middleware/auth.js';

const ALLOWED_ROLES = ['user', 'support', 'analyst', 'moderator', 'admin', 'super_admin'];

const updateRoleSchema = z.object({
  role: z.enum(ALLOWED_ROLES),
});

const updateFeedbackSchema = z.object({
  status: z.enum(['new', 'in_progress', 'resolved', 'starred']).optional(),
  adminNote: z.string().max(1000).nullable().optional(),
  isStarred: z.boolean().optional(),
});

const SETTINGS_ALLOWLIST = new Set([
  'maintenance_mode',
  'default_bid_timer_sec',
  'allow_guest_login',
  'room_cooldown_sec',
  'platform_name',
  'default_theme',
  'ai_bots_enabled',
]);

const updateSettingsSchema = z.object({
  key: z.string().min(2).max(64),
  value: z.record(z.string(), z.any()),
  description: z.string().max(240).optional(),
});

export function createAdminRoutes({ db, auth, wsHub = null }) {
  const router = express.Router();

  router.use('/admin', auth.authenticate, auth.requireRole('super_admin', 'admin', 'moderator', 'analyst', 'support'));

  router.get(
    '/admin/overview',
    asyncHandler(async (_req, res) => {
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [usersCnt, activeUsersCnt, aucCnt, activeCnt, completedCnt, partCnt, bidsCnt, fbCnt] =
        await Promise.all([
          db.query('SELECT COUNT(*)::int AS cnt FROM users'),
          db.query('SELECT COUNT(*)::int AS cnt FROM users WHERE last_login_at >= $1', [since24h]),
          db.query('SELECT COUNT(*)::int AS cnt FROM auctions'),
          db.query(
            "SELECT COUNT(*)::int AS cnt FROM auctions WHERE status IN ('waiting', 'active', 'paused')"
          ),
          db.query("SELECT COUNT(*)::int AS cnt FROM auctions WHERE status = 'completed'"),
          db.query('SELECT COUNT(*)::int AS cnt FROM auction_participants'),
          db.query('SELECT COUNT(*)::int AS cnt FROM bids'),
          db.query('SELECT COUNT(*)::int AS cnt FROM feedbacks'),
        ]);

      res.json({
        totalUsers: usersCnt.rows[0]?.cnt || 0,
        activeUsers24h: activeUsersCnt.rows[0]?.cnt || 0,
        totalAuctions: aucCnt.rows[0]?.cnt || 0,
        activeAuctions: activeCnt.rows[0]?.cnt || 0,
        completedAuctions: completedCnt.rows[0]?.cnt || 0,
        totalParticipants: partCnt.rows[0]?.cnt || 0,
        totalBids: bidsCnt.rows[0]?.cnt || 0,
        totalFeedbacks: fbCnt.rows[0]?.cnt || 0,
      });
    })
  );

  router.get(
    '/admin/auctions',
    asyncHandler(async (_req, res) => {
      const rows = await db.query(
        `SELECT id, host_user_id, host_name, auction_type, status, is_public, budget_cr, created_at, started_at, completed_at
         FROM auctions ORDER BY created_at DESC LIMIT 100`
      );
      res.json({ auctions: rows.rows });
    })
  );

  router.delete(
    '/admin/auctions/:id',
    auth.requirePermission('auctions:moderate'),
    asyncHandler(async (req, res) => {
      const del = await db.query('DELETE FROM auctions WHERE id = $1 RETURNING id, status', [req.params.id]);
      if (del.rows.length === 0) throw new HttpError(404, 'Auction not found', 'NOT_FOUND');
      wsHub?.closeRoomSockets?.(req.params.id, {
        status: 'cancelled',
        reason: 'admin_removed',
        message: 'This auction room was removed by an administrator.',
      });
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.auction.delete',
        targetType: 'auction',
        targetId: req.params.id,
        beforeState: { status: del.rows[0].status },
        ipAddress: req.ip,
      });
      res.json({ success: true });
    })
  );

  router.get(
    '/admin/feedbacks',
    asyncHandler(async (_req, res) => {
      const rows = await db.query('SELECT * FROM feedbacks ORDER BY created_at DESC LIMIT 200');
      res.json({ data: rows.rows });
    })
  );

  router.patch(
    '/admin/feedbacks/:id',
    auth.requirePermission('feedback:manage'),
    validateBody(updateFeedbackSchema),
    asyncHandler(async (req, res) => {
      const curRes = await db.query('SELECT * FROM feedbacks WHERE id = $1 LIMIT 1', [req.params.id]);
      const cur = curRes.rows[0];
      if (!cur) throw new HttpError(404, 'Feedback not found', 'NOT_FOUND');
      const nextStatus = req.body.status ?? cur.status;
      const nextNote = req.body.adminNote !== undefined ? req.body.adminNote : cur.admin_note ?? null;
      const nextStarred = req.body.isStarred !== undefined ? req.body.isStarred : Boolean(cur.is_starred);
      const upd = await db.query(
        'UPDATE feedbacks SET status = $2, admin_note = $3, is_starred = $4 WHERE id = $1 RETURNING *',
        [req.params.id, nextStatus, nextNote, nextStarred]
      );
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.feedback.update',
        targetType: 'feedback',
        targetId: req.params.id,
        beforeState: { status: cur.status, isStarred: Boolean(cur.is_starred) },
        afterState: { status: nextStatus, isStarred: nextStarred },
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.delete(
    '/admin/feedbacks/:id',
    auth.requirePermission('feedback:manage'),
    asyncHandler(async (req, res) => {
      const del = await db.query('DELETE FROM feedbacks WHERE id = $1 RETURNING id', [req.params.id]);
      if (del.rows.length === 0) throw new HttpError(404, 'Feedback not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.feedback.delete',
        targetType: 'feedback',
        targetId: req.params.id,
        ipAddress: req.ip,
      });
      res.json({ success: true });
    })
  );

  router.get(
    '/admin/users',
    auth.requirePermission('users.read'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query(
        `SELECT u.id, u.email, u.display_name, u.auth_provider, u.is_guest, u.is_active,
                u.suspended_reason, u.suspended_at, u.last_login_at, u.created_at, ur.role_id
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         ORDER BY u.created_at DESC LIMIT 200`
      );
      res.json({ data: rows.rows });
    })
  );

  router.patch(
    '/admin/users/:id/role',
    auth.requirePermission('admins.manage'),
    validateBody(updateRoleSchema),
    asyncHandler(async (req, res) => {
      const userId = req.params.id;
      const role = req.body.role;
      const actorIsSuper = req.user.roles.includes('super_admin');

      if (userId === req.user.id && role !== 'super_admin' && actorIsSuper) {
        throw new HttpError(400, 'Super Admin cannot demote themselves.', 'SELF_DEMOTION_BLOCKED');
      }
      if (userId === req.user.id && !['admin', 'super_admin'].includes(role)) {
        throw new HttpError(400, 'Cannot remove your own administrative access.', 'SELF_DEMOTION_BLOCKED');
      }
      if (role === 'super_admin' && !actorIsSuper) {
        throw new HttpError(403, 'Only a Super Admin can assign the super_admin role.', 'FORBIDDEN');
      }

      await withTransaction(db, async (client) => {
        const exists = await client.query('SELECT id FROM users WHERE id = $1 LIMIT 1', [userId]);
        if (exists.rows.length === 0) {
          throw new HttpError(404, 'User not found', 'NOT_FOUND');
        }
        const curRolesRes = await client.query('SELECT role_id FROM user_roles WHERE user_id = $1', [userId]);
        const curRoles = curRolesRes.rows.map((r) => r.role_id);
        if (curRoles.includes('super_admin') && !actorIsSuper) {
          throw new HttpError(403, 'Only a Super Admin can modify a Super Admin account.', 'FORBIDDEN');
        }
        await client.query('DELETE FROM user_roles WHERE user_id = $1', [userId]);
        await client.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [userId, role]);
        await client.query(
          `UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL`,
          [userId]
        );
      });
      invalidateUserAuthCache(db, userId);
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.user.role_change',
        targetType: 'user',
        targetId: userId,
        afterState: { role },
        ipAddress: req.ip,
      });
      res.json({ success: true, userId, role });
    })
  );

  router.get(
    '/admin/settings',
    auth.requirePermission('settings.manage'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query('SELECT * FROM application_settings ORDER BY key ASC');
      res.json({ data: rows.rows });
    })
  );

  router.patch(
    '/admin/settings',
    auth.requirePermission('settings.manage'),
    validateBody(updateSettingsSchema),
    asyncHandler(async (req, res) => {
      const { key, value, description } = req.body;
      if (!SETTINGS_ALLOWLIST.has(key)) {
        throw new HttpError(400, `Unsupported setting key: ${key}`, 'INVALID_SETTING_KEY');
      }
      const prevRes = await db.query('SELECT value FROM application_settings WHERE key = $1 LIMIT 1', [key]);
      const upd = await db.query(
        `INSERT INTO application_settings (key, value, description, updated_by, updated_at)
         VALUES ($1, $2::jsonb, $3, $4, NOW())
         ON CONFLICT (key) DO UPDATE SET
           value = EXCLUDED.value,
           description = COALESCE(EXCLUDED.description, application_settings.description),
           updated_by = EXCLUDED.updated_by,
           updated_at = NOW()
         RETURNING *`,
        [key, JSON.stringify(value), description || null, req.user.id]
      );
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.settings.update',
        targetType: 'setting',
        targetId: key,
        beforeState: prevRes.rows[0]?.value || null,
        afterState: value,
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.get(
    '/admin/audit-logs',
    auth.requirePermission('audit.read'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query(
        'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150'
      );
      res.json({ data: rows.rows });
    })
  );

  return router;
}
