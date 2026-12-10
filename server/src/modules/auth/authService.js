import crypto from 'node:crypto';
import argon2 from 'argon2';
import { withTransaction } from '../../db/database.js';
import { ConflictError, UnauthorizedError, ValidationError } from '../../utils/errors.js';
import { recordAuditEvent } from '../audit/auditService.js';

const ARGON2_OPTS = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 1,
};

// Pre-computed dummy Argon2id hash for constant-time missing-user login checks
let dummyHashPromise = null;
function getDummyHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash('dummy-timing-guard-password-123', ARGON2_OPTS);
  }
  return dummyHashPromise;
}

export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function validatePasswordStrength(password) {
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    throw new ValidationError('Password must be between 8 and 128 characters.');
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new ValidationError('Password must contain at least one letter and one number.');
  }
}

async function createSessionForUser(client, userId, ttlHours) {
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const csrfSecret = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000);

  await client.query(
    `INSERT INTO sessions (user_id, token_hash, csrf_secret, expires_at)
     VALUES ($1, $2, $3, $4)`,
    [userId, tokenHash, csrfSecret, expiresAt],
  );

  return { rawToken, csrfSecret, expiresAt };
}

export async function registerUser(db, config, { email, password, displayName = '', ipAddress = null }) {
  const normEmail = normalizeEmail(email);
  validatePasswordStrength(password);

  const existing = await db.query('SELECT id FROM users WHERE email = $1', [normEmail]);
  if (existing.rows.length > 0) {
    throw new ConflictError('An account with this email already exists.');
  }

  const passwordHash = await argon2.hash(password, ARGON2_OPTS);
  const cleanName = String(displayName || '').trim().slice(0, 80);

  return withTransaction(db, async (client) => {
    const userRes = await client.query(
      `INSERT INTO users (email, display_name, password_hash)
       VALUES ($1, $2, $3)
       RETURNING id, email, display_name, email_verified, created_at`,
      [normEmail, cleanName || normEmail.split('@')[0], passwordHash],
    );
    const user = userRes.rows[0];
    const session = await createSessionForUser(client, user.id, config.sessionTtlHours);

    await recordAuditEvent(client, {
      userId: user.id,
      eventType: 'user.register',
      resourceType: 'user',
      resourceId: user.id,
      ipAddress,
    });

    return { user, session };
  });
}

export async function loginUser(db, config, { email, password, ipAddress = null }) {
  const normEmail = normalizeEmail(email);
  const userRes = await db.query(
    `SELECT id, email, display_name, password_hash, email_verified, created_at
     FROM users
     WHERE email = $1`,
    [normEmail],
  );

  if (userRes.rows.length === 0) {
    // Perform dummy verify to equalize response timing
    const dummy = await getDummyHash();
    await argon2.verify(dummy, String(password || '')).catch(() => false);
    throw new UnauthorizedError('Invalid email or password.');
  }

  const userRow = userRes.rows[0];
  const ok = await argon2.verify(userRow.password_hash, String(password || ''));
  if (!ok) {
    await recordAuditEvent(db, {
      userId: userRow.id,
      eventType: 'user.login_failed',
      resourceType: 'user',
      resourceId: userRow.id,
      ipAddress,
    });
    throw new UnauthorizedError('Invalid email or password.');
  }

  const session = await withTransaction(db, async (client) => {
    const created = await createSessionForUser(client, userRow.id, config.sessionTtlHours);
    await recordAuditEvent(client, {
      userId: userRow.id,
      eventType: 'user.login',
      resourceType: 'user',
      resourceId: userRow.id,
      ipAddress,
    });
    return created;
  });

  const user = {
    id: userRow.id,
    email: userRow.email,
    display_name: userRow.display_name,
    email_verified: userRow.email_verified,
    created_at: userRow.created_at,
  };

  return { user, session };
}

export async function getSessionAndUser(db, rawToken) {
  if (!rawToken) return null;
  const tokenHash = hashToken(rawToken);
  const res = await db.query(
    `SELECT s.id AS session_id, s.csrf_secret, s.expires_at,
            u.id AS user_id, u.email, u.display_name, u.email_verified, u.created_at
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token_hash = $1
       AND s.revoked_at IS NULL
       AND s.expires_at > NOW()`,
    [tokenHash],
  );
  if (res.rows.length === 0) return null;
  const row = res.rows[0];
  return {
    session: {
      id: row.session_id,
      csrfSecret: row.csrf_secret,
      expiresAt: row.expires_at,
    },
    user: {
      id: row.user_id,
      email: row.email,
      display_name: row.display_name,
      email_verified: row.email_verified,
      created_at: row.created_at,
    },
  };
}

