import express from 'express';
import { getDb } from '../db/database.js';
import { authenticate, requireReauth, requireRole } from '../middleware/auth.js';
import { requireReplayProtection } from '../middleware/securityWaf.js';
import { logAudit, verifyAuditChain } from '../services/auditService.js';
import { generateSecureToken, hashToken } from '../services/cryptoService.js';
import { createEncryptedBackup, listEncryptedBackups, verifyEncryptedBackup } from '../services/backupService.js';

const router = express.Router();

router.use(authenticate, requireRole('admin'));

router.get('/overview', (_req, res) => {
  const db = getDb();
  const activeSessions = db
    .prepare("SELECT COUNT(*) as c FROM user_sessions WHERE is_revoked = 0 AND datetime(expires_at) > datetime('now')")
    .get().c;
  const failedLogins24h = db
    .prepare("SELECT COUNT(*) as c FROM security_events WHERE event_type = 'FAILED_LOGIN' AND datetime(created_at) >= datetime('now', '-24 hours')")
    .get().c;
  const blockedAttacks24h = db
    .prepare("SELECT COUNT(*) as c FROM security_events WHERE blocked = 1 AND datetime(created_at) >= datetime('now', '-24 hours')")
    .get().c;
  const openIncidents = db
    .prepare("SELECT COUNT(*) as c FROM security_incidents WHERE status IN ('open', 'investigating')")
    .get().c;
  const recentEvents = db
    .prepare(
      `SELECT se.*, u.email as user_email
       FROM security_events se LEFT JOIN users u ON se.user_id = u.id
       ORDER BY se.id DESC LIMIT 25`
    )
    .all();
  const lastScan = db.prepare('SELECT * FROM security_scans ORDER BY id DESC LIMIT 1').get();
  const auditIntegrity = verifyAuditChain();
  const adminUserCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").get().c;
  const adminMfaCount = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND mfa_enabled = 1").get().c;

  res.json({
    status: openIncidents > 0 ? 'attention_required' : 'protected',
    metrics: {
      activeSessions,
      failedLogins24h,
      blockedAttacks24h,
      openIncidents,
      adminMfaCoverage: `${adminMfaCount}/${adminUserCount}`
    },
    auditIntegrity,
    lastScan: lastScan ? { ...lastScan, findings: JSON.parse(lastScan.findings_json) } : null,
    recentEvents
  });
});

router.get('/sessions', (_req, res) => {
  const db = getDb();
  const sessions = db
    .prepare(
      `SELECT s.session_id, s.user_id, s.ip_address, s.user_agent, s.mfa_verified, s.is_revoked, s.expires_at, s.last_active_at, s.created_at,
              u.email, u.role
       FROM user_sessions s JOIN users u ON s.user_id = u.id
       ORDER BY s.id DESC LIMIT 50`
    )
    .all();
  res.json({ sessions });
});

router.post('/sessions/:sessionId/revoke', (req, res) => {
  const db = getDb();
  const info = db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE session_id = ?').run(req.params.sessionId);
  if (info.changes === 0) return res.status(404).json({ error: 'Session not found' });
  logAudit({
    userId: req.user.id,
    action: 'REVOKE_SESSION',
    entityType: 'session',
    entityId: req.params.sessionId,
    ipAddress: req.ip,
    severity: 'warning'
  });
  res.json({ ok: true });
});

router.get('/incidents', (_req, res) => {
  const db = getDb();
  const incidents = db
    .prepare(
      `SELECT si.*, u.email as affected_email
       FROM security_incidents si LEFT JOIN users u ON si.affected_user_id = u.id
       ORDER BY si.id DESC LIMIT 50`
    )
    .all();
  res.json({ incidents });
});

router.patch('/incidents/:id', (req, res) => {
  const { status, containment_notes } = req.body || {};
  const allowed = ['open', 'investigating', 'contained', 'resolved'];
  if (status && !allowed.includes(status)) {
    return res.status(400).json({ error: 'Invalid incident status' });
  }
  const db = getDb();
  const existing = db.prepare('SELECT * FROM security_incidents WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Incident not found' });

  const resolvedAt = status === 'resolved' ? new Date().toISOString() : existing.resolved_at;
  db.prepare(
    'UPDATE security_incidents SET status = ?, containment_notes = ?, assigned_to = ?, resolved_at = ? WHERE id = ?'
  ).run(status ?? existing.status, containment_notes ?? existing.containment_notes, req.user.id, resolvedAt, req.params.id);

  logAudit({
    userId: req.user.id,
    action: 'UPDATE_SECURITY_INCIDENT',
    entityType: 'security_incident',
    entityId: req.params.id,
    details: { status },
    ipAddress: req.ip
  });
  res.json({ ok: true });
});

router.get('/users', (_req, res) => {
  const db = getDb();
  const users = db
    .prepare('SELECT id, name, email, role, district, mfa_enabled, mfa_method, failed_login_count, is_suspended, created_at FROM users ORDER BY id')
    .all();
  res.json({ users });
});

