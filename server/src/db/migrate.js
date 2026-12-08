import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadServerConfig } from '../config.js';
import { createPgPool, withTransaction } from './pool.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');

export async function runMigrations(db, { logger = null } = {}) {
  const exec = async (sql) => {
    if (typeof db.execScript === 'function') {
      return db.execScript(sql);
    }
    return db.query(sql);
  };

  await exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const appliedRes = await db.query('SELECT version FROM schema_migrations');
  const appliedSet = new Set(appliedRes.rows.map((r) => r.version));

  const newlyApplied = [];
  for (const file of files) {
    if (appliedSet.has(file)) continue;
    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    if (typeof db.execScript === 'function') {
      await db.execScript(sql);
      await db.query(
        'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
        [file]
      );
    } else {
      await withTransaction(db, async (client) => {
        await client.query(sql);
        await client.query(
          'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
          [file]
        );
      });
    }
    newlyApplied.push(file);
    logger?.info('Applied database migration', { version: file });
  }

  return newlyApplied;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadServerConfig();
  const db = createPgPool(config);
  runMigrations(db, { logger: console })
    .then((applied) => {
      console.log('[migrate] Applied migrations:', applied.length ? applied : 'none (up to date)');
    })
    .catch((err) => {
      console.error('[migrate] Failed:', err);
      process.exitCode = 1;
    })
    .finally(() => db.end());
}
