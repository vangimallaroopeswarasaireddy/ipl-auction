
import { gzip } from 'node:zlib';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createAuthMiddleware } from './middleware/auth.js';
import { createErrorHandler } from './middleware/validate.js';
import { buildOpenApiSpec, renderDocsHtml } from './docs/openApiSpec.js';
import { createAuthRoutes } from './routes/authRoutes.js';
import { createCatalogRoutes } from './routes/catalogRoutes.js';
import { createUserRoutes } from './routes/userRoutes.js';
import { createAdminRoutes } from './routes/adminRoutes.js';
import { createAdminPlatformRoutes } from './routes/adminPlatformRoutes.js';
import { createAuctionRoutes } from './routes/auctionRoutes.js';
import { createAuctionService } from './services/auctionEngine.js';
import { createWebSocketHub } from './ws/socketServer.js';

export function createServerApp({
  db,
  config,
  logger,
  googleTokenVerifier,
  nowFn = () => Date.now(),
}) {
  const app = express();
  app.set('trust proxy', 1);

  app.use(helmet());

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) return callback(null, true);

        if (
          config.corsOrigins.includes(origin) ||
          (!config.isProd &&
            (config.corsOrigins.includes('*') ||
              origin.startsWith('http://localhost:') ||
              origin.startsWith('http://127.0.0.1:')))
        ) {
          return callback(null, true);
        }

        const corsErr = new Error(`Origin ${origin} blocked by CORS policy`);
        corsErr.status = 403;
        corsErr.code = 'CORS_BLOCKED';
        return callback(corsErr);
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '1mb' }));

  // Lightweight gzip compression for JSON payloads >= 1 KB without extra dependencies
  app.use((req, res, next) => {
    const accept = String(req.headers['accept-encoding'] || '');
    if (!/\bgzip\b/i.test(accept)) return next();
    const origJson = res.json.bind(res);
    res.json = (body) => {
      if (res.headersSent) return origJson(body);
      let raw;
      try {
        raw = JSON.stringify(body);
      } catch {
        return origJson(body);
      }
      if (!raw || raw.length < 1024) {
        return origJson(body);
      }
      gzip(raw, (err, compressed) => {
        if (err || res.headersSent) return origJson(body);
        res.setHeader('Content-Encoding', 'gzip');
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.setHeader('Content-Length', compressed.length);
        res.end(compressed);
      });
      return res;
    };
    return next();
  });

  const globalLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs || 60_000,
    max: config.rateLimitMaxRequests || 180,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests. Please slow down.',
      code: 'RATE_LIMITED',
    },
  });

  const authLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs || 60_000,
    max: config.authRateLimitMax || 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many auth attempts. Try again shortly.',
      code: 'AUTH_RATE_LIMITED',
    },
  });

  const resetPasswordLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs || 60_000,
    max: Math.min(config.authRateLimitMax || 25, 10),
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many password reset attempts. Try again shortly.',
      code: 'RESET_RATE_LIMITED',
    },
  });

  app.use('/api', globalLimiter);
  app.use('/api/auth/forgot-password', resetPasswordLimiter);
  app.use('/api/auth/reset-password', resetPasswordLimiter);
  app.use('/api/auth', (req, res, next) => {
    if (req.method === 'GET' && req.path === '/me') return next();
    return authLimiter(req, res, next);
  });

  const auth = createAuthMiddleware({ db, config });

  const wsHub = createWebSocketHub({
    db,
    config,
    logger,
    nowFn,
  });

  const auctionService = createAuctionService({
    db,
    config,
    logger,
    broadcaster: wsHub,
    nowFn,
  });

  wsHub.setAuctionService(auctionService);

  app.get('/health', async (_req, res) => {
    const start = Date.now();

    try {
      await db.query('SELECT 1');

      res.json({
        status: 'ok',
        service: 'ipl-auction-backend',
        environment: config.nodeEnv,
        dbLatencyMs: Date.now() - start,
        uptimeSec: Math.round(process.uptime()),
        ws: wsHub.getStats(),
        timestamp: Date.now(),
      });
    } catch (err) {
      logger?.warn('Healthcheck database probe failed', { error: err?.message });
      res.status(503).json({
        status: 'degraded',
        error: config.isProd ? 'Database unavailable' : err?.message,
      });
    }
  });

  app.get(
    '/metrics',
    auth.authenticate,
    auth.requireRole('admin', 'moderator'),
    async (_req, res) => {
      const [u, a, b] = await Promise.all([
        db.query('SELECT COUNT(*)::int AS cnt FROM users'),
        db.query(
          "SELECT COUNT(*)::int AS cnt FROM auctions WHERE status = 'active'"
        ),
        db.query('SELECT COUNT(*)::int AS cnt FROM bids'),
      ]).catch(() => [
        { rows: [{ cnt: 0 }] },
        { rows: [{ cnt: 0 }] },
        { rows: [{ cnt: 0 }] },
      ]);

      res.json({
        uptimeSec: Math.round(process.uptime()),
        memoryMb: Math.round(
          process.memoryUsage().rss / (1024 * 1024)
        ),
        users: u.rows[0]?.cnt || 0,
        activeAuctions: a.rows[0]?.cnt || 0,
        totalBids: b.rows[0]?.cnt || 0,
        ws: wsHub.getStats(),
      });
    }
  );

  app.get('/api/openapi.json', (req, res) => {
    let base = config.appBaseUrl;
    if (!config.isProd) {
      const proto = req.protocol || 'http';
      const host = req.get('host');
      if (host) base = `${proto}://${host}`;
    }

    res.json(buildOpenApiSpec(base));
  });

  app.get('/api/docs', (_req, res) => {
    res
      .setHeader(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'"
      )
      .type('html')
      .send(renderDocsHtml());
  });

  app.use('/api/auth', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/auctions', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/users', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  app.use('/api/admin', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(
    '/api/auth',
    createAuthRoutes({
      db,
      config,
      auth,
      googleTokenVerifier,
    })
  );

  app.use('/api', createCatalogRoutes({ db, auth }));
  app.use('/api', createUserRoutes({ db, auth }));
  app.use('/api', createAdminRoutes({ db, auth, wsHub }));
  app.use('/api', createAdminPlatformRoutes({ db, auth, wsHub, config }));

  app.use(
    '/api',
    createAuctionRoutes({
      db,
      auth,
      auctionService,
      wsHub,
    })
  );

  app.use((_req, res) => {
    res.status(404).json({
      error: 'API endpoint not found',
      code: 'NOT_FOUND',
    });
  });

  app.use(
    createErrorHandler({
      logger,
      isProd: config.isProd,
    })
  );

  return {
    app,
    wsHub,
    auctionService,
  };
}
