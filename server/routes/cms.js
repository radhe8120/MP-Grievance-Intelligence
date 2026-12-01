import express from 'express';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { getDb } from '../db/database.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { logAudit } from '../services/auditService.js';
import { validateAndScanUploadedFile } from '../services/fileSecurityService.js';
import crypto from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BANNER_DIR = path.join(__dirname, '..', 'uploads', 'banners');
if (!fs.existsSync(BANNER_DIR)) fs.mkdirSync(BANNER_DIR, { recursive: true });

const bannerUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, BANNER_DIR),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase().replace(/[^a-z0-9.]/g, '');
      cb(null, `banner-${crypto.randomUUID()}${ext}`);
    }
  }),
  limits: { fileSize: 3 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'];
    if (!allowed.includes(file.mimetype)) return cb(new Error('Invalid image format'));
    cb(null, true);
  }
});

const router = express.Router();

router.get('/banners', (req, res) => {
  const db = getDb();
  const all = req.query.all === 'true';
  const banners = db
    .prepare(all ? 'SELECT * FROM promotional_banners ORDER BY sort_order, slot_number' : 'SELECT * FROM promotional_banners WHERE is_active = 1 ORDER BY sort_order, slot_number')
    .all();
  res.json({ banners });
});

router.put('/banners/:slot', authenticate, requireRole('admin'), bannerUpload.single('image'), (req, res) => {
  const slot = Number(req.params.slot);
  if (slot < 1 || slot > 6) {
    if (req.file && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Slot must be between 1 and 6' });
  }

  if (req.file) {
    try {
      validateAndScanUploadedFile(req.file.path, req.file.mimetype);
    } catch (err) {
      return res.status(400).json({ error: err.message });
    }
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM promotional_banners WHERE slot_number = ?').get(slot);
  if (!existing) return res.status(404).json({ error: 'Banner slot not found' });

  const { title_en, title_hi, message_en, message_hi, is_active, sort_order } = req.body || {};
  const imageUrl = req.file ? `/uploads/banners/${req.file.filename}` : existing.image_url;

  db.prepare(
    `UPDATE promotional_banners SET
      title_en = ?, title_hi = ?, message_en = ?, message_hi = ?,
      image_url = ?, is_active = ?, sort_order = ?, updated_by = ?, updated_at = datetime('now')
     WHERE slot_number = ?`
  ).run(
    title_en ?? existing.title_en,
    title_hi ?? existing.title_hi,
    message_en ?? existing.message_en,
    message_hi ?? existing.message_hi,
    imageUrl,
    is_active !== undefined ? (is_active === 'true' || is_active === true || is_active === '1' ? 1 : 0) : existing.is_active,
    sort_order !== undefined ? Number(sort_order) : existing.sort_order,
    req.user.id,
    slot
  );

  logAudit({ userId: req.user.id, action: 'UPDATE_BANNER', entityType: 'promotional_banner', entityId: slot, ipAddress: req.ip });
  res.json({ ok: true, image_url: imageUrl });
});

router.get('/announcements', (_req, res) => {
  const db = getDb();
  res.json({ announcements: db.prepare('SELECT * FROM announcements WHERE is_active = 1 ORDER BY id DESC').all() });
});

router.post('/announcements', authenticate, requireRole('admin'), (req, res) => {
  const { title_en, title_hi, content_en, content_hi } = req.body || {};
  if (!title_en || !content_en) return res.status(400).json({ error: 'title_en and content_en required' });
  const db = getDb();
  const r = db
    .prepare('INSERT INTO announcements (title_en, title_hi, content_en, content_hi, created_by) VALUES (?, ?, ?, ?, ?)')
    .run(title_en, title_hi || title_en, content_en, content_hi || content_en, req.user.id);
  logAudit({ userId: req.user.id, action: 'CREATE_ANNOUNCEMENT', entityType: 'announcement', entityId: r.lastInsertRowid, ipAddress: req.ip });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.get('/faqs', (_req, res) => {
  const db = getDb();
  res.json({ faqs: db.prepare('SELECT * FROM faqs WHERE is_active = 1 ORDER BY sort_order, id').all() });
});

router.post('/faqs', authenticate, requireRole('admin'), (req, res) => {
  const { question_en, question_hi, answer_en, answer_hi, category = 'general' } = req.body || {};
  if (!question_en || !answer_en) return res.status(400).json({ error: 'question_en and answer_en required' });
  const db = getDb();
  const r = db
    .prepare('INSERT INTO faqs (question_en, question_hi, answer_en, answer_hi, category) VALUES (?, ?, ?, ?, ?)')
    .run(question_en, question_hi || question_en, answer_en, answer_hi || answer_en, category);
  logAudit({ userId: req.user.id, action: 'CREATE_FAQ', entityType: 'faq', entityId: r.lastInsertRowid, ipAddress: req.ip });
  res.status(201).json({ id: Number(r.lastInsertRowid) });
});

router.get('/audit-logs', authenticate, requireRole('admin'), (_req, res) => {
  const db = getDb();
  const logs = db
    .prepare(
      `SELECT a.*, u.email as user_email, u.role as user_role
       FROM audit_logs a LEFT JOIN users u ON a.user_id = u.id
       ORDER BY a.id DESC LIMIT 50`
    )
    .all();
  res.json({ logs });
});

export default router;
