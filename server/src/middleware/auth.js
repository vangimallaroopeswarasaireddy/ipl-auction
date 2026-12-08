import crypto from 'node:crypto';
import { verifyAccessToken } from '../utils/crypto.js';

export async function recordAuditLog(
  db,
  { actorUserId = null, action, targetType, targetId = null, metadata = {}, ipAddress = null }
) {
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

export async function loadUserAuthContext(db, userId) {
  const userRes = await db.query(
    `SELECT id, email, display_name, auth_provider, is_guest, is_active
     FROM users WHERE id = $1 LIMIT 1`,
    [userId]
  );
  const user = userRes.rows[0];
  if (!user || !user.is_active) return null;

  const rolesRes = await db.query(
    `SELECT ur.role_id, rp.permission_id
     FROM user_roles ur
     LEFT JOIN role_permissions rp ON rp.role_id = ur.role_id
     WHERE ur.user_id = $1`,
    [userId]
  );

  const roles = new Set();
  const permissions = new Set();
  for (const row of rolesRes.rows) {
    if (row.role_id) roles.add(row.role_id);
    if (row.permission_id) permissions.add(row.permission_id);
  }
  if (roles.size === 0) {
    roles.add('user');
    permissions.add('auctions:play');
  }

  return {
    id: user.id,
    email: user.email,
    displayName: user.display_name,
    authProvider: user.auth_provider,
    isGuest: Boolean(user.is_guest),
    roles: Array.from(roles),
    permissions: Array.from(permissions),
  };
}

export function createAuthMiddleware({ db, config }) {
  const authenticate = async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      if (!header.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Authentication required', code: 'UNAUTHORIZED' });
      }
      const token = header.slice(7).trim();
      const decoded = verifyAccessToken(token, config);
      const userCtx = await loadUserAuthContext(db, decoded.sub);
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
        const userCtx = await loadUserAuthContext(db, decoded.sub);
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
    if (req.user.roles.includes('admin') || req.user.permissions.includes(permission)) {
      return next();
    }
    return res.status(403).json({ error: `Forbidden: missing ${permission}`, code: 'FORBIDDEN' });
  };

  return { authenticate, optionalAuth, requireRole, requirePermission };
}
