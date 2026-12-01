import express from 'express';
import bcrypt from 'bcryptjs';
import { getDb } from '../db/database.js';
import { authenticate, signToken } from '../middleware/auth.js';
import { logAudit } from '../services/auditService.js';

const router = express.Router();

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    return res.status(401).json({ error: 'Invalid credentials' });
  }
  const token = signToken(user);
  logAudit({ userId: user.id, action: 'LOGIN', entityType: 'user', entityId: user.id, ipAddress: req.ip });
  res.json({
    token,
    user: { id: user.id, name: user.name, email: user.email, role: user.role, district: user.district }
  });
});

router.post('/register', (req, res) => {
  const { name, email, phone, password, district } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  const hash = bcrypt.hashSync(password, 10);
  const result = db
    .prepare('INSERT INTO users (name, email, phone, password_hash, role, district) VALUES (?, ?, ?, ?, ?, ?)')
    .run(name.trim(), email.trim().toLowerCase(), phone || null, hash, 'citizen', district || 'Bhopal');

  const user = db.prepare('SELECT id, name, email, role, district FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
  const token = signToken(user);
  logAudit({ userId: user.id, action: 'REGISTER', entityType: 'user', entityId: user.id, ipAddress: req.ip });
  res.status(201).json({ token, user });
});

router.get('/me', authenticate, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT id, name, email, phone, role, district, created_at FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user });
});

export default router;
