import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { logger } from '../../utils/logger.js';
import {
  clearAuthCookies,
  createAuthMiddleware,
  requireCsrf,
  setAuthCookies,
} from './authMiddleware.js';
import {
  changeUserPassword,
  createPasswordResetToken,
  loginUser,
  registerUser,
  resetPasswordWithToken,
  revokeAllUserSessions,
  revokeSession,
} from './authService.js';

const registerSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z.string().max(80).optional(),
});

const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128),
});

const forgotPasswordSchema = z.object({
  email: z.string().email().max(254),
});

const resetPasswordSchema = z.object({
  token: z.string().min(10).max(256),
  newPassword: z.string().min(8).max(128),
});

function parseBody(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ValidationError('Invalid request payload.', result.error.flatten().fieldErrors);
  }
  return result.data;
}

export function createAuthRouter(db, config) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(db);

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: config.isTest ? 1000 : 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: { code: 'RATE_LIMITED', message: 'Too many authentication attempts. Please try again later.' } },
  });

  router.post('/register', authLimiter, async (req, res, next) => {
    try {
      const payload = parseBody(registerSchema, req.body);
      const { user, session } = await registerUser(db, config, {
        ...payload,
        ipAddress: req.ip,
      });
      setAuthCookies(res, config, session);
      res.status(201).json({ user, csrfToken: session.csrfSecret });
    } catch (err) {
      next(err);
    }
  });

  router.post('/login', authLimiter, async (req, res, next) => {
    try {
      const payload = parseBody(loginSchema, req.body);
      const { user, session } = await loginUser(db, config, {
        ...payload,
        ipAddress: req.ip,
      });
      setAuthCookies(res, config, session);
      res.status(200).json({ user, csrfToken: session.csrfSecret });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({
      user: req.user,
      csrfToken: req.session.csrfSecret,
    });
  });

  router.post('/logout', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      await revokeSession(db, req.session.id, req.user.id, req.ip);
      clearAuthCookies(res, config);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout-all', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      await revokeAllUserSessions(db, req.user.id, req.ip);
      clearAuthCookies(res, config);
      res.json({ ok: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/change-password', requireAuth, requireCsrf, async (req, res, next) => {
    try {
      const payload = parseBody(changePasswordSchema, req.body);
      const { session } = await changeUserPassword(db, config, {
        userId: req.user.id,
        ...payload,
        ipAddress: req.ip,
      });
      setAuthCookies(res, config, session);
      res.json({ ok: true, csrfToken: session.csrfSecret });
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', authLimiter, async (req, res, next) => {
    try {
      const payload = parseBody(forgotPasswordSchema, req.body);
      const issued = await createPasswordResetToken(db, {
        email: payload.email,
        ipAddress: req.ip,
      });
      if (issued && config.nodeEnv === 'development') {
        logger.info('Development password reset token issued (SMTP not configured)', {
          userId: issued.userId,
          resetTokenPreview: issued.rawToken,
        });
      }
      // Generic response prevents email enumeration
      res.json({
        message: 'If an account with that email exists, password reset instructions have been issued.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/reset-password', authLimiter, async (req, res, next) => {
    try {
      const payload = parseBody(resetPasswordSchema, req.body);
      await resetPasswordWithToken(db, {
        ...payload,
        ipAddress: req.ip,
      });
      res.json({ ok: true, message: 'Password has been reset. Please log in with your new password.' });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
