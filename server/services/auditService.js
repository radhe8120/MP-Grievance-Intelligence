import { getDb } from '../db/database.js';

export function logAudit({ userId = null, action, entityType, entityId = null, details = null, ipAddress = null }) {
  try {
    const db = getDb();
    db.prepare(
      'INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      userId,
      action,
      entityType,
      entityId ? String(entityId) : null,
      details ? JSON.stringify(details) : null,
      ipAddress
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}
