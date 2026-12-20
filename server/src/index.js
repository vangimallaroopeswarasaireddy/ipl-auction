import http from 'node:http';
import { loadServerConfig } from './config.js';
import { createLogger } from './utils/logger.js';
import { createPgPool } from './db/pool.js';
import { runMigrations } from './db/migrate.js';
import { seedDatabase } from './db/seed.js';
import { createServerApp } from './app.js';

async function bootstrap() {
  const config = loadServerConfig();
  const logger = createLogger({ service: 'ipl-auction-backend' });
  const db = createPgPool(config);

  logger.info('Applying database migrations...');
  await runMigrations(db, { logger });

  logger.info('Seeding baseline teams, players, and settings...');
  await seedDatabase(db, { config, logger });

  const { app, wsHub, auctionService } = createServerApp({ db, config, logger });
  await auctionService.reconcileOnStartup().catch((err) => {
    logger.warn('Startup room/presence reconciliation warning', { error: err?.message });
  });
  const server = http.createServer(app);
  server.on('clientError', (err, socket) => {
    if (err?.code === 'ECONNRESET' || !socket.writable) return;
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
  });
  server.on('upgrade', (req, socket, head) => {
    wsHub.handleUpgrade(req, socket, head);
  });

  process.on('unhandledRejection', (err) => {
    logger.warn('Unhandled promise rejection caught', { error: err?.message || String(err) });
  });

  let stopped = false;
  let tickTimer = null;
  const scheduleNextTick = (delayMs = 500) => {
    if (stopped) return;
    tickTimer = setTimeout(async () => {
      if (stopped) return;
      let nextDelay = 500;
      try {
        const tickInfo = await auctionService.tickActiveAuctions();
        const wsStats = wsHub.getStats();
        const hasActivity = Boolean(tickInfo?.activeCount > 0 || wsStats?.activeRoomsSubscribed > 0);
        nextDelay = tickInfo?.activeCount > 0 ? 450 : hasActivity ? 1500 : 4000;
      } catch (err) {
        logger.error('Auction scheduler tick error', { error: err?.message });
        nextDelay = 2000;
      }
      scheduleNextTick(nextDelay);
    }, delayMs);
    if (tickTimer.unref) tickTimer.unref();
  };
  scheduleNextTick(500);

  server.listen(config.port, config.host, () => {
    logger.info('IPL Auction Independent Backend listening', {
      host: config.host,
      port: config.port,
      env: config.nodeEnv,
    });
  });

  const shutdown = async (signal) => {
    logger.info('Received shutdown signal, closing cleanly', { signal });
    stopped = true;
    if (tickTimer) clearTimeout(tickTimer);
    await wsHub.closeAll({ isShutdown: true });
    server.close(async () => {
      await db.end();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  console.error('[server-fatal]', err);
  process.exit(1);
});
