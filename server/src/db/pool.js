import pg from 'pg';

const { Pool } = pg;

const TRANSIENT_NET_CODES = new Set(['ECONNRESET', 'ETIMEDOUT', 'EPIPE']);

function isReadOnlyQuery(text) {
  if (typeof text !== 'string') return false;
  const trimmed = text.trimStart().toUpperCase();
  return trimmed.startsWith('SELECT') && !trimmed.includes('FOR UPDATE');
}

function isTransientConnectionError(err) {
  const code = String(err?.code || '');
  const msg = String(err?.message || '').toLowerCase();
  return (
    TRANSIENT_NET_CODES.has(code) ||
    msg.includes('econnreset') ||
    msg.includes('connection terminated') ||
    msg.includes('socket hang up')
  );
}

export function createPgPool(config) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: config.dbPoolMax || 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10_000,
    ssl: config.databaseSsl
      ? { rejectUnauthorized: Boolean(config.databaseSslRejectUnauthorized) }
      : undefined,
  });

  // Prevent unhandled Pool 'error' crashes when Neon/cloud Postgres closes idle TCP/SSL sockets
  pool.on('error', (err) => {
    console.error('[pg-pool] Idle client error (connection discarded):', err?.message || err);
  });

  return {
    query: async (text, params) => {
      try {
        return await pool.query(text, params);
      } catch (err) {
        if (isReadOnlyQuery(text) && isTransientConnectionError(err)) {
          return pool.query(text, params);
        }
        throw err;
      }
    },
    connect: () => pool.connect(),
    end: () => pool.end(),
    rawPool: pool,
  };
}

/**
 * Execute an async callback inside an explicit ACID PostgreSQL transaction.
 */
export async function withTransaction(db, fn) {
  const client = await db.connect();
  let brokenConnection = false;
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Discard broken client rather than returning a dead socket to the pool
      brokenConnection = true;
    }
    throw err;
  } finally {
    client.release(brokenConnection);
  }
}
