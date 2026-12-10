import { withTransaction } from '../../db/database.js';
import { ConflictError, NotFoundError } from '../../utils/errors.js';
import { recordAuditEvent } from '../audit/auditService.js';
import { sanitizeSvgServer } from '../svg/svgSanitizer.js';
import { createDefaultDocument } from './projectValidation.js';

export async function listProjects(db, userId, { q = '', sort = 'updated_desc', page = 1, limit = 24 } = {}) {
  const safePage = Math.max(1, Number(page) || 1);
  const safeLimit = Math.max(1, Math.min(60, Number(limit) || 24));
  const offset = (safePage - 1) * safeLimit;
  const search = String(q || '').trim();

  const orderClause =
    sort === 'name_asc'
      ? 'name ASC, updated_at DESC'
      : sort === 'updated_asc'
        ? 'updated_at ASC'
        : 'updated_at DESC';

  const whereParts = ['user_id = $1', 'deleted_at IS NULL'];
  const params = [userId];
  if (search) {
    params.push(`%${search}%`);
    whereParts.push(`name ILIKE $${params.length}`);
  }
  const whereSql = whereParts.join(' AND ');

  const countRes = await db.query(`SELECT COUNT(*)::int AS total FROM projects WHERE ${whereSql}`, params);
  const total = countRes.rows[0]?.total || 0;

  const listParams = [...params, safeLimit, offset];
  const rowsRes = await db.query(
    `SELECT id, user_id, name, document_data, revision, created_at, updated_at
     FROM projects
     WHERE ${whereSql}
     ORDER BY ${orderClause}
     LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
    listParams,
  );

  return {
    items: rowsRes.rows,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export async function getProjectById(db, userId, projectId) {
  const res = await db.query(
    `SELECT id, user_id, name, document_data, revision, created_at, updated_at
     FROM projects
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`,
    [projectId, userId],
  );
  if (res.rows.length === 0) {
    throw new NotFoundError('Project not found.');
  }
  return res.rows[0];
}

export async function createProject(db, userId, { name, documentData, ipAddress = null }) {
  const cleanName = String(name || 'Untitled Design').trim().slice(0, 120) || 'Untitled Design';
  const doc = documentData ? { ...documentData, name: cleanName } : createDefaultDocument(cleanName);

  return withTransaction(db, async (client) => {
    const res = await client.query(
      `INSERT INTO projects (user_id, name, document_data, revision)
       VALUES ($1, $2, $3::jsonb, 1)
       RETURNING id, user_id, name, document_data, revision, created_at, updated_at`,
      [userId, cleanName, JSON.stringify(doc)],
    );
    const project = res.rows[0];

    await client.query(
      `INSERT INTO project_versions (project_id, version_number, label, document_data, created_by)
       VALUES ($1, 1, 'Initial version', $2::jsonb, $3)`,
      [project.id, JSON.stringify(doc), userId],
    );

    await recordAuditEvent(client, {
      userId,
      eventType: 'project.create',
      resourceType: 'project',
      resourceId: project.id,
      metadata: { name: cleanName },
      ipAddress,
    });

    return project;
  });
}

export async function updateProject(db, userId, projectId, {
  name,
  documentData,
  expectedRevision,
  createSnapshot = false,
  snapshotLabel = '',
  ipAddress = null,
}) {
  return withTransaction(db, async (client) => {
    const existingRes = await client.query(
      `SELECT id, user_id, name, document_data, revision, updated_at
       FROM projects
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       FOR UPDATE`,
      [projectId, userId],
    );
    if (existingRes.rows.length === 0) {
      throw new NotFoundError('Project not found.');
    }

    const current = existingRes.rows[0];
    if (expectedRevision !== undefined && Number(expectedRevision) !== current.revision) {
      throw new ConflictError(
        'Project has been updated in another session. Refresh or resolve conflict before overwriting.',
        { serverRevision: current.revision, serverProject: current },
      );
    }

    const nextName =
      name !== undefined
        ? (String(name).trim().slice(0, 120) || current.name)
        : (documentData?.name ? String(documentData.name).trim().slice(0, 120) : current.name);

    const nextDoc = documentData
      ? { ...documentData, name: nextName }
      : { ...current.document_data, name: nextName };

    const nextRevision = current.revision + 1;

    const updatedRes = await client.query(
      `UPDATE projects
       SET name = $1, document_data = $2::jsonb, revision = $3, updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING id, user_id, name, document_data, revision, created_at, updated_at`,
      [nextName, JSON.stringify(nextDoc), nextRevision, projectId, userId],
    );
    const updated = updatedRes.rows[0];

    let createdVersion = null;
    if (createSnapshot) {
      const verNumRes = await client.query(
        'SELECT COALESCE(MAX(version_number), 0)::int + 1 AS next_ver FROM project_versions WHERE project_id = $1',
        [projectId],
      );
      const nextVer = verNumRes.rows[0].next_ver;
      const verRes = await client.query(
        `INSERT INTO project_versions (project_id, version_number, label, document_data, created_by)
         VALUES ($1, $2, $3, $4::jsonb, $5)
         RETURNING id, project_id, version_number, label, created_at`,
        [projectId, nextVer, String(snapshotLabel || '').slice(0, 120) || `Snapshot v${nextVer}`, JSON.stringify(nextDoc), userId],
      );
      createdVersion = verRes.rows[0];
    }

    await recordAuditEvent(client, {
      userId,
      eventType: 'project.update',
      resourceType: 'project',
      resourceId: projectId,
      metadata: { revision: nextRevision, snapshotCreated: Boolean(createSnapshot) },
      ipAddress,
    });

    return { project: updated, createdVersion };
  });
}

export async function duplicateProject(db, userId, projectId, { ipAddress = null } = {}) {
  const source = await getProjectById(db, userId, projectId);
  const copyName = `${source.name} (Copy)`.slice(0, 120);
  const docCopy = structuredClone(source.document_data);
  docCopy.name = copyName;
  return createProject(db, userId, { name: copyName, documentData: docCopy, ipAddress });
}

export async function deleteProject(db, userId, projectId, { ipAddress = null } = {}) {
  return withTransaction(db, async (client) => {
    const res = await client.query(
      `UPDATE projects
       SET deleted_at = NOW(), updated_at = NOW()
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       RETURNING id, name`,
      [projectId, userId],
    );
    if (res.rows.length === 0) {
      throw new NotFoundError('Project not found.');
    }

    await recordAuditEvent(client, {
      userId,
      eventType: 'project.delete',
      resourceType: 'project',
      resourceId: projectId,
      metadata: { name: res.rows[0].name },
      ipAddress,
    });

    return { deletedId: projectId };
  });
}

export async function validateAndSanitizeProjectSvg(db, userId, projectId, { svgText, ipAddress = null }) {
  // Verify ownership first
  await getProjectById(db, userId, projectId);

  try {
    const result = sanitizeSvgServer(svgText);
    await recordAuditEvent(db, {
      userId,
      eventType: 'svg.import_success',
      resourceType: 'project',
      resourceId: projectId,
      metadata: { elementCount: result.elementCount, byteSize: result.byteSize },
      ipAddress,
    });
    return result;
  } catch (err) {
    await recordAuditEvent(db, {
      userId,
      eventType: 'svg.import_rejected',
      resourceType: 'project',
      resourceId: projectId,
      metadata: { reason: err.message },
      ipAddress,
    });
    throw err;
  }
}
