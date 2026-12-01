import { getDb } from '../db/database.js';
import { hashToken, redactSensitive } from './cryptoService.js';

export function logAudit({
  userId = null,
  action,
  entityType,
  entityId = null,
  details = null,
  ipAddress = null,
  severity = 'info'
}) {
  try {
    const db = getDb();
    const safeDetails = details ? JSON.stringify(redactSensitive(details)) : null;
    const prev = db.prepare('SELECT entry_hash FROM audit_logs ORDER BY id DESC LIMIT 1').get();
    const prevHash = prev?.entry_hash || 'GENESIS';
    const ts = new Date().toISOString();
    const entryHash = hashToken(`${prevHash}|${ts}|${userId || ''}|${action}|${entityType}|${entityId || ''}|${safeDetails || ''}`);

    db.prepare(
      `INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, ip_address, severity, prev_hash, entry_hash, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      userId,
      action,
      entityType,
      entityId ? String(entityId) : null,
      safeDetails,
      ipAddress,
      severity,
      prevHash,
      entryHash,
      ts
    );
  } catch (err) {
    console.error('Audit log error:', err.message);
  }
}

export function verifyAuditChain() {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, user_id, action, entity_type, entity_id, details, prev_hash, entry_hash, created_at FROM audit_logs ORDER BY id ASC')
    .all();

  let expectedPrev = 'GENESIS';
  for (const r of rows) {
    if (!r.entry_hash) {
      // Legacy rows prior to 002 migration
      expectedPrev = 'GENESIS';
      continue;
    }
    if (r.prev_hash !== expectedPrev) {
      return { valid: false, brokenAtId: r.id, checkedCount: rows.length };
    }
    const recomputed = hashToken(
      `${r.prev_hash}|${r.created_at}|${r.user_id || ''}|${r.action}|${r.entity_type}|${r.entity_id || ''}|${r.details || ''}`
    );
    if (recomputed !== r.entry_hash) {
      return { valid: false, brokenAtId: r.id, checkedCount: rows.length };
    }
    expectedPrev = r.entry_hash;
  }

  return { valid: true, brokenAtId: null, checkedCount: rows.length };
}
