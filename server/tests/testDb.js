import { PGlite } from '@electric-sql/pglite';
import { runMigrations } from '../src/db/database.js';

/**
 * Creates an in-process PostgreSQL test database using PGlite,
 * executing the exact SQL migrations from server/src/db/migrations/.
 */
export async function createTestPgDb() {
  const pg = new PGlite();

  const adapter = {
    async query(text, params) {
      // PGlite uses .exec for multi-statement migration scripts (when params is omitted)
      // and .query for parameterized SQL statements.
      if (params === undefined && text.includes(';') && !text.trim().toUpperCase().startsWith('SELECT')) {
        await pg.exec(text);
        return { rows: [] };
      }
      return pg.query(text, params);
    },
    async connect() {
      return {
        query: (text, params) => pg.query(text, params),
        release: () => {},
      };
    },
    async close() {
      await pg.close();
    },
  };

  await runMigrations(adapter);
  return adapter;
}
