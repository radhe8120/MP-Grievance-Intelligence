import express from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { getDb } from '../db/database.js';
import { authenticate, optionalAuth, requireRole } from '../middleware/auth.js';
import { classifyComplaint } from '../services/aiClassifier.js';
import { logAudit } from '../services/auditService.js';
import { decryptField, encryptField } from '../services/cryptoService.js';
import { PRIVATE_UPLOAD_DIR, sanitizeFilename, validateAndScanUploadedFile } from '../services/fileSecurityService.js';

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, PRIVATE_UPLOAD_DIR),
  filename: (_req, file, cb) => {
    const safeExt = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
    cb(null, `doc-${crypto.randomUUID()}${safeExt}`);
  }
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 3 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.webp', '.pdf']);
    const ext = path.extname(file.originalname).toLowerCase();
    if (!allowed.includes(file.mimetype) || !allowedExt.has(ext)) {
      return cb(new Error('Only JPG, PNG, WEBP, and PDF files are allowed'));
    }
    cb(null, true);
  }
});

const router = express.Router();

function createNotification(db, { userId, complaintId, type, title, message }) {
  if (!userId) return;
  db.prepare(
    'INSERT INTO notifications (user_id, complaint_id, type, title, message) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, complaintId || null, type, title, message);
}

router.get('/dashboard/summary', (_req, res) => {
  const db = getDb();
  const counts = db
    .prepare(
      `SELECT COUNT(*) as total,
              SUM(CASE WHEN status IN ('submitted', 'under_review') THEN 1 ELSE 0 END) as pending,
              SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) as inProgress,
              SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
              SUM(CASE WHEN status = 'reopened' THEN 1 ELSE 0 END) as reopened,
              SUM(CASE WHEN priority IN ('critical', 'high') OR is_emergency = 1 THEN 1 ELSE 0 END) as urgent,
              SUM(CASE WHEN is_escalated = 1 THEN 1 ELSE 0 END) as escalated,
              ROUND(AVG(CASE WHEN resolved_at IS NOT NULL THEN (julianday(resolved_at) - julianday(created_at)) * 24 END), 1) as avgResolutionHours
       FROM complaints`
    )
    .get();

  const total = counts.total || 0;
  const resolved = counts.resolved || 0;
  res.json({
    ...counts,
    avgResolutionHours: counts.avgResolutionHours || 0,
    resolutionRate: total ? Math.round((resolved / total) * 100) : 0
  });
});

router.get('/policies', (_req, res) => {
  const db = getDb();
  const policies = db.prepare('SELECT * FROM escalation_policies ORDER BY sla_hours ASC').all();
  res.json({ policies });
});

router.put('/policies/:priority', authenticate, requireRole('admin'), (req, res) => {
  const { priority } = req.params;
  if (!['critical', 'high', 'medium', 'low'].includes(priority)) {
    return res.status(400).json({ error: 'Invalid priority level' });
  }
  const { sla_hours, auto_escalate_after_hours, repeat_threshold } = req.body || {};
  const db = getDb();
  const existing = db.prepare('SELECT * FROM escalation_policies WHERE priority = ?').get(priority);
  if (!existing) return res.status(404).json({ error: 'Policy not found' });

  db.prepare(
    "UPDATE escalation_policies SET sla_hours = ?, auto_escalate_after_hours = ?, repeat_threshold = ?, updated_by = ?, updated_at = datetime('now') WHERE priority = ?"
  ).run(
    sla_hours ? Number(sla_hours) : existing.sla_hours,
    auto_escalate_after_hours ? Number(auto_escalate_after_hours) : existing.auto_escalate_after_hours,
    repeat_threshold ? Number(repeat_threshold) : existing.repeat_threshold,
    req.user.id,
    priority
  );
  logAudit({ userId: req.user.id, action: 'UPDATE_ESCALATION_POLICY', entityType: 'escalation_policy', entityId: priority, ipAddress: req.ip });
  res.json({ ok: true });
});

router.get('/notifications/my', authenticate, (req, res) => {
  const db = getDb();
  const notifications = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30')
    .all(req.user.id);
  res.json({ notifications });
});

router.patch('/notifications/:nid/read', authenticate, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(req.params.nid, req.user.id);
  res.json({ ok: true });
});

