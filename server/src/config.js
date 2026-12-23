import crypto from 'node:crypto';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });

export function loadServerConfig(overrides = {}) {
  const env = { ...process.env, ...overrides };
  const nodeEnv = env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';

  const accessSecret =
    env.JWT_ACCESS_SECRET ||
    (isProd ? '' : 'dev_only_ipl_auction_access_secret_replace_in_production');
  const refreshSecret =
    env.JWT_REFRESH_SECRET ||
    (isProd ? '' : 'dev_only_ipl_auction_refresh_secret_replace_in_production');

  if (
    isProd &&
    (!accessSecret ||
      accessSecret.length < 32 ||
      accessSecret.includes('change_me') ||
      accessSecret.includes('dev_only_') ||
      !refreshSecret ||
      refreshSecret.length < 32 ||
      refreshSecret.includes('change_me') ||
      refreshSecret.includes('dev_only_') ||
      accessSecret === refreshSecret)
  ) {
    throw new Error('Fatal: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be unique >= 32-char secrets in production.');
  }

  const corsRaw = env.CORS_ORIGINS || 'http://localhost:5173,http://127.0.0.1:5173,http://localhost:8081';
  const corsOrigins = corsRaw
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  const databaseUrl =
    env.DATABASE_URL ||
    (isProd ? '' : 'postgres://iplauction:iplauction_dev_secret@localhost:5432/ipl_auction');

  if (isProd && !databaseUrl) {
    throw new Error('Fatal: DATABASE_URL must be configured in production.');
  }

  return {
    nodeEnv,
    isProd,
    port: Number(env.PORT || 4000),
    host: env.HOST || '0.0.0.0',
    appBaseUrl: (env.APP_BASE_URL || `http://localhost:${env.PORT || 4000}`).replace(/\/+$/, ''),
    corsOrigins,
    databaseUrl,
    databaseSsl: String(env.DATABASE_SSL || '').toLowerCase() === 'true',
    databaseSslRejectUnauthorized:
      env.DATABASE_SSL_REJECT_UNAUTHORIZED === undefined
        ? isProd
        : String(env.DATABASE_SSL_REJECT_UNAUTHORIZED).toLowerCase() === 'true',
    dbPoolMax: Number(env.DB_POOL_MAX || 20),
    jwtAccessSecret: accessSecret,
    jwtRefreshSecret: refreshSecret,
    jwtAccessExpiresIn: env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshExpiresDays: Number(env.JWT_REFRESH_EXPIRES_DAYS || 30),
    adminEmail: (env.ADMIN_EMAIL || 'admin@iplauctionlive.com').trim().toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD || '',
    adminDisplayName: env.ADMIN_DISPLAY_NAME || 'Vangimalla Roopeswara Sai Reddy',
    allowAdminPromotion: String(env.ADMIN_ALLOW_PROMOTION || '').toLowerCase() === 'true',
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS || 60_000),
    rateLimitMaxRequests: Number(env.RATE_LIMIT_MAX_REQUESTS || 180),
    authRateLimitMax: Number(env.AUTH_RATE_LIMIT_MAX || 25),
    backupDir: path.resolve(__dirname, '..', env.BACKUP_DIR || './backups'),
    groqApiKey: env.GROQ_API_KEY || '',
    expoAccessToken: env.EXPO_ACCESS_TOKEN || '',
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    instanceId: env.INSTANCE_ID || `srv_${crypto.randomUUID().slice(0, 8)}`,
    roomInactivityTimeoutMs: Number(env.ROOM_INACTIVITY_TIMEOUT_MS || 5 * 60 * 1000),
    creatorOfflineCloseMs: Number(env.CREATOR_OFFLINE_CLOSE_MS || 5 * 60 * 1000),
    wsHeartbeatIntervalMs: Number(env.WS_HEARTBEAT_INTERVAL_MS || 10_000),
    wsHeartbeatTimeoutMs: Number(env.WS_HEARTBEAT_TIMEOUT_MS || 25_000),
    wsConnectionLeaseMs: Number(env.WS_CONNECTION_LEASE_MS || 45_000),
    wsLeaseSyncIntervalMs: Number(env.WS_LEASE_SYNC_INTERVAL_MS || 10_000),
    presenceReconnectGraceMs: Number(
      env.PRESENCE_RECONNECT_GRACE_MS !== undefined ? env.PRESENCE_RECONNECT_GRACE_MS : 4_000
    ),
  };
}
