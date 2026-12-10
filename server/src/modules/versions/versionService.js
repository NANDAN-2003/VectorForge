import { withTransaction } from '../../db/database.js';
import { NotFoundError } from '../../utils/errors.js';
import { recordAuditEvent } from '../audit/auditService.js';
import { getProjectById } from '../projects/projectService.js';

export async function listProjectVersions(db, userId, projectId) {
  await getProjectById(db, userId, projectId);
  const res = await db.query(
    `SELECT id, project_id, version_number, label, created_by, created_at
     FROM project_versions
     WHERE project_id = $1
     ORDER BY version_number DESC
     LIMIT 50`,
    [projectId],
  );
  return res.rows;
}

export async function getProjectVersion(db, userId, projectId, versionId) {
  await getProjectById(db, userId, projectId);
  const res = await db.query(
    `SELECT id, project_id, version_number, label, document_data, created_by, created_at
     FROM project_versions
     WHERE id = $1 AND project_id = $2`,
    [versionId, projectId],
  );
  if (res.rows.length === 0) {
    throw new NotFoundError('Project version not found.');
  }
  return res.rows[0];
}

export async function createProjectSnapshot(db, userId, projectId, { label = '', ipAddress = null } = {}) {
  return withTransaction(db, async (client) => {
    const projRes = await client.query(
      `SELECT id, name, document_data
       FROM projects
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       FOR UPDATE`,
      [projectId, userId],
    );
    if (projRes.rows.length === 0) {
      throw new NotFoundError('Project not found.');
    }

    const verNumRes = await client.query(
      'SELECT COALESCE(MAX(version_number), 0)::int + 1 AS next_ver FROM project_versions WHERE project_id = $1',
      [projectId],
    );
    const nextVer = verNumRes.rows[0].next_ver;
    const cleanLabel = String(label || '').trim().slice(0, 120) || `Snapshot v${nextVer}`;

    const verRes = await client.query(
      `INSERT INTO project_versions (project_id, version_number, label, document_data, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)
       RETURNING id, project_id, version_number, label, created_by, created_at`,
      [projectId, nextVer, cleanLabel, JSON.stringify(projRes.rows[0].document_data), userId],
    );

    await recordAuditEvent(client, {
      userId,
      eventType: 'project.snapshot',
      resourceType: 'project',
      resourceId: projectId,
      metadata: { versionNumber: nextVer, label: cleanLabel },
      ipAddress,
    });

    return verRes.rows[0];
  });
}

export async function restoreProjectVersion(db, userId, projectId, versionId, { ipAddress = null } = {}) {
  return withTransaction(db, async (client) => {
    const projRes = await client.query(
      `SELECT id, name, document_data, revision
       FROM projects
       WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL
       FOR UPDATE`,
      [projectId, userId],
    );
    if (projRes.rows.length === 0) {
      throw new NotFoundError('Project not found.');
    }
    const project = projRes.rows[0];

    const verRes = await client.query(
      `SELECT id, version_number, label, document_data
       FROM project_versions
       WHERE id = $1 AND project_id = $2`,
      [versionId, projectId],
    );
    if (verRes.rows.length === 0) {
      throw new NotFoundError('Project version not found.');
    }
    const targetVersion = verRes.rows[0];

    // Save a safety snapshot of current state before restoring so no work is lost
    const verNumRes = await client.query(
      'SELECT COALESCE(MAX(version_number), 0)::int + 1 AS next_ver FROM project_versions WHERE project_id = $1',
      [projectId],
    );
    const safetyVerNum = verNumRes.rows[0].next_ver;
    await client.query(
      `INSERT INTO project_versions (project_id, version_number, label, document_data, created_by)
       VALUES ($1, $2, $3, $4::jsonb, $5)`,
      [
        projectId,
        safetyVerNum,
        `Auto-backup before restoring v${targetVersion.version_number}`,
        JSON.stringify(project.document_data),
        userId,
      ],
    );

    const restoredDoc = {
      ...targetVersion.document_data,
      name: targetVersion.document_data?.name || project.name,
    };

    const updatedRes = await client.query(
      `UPDATE projects
       SET name = $1, document_data = $2::jsonb, revision = $3, updated_at = NOW()
       WHERE id = $4 AND user_id = $5
       RETURNING id, user_id, name, document_data, revision, created_at, updated_at`,
      [restoredDoc.name, JSON.stringify(restoredDoc), project.revision + 1, projectId, userId],
    );

    await recordAuditEvent(client, {
      userId,
      eventType: 'project.restore_version',
      resourceType: 'project',
      resourceId: projectId,
      metadata: {
        restoredVersionId: targetVersion.id,
        restoredVersionNumber: targetVersion.version_number,
        backupVersionNumber: safetyVerNum,
      },
      ipAddress,
    });

    return {
      project: updatedRes.rows[0],
      restoredFromVersion: targetVersion.version_number,
    };
  });
}