router.get('/officers', authenticate, requireRole('officer', 'admin'), (_req, res) => {
  const db = getDb();
  const officers = db
    .prepare("SELECT id, name, district, role FROM users WHERE role IN ('officer', 'admin') AND is_suspended = 0 ORDER BY name")
    .all();
  res.json({ officers });
});

router.get('/', authenticate, (req, res) => {
  const db = getDb();
  const { district, department_id, status, priority, is_emergency, is_escalated, search } = req.query;
  const conditions = [];
  const params = [];

  if (req.user.role === 'citizen') {
    conditions.push('c.citizen_id = ?');
    params.push(req.user.id);
  }
  if (district) {
    conditions.push('c.district = ?');
    params.push(district);
  }
  if (department_id) {
    conditions.push('c.department_id = ?');
    params.push(Number(department_id));
  }
  if (status) {
    conditions.push('c.status = ?');
    params.push(status);
  }
  if (priority) {
    conditions.push('c.priority = ?');
    params.push(priority);
  }
  if (is_emergency === 'true') {
    conditions.push('c.is_emergency = 1');
  }
  if (is_escalated === 'true') {
    conditions.push('c.is_escalated = 1');
  }
  if (search) {
    conditions.push('(c.reference_number LIKE ? OR c.title LIKE ?)');
    params.push(`%${search.trim()}%`, `%${search.trim()}%`);
  }

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT c.*, d.name_en as department_name, d.name_hi as department_name_hi,
              cat.name_en as category_name, sub.name_en as subcategory_name,
              u.name as assigned_officer_name
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.id
       LEFT JOIN categories cat ON c.category_id = cat.id
       LEFT JOIN subcategories sub ON c.subcategory_id = sub.id
       LEFT JOIN users u ON c.assigned_officer_id = u.id
       ${whereClause}
       ORDER BY c.id DESC LIMIT 100`
    )
    .all(...params)
    .map((r) => ({
      ...r,
      location_area: decryptField(r.location_area),
      citizen_name: r.citizen_name_enc ? decryptField(r.citizen_name_enc) : null,
      citizen_mobile: undefined,
      citizen_email: undefined
    }));

  res.json({ complaints: rows });
});

router.get('/track/:ref', (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.id, c.reference_number, c.title, c.status, c.workflow_stage, c.priority, c.district, c.is_emergency,
              c.is_escalated, c.escalated_reason, c.expected_resolution_at, c.action_taken, c.additional_info_requested,
              c.ai_predicted_department, c.ai_predicted_category, c.ai_confidence, c.sentiment, c.ai_summary,
              c.rating, c.created_at, c.updated_at, c.resolved_at,
              d.name_en as department_name, u.name as assigned_officer_name
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.id
       LEFT JOIN users u ON c.assigned_officer_id = u.id
       WHERE c.reference_number = ?`
    )
    .get(req.params.ref.trim().toUpperCase());

  if (!row) return res.status(404).json({ error: 'Complaint reference not found' });

  const history = db
    .prepare('SELECT id, stage, status, actor_role, note, created_at FROM complaint_history WHERE complaint_id = ? AND is_public = 1 ORDER BY id ASC')
    .all(row.id);

  res.json({ complaint: { ...row, history } });
});

router.get('/:id/details', authenticate, (req, res) => {
  const db = getDb();
  const c = db
    .prepare(
      `SELECT c.*, d.name_en as department_name, cat.name_en as category_name, sub.name_en as subcategory_name,
              u.name as assigned_officer_name
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.id
       LEFT JOIN categories cat ON c.category_id = cat.id
       LEFT JOIN subcategories sub ON c.subcategory_id = sub.id
       LEFT JOIN users u ON c.assigned_officer_id = u.id
       WHERE c.id = ?`
    )
    .get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Complaint not found' });

  if (req.user.role === 'citizen' && c.citizen_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied' });
  }

  const history = db
    .prepare('SELECT * FROM complaint_history WHERE complaint_id = ? ORDER BY id ASC')
    .all(c.id);
  const documents = db
    .prepare('SELECT id, original_name, mime_type, size_bytes, uploaded_at FROM complaint_documents WHERE complaint_id = ? ORDER BY id DESC')
    .all(c.id);

  res.json({
    complaint: {
      ...c,
      location_area: decryptField(c.location_area),
      citizen_name: c.citizen_name_enc ? decryptField(c.citizen_name_enc) : null,
      citizen_mobile: c.citizen_mobile_enc ? decryptField(c.citizen_mobile_enc) : null,
      citizen_email: c.citizen_email_enc ? decryptField(c.citizen_email_enc) : null,
      ai_workflow: c.ai_workflow ? JSON.parse(c.ai_workflow) : [],
      history,
      documents
    }
  });
});

