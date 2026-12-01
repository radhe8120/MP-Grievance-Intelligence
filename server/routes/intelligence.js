import express from 'express';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { classifyComplaint } from '../services/aiClassifier.js';
import { logAudit } from '../services/auditService.js';

const router = express.Router();

router.post('/classify', (req, res) => {
  const { title = '', description = '', district = '' } = req.body || {};
  if (!title.trim() && !description.trim()) {
    return res.status(400).json({ error: 'Provide title or description for classification' });
  }
  const result = classifyComplaint({ title, description, district });
  res.json(result);
});

router.get('/clusters', (req, res) => {
  const db = getDb();
  const clusters = db
    .prepare(
      `SELECT rc.*, d.name_en as department_name, d.name_hi as department_name_hi
       FROM root_cause_clusters rc
       LEFT JOIN departments d ON rc.department_id = d.id
       ORDER BY rc.complaint_count DESC`
    )
    .all();
  res.json({ clusters });
});

router.patch('/clusters/:id/verify', authenticate, requireRole('officer', 'admin'), (req, res) => {
  const { verification_status } = req.body || {};
  const allowed = ['ai_hypothesis', 'under_investigation', 'confirmed', 'dismissed'];
  if (!allowed.includes(verification_status)) {
    return res.status(400).json({ error: 'Invalid verification_status' });
  }
  const db = getDb();
  db.prepare("UPDATE root_cause_clusters SET verification_status = ?, verified_by = ?, updated_at = datetime('now') WHERE id = ?").run(
    verification_status,
    req.user.id,
    req.params.id
  );
  logAudit({ userId: req.user.id, action: 'VERIFY_CLUSTER', entityType: 'root_cause_cluster', entityId: req.params.id, details: { verification_status }, ipAddress: req.ip });
  res.json({ ok: true });
});

router.get('/interventions', authenticate, requireRole('officer', 'admin'), (req, res) => {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT i.*, d.name_en as department_name, rc.cluster_code
       FROM interventions i
       LEFT JOIN departments d ON i.department_id = d.id
       LEFT JOIN root_cause_clusters rc ON i.cluster_id = rc.id
       ORDER BY i.id DESC`
    )
    .all();
  res.json({ interventions: rows });
});

router.post('/interventions', authenticate, requireRole('officer', 'admin'), (req, res) => {
  const { cluster_id, title, description, department_id, district } = req.body || {};
  if (!title || !description) {
    return res.status(400).json({ error: 'Title and description are required' });
  }
  const db = getDb();
  const resInsert = db
    .prepare(
      'INSERT INTO interventions (cluster_id, title, description, department_id, district, assigned_officer_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(cluster_id || null, title, description, department_id || null, district || null, req.user.id, req.user.id);

  logAudit({ userId: req.user.id, action: 'CREATE_INTERVENTION', entityType: 'intervention', entityId: resInsert.lastInsertRowid, ipAddress: req.ip });
  res.status(201).json({ id: Number(resInsert.lastInsertRowid) });
});

router.get('/analytics', (req, res) => {
  const db = getDb();
  const { district, department_id } = req.query;
  const conditions = [];
  const params = [];

  if (district) {
    conditions.push('c.district = ?');
    params.push(district);
  }
  if (department_id) {
    conditions.push('c.department_id = ?');
    params.push(Number(department_id));
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const totals = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN status = 'reopened' OR reopened_count > 0 THEN 1 ELSE 0 END) as reopened,
              SUM(CASE WHEN is_emergency = 1 THEN 1 ELSE 0 END) as emergency,
              SUM(CASE WHEN is_synthetic = 1 THEN 1 ELSE 0 END) as synthetic_count
       FROM complaints c ${where}`
    )
    .get(...params);

  const byDepartment = db
    .prepare(
      `SELECT d.name_en as department, COUNT(c.id) as count,
              SUM(CASE WHEN c.reopened_count > 0 THEN 1 ELSE 0 END) as repeat_count
       FROM departments d
       LEFT JOIN complaints c ON c.department_id = d.id ${district ? 'AND c.district = ?' : ''}
       GROUP BY d.id
       ORDER BY count DESC`
    )
    .all(...(district ? [district] : []));

  const byDistrict = db
    .prepare(
      `SELECT district, COUNT(*) as count,
              SUM(CASE WHEN reopened_count > 0 THEN 1 ELSE 0 END) as repeat_count,
              SUM(CASE WHEN is_emergency = 1 THEN 1 ELSE 0 END) as emergency_count
       FROM complaints c ${where}
       GROUP BY district
       ORDER BY count DESC`
    )
    .all(...params);

  const byStatus = db
    .prepare(`SELECT status, COUNT(*) as count FROM complaints c ${where} GROUP BY status`)
    .all(...params);

  res.json({
    totals,
    byDepartment,
    byDistrict,
    byStatus,
    dataProvenance: {
      actualRecords: (totals.total || 0) - (totals.synthetic_count || 0),
      syntheticDemoRecords: totals.synthetic_count || 0
    }
  });
});

export default router;
