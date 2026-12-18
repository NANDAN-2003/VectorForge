import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS_DIR = path.join(__dirname, 'migrations');
const CONNECTION_ERROR_CODES = new Set(['ECONNREFUSED', 'ETIMEDOUT', 'ENOTFOUND', 'ECONNRESET']);

export function createPgDatabase(databaseUrl, { connectionTimeoutMillis = 5000 } = {}) {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    max: process.env.VERCEL === '1' ? 10 : 15,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis,
  });

  if (process.env.VERCEL === '1') {
    import('@vercel/functions')
      .then(({ attachDatabasePool }) => attachDatabasePool(pool))
      .catch(() => {});
  }

  return {
    query: (text, params) => pool.query(text, params),
    connect: () => pool.connect(),
    close: () => pool.end(),
  };
}

function isConnectionError(err) {
  if (!err) return false;
  if (CONNECTION_ERROR_CODES.has(err.code)) return true;
  if (Array.isArray(err.errors)) {
    return err.errors.some((item) => isConnectionError(item));
  }
  return false;
}

/**
 * Creates a pg-compatible database adapter backed by PGlite (in-memory when dataDir is omitted).
 * Serializes queries and transactions so concurrent HTTP requests never interleave on the single WASM connection.
 */
export async function createPgliteDatabase(dataDir = undefined) {
  const pglitePkg = '@electric-sql/pglite';
  const { PGlite } = await import(/* @vite-ignore */ pglitePkg);
  if (dataDir) {
    await fs.mkdir(dataDir, { recursive: true });
  }
  const pglite = dataDir ? new PGlite(dataDir) : new PGlite();

  let mutex = Promise.resolve();
  async function acquireLock() {
    let releaseCurrent;
    const next = new Promise((resolve) => {
      releaseCurrent = resolve;
    });
    const prev = mutex;
    mutex = mutex.then(() => next);
    await prev;
    let released = false;
    return () => {
      if (!released) {
        released = true;
        releaseCurrent();
      }
    };
  }

  function execOrQuery(text, params) {
    // PGlite uses .exec for multi-statement migration scripts (when params is omitted)
    // and .query for parameterized SQL statements.
    if (params === undefined && text.includes(';') && !text.trim().toUpperCase().startsWith('SELECT')) {
      return pglite.exec(text).then(() => ({ rows: [] }));
    }
    return pglite.query(text, params);
  }

  return {
    async query(text, params) {
      const release = await acquireLock();
      try {
        return await execOrQuery(text, params);
      } finally {
        release();
      }
    },
    async connect() {
      const release = await acquireLock();
      return {
        query: (text, params) => pglite.query(text, params),
        release,
      };
    },
    async close() {
      const release = await acquireLock();
      try {
        await pglite.close();
      } finally {
        release();
      }
    },
  };
}

/**
 * Connects to PostgreSQL and runs migrations, falling back to persistent PGlite in non-production
 * when PostgreSQL is unreachable and dbDriver allows fallback.
 */
export async function connectDatabaseWithMigrations(config) {
  if (config.dbDriver === 'pglite') {
    const db = await createPgliteDatabase(config.pgliteDataDir);
    await runMigrations(db);
    return { db, driver: 'pglite' };
  }

  if (config.isProd && config.hasExplicitDatabaseUrl === false) {
    throw new Error('DATABASE_URL (or POSTGRES_URL) must be set in production.');
  }

  const pgDb = createPgDatabase(config.databaseUrl, {
    connectionTimeoutMillis: config.isProd ? 10000 : 1500,
  });

  try {
    await runMigrations(pgDb);
    return { db: pgDb, driver: 'pg' };
  } catch (err) {
    await pgDb.close().catch(() => {});
    if (config.isProd || config.dbDriver === 'pg' || !isConnectionError(err)) {
      throw err;
    }

    let pgliteDb;
    try {
      pgliteDb = await createPgliteDatabase(config.pgliteDataDir);
    } catch {
      throw err;
    }

    logger.warn('PostgreSQL unreachable; using local persistent PGlite database for development', {
      dataDir: config.pgliteDataDir,
    });
    await runMigrations(pgliteDb);
    return { db: pgliteDb, driver: 'pglite' };
  }
}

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
      // Ignore rollback failures
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function runMigrations(db) {
  await db.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  const files = (await fs.readdir(MIGRATIONS_DIR))
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const existing = await db.query('SELECT 1 FROM schema_migrations WHERE filename = $1', [file]);
    if (existing.rows.length > 0) continue;

    const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
    // Execute migration statements cleanly (compatible with both pg and PGlite)
    await db.query(sql);
    await db.query('INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT (filename) DO NOTHING', [file]);
  }
}
