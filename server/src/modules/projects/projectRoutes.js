import express from 'express';
import { z } from 'zod';
import { ValidationError } from '../../utils/errors.js';
import { createAuthMiddleware, requireCsrf } from '../auth/authMiddleware.js';
import {
  createProject,
  deleteProject,
  duplicateProject,
  getProjectById,
  listProjects,
  updateProject,
  validateAndSanitizeProjectSvg,
} from './projectService.js';
import { documentSchema, validateUuid } from './projectValidation.js';

const createProjectSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  documentData: documentSchema.optional(),
});

const updateProjectSchema = z.object({
  name: z.string().min(1).max(120).optional(),
  documentData: documentSchema.optional(),
  expectedRevision: z.number().int().positive().optional(),
  createSnapshot: z.boolean().optional(),
  snapshotLabel: z.string().max(120).optional(),
});

const importSvgSchema = z.object({
  svgText: z.string().min(1),
});

function parseBody(schema, body) {
  const res = schema.safeParse(body);
  if (!res.success) {
    throw new ValidationError('Invalid project payload.', res.error.flatten().fieldErrors);
  }
  return res.data;
}

export function createProjectRouter(db) {
  const router = express.Router();
  const requireAuth = createAuthMiddleware(db);

  router.use(requireAuth);
  router.use(requireCsrf);

  router.get('/', async (req, res, next) => {
    try {
      const result = await listProjects(db, req.user.id, {
        q: req.query.q,
        sort: req.query.sort,
        page: req.query.page,
        limit: req.query.limit,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/', async (req, res, next) => {
    try {
      const payload = parseBody(createProjectSchema, req.body || {});
      const project = await createProject(db, req.user.id, {
        name: payload.name,
        documentData: payload.documentData,
        ipAddress: req.ip,
      });
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const project = await getProjectById(db, req.user.id, projectId);
      res.json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.put('/:id', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const payload = parseBody(updateProjectSchema, req.body || {});
      const result = await updateProject(db, req.user.id, projectId, {
        ...payload,
        ipAddress: req.ip,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/duplicate', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const project = await duplicateProject(db, req.user.id, projectId, { ipAddress: req.ip });
      res.status(201).json({ project });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/:id', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const result = await deleteProject(db, req.user.id, projectId, { ipAddress: req.ip });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/import-svg', async (req, res, next) => {
    try {
      const projectId = validateUuid(req.params.id, 'projectId');
      const payload = parseBody(importSvgSchema, req.body || {});
      const result = await validateAndSanitizeProjectSvg(db, req.user.id, projectId, {
        svgText: payload.svgText,
        ipAddress: req.ip,
      });
      res.json(result);
    } catch (err) {
      next(err);
    }
  });

  return router;
}
