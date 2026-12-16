import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export function loadConfig() {
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProd = nodeEnv === 'production';
  const sessionSecret = process.env.SESSION_SECRET || (isProd ? '' : 'dev-only-insecure-session-secret-change-me');
  const rawDriver = (process.env.DB_DRIVER || (process.env.USE_PGLITE === 'true' ? 'pglite' : 'auto')).toLowerCase();
  const dbDriver = ['auto', 'pg', 'pglite'].includes(rawDriver) ? rawDriver : 'auto';

  if (isProd && (!sessionSecret || sessionSecret.length < 32 || sessionSecret.includes('replace_with'))) {
    throw new Error('SESSION_SECRET must be set to a strong >=32 char secret in production.');
  }

  return {
    nodeEnv,
    isProd,
    isTest: nodeEnv === 'test',
    port: Number(process.env.PORT || 4000),
    databaseUrl: process.env.DATABASE_URL || 'postgresql://vectorforge:change_me_local_password@localhost:5432/vectorforge',
    dbDriver,
    pgliteDataDir: process.env.PGLITE_DATA_DIR || path.resolve(__dirname, '../.pglite'),
    sessionSecret,
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 168),
    cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd,
    clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  };
}
