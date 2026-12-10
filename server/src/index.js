import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { createPgDatabase, runMigrations } from './db/database.js';
import { logger } from './utils/logger.js';

async function start() {
  const config = loadConfig();
  const db = createPgDatabase(config.databaseUrl);

  await runMigrations(db);

  const app = createApp(db, config);
  const server = app.listen(config.port, () => {
    logger.info('VectorForge API server listening', {
      port: config.port,
      env: config.nodeEnv,
      clientOrigin: config.clientOrigin,
    });
  });

  const shutdown = async () => {
    logger.info('Shutting down VectorForge API server...');
    server.close(async () => {
      await db.close();
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

start().catch((err) => {
  console.error('Fatal server startup error:', err.message);
  process.exit(1);
});
