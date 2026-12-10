export async function recordAuditEvent(db, {
  userId = null,
  eventType,
  resourceType = 'system',
  resourceId = null,
  metadata = {},
  ipAddress = null,
}) {
  await db.query(
    `INSERT INTO audit_events (user_id, event_type, resource_type, resource_id, metadata, ip_address)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6)`,
    [userId, eventType, resourceType, resourceId, JSON.stringify(metadata || {}), ipAddress],
  );
}

export async function listUserAuditEvents(db, userId, limit = 30) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 30));
  const res = await db.query(
    `SELECT id, event_type, resource_type, resource_id, metadata, ip_address, created_at
     FROM audit_events
     WHERE user_id = $1
     ORDER BY created_at DESC
     LIMIT $2`,
    [userId, safeLimit],
  );
  return res.rows;
}
