import crypto from 'node:crypto';
import { verifyAccessToken } from '../utils/crypto.js';

export async function recordAuditLog(
  db,
  {
    actorUserId = null,
    action,
    targetType,
    targetId = null,
    metadata = {},
    ipAddress = null,
    result = 'success',
    beforeState = null,
    afterState = null,
    correlationId = null,
  }
) {
  try {
    await db.query(
      `INSERT INTO audit_logs (
         id, actor_user_id, action, target_type, target_id, metadata, ip_address,
         result, before_state, after_state, correlation_id
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7, $8, $9::jsonb, $10::jsonb, $11)`,
      [
        `aud_${crypto.randomUUID()}`,
        actorUserId,
        action,
        targetType,
        targetId,
        JSON.stringify(metadata || {}),
        ipAddress,
        String(result || 'success').slice(0, 32),
        beforeState ? JSON.stringify(beforeState) : null,
        afterState ? JSON.stringify(afterState) : null,
        correlationId || null,
      ]
    );
  } catch {
    // Fallback insert if running against a schema prior to 008_admin_platform.sql
    try {
      await db.query(
        `INSERT INTO audit_logs (id, actor_user_id, action, target_type, target_id, metadata, ip_address)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)`,
        [
          `aud_${crypto.randomUUID()}`,
          actorUserId,
          action,
          targetType,
          targetId,
          JSON.stringify(metadata || {}),
          ipAddress,
        ]
      );
    } catch {
      // Audit logging is best-effort so primary action doesn't silently break if DB is overloaded
    }
  }
}

const authContextCaches = new WeakMap();

function getAuthCacheMap(db) {
  if (!db || typeof db !== 'object') return null;
  let cache = authContextCaches.get(db);
  if (!cache) {
    cache = new Map();
    authContextCaches.set(db, cache);
  }
  return cache;
}

export function invalidateUserAuthCache(db, userId = null) {
  const cache = authContextCaches.get(db);
  if (!cache) return;
  if (userId) {
    cache.delete(userId);
  } else {
    cache.clear();
  }
}

export async function loadUserAuthContext(db, userId, { cacheTtlMs = 0 } = {}) {
  const cache = cacheTtlMs > 0 ? getAuthCacheMap(db) : null;
  const now = Date.now();
  if (cache) {
    const cached = cache.get(userId);
    if (cached && cached.expiresAt > now) {
      return cached.ctx;
    }
  }

  const res = await db.query(
    `SELECT u.id, u.email, u.display_name, u.auth_provider, u.is_guest, u.is_active, u.password_hash,
            ur.role_id, rp.permission_id
     FROM users u
     LEFT JOIN user_roles ur ON ur.user_id = u.id
     LEFT JOIN role_permissions rp ON rp.role_id = ur.role_id
     WHERE u.id = $1`,
    [userId]
  );

  const first = res.rows[0];
  if (!first || !first.is_active) {
    cache?.delete(userId);
    return null;
  }

  const roles = new Set();
  const permissions = new Set();
  for (const row of res.rows) {
    if (row.role_id) roles.add(row.role_id);
    if (row.permission_id) permissions.add(row.permission_id);
  }
  if (roles.size === 0) {
    roles.add('user');
    permissions.add('auctions:play');
  }

  const ctx = {
    id: first.id,
    email: first.email,
    displayName: first.display_name,
    authProvider: first.auth_provider,
    isGuest: Boolean(first.is_guest),
    hasPassword: Boolean(first.password_hash),
    roles: Array.from(roles),
    permissions: Array.from(permissions),
  };

  if (cache) {
    if (cache.size > 500) {
      cache.clear();
    }
    cache.set(userId, { ctx, expiresAt: now + cacheTtlMs });
  }

  return ctx;
}

export function createAuthMiddleware({ db, config }) {
  const cacheTtlMs = Math.max(0, Number(config?.authCacheTtlMs ?? 5_000));

  const authenticate = async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      }
      const token = header.slice(7).trim();
      const decoded = verifyAccessToken(token, config);
      const userCtx = await loadUserAuthContext(db, decoded.sub, { cacheTtlMs });
      if (!userCtx) {
        return res.status(401).json({ error: 'Account inactive or invalid', code: 'UNAUTHORIZED' });
      }
      req.user = userCtx;
      return next();
    } catch {
      return res.status(401).json({ error: 'Invalid or expired access token', code: 'INVALID_TOKEN' });
    }
  };

  const optionalAuth = async (req, _res, next) => {
    try {
      const header = req.headers.authorization || '';
      if (header.startsWith('Bearer ')) {
        const token = header.slice(7).trim();
        const decoded = verifyAccessToken(token, config);
        const userCtx = await loadUserAuthContext(db, decoded.sub, { cacheTtlMs });
        if (userCtx) req.user = userCtx;
      }
    } catch {
      // Proceed unauthenticated
    }
    return next();
  };

  const requireRole = (...allowedRoles) => (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    }
    const ok = req.user.roles.some((r) => allowedRoles.includes(r));
    if (!ok) {
      return res.status(403).json({ error: 'Forbidden: insufficient role permissions', code: 'FORBIDDEN' });
    }
    return next();
  };

  const requirePermission = (permission) => (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
    }
    const perms = req.user.permissions || [];
    const roles = req.user.roles || [];
    const hasLegacyAlias =
      (permission.startsWith('players.') && perms.includes('players:manage')) ||
      (permission === 'audit.read' && perms.includes('audit:read')) ||
      (permission === 'settings.manage' && perms.includes('settings:manage')) ||
      (permission === 'teams.manage' && perms.includes('teams:manage')) ||
      (permission === 'auctions.moderate' && perms.includes('auctions:moderate'));
    if (roles.includes('super_admin') || perms.includes(permission) || hasLegacyAlias) {
      return next();
    }
    return res.status(403).json({ error: `Forbidden: missing ${permission}`, code: 'FORBIDDEN' });
  };

  return { authenticate, optionalAuth, requireRole, requirePermission };
}
