import { loadConfig } from '../config.js';
import { createPgDatabase, runMigrations } from './database.js';
import { logger } from '../utils/logger.js';

async function main() {
  const config = loadConfig();
  const db = createPgDatabase(config.databaseUrl);
  try {
    await runMigrations(db);
    logger.info('Database migrations applied successfully.');
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
