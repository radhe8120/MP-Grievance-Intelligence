import express from 'express';
import { getDb } from '../db/database.js';
import { MP_DISTRICTS } from '../db/seed.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import { logAudit } from '../services/auditService.js';

const router = express.Router();
let taxonomyCache = { active: null, all: null, ts: 0 };
const TAXONOMY_TTL_MS = 5 * 60 * 1000;

function clearTaxonomyCache() {
  taxonomyCache = { active: null, all: null, ts: 0 };
}

router.get('/', (req, res) => {
  const includeInactive = req.query.all === 'true';
  const key = includeInactive ? 'all' : 'active';
  if (taxonomyCache[key] && Date.now() - taxonomyCache.ts < TAXONOMY_TTL_MS) {
    res.setHeader('Cache-Control', 'public, max-age=300');
    return res.json(taxonomyCache[key]);
  }

  const db = getDb();
  const departments = db
    .prepare(includeInactive ? 'SELECT * FROM departments ORDER BY id' : 'SELECT * FROM departments WHERE is_active = 1 ORDER BY id')
    .all();
  const categories = db
    .prepare(includeInactive ? 'SELECT * FROM categories ORDER BY sort_order, id' : 'SELECT * FROM categories WHERE is_active = 1 ORDER BY sort_order, id')
    .all();
  const subcategories = db
    .prepare(includeInactive ? 'SELECT * FROM subcategories ORDER BY sort_order, id' : 'SELECT * FROM subcategories WHERE is_active = 1 ORDER BY sort_order, id')
    .all();

  const payload = { departments, categories, subcategories, districts: MP_DISTRICTS };
  taxonomyCache[key] = payload;
  taxonomyCache.ts = Date.now();
  res.setHeader('Cache-Control', 'public, max-age=300');
  res.json(payload);
});

router.post('/categories', authenticate, requireRole('admin'), (req, res) => {
  const { department_id, code, name_en, name_hi, is_emergency = 0, emergency_guidance_en, emergency_guidance_hi } = req.body || {};
  if (!department_id || !code || !name_en || !name_hi) {
    return res.status(400).json({ error: 'department_id, code, name_en, and name_hi are required' });
  }
  const db = getDb();
  const result = db
    .prepare(
      'INSERT INTO categories (department_id, code, name_en, name_hi, is_emergency, emergency_guidance_en, emergency_guidance_hi) VALUES (?, ?, ?, ?, ?, ?, ?)'
    )
    .run(department_id, code.toUpperCase(), name_en, name_hi, is_emergency ? 1 : 0, emergency_guidance_en || null, emergency_guidance_hi || null);

  logAudit({ userId: req.user.id, action: 'CREATE_CATEGORY', entityType: 'category', entityId: result.lastInsertRowid, details: { code, name_en }, ipAddress: req.ip });
  clearTaxonomyCache();
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

router.patch('/categories/:id', authenticate, requireRole('admin'), (req, res) => {
  const { name_en, name_hi, is_active, is_emergency } = req.body || {};
  const db = getDb();
  const existing = db.prepare('SELECT * FROM categories WHERE id = ?').get(req.params.id);
  if (!existing) return res.status(404).json({ error: 'Category not found' });

  db.prepare('UPDATE categories SET name_en = ?, name_hi = ?, is_active = ?, is_emergency = ? WHERE id = ?').run(
    name_en ?? existing.name_en,
    name_hi ?? existing.name_hi,
    is_active !== undefined ? (is_active ? 1 : 0) : existing.is_active,
    is_emergency !== undefined ? (is_emergency ? 1 : 0) : existing.is_emergency,
    req.params.id
  );
  logAudit({ userId: req.user.id, action: 'UPDATE_CATEGORY', entityType: 'category', entityId: req.params.id, ipAddress: req.ip });
  clearTaxonomyCache();
  res.json({ ok: true });
});

router.post('/subcategories', authenticate, requireRole('admin'), (req, res) => {
  const { category_id, code, name_en, name_hi, is_emergency = 0 } = req.body || {};
  if (!category_id || !code || !name_en || !name_hi) {
    return res.status(400).json({ error: 'category_id, code, name_en, and name_hi are required' });
  }
  const db = getDb();
  const result = db
    .prepare('INSERT INTO subcategories (category_id, code, name_en, name_hi, is_emergency) VALUES (?, ?, ?, ?, ?)')
    .run(category_id, code.toUpperCase(), name_en, name_hi, is_emergency ? 1 : 0);

  logAudit({ userId: req.user.id, action: 'CREATE_SUBCATEGORY', entityType: 'subcategory', entityId: result.lastInsertRowid, ipAddress: req.ip });
  clearTaxonomyCache();
  res.status(201).json({ id: Number(result.lastInsertRowid) });
});

export default router;
