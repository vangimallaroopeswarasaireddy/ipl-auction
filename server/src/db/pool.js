import pg from 'pg';

const { Pool } = pg;

export function createPgPool(config) {
  const pool = new Pool({
    connectionString: config.databaseUrl,
    max: config.dbPoolMax || 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ssl: config.databaseSsl
      ? { rejectUnauthorized: Boolean(config.databaseSslRejectUnauthorized) }
      : undefined,
  });

  return {
    query: (text, params) => pool.query(text, params),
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
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback failure on dropped connection
    }
    throw err;
  } finally {
    client.release();
  }
}
