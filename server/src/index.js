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
  const server = http.createServer(app);
  server.on('upgrade', (req, socket, head) => {
    wsHub.handleUpgrade(req, socket, head);
  });

  const tickTimer = setInterval(() => {
    auctionService.tickActiveAuctions().catch((err) => {
      logger.error('Auction scheduler tick error', { error: err?.message });
    });
  }, 500);
  if (tickTimer.unref) tickTimer.unref();

  server.listen(config.port, config.host, () => {
    logger.info('IPL Auction Independent Backend listening', {
      host: config.host,
      port: config.port,
      env: config.nodeEnv,
    });
  });

  const shutdown = async (signal) => {
    logger.info('Received shutdown signal, closing cleanly', { signal });
    clearInterval(tickTimer);
    wsHub.closeAll();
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
