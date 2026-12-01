import express from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { getDb } from '../db/database.js';
import {
  authenticate,
  buildDeviceFingerprint,
  signAccessToken,
  signChallengeToken,
  signReauthToken,
  verifyToken
} from '../middleware/auth.js';
import { logAudit } from '../services/auditService.js';
import { recordSecurityEvent } from '../services/threatDetector.js';
import {
  buildOtpAuthUri,
  decryptField,
  encryptField,
  generateNumericOtp,
  generateSecureToken,
  generateTotpSecret,
  hashToken,
  validatePasswordStrength,
  verifyTotp
} from '../services/cryptoService.js';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many authentication attempts. Please wait before retrying.' }
});

function createSession(db, user, req, mfaVerified) {
  const sessionId = generateSecureToken(16);
  const refreshToken = generateSecureToken(32);
  const refreshHash = hashToken(refreshToken);
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const fp = buildDeviceFingerprint(req);

  db.prepare(
    `INSERT INTO user_sessions (session_id, user_id, refresh_token_hash, device_fingerprint, ip_address, user_agent, mfa_verified, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(sessionId, user.id, refreshHash, fp, req.ip, (req.headers['user-agent'] || '').slice(0, 200), mfaVerified ? 1 : 0, expiresAt);

  const accessToken = signAccessToken(user, sessionId, mfaVerified);
  return { accessToken, refreshToken, sessionId };
}

function sanitizeUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    phone: user.phone ? decryptField(user.phone) : null,
    role: user.role,
    district: user.district,
    mfa_enabled: Boolean(user.mfa_enabled),
    mfa_method: user.mfa_method || 'totp',
    created_at: user.created_at
  };
}

router.post('/login', authLimiter, (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());

  if (user && user.is_suspended === 1) {
    recordSecurityEvent({
      eventType: 'SUSPENDED_ACCOUNT_LOGIN',
      severity: 'high',
      userId: user.id,
      ipAddress: req.ip,
      endpoint: req.originalUrl,
      method: req.method,
      blocked: true
    });
    return res.status(403).json({ error: 'Account is suspended. Contact security administrator.' });
  }

  if (user && user.locked_until && new Date(user.locked_until) > new Date()) {
    recordSecurityEvent({
      eventType: 'LOCKED_ACCOUNT_ATTEMPT',
      severity: 'medium',
      userId: user.id,
      ipAddress: req.ip,
      endpoint: req.originalUrl,
      method: req.method,
      blocked: true
    });
    return res.status(423).json({ error: 'Account temporarily locked due to repeated failed attempts. Try again later.' });
  }

  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    if (user) {
      const nextCount = (user.failed_login_count || 0) + 1;
      const lockedUntil = nextCount >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
      db.prepare('UPDATE users SET failed_login_count = ?, locked_until = ? WHERE id = ?').run(nextCount, lockedUntil, user.id);
    }
    recordSecurityEvent({
      eventType: 'FAILED_LOGIN',
      severity: 'medium',
      userId: user?.id || null,
      ipAddress: req.ip,
      endpoint: req.originalUrl,
      method: req.method,
      details: { email: email.trim().toLowerCase() }
    });
    logAudit({
      userId: user?.id || null,
      action: 'LOGIN_FAILED',
      entityType: 'user',
      entityId: user?.id || null,
      details: { email: email.trim().toLowerCase() },
      ipAddress: req.ip,
      severity: 'warning'
    });
    return res.status(401).json({ error: 'Invalid credentials' });
  }

  // Reset failed attempt counters
  db.prepare('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?').run(user.id);

  // Enforce MFA challenge when MFA is enabled
  if (user.mfa_enabled === 1) {
    const challengeToken = signChallengeToken(user);
    let devOtpPreview = null;
    if (user.mfa_method === 'email_otp') {
      const otp = generateNumericOtp(6);
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
      db.prepare('INSERT INTO otp_challenges (user_id, purpose, code_hash, expires_at) VALUES (?, ?, ?, ?)').run(
        user.id,
        'login_mfa',
        hashToken(otp),
        expiresAt
      );
      if (process.env.NODE_ENV !== 'production') {
        devOtpPreview = otp; // Dev/test preview only when SMTP not configured
      }
    }
    return res.json({
      mfaRequired: true,
      mfaMethod: user.mfa_method || 'totp',
      challengeToken,
      ...(devOtpPreview ? { devOtpPreview } : {})
    });
  }

  const { accessToken, refreshToken, sessionId } = createSession(db, user, req, false);
  logAudit({
    userId: user.id,
    action: 'LOGIN',
    entityType: 'user',
    entityId: user.id,
    details: { sessionId, role: user.role },
    ipAddress: req.ip
  });

  res.json({
    token: accessToken,
    refreshToken,
    sessionId,
    user: sanitizeUser(user)
  });
});

router.post('/mfa/verify-login', authLimiter, (req, res) => {
  const { challengeToken, code } = req.body || {};
  if (!challengeToken || !code) {
    return res.status(400).json({ error: 'challengeToken and 6-digit code are required' });
  }
  let decoded;
  try {
    decoded = verifyToken(challengeToken);
    if (decoded.type !== 'mfa_challenge') throw new Error('bad type');
  } catch {
    return res.status(401).json({ error: 'MFA challenge expired or invalid' });
  }

  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(decoded.id);
  if (!user || user.is_suspended === 1) return res.status(403).json({ error: 'Account unavailable' });

  let verified = false;
  if (user.mfa_method === 'email_otp') {
    const otpRow = db
      .prepare(
        `SELECT * FROM otp_challenges
         WHERE user_id = ? AND purpose = 'login_mfa' AND consumed = 0 AND datetime(expires_at) > datetime('now')
         ORDER BY id DESC LIMIT 1`
      )
      .get(user.id);
    if (otpRow && otpRow.attempts < 5) {
      db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(otpRow.id);
      if (otpRow.code_hash === hashToken(String(code).trim())) {
        db.prepare('UPDATE otp_challenges SET consumed = 1 WHERE id = ?').run(otpRow.id);
        verified = true;
      }
    }
  } else {
    const secret = decryptField(user.mfa_secret_enc);
    verified = verifyTotp(secret, code);
  }

  if (!verified) {
    recordSecurityEvent({
      eventType: 'MFA_VERIFICATION_FAILED',
      severity: 'high',
      userId: user.id,
      ipAddress: req.ip,
      endpoint: req.originalUrl,
      method: req.method,
      blocked: true
    });
    return res.status(401).json({ error: 'Invalid MFA verification code' });
  }

  const { accessToken, refreshToken, sessionId } = createSession(db, user, req, true);
  logAudit({ userId: user.id, action: 'LOGIN_MFA_VERIFIED', entityType: 'user', entityId: user.id, ipAddress: req.ip });
  res.json({ token: accessToken, refreshToken, sessionId, user: sanitizeUser(user) });
});

router.post('/refresh', (req, res) => {
  const { refreshToken } = req.body || {};
  if (!refreshToken) return res.status(400).json({ error: 'refreshToken required' });

  const db = getDb();
  const tokenHash = hashToken(refreshToken);
  const session = db
    .prepare(
      `SELECT s.*, u.id as uid, u.email, u.role, u.name, u.district, u.is_suspended
       FROM user_sessions s JOIN users u ON u.id = s.user_id
       WHERE s.refresh_token_hash = ?`
    )
    .get(tokenHash);

  if (!session || session.is_revoked === 1 || session.is_suspended === 1 || new Date(session.expires_at) <= new Date()) {
    return res.status(401).json({ error: 'Invalid or expired refresh token' });
  }

  const nextRefresh = generateSecureToken(32);
  const nextExpiry = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare(
    "UPDATE user_sessions SET refresh_token_hash = ?, expires_at = ?, last_active_at = datetime('now') WHERE session_id = ?"
  ).run(hashToken(nextRefresh), nextExpiry, session.session_id);

  const accessToken = signAccessToken(
    { id: session.uid, email: session.email, role: session.role, name: session.name, district: session.district },
    session.session_id,
    session.mfa_verified === 1
  );

  res.json({ token: accessToken, refreshToken: nextRefresh });
});

router.post('/logout', authenticate, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE session_id = ?').run(req.user.sid);
  logAudit({ userId: req.user.id, action: 'LOGOUT', entityType: 'session', entityId: req.user.sid, ipAddress: req.ip });
  res.json({ ok: true });
});

router.post('/register', authLimiter, (req, res) => {
  const { name, email, phone, password, district } = req.body || {};
  if (!name || !email || !password) {
    return res.status(400).json({ error: 'Name, email, and password are required' });
  }
  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    return res.status(400).json({ error: `Weak password: ${strength.issues.join(', ')}` });
  }

  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (existing) {
    return res.status(409).json({ error: 'Email already registered' });
  }
  const hash = bcrypt.hashSync(password, 12);
  const encryptedPhone = phone ? encryptField(phone.trim()) : null;
  const result = db
    .prepare('INSERT INTO users (name, email, phone, password_hash, role, district, password_changed_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\'))')
    .run(name.trim(), email.trim().toLowerCase(), encryptedPhone, hash, 'citizen', district || 'Bhopal');

  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(Number(result.lastInsertRowid));
  const { accessToken, refreshToken, sessionId } = createSession(db, user, req, false);
  logAudit({ userId: user.id, action: 'REGISTER', entityType: 'user', entityId: user.id, ipAddress: req.ip });
  res.status(201).json({ token: accessToken, refreshToken, sessionId, user: sanitizeUser(user) });
});

router.get('/me', authenticate, (req, res) => {
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user) return res.status(404).json({ error: 'User not found' });
  res.json({ user: sanitizeUser(user) });
});

router.post('/mfa/setup', authenticate, (req, res) => {
  const { method = 'totp' } = req.body || {};
  const db = getDb();
  if (method === 'email_otp') {
    db.prepare('UPDATE users SET mfa_method = ? WHERE id = ?').run('email_otp', req.user.id);
    return res.json({ method: 'email_otp', message: 'Email OTP method configured. Confirm enable via /mfa/enable.' });
  }

  const secret = generateTotpSecret();
  db.prepare('UPDATE users SET mfa_secret_enc = ?, mfa_method = ? WHERE id = ?').run(encryptField(secret), 'totp', req.user.id);
  const otpauthUri = buildOtpAuthUri(req.user.email, secret);
  res.json({ method: 'totp', secret, otpauthUri });
});

router.post('/mfa/enable', authenticate, (req, res) => {
  const { code, method } = req.body || {};
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  const chosenMethod = method || user.mfa_method || 'totp';

  if (chosenMethod === 'totp') {
    const secret = decryptField(user.mfa_secret_enc);
    if (!verifyTotp(secret, code)) {
      return res.status(400).json({ error: 'Invalid TOTP verification code' });
    }
  }

  db.prepare('UPDATE users SET mfa_enabled = 1, mfa_method = ? WHERE id = ?').run(chosenMethod, req.user.id);
  db.prepare('UPDATE user_sessions SET mfa_verified = 1 WHERE session_id = ?').run(req.user.sid);
  logAudit({ userId: req.user.id, action: 'MFA_ENABLED', entityType: 'user', entityId: req.user.id, details: { method: chosenMethod }, ipAddress: req.ip });
  res.json({ ok: true, mfa_enabled: true, mfa_method: chosenMethod });
});

router.post('/reauth', authenticate, (req, res) => {
  const { password, mfaCode } = req.body || {};
  if (!password) return res.status(400).json({ error: 'Password required for re-authentication' });
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id);
  if (!user || !bcrypt.compareSync(password, user.password_hash)) {
    recordSecurityEvent({
      eventType: 'REAUTH_FAILED',
      severity: 'high',
      userId: req.user.id,
      ipAddress: req.ip,
      endpoint: req.originalUrl,
      method: req.method,
      blocked: true
    });
    return res.status(401).json({ error: 'Invalid password during re-authentication' });
  }
  if (user.mfa_enabled === 1 && user.mfa_method === 'totp') {
    const secret = decryptField(user.mfa_secret_enc);
    if (!verifyTotp(secret, mfaCode)) {
      return res.status(401).json({ error: 'Valid TOTP code required for re-authentication' });
    }
  }
  const reauthToken = signReauthToken(user, req.user.sid);
  logAudit({ userId: user.id, action: 'STEP_UP_REAUTH', entityType: 'user', entityId: user.id, ipAddress: req.ip });
  res.json({ reauthToken, expiresInSeconds: 300 });
});

router.post('/password-reset/request', authLimiter, (req, res) => {
  const { email } = req.body || {};
  if (!email) return res.status(400).json({ error: 'Email is required' });
  const db = getDb();
  const user = db.prepare('SELECT id FROM users WHERE email = ?').get(email.trim().toLowerCase());
  let devOtpPreview = null;
  if (user) {
    const otp = generateNumericOtp(6);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
    db.prepare('INSERT INTO otp_challenges (user_id, purpose, code_hash, expires_at) VALUES (?, ?, ?, ?)').run(
      user.id,
      'password_reset',
      hashToken(otp),
      expiresAt
    );
    logAudit({ userId: user.id, action: 'PASSWORD_RESET_REQUESTED', entityType: 'user', entityId: user.id, ipAddress: req.ip });
    if (process.env.NODE_ENV !== 'production') devOtpPreview = otp;
  }
  res.json({ ok: true, message: 'If the email exists, a reset OTP has been generated.', ...(devOtpPreview ? { devOtpPreview } : {}) });
});

router.post('/password-reset/confirm', authLimiter, (req, res) => {
  const { email, code, newPassword } = req.body || {};
  if (!email || !code || !newPassword) {
    return res.status(400).json({ error: 'Email, OTP code, and newPassword are required' });
  }
  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    return res.status(400).json({ error: `Weak password: ${strength.issues.join(', ')}` });
  }
  const db = getDb();
  const user = db.prepare('SELECT * FROM users WHERE email = ?').get(email.trim().toLowerCase());
  if (!user) return res.status(400).json({ error: 'Invalid reset request' });

  const otpRow = db
    .prepare(
      `SELECT * FROM otp_challenges
       WHERE user_id = ? AND purpose = 'password_reset' AND consumed = 0 AND datetime(expires_at) > datetime('now')
       ORDER BY id DESC LIMIT 1`
    )
    .get(user.id);
  if (!otpRow || otpRow.attempts >= 5 || otpRow.code_hash !== hashToken(String(code).trim())) {
    if (otpRow) db.prepare('UPDATE otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(otpRow.id);
    return res.status(400).json({ error: 'Invalid or expired reset OTP' });
  }

  db.prepare('UPDATE otp_challenges SET consumed = 1 WHERE id = ?').run(otpRow.id);
  db.prepare("UPDATE users SET password_hash = ?, failed_login_count = 0, locked_until = NULL, password_changed_at = datetime('now') WHERE id = ?").run(
    bcrypt.hashSync(newPassword, 12),
    user.id
  );
  // Revoke all existing sessions on password change
  db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ?').run(user.id);
  logAudit({ userId: user.id, action: 'PASSWORD_RESET_COMPLETED', entityType: 'user', entityId: user.id, ipAddress: req.ip, severity: 'warning' });
  res.json({ ok: true });
});

export default router;
