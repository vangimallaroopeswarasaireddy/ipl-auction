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

  return {
    nodeEnv,
    isProd,
    port: Number(env.PORT || 4000),
    host: env.HOST || '0.0.0.0',
    appBaseUrl: (env.APP_BASE_URL || `http://localhost:${env.PORT || 4000}`).replace(/\/+$/, ''),
    corsOrigins,
    databaseUrl: env.DATABASE_URL || 'postgres://iplauction:iplauction_dev_secret@localhost:5432/ipl_auction',
    databaseSsl: String(env.DATABASE_SSL || '').toLowerCase() === 'true',
    databaseSslRejectUnauthorized: String(env.DATABASE_SSL_REJECT_UNAUTHORIZED || '').toLowerCase() === 'true',
    dbPoolMax: Number(env.DB_POOL_MAX || 20),
    jwtAccessSecret: accessSecret,
    jwtRefreshSecret: refreshSecret,
    jwtAccessExpiresIn: env.JWT_ACCESS_EXPIRES_IN || '15m',
    jwtRefreshExpiresDays: Number(env.JWT_REFRESH_EXPIRES_DAYS || 30),
    adminEmail: (env.ADMIN_EMAIL || 'admin@iplauctionlive.com').trim().toLowerCase(),
    adminPassword: env.ADMIN_PASSWORD || '',
    adminDisplayName: env.ADMIN_DISPLAY_NAME || 'Vangimalla Roopeswara Sai Reddy',
    rateLimitWindowMs: Number(env.RATE_LIMIT_WINDOW_MS || 60_000),
    rateLimitMaxRequests: Number(env.RATE_LIMIT_MAX_REQUESTS || 180),
    authRateLimitMax: Number(env.AUTH_RATE_LIMIT_MAX || 25),
    backupDir: path.resolve(__dirname, '..', env.BACKUP_DIR || './backups'),
    groqApiKey: env.GROQ_API_KEY || '',
    expoAccessToken: env.EXPO_ACCESS_TOKEN || '',
  };
}
