
import crypto from 'node:crypto';
import express from 'express';
import { z } from 'zod';
import { OAuth2Client } from 'google-auth-library';
import { withTransaction } from '../db/pool.js';
import {
  generateRefreshTokenSecret,
  hashPassword,
  sha256,
  signAccessToken,
  verifyPassword,
} from '../utils/crypto.js';
import { loadUserAuthContext, recordAuditLog } from '../middleware/auth.js';
import {
  asyncHandler,
  HttpError,
  validateBody,
} from '../middleware/validate.js';

const registerSchema = z.object({
  email: z.string().email().max(180).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  displayName: z.string().trim().min(2).max(60),
  favoriteTeam: z.string().trim().max(10).optional().default('MI'),
  platform: z.enum(['web', 'android', 'ios']).optional().default('web'),
});

const loginSchema = z.object({
  email: z.string().email().max(180).transform((v) => v.trim().toLowerCase()),
  password: z.string().min(1).max(128),
  deviceInfo: z.string().max(120).optional(),
});

const guestSchema = z.object({
  displayName: z.string().trim().min(2).max(50),
  platform: z.enum(['web', 'android', 'ios']).optional().default('web'),
});

const googleSchema = z.object({
  credential: z.string().min(20).max(10000),
  platform: z.enum(['web', 'android', 'ios']).optional().default('web'),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(20).max(512),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

const forgotPasswordSchema = z.object({
  email: z.string().email().max(180).transform((v) => v.trim().toLowerCase()),
});

const resetPasswordSchema = z.object({
  email: z.string().email().max(180).transform((v) => v.trim().toLowerCase()),
  resetToken: z.string().trim().min(8).max(128),
  newPassword: z.string().min(8, 'Password must be at least 8 characters').max(128),
});

export function createAuthRoutes({
  db,
  config,
  auth,
  googleTokenVerifier,
}) {
  const router = express.Router();

  const allowedGoogleAudiences = String(config.googleClientId || '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean);
  const googleAudience =
    allowedGoogleAudiences.length === 1
      ? allowedGoogleAudiences[0]
      : allowedGoogleAudiences;

  const googleClient = new OAuth2Client(
    allowedGoogleAudiences[0] || undefined
  );

  async function verifyGoogleCredential(credential) {
    if (allowedGoogleAudiences.length === 0) {
      throw new HttpError(
        503,
        'Google authentication is not configured on the server.',
        'GOOGLE_AUTH_NOT_CONFIGURED'
      );
    }

    try {
      let payload;

      if (googleTokenVerifier) {
        // Test-only injection point. The verifier must return
        // a verified Google token payload.
        payload = await googleTokenVerifier({
          idToken: credential,
          audience: googleAudience,
        });
      } else {
        const ticket = await googleClient.verifyIdToken({
          idToken: credential,
          audience: googleAudience,
        });

        payload = ticket.getPayload();
      }

      if (
        !payload ||
        typeof payload.sub !== 'string' ||
        !payload.sub ||
        typeof payload.email !== 'string' ||
        payload.email_verified !== true
      ) {
        throw new HttpError(
          401,
          'Google account verification failed.',
          'GOOGLE_TOKEN_INVALID'
        );
      }

      return payload;
    } catch (error) {
      if (error instanceof HttpError) {
        throw error;
      }

      throw new HttpError(
        401,
        'Invalid or expired Google sign-in credential.',
        'GOOGLE_TOKEN_INVALID'
      );
    }
  }

  async function issueSessionTokens(
    client,
    userId,
    deviceInfo = 'unknown'
  ) {
    const ctx = await loadUserAuthContext(client, userId);

    if (!ctx) {
      throw new HttpError(
        401,
        'Account inactive or deleted',
        'UNAUTHORIZED'
      );
    }

    const accessToken = signAccessToken(
      {
        sub: ctx.id,
        email: ctx.email,
        displayName: ctx.displayName,
        roles: ctx.roles,
        isGuest: ctx.isGuest,
      },
      config
    );

    const refreshToken = generateRefreshTokenSecret();
    const refreshId = `rt_${crypto.randomUUID()}`;

    const expiresAt = new Date(
      Date.now() +
        (config.jwtRefreshExpiresDays || 30) * 86400 * 1000
    );

    await client.query(
      `INSERT INTO refresh_tokens
       (id, user_id, token_hash, device_info, expires_at)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        refreshId,
        ctx.id,
        sha256(refreshToken),
        String(deviceInfo || 'unknown').slice(0, 120),
        expiresAt,
      ]
    );

    return {
      accessToken,
      refreshToken,
      expiresAt: expiresAt.toISOString(),
      user: ctx,
    };
  }

  // --------------------------------------------------
  // GOOGLE SIGN-IN / REGISTRATION
  // POST /api/auth/google
  // --------------------------------------------------

  router.post(
    '/google',
    validateBody(googleSchema),
    asyncHandler(async (req, res) => {
      const { credential, platform } = req.body;

      const googleUser = await verifyGoogleCredential(credential);

      const googleSub = googleUser.sub;
      const email = googleUser.email.trim().toLowerCase();

      const displayName = (
        typeof googleUser.name === 'string' && googleUser.name.trim()
          ? googleUser.name.trim()
          : 'Google User'
      ).slice(0, 60);

      // First check whether this Google identity is already linked.
      const linkedRes = await db.query(
        `SELECT id, is_active
         FROM users
         WHERE google_sub = $1
         LIMIT 1`,
        [googleSub]
      );

      const linkedUser = linkedRes.rows[0];

      if (linkedUser) {
        if (!linkedUser.is_active) {
          throw new HttpError(
            403,
            'This account is disabled.',
            'ACCOUNT_DISABLED'
          );
        }

        const session = await withTransaction(db, async (client) => {
          await client.query(
            `UPDATE users
             SET last_login_at = NOW()
             WHERE id = $1`,
            [linkedUser.id]
          );

          return issueSessionTokens(
            client,
            linkedUser.id,
            `${platform}:google`
          );
        });

        await recordAuditLog(db, {
          actorUserId: linkedUser.id,
          action: 'auth.google_login',
          targetType: 'user',
          targetId: linkedUser.id,
          metadata: { platform },
          ipAddress: req.ip,
        });

        return res.json(session);
      }

      // Do not silently link an existing local account just because
      // its email matches the Google account.
      const existingEmailRes = await db.query(
        `SELECT id, auth_provider, is_active
         FROM users
         WHERE email = $1
         LIMIT 1`,
        [email]
      );

      const existingEmailUser = existingEmailRes.rows[0];

      if (existingEmailUser) {
        if (!existingEmailUser.is_active) {
          throw new HttpError(
            403,
            'An account with this email is disabled.',
            'ACCOUNT_DISABLED'
          );
        }

        throw new HttpError(
          409,
          'An account with this email already exists. Sign in using its existing method before linking Google.',
          'ACCOUNT_LINK_REQUIRED'
        );
      }

      // Create a new Google account.
      const userId = `usr_${crypto.randomUUID()}`;

      const session = await withTransaction(db, async (client) => {
        await client.query(
          `INSERT INTO users
           (
             id,
             email,
             password_hash,
             display_name,
             auth_provider,
             is_guest,
             last_login_at,
             google_sub
           )
           VALUES ($1, $2, NULL, $3, 'google', FALSE, NOW(), $4)`,
          [userId, email, displayName, googleSub]
        );

        await client.query(
          `INSERT INTO user_profiles
           (user_id, favorite_team_id, theme_preference, preferred_platform)
           VALUES ($1, 'MI', 'dark', $2)`,
          [userId, platform]
        );

        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           VALUES ($1, 'user')`,
          [userId]
        );

        return issueSessionTokens(
          client,
          userId,
          `${platform}:google`
        );
      });

      await recordAuditLog(db, {
        actorUserId: userId,
        action: 'auth.google_register',
        targetType: 'user',
        targetId: userId,
        metadata: { platform },
        ipAddress: req.ip,
      });

      return res.status(201).json(session);
    })
  );

  // --------------------------------------------------
  // EMAIL REGISTRATION
  // --------------------------------------------------

  router.post(
    '/register',
    validateBody(registerSchema),
    asyncHandler(async (req, res) => {
      const {
        email,
        password,
        displayName,
        favoriteTeam,
        platform,
      } = req.body;

      const existing = await db.query(
        'SELECT id FROM users WHERE email = $1',
        [email]
      );

      if (existing.rows.length > 0) {
        throw new HttpError(
          409,
          'An account with this email already exists.',
          'EMAIL_EXISTS'
        );
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const pwHash = await hashPassword(password);

      // Never auto-promote public self-registration to admin when ADMIN_PASSWORD is unset.
      // Admin accounts are provisioned explicitly via server/src/db/seed.js with ADMIN_PASSWORD set.
      const isBootstrapAdmin = false;

      const session = await withTransaction(db, async (client) => {
        await client.query(
          `INSERT INTO users
           (id, email, password_hash, display_name, auth_provider, is_guest, last_login_at)
           VALUES ($1, $2, $3, $4, 'local', FALSE, NOW())`,
          [userId, email, pwHash, displayName]
        );

        await client.query(
          `INSERT INTO user_profiles
           (user_id, favorite_team_id, theme_preference, preferred_platform)
           VALUES ($1, $2, 'dark', $3)`,
          [userId, favoriteTeam || 'MI', platform]
        );

        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           VALUES ($1, $2)`,
          [userId, isBootstrapAdmin ? 'admin' : 'user']
        );

        return issueSessionTokens(client, userId, platform);
      });

      await recordAuditLog(db, {
        actorUserId: userId,
        action: 'auth.register',
        targetType: 'user',
        targetId: userId,
        metadata: { platform },
        ipAddress: req.ip,
      });

      res.status(201).json(session);
    })
  );

  // --------------------------------------------------
  // EMAIL LOGIN
  // --------------------------------------------------

  router.post(
    '/login',
    validateBody(loginSchema),
    asyncHandler(async (req, res) => {
      const { email, password, deviceInfo } = req.body;

      const userRes = await db.query(
        `SELECT id, password_hash, is_active
         FROM users
         WHERE email = $1
         LIMIT 1`,
        [email]
      );

      const user = userRes.rows[0];
      const DUMMY_SCRYPT_HASH =
        'scrypt:00000000000000000000000000000000:00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000';
      const passwordOk = await verifyPassword(
        password,
        user?.password_hash || DUMMY_SCRYPT_HASH
      );

      if (!user || !user.password_hash || !passwordOk) {
        throw new HttpError(
          401,
          'Invalid email or password.',
          'INVALID_CREDENTIALS'
        );
      }

      if (!user.is_active) {
        throw new HttpError(
          403,
          'Account is disabled.',
          'ACCOUNT_DISABLED'
        );
      }

      const session = await withTransaction(db, async (client) => {
        await client.query(
          'UPDATE users SET last_login_at = NOW() WHERE id = $1',
          [user.id]
        );

        return issueSessionTokens(
          client,
          user.id,
          deviceInfo || 'web'
        );
      });

      await recordAuditLog(db, {
        actorUserId: user.id,
        action: 'auth.login',
        targetType: 'user',
        targetId: user.id,
        ipAddress: req.ip,
      });

      res.json(session);
    })
  );

  // --------------------------------------------------
  // GUEST LOGIN
  // --------------------------------------------------

  router.post(
    '/guest',
    validateBody(guestSchema),
    asyncHandler(async (req, res) => {
      const { displayName, platform } = req.body;

      const settingRes = await db.query(
        `SELECT value
         FROM application_settings
         WHERE key = 'allow_guest_login'
         LIMIT 1`
      );

      const guestAllowed =
        settingRes.rows[0]?.value?.enabled !== false;

      if (!guestAllowed) {
        throw new HttpError(
          403,
          'Guest logins are currently disabled by administrator.',
          'GUEST_DISABLED'
        );
      }

      const userId = `gst_${crypto.randomUUID()}`;

      const session = await withTransaction(db, async (client) => {
        await client.query(
          `INSERT INTO users
           (id, email, password_hash, display_name, auth_provider, is_guest, last_login_at)
           VALUES ($1, NULL, NULL, $2, 'guest', TRUE, NOW())`,
          [userId, displayName]
        );

        await client.query(
          `INSERT INTO user_profiles
           (user_id, favorite_team_id, theme_preference, preferred_platform)
           VALUES ($1, 'MI', 'dark', $2)`,
          [userId, platform]
        );

        await client.query(
          `INSERT INTO user_roles (user_id, role_id)
           VALUES ($1, 'user')`,
          [userId]
        );

        return issueSessionTokens(
          client,
          userId,
          `${platform}:guest`
        );
      });

      res.status(201).json(session);
    })
  );

  // --------------------------------------------------
  // REFRESH SESSION
  // --------------------------------------------------

  router.post(
    '/refresh',
    validateBody(refreshSchema),
    asyncHandler(async (req, res) => {
      const tokenHash = sha256(req.body.refreshToken);

      const session = await withTransaction(db, async (client) => {
        const tokRes = await client.query(
          `SELECT id, user_id, expires_at, revoked_at, device_info
           FROM refresh_tokens
           WHERE token_hash = $1
           FOR UPDATE`,
          [tokenHash]
        );

        const existing = tokRes.rows[0];

        if (!existing) {
          throw new HttpError(
            401,
            'Invalid refresh token',
            'INVALID_REFRESH_TOKEN'
          );
        }

        if (existing.revoked_at) {
          await client.query(
            `UPDATE refresh_tokens
             SET revoked_at = NOW()
             WHERE user_id = $1 AND revoked_at IS NULL`,
            [existing.user_id]
          );

          throw new HttpError(
            401,
            'Refresh token already rotated or revoked',
            'TOKEN_REUSE_DETECTED'
          );
        }

        if (new Date(existing.expires_at).getTime() < Date.now()) {
          throw new HttpError(
            401,
            'Refresh token expired',
            'REFRESH_TOKEN_EXPIRED'
          );
        }

        await client.query(
          'UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = $1',
          [existing.id]
        );

        return issueSessionTokens(
          client,
          existing.user_id,
          existing.device_info
        );
      });

      res.json(session);
    })
  );

  // --------------------------------------------------
  // LOGOUT
  // --------------------------------------------------

  router.post(
    '/logout',
    auth.optionalAuth,
    asyncHandler(async (req, res) => {
      const refreshToken =
        typeof req.body?.refreshToken === 'string' && req.body.refreshToken.length <= 512
          ? req.body.refreshToken
          : null;

      if (refreshToken) {
        await db.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE token_hash = $1 AND revoked_at IS NULL`,
          [sha256(refreshToken)]
        );
      } else if (req.user?.id) {
        await db.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [req.user.id]
        );
      }

      res.json({ success: true });
    })
  );

  // --------------------------------------------------
  // CURRENT USER
  // --------------------------------------------------

  router.get(
    '/me',
    auth.authenticate,
    asyncHandler(async (req, res) => {
      const profRes = await db.query(
        `SELECT
           favorite_team_id,
           theme_preference,
           notifications_enabled,
           preferred_platform,
           bio,
           avatar_url,
           updated_at
         FROM user_profiles
         WHERE user_id = $1
         LIMIT 1`,
        [req.user.id]
      );

      res.json({
        user: req.user,
        profile: profRes.rows[0] || null,
      });
    })
  );

  // --------------------------------------------------
  // CHANGE PASSWORD
  // --------------------------------------------------

  router.post(
    '/change-password',
    auth.authenticate,
    validateBody(changePasswordSchema),
    asyncHandler(async (req, res) => {
      if (req.user.isGuest) {
        throw new HttpError(
          403,
          'Guest accounts do not use password authentication',
          'GUEST_ACCOUNT'
        );
      }

      const { currentPassword, newPassword } = req.body;

      const userRes = await db.query(
        `SELECT id, password_hash
         FROM users
         WHERE id = $1
         LIMIT 1`,
        [req.user.id]
      );

      const account = userRes.rows[0];

      if (
        !account ||
        !account.password_hash ||
        !(await verifyPassword(currentPassword, account.password_hash))
      ) {
        throw new HttpError(
          401,
          'Current password is incorrect.',
          'INVALID_PASSWORD'
        );
      }

      const nextHash = await hashPassword(newPassword);

      const session = await withTransaction(db, async (client) => {
        await client.query(
          `UPDATE users
           SET password_hash = $2, updated_at = NOW()
           WHERE id = $1`,
          [req.user.id, nextHash]
        );

        await client.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [req.user.id]
        );

        return issueSessionTokens(
          client,
          req.user.id,
          'password-rotation'
        );
      });

      await recordAuditLog(db, {
        actorUserId: req.user.id,
        action: 'auth.change_password',
        targetType: 'user',
        targetId: req.user.id,
        ipAddress: req.ip,
      });

      res.json(session);
    })
  );

  // --------------------------------------------------
  // FORGOT PASSWORD
  // --------------------------------------------------

  router.post(
    '/forgot-password',
    validateBody(forgotPasswordSchema),
    asyncHandler(async (req, res) => {
      const { email } = req.body;

      const userRes = await db.query(
        `SELECT id, is_active
         FROM users
         WHERE email = $1 AND is_guest = FALSE
         LIMIT 1`,
        [email]
      );

      const account = userRes.rows[0];
      let devResetToken = null;

      if (account?.is_active) {
        devResetToken = crypto
          .randomBytes(16)
          .toString('hex')
          .toUpperCase();

        const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

        await withTransaction(db, async (client) => {
          await client.query(
            `UPDATE password_reset_tokens
             SET used_at = NOW()
             WHERE user_id = $1 AND used_at IS NULL`,
            [account.id]
          );

          await client.query(
            `INSERT INTO password_reset_tokens
             (id, user_id, token_hash, expires_at)
             VALUES ($1, $2, $3, $4)`,
            [
              `pwr_${crypto.randomUUID()}`,
              account.id,
              sha256(devResetToken),
              expiresAt,
            ]
          );
        });

        await recordAuditLog(db, {
          actorUserId: account.id,
          action: 'auth.forgot_password',
          targetType: 'user',
          targetId: account.id,
          ipAddress: req.ip,
        });
      }

      res.json({
        success: true,
        message:
          'If a matching account exists, a password reset code has been generated.',
        ...(config.isProd ? {} : { devResetToken }),
      });
    })
  );

  // --------------------------------------------------
  // RESET PASSWORD
  // --------------------------------------------------

  router.post(
    '/reset-password',
    validateBody(resetPasswordSchema),
    asyncHandler(async (req, res) => {
      const { email, resetToken, newPassword } = req.body;
      const tokenHash = sha256(resetToken.toUpperCase());

      await withTransaction(db, async (client) => {
        const userRes = await client.query(
          `SELECT id
           FROM users
           WHERE email = $1 AND is_guest = FALSE
           LIMIT 1`,
          [email]
        );

        const account = userRes.rows[0];

        if (!account) {
          throw new HttpError(
            400,
            'Invalid or expired reset code.',
            'INVALID_RESET_TOKEN'
          );
        }

        const tokRes = await client.query(
          `SELECT id, expires_at, used_at
           FROM password_reset_tokens
           WHERE user_id = $1 AND token_hash = $2
           LIMIT 1`,
          [account.id, tokenHash]
        );

        const tok = tokRes.rows[0];

        if (
          !tok ||
          tok.used_at ||
          new Date(tok.expires_at).getTime() < Date.now()
        ) {
          throw new HttpError(
            400,
            'Invalid or expired reset code.',
            'INVALID_RESET_TOKEN'
          );
        }

        const nextHash = await hashPassword(newPassword);

        await client.query(
          `UPDATE password_reset_tokens
           SET used_at = NOW()
           WHERE id = $1`,
          [tok.id]
        );

        await client.query(
          `UPDATE users
           SET password_hash = $2, updated_at = NOW()
           WHERE id = $1`,
          [account.id, nextHash]
        );

        await client.query(
          `UPDATE refresh_tokens
           SET revoked_at = NOW()
           WHERE user_id = $1 AND revoked_at IS NULL`,
          [account.id]
        );
      });

      res.json({
        success: true,
        message: 'Password has been reset. You can now sign in.',
      });
    })
  );

  return router;
}
