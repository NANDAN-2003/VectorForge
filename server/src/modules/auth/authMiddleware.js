import crypto from 'node:crypto';
import { ForbiddenError, UnauthorizedError } from '../../utils/errors.js';
import { getSessionAndUser } from './authService.js';

export const SESSION_COOKIE_NAME = 'vf_sid';
export const CSRF_COOKIE_NAME = 'vf_csrf';

export function setAuthCookies(res, config, session) {
  const maxAgeMs = config.sessionTtlHours * 3600 * 1000;
  res.cookie(SESSION_COOKIE_NAME, session.rawToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: maxAgeMs,
  });
  res.cookie(CSRF_COOKIE_NAME, session.csrfSecret, {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
    maxAge: maxAgeMs,
  });
}

export function clearAuthCookies(res, config) {
  res.clearCookie(SESSION_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    httpOnly: false,
    sameSite: 'lax',
    secure: config.cookieSecure,
    path: '/',
  });
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function createAuthMiddleware(db) {
  return async function requireAuth(req, _res, next) {
    try {
      const rawToken = req.cookies?.[SESSION_COOKIE_NAME];
      const loaded = await getSessionAndUser(db, rawToken);
      if (!loaded) {
        return next(new UnauthorizedError('Authentication required.'));
      }
      req.user = loaded.user;
      req.session = loaded.session;
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export function requireCsrf(req, _res, next) {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    return next();
  }
  const headerToken = req.get('x-csrf-token');
  const cookieToken = req.cookies?.[CSRF_COOKIE_NAME];
  const sessionSecret = req.session?.csrfSecret;

  if (
    !timingSafeEqualStr(headerToken, sessionSecret) ||
    !timingSafeEqualStr(cookieToken, sessionSecret)
  ) {
    return next(new ForbiddenError('Invalid or missing CSRF token.'));
  }
  return next();
}
