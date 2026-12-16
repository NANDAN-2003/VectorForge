import { createPgliteDatabase, runMigrations } from '../src/db/database.js';

/**
 * Creates an in-process PostgreSQL test database using PGlite,
 * executing the exact SQL migrations from server/src/db/migrations/.
 */
export async function createTestPgDb() {
  const adapter = await createPgliteDatabase();
  await runMigrations(adapter);
  return adapter;
}
