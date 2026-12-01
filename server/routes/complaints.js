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

router.get('/', authenticate, (req, res) => {
  const db = getDb();
  const { district, department_id, status, priority, is_emergency } = req.query;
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

  const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const rows = db
    .prepare(
      `SELECT c.*, d.name_en as department_name, d.name_hi as department_name_hi,
              cat.name_en as category_name, sub.name_en as subcategory_name
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.id
       LEFT JOIN categories cat ON c.category_id = cat.id
       LEFT JOIN subcategories sub ON c.subcategory_id = sub.id
       ${whereClause}
       ORDER BY c.id DESC LIMIT 100`
    )
    .all(...params)
    .map((r) => ({ ...r, location_area: decryptField(r.location_area) }));

  res.json({ complaints: rows });
});

router.get('/track/:ref', (req, res) => {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT c.reference_number, c.title, c.status, c.priority, c.district, c.is_emergency,
              c.ai_predicted_department, c.ai_predicted_category, c.ai_confidence,
              c.created_at, c.updated_at, c.resolved_at, d.name_en as department_name
       FROM complaints c
       LEFT JOIN departments d ON c.department_id = d.id
       WHERE c.reference_number = ?`
    )
    .get(req.params.ref.trim().toUpperCase());

  if (!row) return res.status(404).json({ error: 'Complaint reference not found' });
  res.json({ complaint: row });
});

router.post('/', optionalAuth, upload.array('documents', 3), (req, res) => {
  const { title, description, district, location_area, department_id, category_id, subcategory_id } = req.body || {};
  if (!title || !description || !district) {
    if (req.files?.length) {
      req.files.forEach((f) => fs.existsSync(f.path) && fs.unlinkSync(f.path));
    }
    return res.status(400).json({ error: 'Title, description, and district are required' });
  }

  // Validate file magic bytes and scan for executable/script payloads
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

  const encryptedLocation = location_area?.trim() ? encryptField(location_area.trim()) : null;

  const result = db
    .prepare(
      `INSERT INTO complaints (
        reference_number, citizen_id, department_id, category_id, subcategory_id,
        title, description, language, district, location_area, status, priority, is_emergency,
        ai_predicted_department, ai_predicted_category, ai_predicted_subcategory,
        ai_intent, ai_keywords, ai_confidence, ai_reason, ai_cluster_id, similar_complaint_ids, is_synthetic
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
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
      encryptedLocation,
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
      JSON.stringify(ai.similarComplaints.map((s) => s.referenceNumber))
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

  logAudit({
    userId: req.user?.id || null,
    action: 'CREATE_COMPLAINT',
    entityType: 'complaint',
    entityId: complaintId,
    details: { reference_number: refNumber, district, is_emergency: ai.isEmergency },
    ipAddress: req.ip
  });

  res.status(201).json({
    id: complaintId,
    referenceNumber: refNumber,
    aiClassification: ai
  });
});

// Authenticated & ownership/RBAC-authorized document download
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
      "UPDATE complaints SET status = 'reopened', reopened_count = reopened_count + 1, updated_at = datetime('now') WHERE id = ?"
    ).run(req.params.id);
    logAudit({ userId: req.user.id, action: 'REOPEN_COMPLAINT', entityType: 'complaint', entityId: req.params.id, ipAddress: req.ip });
    return res.json({ ok: true });
  }

  const { status, priority, assigned_officer_id, resolution_notes, human_verified_classification } = req.body || {};
  const resolvedAt = status === 'resolved' ? new Date().toISOString() : existing.resolved_at;

  db.prepare(
    `UPDATE complaints SET
      status = ?, priority = ?, assigned_officer_id = ?, resolution_notes = ?,
      human_verified_classification = ?, resolved_at = ?, updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    status ?? existing.status,
    priority ?? existing.priority,
    assigned_officer_id !== undefined ? assigned_officer_id : existing.assigned_officer_id,
    resolution_notes ?? existing.resolution_notes,
    human_verified_classification !== undefined ? (human_verified_classification ? 1 : 0) : existing.human_verified_classification,
    resolvedAt,
    req.params.id
  );

  logAudit({ userId: req.user.id, action: 'UPDATE_COMPLAINT', entityType: 'complaint', entityId: req.params.id, details: { status, priority }, ipAddress: req.ip });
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
