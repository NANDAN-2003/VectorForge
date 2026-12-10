import express from 'express';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { createAuthMiddleware, requireCsrf } from '../auth/authMiddleware.js';
import { validateUuid } from '../projects/projectValidation.js';
import {
  createProjectSnapshot,
  getProjectVersion,
  listProjectVersions,
  restoreProjectVersion,
} from './versionService.js';

const snapshotSchema = z.object({
  label: z.string().max(120).optional(),
});

export function createVersionRouter(db) {
  const router = express.Router({ mergeParams: true });
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);
  router.use(requireCsrf);

  router.get('/', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const versions = await listProjectVersions(db, req.user.id, projectId);
      res.json({ versions });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const parsed = snapshotSchema.safeParse(req.body || {});
      if (!parsed.success) {
        throw new ValidationError('Invalid snapshot payload.');
      }
      const version = await createProjectSnapshot(db, req.user.id, projectId, {
        label: parsed.data.label,
        ipAddress: req.ip,
      });
      res.status(201).json({ version });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:versionId', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const versionId = validateUuid(req.params.versionId, 'versionId');
      const version = await getProjectVersion(db, req.user.id, projectId, versionId);
      res.json({ version });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:versionId/restore', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const versionId = validateUuid(req.params.versionId, 'versionId');
      const result = await restoreProjectVersion(db, req.user.id, projectId, versionId, {
        ipAddress: req.ip,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
