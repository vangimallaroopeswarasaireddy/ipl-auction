import express from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError, validateBody } from '../middleware/validate.js';
import { recordAuditLog } from '../middleware/auth.js';

const updateRoleSchema = z.object({
  role: z.enum(['user', 'moderator', 'admin']),
});

const updateFeedbackSchema = z.object({
  status: z.enum(['new', 'in_progress', 'resolved', 'starred']),
});

const updateSettingsSchema = z.object({
  key: z.string().min(2).max(64),
  value: z.any(),
  description: z.string().max(240).optional(),
});

export function createAdminRoutes({ db, auth }) {
  const router = express.Router();

  router.use('/admin', auth.authenticate, auth.requireRole('admin', 'moderator'));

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
      const del = await db.query('DELETE FROM auctions WHERE id = $1 RETURNING id', [req.params.id]);
      if (del.rows.length === 0) throw new HttpError(404, 'Auction not found', 'NOT_FOUND');
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.auction.delete',
        targetType: 'auction',
        targetId: req.params.id,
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
      const upd = await db.query(
        'UPDATE feedbacks SET status = $2 WHERE id = $1 RETURNING *',
        [req.params.id, req.body.status]
      );
      if (!upd.rows[0]) throw new HttpError(404, 'Feedback not found', 'NOT_FOUND');
      res.json({ data: upd.rows[0] });
    })
  );

  router.delete(
    '/admin/feedbacks/:id',
    auth.requirePermission('feedback:manage'),
    asyncHandler(async (req, res) => {
      const del = await db.query('DELETE FROM feedbacks WHERE id = $1 RETURNING id', [req.params.id]);
      if (del.rows.length === 0) throw new HttpError(404, 'Feedback not found', 'NOT_FOUND');
      res.json({ success: true });
    })
  );

  router.get(
    '/admin/users',
    auth.requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query(
        `SELECT u.id, u.email, u.display_name, u.is_guest, u.is_active, u.created_at, ur.role_id
         FROM users u
         LEFT JOIN user_roles ur ON ur.user_id = u.id
         ORDER BY u.created_at DESC LIMIT 100`
      );
      res.json({ data: rows.rows });
    })
  );

  router.patch(
    '/admin/users/:id/role',
    auth.requireRole('admin'),
    validateBody(updateRoleSchema),
    asyncHandler(async (req, res) => {
      const userId = req.params.id;
      const role = req.body.role;
      await db.query('DELETE FROM user_roles WHERE user_id = $1', [userId]);
      await db.query('INSERT INTO user_roles (user_id, role_id) VALUES ($1, $2)', [userId, role]);
      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'admin.user.role_change',
        targetType: 'user',
        targetId: userId,
        metadata: { role },
        ipAddress: req.ip,
      });
      res.json({ success: true, userId, role });
    })
  );

  router.get(
    '/admin/settings',
    auth.requireRole('admin'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query('SELECT * FROM application_settings ORDER BY key ASC');
      res.json({ data: rows.rows });
    })
  );

  router.patch(
    '/admin/settings',
    auth.requireRole('admin'),
    validateBody(updateSettingsSchema),
    asyncHandler(async (req, res) => {
      const { key, value, description } = req.body;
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
        metadata: { value },
        ipAddress: req.ip,
      });
      res.json({ data: upd.rows[0] });
    })
  );

  router.get(
    '/admin/audit-logs',
    auth.requirePermission('audit:read'),
    asyncHandler(async (_req, res) => {
      const rows = await db.query(
        'SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 150'
      );
      res.json({ data: rows.rows });
    })
  );

  return router;
}
