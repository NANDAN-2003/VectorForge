import { loadConfig } from '../config.js';
import { connectDatabaseWithMigrations } from './database.js';
import { formatErrorMessage } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

async function main() {
  const config = loadConfig();
  const { db, driver } = await connectDatabaseWithMigrations(config);
  try {
    logger.info('Database migrations applied successfully.', { dbDriver: driver });
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('Migration failed:', formatErrorMessage(err));
  process.exit(1);
});