export async function revokeSession(db, sessionId, userId, ipAddress = null) {
  await db.query('UPDATE sessions SET revoked_at = NOW() WHERE id = $1', [sessionId]);
  if (userId) {
    await recordAuditEvent(db, {
      userId,
      eventType: 'user.logout',
      resourceType: 'session',
      resourceId: sessionId,
      ipAddress,
    });
  }
}

export async function revokeAllUserSessions(db, userId, ipAddress = null) {
  await db.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
  await recordAuditEvent(db, {
    userId,
    eventType: 'user.logout_all',
    resourceType: 'user',
    resourceId: userId,
    ipAddress,
  });
}

export async function changeUserPassword(db, config, { userId, currentPassword, newPassword, ipAddress = null }) {
  validatePasswordStrength(newPassword);

  const res = await db.query('SELECT id, password_hash FROM users WHERE id = $1', [userId]);
  if (res.rows.length === 0) {
    throw new UnauthorizedError('User not found.');
  }

  const valid = await argon2.verify(res.rows[0].password_hash, String(currentPassword || ''));
  if (!valid) {
    throw new UnauthorizedError('Current password is incorrect.');
  }

  const nextHash = await argon2.hash(newPassword, ARGON2_OPTS);

  return withTransaction(db, async (client) => {
    await client.query(
      'UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2',
      [nextHash, userId],
    );
    // Invalidate all existing sessions and issue a fresh rotated session
    await client.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);
    const newSession = await createSessionForUser(client, userId, config.sessionTtlHours);

    await recordAuditEvent(client, {
      userId,
      eventType: 'user.password_change',
      resourceType: 'user',
      resourceId: userId,
      ipAddress,
    });

    return { session: newSession };
  });
}

export async function createPasswordResetToken(db, { email, ipAddress = null }) {
  const normEmail = normalizeEmail(email);
  const res = await db.query('SELECT id FROM users WHERE email = $1', [normEmail]);
  if (res.rows.length === 0) {
    return null;
  }

  const userId = res.rows[0].id;
  const rawToken = crypto.randomBytes(32).toString('base64url');
  const tokenHash = hashToken(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000);

  await db.query(
    `INSERT INTO auth_tokens (user_id, purpose, token_hash, expires_at)
     VALUES ($1, 'password_reset', $2, $3)`,
    [userId, tokenHash, expiresAt],
  );

  await recordAuditEvent(db, {
    userId,
    eventType: 'user.password_reset_requested',
    resourceType: 'user',
    resourceId: userId,
    ipAddress,
  });

  return { rawToken, userId, expiresAt };
}

export async function resetPasswordWithToken(db, { token, newPassword, ipAddress = null }) {
  validatePasswordStrength(newPassword);
  const tokenHash = hashToken(token);

  return withTransaction(db, async (client) => {
    const tokenRes = await client.query(
      `SELECT id, user_id
       FROM auth_tokens
       WHERE token_hash = $1
         AND purpose = 'password_reset'
         AND used_at IS NULL
         AND expires_at > NOW()`,
      [tokenHash],
    );
    if (tokenRes.rows.length === 0) {
      throw new ValidationError('Password reset token is invalid or has expired.');
    }

    const { id: tokenId, user_id: userId } = tokenRes.rows[0];
    const nextHash = await argon2.hash(newPassword, ARGON2_OPTS);

    await client.query('UPDATE users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [nextHash, userId]);
    await client.query('UPDATE auth_tokens SET used_at = NOW() WHERE id = $1', [tokenId]);
    await client.query('UPDATE sessions SET revoked_at = NOW() WHERE user_id = $1 AND revoked_at IS NULL', [userId]);

    await recordAuditEvent(client, {
      userId,
      eventType: 'user.password_reset',
      resourceType: 'user',
      resourceId: userId,
      ipAddress,
    });

    return { userId };
  });
}
