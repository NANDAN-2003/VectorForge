import { createApp } from '../server/src/app.js';
import { loadConfig } from '../server/src/config.js';
import { createPgDatabase, runMigrations } from '../server/src/db/database.js';
import { formatErrorMessage } from '../server/src/utils/errors.js';
import { logger } from '../server/src/utils/logger.js';

let appPromise;

function getApp() {
  if (!appPromise) {
    appPromise = (async () => {
      const config = loadConfig();
      if (!config.hasExplicitDatabaseUrl) {
        throw new Error('DATABASE_URL (or POSTGRES_URL) must be configured in Vercel environment variables.');
      }
      const db = createPgDatabase(config.databaseUrl, { connectionTimeoutMillis: 10000 });
      try {
        await runMigrations(db);
      } catch (err) {
        await db.close().catch(() => {});
        throw err;
      }
      return createApp(db, config);
    })().catch((err) => {
      logger.error('Failed to initialize VectorForge API handler', {
        errorMessage: formatErrorMessage(err),
        code: err?.code,
        stack: err?.stack,
      });
      appPromise = undefined;
      throw err;
    });
  }
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
