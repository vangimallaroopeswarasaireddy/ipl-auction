/**
 * Independent PostgreSQL Restore Utility
 * Verifies snapshot SHA-256 checksum and restores all tables inside one transaction.
 * Usage: node scripts/restore.js ./backups/ipl-auction-backup-<ts>.json.gz
 */

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { loadServerConfig } from '../src/config.js';
import { createPgPool, withTransaction } from '../src/db/pool.js';
import { BACKUP_TABLE_ORDER } from './backup.js';

const gunzip = promisify(zlib.gunzip);
const __dirname = path.dirname(fileURLToPath(import.meta.url));

const ALLOWED_RESTORE_TABLES = new Set([...BACKUP_TABLE_ORDER, 'room_connections']);
const SAFE_IDENT_RE = /^[a-z_][a-z0-9_]*$/;

export async function restoreSnapshotObject(db, snapshot) {
  if (!snapshot?.tables || !snapshot?.sha256) {
    throw new Error('Invalid backup snapshot format');
  }

  const computed = crypto
    .createHash('sha256')
    .update(JSON.stringify(snapshot.tables))
    .digest('hex');

  if (computed !== snapshot.sha256) {
    throw new Error(`Backup integrity checksum mismatch (${computed} !== ${snapshot.sha256})`);
  }

  const tableOrder = Array.isArray(snapshot.tableOrder) ? snapshot.tableOrder : BACKUP_TABLE_ORDER;
  for (const table of tableOrder) {
    if (typeof table !== 'string' || !ALLOWED_RESTORE_TABLES.has(table)) {
      throw new Error(`Disallowed restore table identifier: ${String(table)}`);
    }
    const rows = snapshot.tables[table] || [];
    if (!Array.isArray(rows)) {
      throw new Error(`Invalid rows array for table: ${table}`);
    }
    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      for (const col of Object.keys(row)) {
        if (!SAFE_IDENT_RE.test(col)) {
          throw new Error(`Invalid column identifier for table ${table}: ${col}`);
        }
      }
    }
  }

  await withTransaction(db, async (client) => {
    // Delete children before parents to preserve referential integrity across engines
    for (const table of [...tableOrder].reverse()) {
      await client.query(`DELETE FROM "${table}"`);
    }

    for (const table of tableOrder) {
      const rows = snapshot.tables[table] || [];
      for (const row of rows) {
        const cols = Object.keys(row);
        if (cols.length === 0) continue;
        const quotedCols = cols.map((col) => `"${col}"`).join(', ');
        const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(', ');
        const values = cols.map((col) => {
          const v = row[col];
          if (v !== null && typeof v === 'object' && !(v instanceof Date)) {
            return JSON.stringify(v);
          }
          return v;
        });
        await client.query(
          `INSERT INTO "${table}" (${quotedCols}) VALUES (${placeholders})`,
          values
        );
      }
    }
  });
}

async function runCli() {
  const inputPath = process.argv[2];
  if (!inputPath) {
    console.error('Usage: node scripts/restore.js <path-to-backup.json.gz>');
    process.exit(1);
  }

  const absPath = path.resolve(inputPath);
  const rawBuf = await fs.readFile(absPath);
  const jsonText = absPath.endsWith('.gz')
    ? (await gunzip(rawBuf)).toString('utf8')
    : rawBuf.toString('utf8');
  const snapshot = JSON.parse(jsonText);

  const config = loadServerConfig();
  const db = createPgPool(config);
  try {
    await restoreSnapshotObject(db, snapshot);
    console.log(
      JSON.stringify({
        ok: true,
        restoredFrom: absPath,
        snapshotTimestamp: snapshot.createdAt,
        counts: snapshot.counts,
      }, null, 2)
    );
  } finally {
    await db.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  runCli().catch((err) => {
    console.error('[restore] Failed:', err.message);
    process.exit(1);
  });
}
