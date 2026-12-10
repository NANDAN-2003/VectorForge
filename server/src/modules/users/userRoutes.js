import express from 'express';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { listUserAuditEvents, recordAuditEvent } from '../audit/auditService.js';
import { createAuthMiddleware, requireCsrf } from '../auth/authMiddleware.js';

const updateProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80),
});

export function createUserRouter(db) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);
  router.use(requireCsrf);

  router.get('/me', (req, res) => {
    res.json({ user: req.user });
  });

  router.patch('/me', async (req, res, next) => {
    try {
      const parsed = updateProfileSchema.safeParse(req.body || {});
      if (!parsed.success) {
        throw new ValidationError('Invalid profile payload.', parsed.error.flatten().fieldErrors);
      }
      const updated = await db.query(
        `UPDATE users
         SET display_name = $1, updated_at = NOW()
         WHERE id = $2
         RETURNING id, email, display_name, email_verified, created_at`,
        [parsed.data.displayName, req.user.id],
      );
      await recordAuditEvent(db, {
        userId: req.user.id,
        eventType: 'user.profile_update',
        resourceType: 'user',
        resourceId: req.user.id,
        ipAddress: req.ip,
      });
      res.json({ user: updated.rows[0] });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me/audit', async (req, res, next) => {
    try {
      const events = await listUserAuditEvents(db, req.user.id, req.query.limit);
      res.json({ events });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
