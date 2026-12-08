/**
 * Independent PostgreSQL Backup Utility
 * Produces a checksum-verified, gzip-compressed snapshot across all tables in FK order.
 * Usage: npm run backup --prefix server
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadServerConfig } from '../src/config.js';
import { createPgPool } from '../src/db/pool.js';

const gzip = promisify(zlib.gzip);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = path.resolve(__dirname, '../backups');

// Export order satisfies parent-before-child foreign key constraints
export const BACKUP_TABLE_ORDER = [
  'schema_migrations',
  'roles',
  'permissions',
  'role_permissions',
  'teams',
  'players',
  'player_statistics',
  'users',
  'user_profiles',
  'user_roles',
  'refresh_tokens',
  'password_reset_tokens',
  'auctions',
  'auction_participants',
  'bids',
  'auction_results',
  'team_purse_transactions',
  'auction_messages',
  'notifications',
  'push_tokens',
  'application_settings',
  'feedbacks',
  'audit_logs',
];

export async function createSnapshotObject(db) {
  const tables = {};
  const counts = {};

  for (const table of BACKUP_TABLE_ORDER) {
    const res = await db.query(`SELECT * FROM ${table}`);
    tables[table] = res.rows;
    counts[table] = res.rows.length;
  }

  const payload = {
    version: 1,
    createdAt: new Date().toISOString(),
    tableOrder: BACKUP_TABLE_ORDER,
    counts,
    tables,
  };

  const canonical = JSON.stringify(tables);
  payload.sha256 = crypto.createHash('sha256').update(canonical).digest('hex');
  return payload;
}

async function runCli() {
  const config = loadServerConfig();
  const db = createPgPool(config);
  try {
    await fs.mkdir(BACKUP_DIR, { recursive: true });
    const snapshot = await createSnapshotObject(db);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const outFile = process.argv[2]
      ? path.resolve(process.argv[2])
      : path.join(BACKUP_DIR, `ipl-auction-backup-${stamp}.json.gz`);

    const compressed = await gzip(Buffer.from(JSON.stringify(snapshot), 'utf8'));
    await fs.writeFile(outFile, compressed);
    console.log(
      JSON.stringify({
        ok: true,
        file: outFile,
        sha256: snapshot.sha256,
        totalRows: Object.values(snapshot.counts).reduce((a, b) => a + b, 0),
        counts: snapshot.counts,
      }, null, 2)
    );
  } finally {
    await db.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error('[backup] Failed:', err.message);
    process.exit(1);
  });
}