router.post('/', optionalAuth, upload.array('documents', 3), (req, res) => {
  const {
    fullName, mobile, email, tehsil, villageWard, incidentDate, geoLat, geoLng,
    title, description, district, location_area, department_id, category_id, subcategory_id
  } = req.body || {};

  if (!title || !description || !district) {
    if (req.files?.length) {
      req.files.forEach((f) => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    }
    return res.status(400).json({ error: 'Title, description, and district are required' });
  }

  const scannedFiles = [];
  try {
    for (const f of req.files || []) {
      const scan = validateAndScanUploadedFile(f.path, f.mimetype);
      scannedFiles.push({ ...f, sha256: scan.sha256 });
    }
  } catch (err) {
    for (const f of req.files || []) {
      if (fs.existsSync(f.path)) fs.unlinkSync(f.path);
    }
    return res.status(400).json({ error: err.message });
  }

  const db = getDb();
  const ai = classifyComplaint({ title, description, district });
  const refNumber = `MPG-2026-${crypto.randomInt(1000, 9999)}`;

  const finalDeptId = department_id ? Number(department_id) : ai.predictedDepartment?.id || null;
  const finalCatId = category_id ? Number(category_id) : ai.predictedCategory?.id || null;
  const finalSubId = subcategory_id ? Number(subcategory_id) : ai.predictedSubcategory?.id || null;

  // Read admin-configured policy SLA (never hardcode SLA!)
  const policy = db.prepare('SELECT * FROM escalation_policies WHERE priority = ?').get(ai.suggestedPriority);
  const slaHours = policy?.sla_hours || 72;
  const expectedResolutionAt = new Date(Date.now() + slaHours * 3600_000).toISOString();

  // Check repeat area threshold for automatic escalation alert
  const repeatCount = db
    .prepare("SELECT COUNT(*) as c FROM complaints WHERE district = ? AND department_id = ? AND datetime(created_at) >= datetime('now', '-30 days')")
    .get(district.trim(), finalDeptId || 0).c;
  const isEscalated = policy && repeatCount + 1 >= policy.repeat_threshold ? 1 : 0;
  const escalatedReason = isEscalated
    ? `Auto-flagged: ${repeatCount + 1} recurring complaints in ${district.trim()} within 30 days (threshold: ${policy.repeat_threshold}).`
    : null;

  const result = db
    .prepare(
      `INSERT INTO complaints (
        reference_number, citizen_id, department_id, category_id, subcategory_id,
        title, description, language, district, location_area, status, workflow_stage, priority, is_emergency,
        ai_predicted_department, ai_predicted_category, ai_predicted_subcategory,
        ai_intent, ai_keywords, ai_confidence, ai_reason, ai_cluster_id, similar_complaint_ids,
        citizen_name_enc, citizen_mobile_enc, citizen_email_enc, tehsil, village_ward, incident_date,
        geo_lat, geo_lng, sentiment, ai_summary, ai_workflow, expected_resolution_at, is_escalated, escalated_reason,
        is_synthetic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
    )
    .run(
      refNumber,
      req.user?.id || null,
      finalDeptId,
      finalCatId,
      finalSubId,
      title.trim(),
      description.trim(),
      ai.language,
      district.trim(),
      location_area?.trim() ? encryptField(location_area.trim()) : null,
      ai.suggestedPriority,
      ai.isEmergency ? 1 : 0,
      ai.predictedDepartment?.name_en || null,
      ai.predictedCategory?.name_en || null,
      ai.predictedSubcategory?.name_en || null,
      ai.intent,
      JSON.stringify(ai.keywords),
      ai.confidence,
      ai.explainableReason,
      ai.rootCauseCluster?.id || null,
      JSON.stringify(ai.similarComplaints.map((s) => s.referenceNumber)),
      fullName?.trim() ? encryptField(fullName.trim()) : null,
      mobile?.trim() ? encryptField(mobile.trim()) : null,
      email?.trim() ? encryptField(email.trim()) : null,
      tehsil?.trim() || null,
      villageWard?.trim() || null,
      incidentDate || null,
      geoLat ? Number(geoLat) : null,
      geoLng ? Number(geoLng) : null,
      ai.sentiment,
      ai.summary,
      JSON.stringify(ai.suggestedWorkflow),
      expectedResolutionAt,
      isEscalated,
      escalatedReason
    );

  const complaintId = Number(result.lastInsertRowid);

  if (scannedFiles.length) {
    const insDoc = db.prepare(
      'INSERT INTO complaint_documents (complaint_id, original_name, stored_name, mime_type, size_bytes, sha256_hash, storage_zone) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const f of scannedFiles) {
      insDoc.run(complaintId, sanitizeFilename(f.originalname), f.filename, f.mimetype, f.size, f.sha256, 'private');
    }
  }

  db.prepare(
    'INSERT INTO complaint_history (complaint_id, stage, status, actor_id, actor_role, note, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)'
  ).run(
    complaintId,
    'submitted',
    'submitted',
    req.user?.id || null,
    req.user?.role || 'citizen',
    `Complaint registered (${refNumber}). ${ai.fallbackUsed ? 'Queued via AI fallback triage.' : `AI suggested ${ai.predictedDepartment?.name_en || 'department'}.`}`
  );

  if (req.user?.id) {
    createNotification(db, {
      userId: req.user.id,
      complaintId,
      type: 'submission',
      title: `Grievance Registered (${refNumber})`,
      message: `Your complaint "${title.trim()}" has been registered and assigned SLA target.`
    });
  }

  logAudit({
    userId: req.user?.id || null,
    action: 'CREATE_COMPLAINT',
    entityType: 'complaint',
    entityId: complaintId,
    details: { reference_number: refNumber, district, is_emergency: ai.isEmergency, is_escalated: isEscalated },
    ipAddress: req.ip
  });

  res.status(201).json({
    id: complaintId,
    referenceNumber: refNumber,
    expectedResolutionAt,
    isEscalated: Boolean(isEscalated),
    aiClassification: ai
  });
});

router.post('/:id/evidence', authenticate, upload.array('documents', 3), (req, res) => {
  const db = getDb();
  const complaint = db.prepare('SELECT id, citizen_id, reference_number FROM complaints WHERE id = ?').get(req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

  if (req.user.role === 'citizen' && complaint.citizen_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only upload evidence to your own complaint' });
  }
  if (!req.files?.length) return res.status(400).json({ error: 'At least one document is required' });

  const scannedFiles = [];
  try {
    for (const f of req.files) {
      const scan = validateAndScanUploadedFile(f.path, f.mimetype);
      scannedFiles.push({ ...f, sha256: scan.sha256 });
    }
  } catch (err) {
    for (const f of req.files) {
      if (fs.existsSync(f.path)) fs.unlinkSync(f.path);
    }
    return res.status(400).json({ error: err.message });
  }

  const insDoc = db.prepare(
    'INSERT INTO complaint_documents (complaint_id, original_name, stored_name, mime_type, size_bytes, sha256_hash, storage_zone) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  for (const f of scannedFiles) {
    insDoc.run(complaint.id, sanitizeFilename(f.originalname), f.filename, f.mimetype, f.size, f.sha256, 'private');
  }

  db.prepare(
    'INSERT INTO complaint_history (complaint_id, stage, status, actor_id, actor_role, note, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)'
  ).run(complaint.id, 'evidence_added', 'under_review', req.user.id, req.user.role, `Uploaded ${scannedFiles.length} supporting evidence file(s).`);

  logAudit({ userId: req.user.id, action: 'UPLOAD_ADDITIONAL_EVIDENCE', entityType: 'complaint', entityId: complaint.id, ipAddress: req.ip });
  res.status(201).json({ ok: true, count: scannedFiles.length });
});

router.post('/:id/feedback-rating', authenticate, (req, res) => {
  const { rating, feedback, reopen = false } = req.body || {};
  const numRating = Number(rating);
  if (!Number.isInteger(numRating) || numRating < 1 || numRating > 5) {
    return res.status(400).json({ error: 'Rating must be an integer between 1 and 5' });
  }
  const db = getDb();
  const c = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!c) return res.status(404).json({ error: 'Complaint not found' });
  if (req.user.role === 'citizen' && c.citizen_id !== req.user.id) {
    return res.status(403).json({ error: 'You can only rate your own complaints' });
  }

  const nextStatus = reopen ? 'reopened' : c.status === 'resolved' ? 'resolved' : c.status;
  const nextStage = reopen ? 'under_investigation' : 'closed';

  db.prepare(
    `UPDATE complaints SET
      rating = ?, citizen_feedback = ?, status = ?, workflow_stage = ?,
      reopened_count = reopened_count + ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(numRating, feedback?.trim() || null, nextStatus, nextStage, reopen ? 1 : 0, c.id);

  db.prepare(
    'INSERT INTO complaint_history (complaint_id, stage, status, actor_id, actor_role, note, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)'
  ).run(
    c.id,
    reopen ? 'reopened' : 'citizen_feedback',
    nextStatus,
    req.user.id,
    req.user.role,
    `Citizen rated resolution ${numRating}/5.${reopen ? ' Requested reopening.' : ''}`
  );

  logAudit({ userId: req.user.id, action: 'CITIZEN_FEEDBACK_RATING', entityType: 'complaint', entityId: c.id, details: { rating: numRating, reopen }, ipAddress: req.ip });
  res.json({ ok: true });
});

router.get('/:id/documents/:docId', authenticate, (req, res) => {
  const db = getDb();
  const complaint = db.prepare('SELECT id, citizen_id FROM complaints WHERE id = ?').get(req.params.id);
  if (!complaint) return res.status(404).json({ error: 'Complaint not found' });

  if (req.user.role === 'citizen' && complaint.citizen_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to another citizen attachment' });
  }

  const doc = db
    .prepare('SELECT * FROM complaint_documents WHERE id = ? AND complaint_id = ?')
    .get(req.params.docId, req.params.id);
  if (!doc) return res.status(404).json({ error: 'Document not found' });

  const filePath = path.join(PRIVATE_UPLOAD_DIR, path.basename(doc.stored_name));
  if (!fs.existsSync(filePath)) return res.status(404).json({ error: 'Stored file missing' });

  logAudit({
    userId: req.user.id,
    action: 'ACCESS_COMPLAINT_DOCUMENT',
    entityType: 'complaint_document',
    entityId: doc.id,
    ipAddress: req.ip
  });

  res.setHeader('Content-Type', doc.mime_type);
  res.setHeader('Content-Disposition', `attachment; filename="${sanitizeFilename(doc.original_name)}"`);
  res.sendFile(filePath);
});

router.patch('/:id', authenticate, (req, res) => {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM complaints WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Complaint not found' });

  if (req.user.role === 'citizen') {
    if (existing.citizen_id !== req.user.id) {
      return res.status(403).json({ error: 'You can only update your own complaints' });
    }
    if (req.body.status !== 'reopened') {
      return res.status(403).json({ error: 'Citizens can only reopen resolved complaints' });
    }
    db.prepare(
      "UPDATE complaints SET status = 'reopened', workflow_stage = 'under_investigation', reopened_count = reopened_count + 1, updated_at = datetime('now') WHERE id = ?"
    ).run(req.params.id);
    db.prepare(
      'INSERT INTO complaint_history (complaint_id, stage, status, actor_id, actor_role, note, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)'
    ).run(existing.id, 'reopened', 'reopened', req.user.id, 'citizen', 'Complaint reopened by citizen.');
    logAudit({ userId: req.user.id, action: 'REOPEN_COMPLAINT', entityType: 'complaint', entityId: req.params.id, ipAddress: req.ip });
    return res.json({ ok: true });
  }

  const {
    status, workflow_stage, priority, assigned_officer_id, resolution_notes,
    action_taken, additional_info_requested, is_escalated, escalated_reason,
    human_verified_classification, history_note
  } = req.body || {};

  const nextStatus = status ?? existing.status;
  const nextStage = workflow_stage ?? (nextStatus === 'resolved' ? 'resolution_submitted' : nextStatus === 'in_progress' ? 'action_taken' : nextStatus === 'under_review' ? 'under_investigation' : existing.workflow_stage);
  const resolvedAt = nextStatus === 'resolved' ? new Date().toISOString() : existing.resolved_at;

  db.prepare(
    `UPDATE complaints SET
      status = ?, workflow_stage = ?, priority = ?, assigned_officer_id = ?, resolution_notes = ?,
      action_taken = ?, additional_info_requested = ?, is_escalated = ?, escalated_reason = ?,
      human_verified_classification = ?, resolved_at = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    nextStatus,
    nextStage,
    priority ?? existing.priority,
    assigned_officer_id !== undefined ? (assigned_officer_id ? Number(assigned_officer_id) : null) : existing.assigned_officer_id,
    resolution_notes ?? existing.resolution_notes,
    action_taken ?? existing.action_taken,
    additional_info_requested ?? existing.additional_info_requested,
    is_escalated !== undefined ? (is_escalated ? 1 : 0) : existing.is_escalated,
    escalated_reason ?? existing.escalated_reason,
    human_verified_classification !== undefined ? (human_verified_classification ? 1 : 0) : existing.human_verified_classification,
    resolvedAt,
    req.params.id
  );

  const noteText =
    history_note ||
    (additional_info_requested ? `Additional information requested: ${additional_info_requested}` : null) ||
    (action_taken ? `Action taken: ${action_taken}` : null) ||
    (is_escalated ? `Complaint escalated: ${escalated_reason || 'Priority escalation'}` : null) ||
    `Status updated to ${nextStatus} (${nextStage})`;

  db.prepare(
    'INSERT INTO complaint_history (complaint_id, stage, status, actor_id, actor_role, note, is_public) VALUES (?, ?, ?, ?, ?, ?, 1)'
  ).run(existing.id, nextStage, nextStatus, req.user.id, req.user.role, noteText);

  if (existing.citizen_id) {
    createNotification(db, {
      userId: existing.citizen_id,
      complaintId: existing.id,
      type: additional_info_requested ? 'info_request' : is_escalated ? 'escalation' : 'status_update',
      title: `Update on ${existing.reference_number}`,
      message: noteText
    });
  }

  logAudit({ userId: req.user.id, action: 'UPDATE_COMPLAINT', entityType: 'complaint', entityId: req.params.id, details: { status: nextStatus, priority }, ipAddress: req.ip });
  res.json({ ok: true });
});

router.post('/:id/feedback', authenticate, requireRole('officer', 'admin'), (req, res) => {
  const { corrected_category, notes } = req.body || {};
  if (!corrected_category) return res.status(400).json({ error: 'corrected_category is required' });
  const db = getDb();
  const comp = db.prepare('SELECT ai_predicted_category FROM complaints WHERE id = ?').get(req.params.id);
  if (!comp) return res.status(404).json({ error: 'Complaint not found' });

  db.prepare('INSERT INTO ai_feedback (complaint_id, predicted_category, corrected_category, officer_id, notes) VALUES (?, ?, ?, ?, ?)').run(
    req.params.id,
    comp.ai_predicted_category,
    corrected_category,
    req.user.id,
    notes || null
  );
  db.prepare('UPDATE complaints SET human_verified_classification = 1 WHERE id = ?').run(req.params.id);
  logAudit({ userId: req.user.id, action: 'AI_FEEDBACK', entityType: 'complaint', entityId: req.params.id, ipAddress: req.ip });
  res.status(201).json({ ok: true });
});

export default router;
