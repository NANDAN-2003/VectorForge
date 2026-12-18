import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { createAuthRouter } from './modules/auth/authRoutes.js';
import { createProjectRouter } from './modules/projects/projectRoutes.js';
import { createUserRouter } from './modules/users/userRoutes.js';
import { createVersionRouter } from './modules/versions/versionRoutes.js';
import { errorMiddleware } from './utils/errors.js';

export function createApp(db, config) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  const allowedOrigins = config.allowedOrigins?.length ? config.allowedOrigins : [config.clientOrigin];

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'", ...allowedOrigins],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"],
        },
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          return callback(null, true);
        }
        return callback(null, false);
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-CSRF-Token'],
    }),
  );

  app.use(cookieParser());
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await db.query('SELECT 1');
      res.json({ status: 'ok', database: 'connected', timestamp: new Date().toISOString() });
    } catch {
      res.status(503).json({ status: 'degraded', database: 'disconnected' });
    }
  });

  app.use('/api/auth', createAuthRouter(db, config));
  app.use('/api/users', createUserRouter(db));
  app.use('/api/projects', createProjectRouter(db));
  app.use('/api/projects/:id/versions', createVersionRouter(db));

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'API route not found.' } });
  });

  app.use(errorMiddleware);

  return app;
}
