import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function buildAllowedOrigins() {
  const origins = new Set();
  if (process.env.CLIENT_ORIGIN) {
    for (const part of process.env.CLIENT_ORIGIN.split(',')) {
      const trimmed = part.trim();
      if (trimmed) origins.add(trimmed);
    }
  }
  for (const host of [
    process.env.VERCEL_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
  ]) {
    if (host) origins.add(`https://${host}`);
  }
  if (origins.size === 0) {
    origins.add('http://localhost:5173');
  }
  return Array.from(origins);
}

export function loadConfig() {
  const isVercel = process.env.VERCEL === '1';
  const nodeEnv = process.env.NODE_ENV || (isVercel ? 'production' : 'development');
  const isProd = nodeEnv === 'production' || process.env.VERCEL_ENV === 'production';
  const sessionSecret = process.env.SESSION_SECRET || (isProd ? '' : 'dev-only-insecure-session-secret-change-me');
  const rawDriver = (process.env.DB_DRIVER || (process.env.USE_PGLITE === 'true' ? 'pglite' : 'auto')).toLowerCase();
  const dbDriver = ['auto', 'pg', 'pglite'].includes(rawDriver) ? rawDriver : 'auto';
  const explicitDatabaseUrl =
    process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL || process.env.POSTGRES_URL || '';
  const allowedOrigins = buildAllowedOrigins();

  if (isProd && (!sessionSecret || sessionSecret.length < 32 || sessionSecret.includes('replace_with'))) {
    throw new Error('SESSION_SECRET must be set to a strong >=32 char secret in production.');
  }

  return {
    nodeEnv,
    isProd,
    isTest: nodeEnv === 'test',
    port: Number(process.env.PORT || 4000),
    databaseUrl: explicitDatabaseUrl || 'postgresql://vectorforge:change_me_local_password@localhost:5432/vectorforge',
    hasExplicitDatabaseUrl: Boolean(explicitDatabaseUrl),
    dbDriver,
    pgliteDataDir: process.env.PGLITE_DATA_DIR || path.resolve(__dirname, '../.pglite'),
    sessionSecret,
    sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 168),
    cookieSecure: process.env.COOKIE_SECURE === 'true' || isProd || isVercel,
    clientOrigin: allowedOrigins[0],
    allowedOrigins,
  };
}
