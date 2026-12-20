import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError, validateBody } from '../middleware/validate.js';
import { invalidateUserAuthCache, recordAuditLog } from '../middleware/auth.js';

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2).max(60).optional(),
  favoriteTeam: z.string().trim().min(2).max(10).optional(),
  themePreference: z.enum(['dark', 'light']).optional(),
  notificationsEnabled: z.boolean().optional(),
  preferredPlatform: z.enum(['web', 'android', 'ios']).optional(),
  bio: z.string().trim().max(240).nullable().optional(),
});

const pushTokenSchema = z.object({
  token: z.string().min(10).max(255),
  platform: z.enum(['android', 'ios', 'web']),
  deviceName: z.string().max(120).nullable().optional(),
  enabled: z.boolean().optional().default(true),
});

const feedbackSchema = z.object({
  category: z.enum(['general', 'bug', 'feature', 'ui']).optional().default('general'),
  rating: z.number().int().min(1).max(5).optional().default(5),
  message: z.string().trim().min(3).max(2000),
  email: z.string().email().max(180).optional(),
  userName: z.string().max(80).optional(),
});

export function createUserRoutes({ db, auth }) {
  const router = express.Router();

  router.get(
    '/users/profile',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const row = await db.query(
        `SELECT u.id, u.email, u.display_name, u.auth_provider, u.is_guest, u.password_hash, p.favorite_team_id, p.theme_preference, p.notifications_enabled, p.preferred_platform, p.bio
         FROM users u
         LEFT JOIN user_profiles p ON p.user_id = u.id
         WHERE u.id = $1 LIMIT 1`,
        [req.user.id]
      );
      const profile = row.rows[0];
      if (!profile) {
        return res.json({ data: null });
      }
      const { password_hash: passwordHash, ...safeProfile } = profile;
      res.json({ data: { ...safeProfile, has_password: Boolean(passwordHash) } });
    })
  );

  router.put(
    '/users/profile',
    auth.authenticate,
    validateBody(updateProfileSchema),
    asyncHandler(async (req, res) => {
      const { displayName, favoriteTeam, themePreference, notificationsEnabled, preferredPlatform, bio } = req.body;
        if (displayName) {
          await db.query(
            `UPDATE users SET display_name = $2, updated_at = NOW() WHERE id = $1`,
            [req.user.id, displayName]
          );
          invalidateUserAuthCache(db, req.user.id);
        }

      const existing = await db.query(
        `SELECT * FROM user_profiles WHERE user_id = $1 LIMIT 1`,
        [req.user.id]
      );
      const cur = existing.rows[0] || {};
      await db.query(
        `INSERT INTO user_profiles (
           user_id, favorite_team_id, theme_preference, notifications_enabled, preferred_platform, bio, updated_at
         ) VALUES ($1, $2, $3, $4, $5, $6, NOW())
         ON CONFLICT (user_id) DO UPDATE SET
           favorite_team_id = EXCLUDED.favorite_team_id,
           theme_preference = EXCLUDED.theme_preference,
           notifications_enabled = EXCLUDED.notifications_enabled,
           preferred_platform = EXCLUDED.preferred_platform,
           bio = EXCLUDED.bio,
           updated_at = NOW()`,
        [
          req.user.id,
          favoriteTeam || cur.favorite_team_id || 'MI',
          themePreference || cur.theme_preference || 'dark',
          notificationsEnabled !== undefined
            ? notificationsEnabled
            : cur.notifications_enabled !== undefined
            ? cur.notifications_enabled
            : true,
          preferredPlatform || cur.preferred_platform || 'web',
          bio !== undefined ? bio : cur.bio || null,
        ]
      );

      res.json({ success: true });
    })
  );

  router.get(
    '/users/history',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const rows = await db.query(
        `SELECT ap.id, ap.auction_id, ap.team_id, ap.participant_name, ap.budget_remaining_cr, ap.spent_cr, ap.squad, ap.joined_at,
                a.auction_type, a.status, a.max_squad, a.max_overseas, a.created_at
         FROM auction_participants ap
         JOIN auctions a ON a.id = ap.auction_id
         WHERE ap.user_id = $1
         ORDER BY a.created_at DESC
         LIMIT 50`,
        [req.user.id]
      );

      res.json({
        data: rows.rows.map((r) => ({
          id: r.id,
          roomId: r.auction_id,
          teamId: r.team_id,
          teamName: r.participant_name,
          mode: r.auction_type,
          status: r.status,
          budgetRemaining: Number(r.budget_remaining_cr),
          spent: Number(r.spent_cr),
          squadLimit: r.max_squad,
          overseasLimit: r.max_overseas,
          squad: r.squad || [],
          createdAt: r.created_at,
        })),
      });
    })
  );

  router.delete(
    '/users/history/:participantId',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const checkRes = await db.query(
        `SELECT p.id, a.status
         FROM auction_participants p
         JOIN auctions a ON a.id = p.auction_id
         WHERE p.id = $1 AND p.user_id = $2
         LIMIT 1`,
        [req.params.participantId, req.user.id]
      );
      const entry = checkRes.rows[0];
      if (!entry) {
        throw new HttpError(404, 'History entry not found', 'NOT_FOUND');
      }
      if (['waiting', 'active', 'paused'].includes(entry.status)) {
        throw new HttpError(
          409,
          'Cannot delete history for a waiting, active, or paused room. Leave or end the room first.',
          'AUCTION_ACTIVE'
        );
      }
      await db.query(
        `DELETE FROM auction_participants WHERE id = $1 AND user_id = $2`,
        [req.params.participantId, req.user.id]
      );
      res.json({ success: true });
    })
  );

  router.get(
    '/notifications',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const rows = await db.query(
        `SELECT id, title, body, data, is_read, created_at
         FROM notifications WHERE user_id = $1
         ORDER BY created_at DESC LIMIT 40`,
        [req.user.id]
      );
      res.json({ data: rows.rows });
    })
  );

  router.patch(
    '/notifications/:id/read',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      await db.query(
        `UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2`,
        [req.params.id, req.user.id]
      );
      res.json({ success: true });
    })
  );

  router.post(
    '/notifications/tokens',
    auth.authenticate,
    validateBody(pushTokenSchema),
    asyncHandler(async (req, res) => {
      const { token, platform, deviceName, enabled } = req.body;
      await db.query(
        `INSERT INTO push_tokens (token, user_id, platform, device_name, enabled, updated_at)
         VALUES ($1, $2, $3, $4, $5, NOW())
         ON CONFLICT (token) DO UPDATE SET
           user_id = EXCLUDED.user_id,
           platform = EXCLUDED.platform,
           device_name = EXCLUDED.device_name,
           enabled = EXCLUDED.enabled,
           updated_at = NOW()`,
        [token, req.user.id, platform, deviceName || null, enabled]
      );
      res.json({ success: true });
    })
  );

  router.delete(
    '/notifications/tokens',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const token = req.body?.token || req.query.token;
      if (token) {
        await db.query(`DELETE FROM push_tokens WHERE token = $1 AND user_id = $2`, [
          token,
          req.user.id,
        ]);
      }
      res.json({ success: true });
    })
  );

  router.post(
    '/feedback',
    auth.optionalAuth,
    validateBody(feedbackSchema),
    asyncHandler(async (req, res) => {
      const id = `fb_${crypto.randomUUID()}`;
      const { category, rating, message, email, userName } = req.body;
      await db.query(
        `INSERT INTO feedbacks (id, user_id, user_name, email, auth_type, category, rating, message)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [
          id,
          req.user?.id || null,
          req.user?.displayName || userName || 'Anonymous',
          req.user?.email || email || null,
          req.user ? (req.user.isGuest ? 'guest' : 'account') : 'anonymous',
          category,
          rating,
          message,
        ]
      );
      await recordAuditLog(db, {
        actorUserId: req.user?.id || null,
        action: 'feedback.submit',
        targetType: 'feedback',
        targetId: id,
        ipAddress: req.ip,
      });
      res.status(201).json({ success: true, id });
    })
  );

  // Self-service permanent account deletion (GDPR / App Store / Play Store compliance)
  router.delete(
    '/users/me',
    auth.authenticate,
    async (req, res, next) => {
      try {
        const [{ withTransaction }, { verifyPassword }, { default: nodeCrypto }] =
          await Promise.all([
            import('../db/pool.js'),
            import('../utils/crypto.js'),
            import('node:crypto'),
          ]);

        const userRes = await db.query(
          `SELECT id, password_hash, is_guest FROM users WHERE id = $1 LIMIT 1`,
          [req.user.id]
        );
        const account = userRes.rows[0];
        if (!account) {
          return res.status(404).json({ error: 'User account not found.', code: 'NOT_FOUND' });
        }

        if (!account.is_guest && account.password_hash) {
          const password = typeof req.body?.password === 'string' ? req.body.password : '';
          if (!password) {
            return res.status(400).json({
              error: 'Current password is required to permanently delete your account.',
              code: 'PASSWORD_REQUIRED',
            });
          }
          const valid = await verifyPassword(password, account.password_hash);
          if (!valid) {
            return res.status(401).json({
              error: 'Incorrect password. Account deletion cancelled.',
              code: 'INVALID_PASSWORD',
            });
          }
        } else if (req.body?.confirm !== 'DELETE') {
          return res.status(400).json({
            error: 'Send { "confirm": "DELETE" } to permanently delete this guest session.',
            code: 'CONFIRMATION_REQUIRED',
          });
        }

        await withTransaction(db, async (client) => {
          await client.query(
            `UPDATE feedbacks
             SET user_id = NULL, user_name = 'Deleted User', email = NULL
             WHERE user_id = $1`,
            [account.id]
          );
          await client.query(
            `UPDATE auction_participants
             SET user_id = NULL, participant_name = 'Deleted User'
             WHERE user_id = $1 AND is_bot = FALSE`,
            [account.id]
          );
          await client.query(
            `UPDATE bids SET user_id = NULL WHERE user_id = $1`,
            [account.id]
          );
          await client.query(
            `UPDATE auction_messages
             SET user_id = NULL, sender_name = 'Deleted User'
             WHERE user_id = $1`,
            [account.id]
          );
          await client.query(
            `UPDATE audit_logs SET actor_user_id = NULL WHERE actor_user_id = $1`,
            [account.id]
          );
          await client.query(
            `UPDATE auctions
             SET host_user_id = NULL,
                 host_name = 'Deleted User',
                 created_by_user_id = CASE WHEN created_by_user_id = $1 THEN NULL ELSE created_by_user_id END,
                 host_offline_since = CASE WHEN status IN ('active', 'paused') THEN COALESCE(host_offline_since, NOW()) ELSE host_offline_since END,
                 host_expires_at = CASE WHEN status IN ('active', 'paused') THEN NOW() ELSE host_expires_at END
             WHERE host_user_id = $1`,
            [account.id]
          );
          await client.query(
            `UPDATE auctions
             SET created_by_user_id = NULL
             WHERE created_by_user_id = $1`,
            [account.id]
          );
          await client.query(`DELETE FROM password_reset_tokens WHERE user_id = $1`, [account.id]);
          await client.query(`DELETE FROM refresh_tokens WHERE user_id = $1`, [account.id]);
          await client.query(`DELETE FROM push_tokens WHERE user_id = $1`, [account.id]);
          await client.query(`DELETE FROM notifications WHERE user_id = $1`, [account.id]);
          await client.query(`DELETE FROM user_roles WHERE user_id = $1`, [account.id]);
          await client.query(`DELETE FROM user_profiles WHERE user_id = $1`, [account.id]);
          await client.query(`DELETE FROM users WHERE id = $1`, [account.id]);

          await client.query(
            `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata, ip_address)
             VALUES ($1, NULL, 'account.delete', 'user', 'anonymized', $2::jsonb, $3)`,
            [
              `aud_${nodeCrypto.randomUUID()}`,
              JSON.stringify({ accountType: account.is_guest ? 'guest' : 'registered' }),
              req.ip || null,
            ]
          );
        });

        invalidateUserAuthCache(db, account.id);
        return res.json({ success: true, deleted: true });
      } catch (err) {
        return next(err);
      }
    }
  );

  return router;
}