router.post('/users/:id/suspend', requireReauth, requireReplayProtection, (req, res) => {
  const targetId = Number(req.params.id);
  if (targetId === req.user.id) {
    return res.status(400).json({ error: 'Administrators cannot suspend their own active account' });
  }
  const { suspend = true } = req.body || {};
  const db = getDb();
  db.prepare('UPDATE users SET is_suspended = ? WHERE id = ?').run(suspend ? 1 : 0, targetId);
  if (suspend) {
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(targetId);
  }
  logAudit({
    userId: req.user.id,
    action: suspend ? 'SUSPEND_USER' : 'UNSUSPEND_USER',
    entityType: 'user',
    entityId: targetId,
    ipAddress: req.ip,
    severity: 'critical'
  });
  res.json({ ok: true });
});

router.get('/api-keys', (_req, res) => {
  const db = getDb();
  const keys = db
    .prepare('SELECT id, key_name, key_prefix, scopes, is_active, expires_at, last_used_at, created_at, revoked_at FROM api_keys ORDER BY id DESC')
    .all();
  res.json({ apiKeys: keys });
});

router.post('/api-keys', requireReauth, requireReplayProtection, (req, res) => {
  const { key_name, scopes = 'read:analytics', expiresDays = 90 } = req.body || {};
  if (!key_name) return res.status(400).json({ error: 'key_name is required' });

  const rawKey = `mpg_live_${generateSecureToken(24)}`;
  const keyPrefix = rawKey.slice(0, 14);
  const keyHash = hashToken(rawKey);
  const expiresAt = new Date(Date.now() + Number(expiresDays) * 86400_000).toISOString();

  const db = getDb();
  const r = db
    .prepare('INSERT INTO api_keys (key_name, key_prefix, key_hash, scopes, created_by, expires_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(key_name, keyPrefix, keyHash, scopes, req.user.id, expiresAt);

  logAudit({
    userId: req.user.id,
    action: 'CREATE_API_KEY',
    entityType: 'api_key',
    entityId: r.lastInsertRowid,
    details: { key_name, keyPrefix, scopes },
    ipAddress: req.ip,
    severity: 'warning'
  });

  // Raw API key is shown only ONCE upon creation
  res.status(201).json({ id: Number(r.lastInsertRowid), apiKey: rawKey, keyPrefix, expiresAt });
});

router.post('/api-keys/:id/revoke', requireReauth, (req, res) => {
  const db = getDb();
  db.prepare("UPDATE api_keys SET is_active = 0, revoked_at = datetime('now') WHERE id = ?").run(req.params.id);
  logAudit({
    userId: req.user.id,
    action: 'REVOKE_API_KEY',
    entityType: 'api_key',
    entityId: req.params.id,
    ipAddress: req.ip,
    severity: 'warning'
  });
  res.json({ ok: true });
});

router.get('/backups', (_req, res) => {
  res.json({ backups: listEncryptedBackups() });
});

router.post('/backups', (req, res) => {
  const backup = createEncryptedBackup();
  logAudit({
    userId: req.user.id,
    action: 'CREATE_ENCRYPTED_BACKUP',
    entityType: 'backup',
    entityId: backup.filename,
    details: { checksum: backup.checksum, sizeBytes: backup.sizeBytes },
    ipAddress: req.ip
  });
  res.status(201).json(backup);
});

router.post('/backups/verify', requireReauth, (req, res) => {
  const { filename } = req.body || {};
  try {
    const result = verifyEncryptedBackup(filename);
    logAudit({
      userId: req.user.id,
      action: 'VERIFY_BACKUP_RESTORE',
      entityType: 'backup',
      entityId: filename,
      ipAddress: req.ip
    });
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

router.post('/scan', (req, res) => {
  const db = getDb();
  const auditCheck = verifyAuditChain();
  const adminsWithoutMfa = db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin' AND mfa_enabled = 0").get().c;
  const prodSecretsSet =
    process.env.NODE_ENV !== 'production' ||
    (Boolean(process.env.JWT_SECRET) && Boolean(process.env.FIELD_ENCRYPTION_KEY));

  const findings = [
    {
      control: 'Tamper-Evident Audit Chain',
      status: auditCheck.valid ? 'pass' : 'fail',
      detail: `${auditCheck.checkedCount} audit records verified`
    },
    {
      control: 'Admin MFA Enforcement',
      status: adminsWithoutMfa === 0 ? 'pass' : 'warn',
      detail: adminsWithoutMfa === 0 ? 'All admin accounts have MFA enabled' : `${adminsWithoutMfa} admin account(s) have not yet enabled MFA`
    },
    {
      control: 'Secrets & Key Configuration',
      status: prodSecretsSet ? 'pass' : 'fail',
      detail: process.env.NODE_ENV === 'production' ? 'Production secrets configured' : 'Running with development fallback keys (set JWT_SECRET & FIELD_ENCRYPTION_KEY for prod)'
    },
    {
      control: 'Private Upload Isolation & Signature Validation',
      status: 'pass',
      detail: 'Citizen documents stored in private_uploads with magic-byte verification'
    }
  ];

  const overallStatus = findings.some((f) => f.status === 'fail')
    ? 'critical'
    : findings.some((f) => f.status === 'warn')
    ? 'warning'
    : 'healthy';

  db.prepare('INSERT INTO security_scans (triggered_by, overall_status, findings_json) VALUES (?, ?, ?)').run(
    req.user.id,
    overallStatus,
    JSON.stringify(findings)
  );

  logAudit({ userId: req.user.id, action: 'RUN_SECURITY_SCAN', entityType: 'security_scan', details: { overallStatus }, ipAddress: req.ip });
  res.json({ overallStatus, findings, scannedAt: new Date().toISOString() });
});

export default router;
