import jwt from 'jsonwebtoken';
import { getDb } from '../db/database.js';
import { hashToken } from '../services/cryptoService.js';
import { recordSecurityEvent } from '../services/threatDetector.js';

function getJwtSecret() {
  const secret = process.env.JWT_SECRET || 'mp-grievance-dev-secret-change-in-prod';
  if (process.env.NODE_ENV === 'production' && secret === 'mp-grievance-dev-secret-change-in-prod') {
    throw new Error('JWT_SECRET must be set in production');
  }
  return secret;
}

export function buildDeviceFingerprint(req) {
  const ua = req.headers['user-agent'] || 'unknown';
  return hashToken(ua).slice(0, 24);
}

export function signAccessToken(user, sessionId, mfaVerified = false) {
  return jwt.sign(
    {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      district: user.district,
      sid: sessionId,
      mfa: Boolean(mfaVerified),
      type: 'access'
    },
    getJwtSecret(),
    { expiresIn: '15m', algorithm: 'HS256' }
  );
}

export function signChallengeToken(user) {
  return jwt.sign(
    { id: user.id, email: user.email, role: user.role, type: 'mfa_challenge' },
    getJwtSecret(),
    { expiresIn: '5m', algorithm: 'HS256' }
  );
}

export function signReauthToken(user, sessionId) {
  return jwt.sign(
    { id: user.id, sid: sessionId, type: 'reauth' },
    getJwtSecret(),
    { expiresIn: '5m', algorithm: 'HS256' }
  );
}

export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] });
}

export function authenticate(req, res, next) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required' });
  }
  const token = header.slice(7);
  try {
    const decoded = verifyToken(token);
    if (decoded.type !== 'access' || !decoded.sid) {
      return res.status(401).json({ error: 'Invalid access token type' });
    }

    const db = getDb();
    const session = db
      .prepare(
        `SELECT s.*, u.is_suspended, u.role as current_role, u.mfa_enabled
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.session_id = ?`
      )
      .get(decoded.sid);

    if (!session || session.is_revoked === 1 || new Date(session.expires_at) <= new Date()) {
      return res.status(401).json({ error: 'Session expired or revoked' });
    }
    if (session.is_suspended === 1) {
      return res.status(403).json({ error: 'Account suspended by security administrator' });
    }

    const currentFp = buildDeviceFingerprint(req);
    if (session.device_fingerprint && session.device_fingerprint !== currentFp) {
      recordSecurityEvent({
        eventType: 'ABNORMAL_SESSION_BEHAVIOR',
        severity: 'medium',
        userId: decoded.id,
        ipAddress: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { reason: 'Device fingerprint changed mid-session' }
      });
    }

    db.prepare("UPDATE user_sessions SET last_active_at = datetime('now') WHERE session_id = ?").run(decoded.sid);

    req.user = {
      ...decoded,
      role: session.current_role,
      mfaVerified: Boolean(session.mfa_verified),
      mfaEnabled: Boolean(session.mfa_enabled)
    };
    next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

export function optionalAuth(req, _res, next) {
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    try {
      const decoded = verifyToken(header.slice(7));
      if (decoded.type === 'access' && decoded.sid) {
        const db = getDb();
        const session = db
          .prepare('SELECT is_revoked, expires_at FROM user_sessions WHERE session_id = ?')
          .get(decoded.sid);
        if (session && session.is_revoked === 0 && new Date(session.expires_at) > new Date()) {
          req.user = decoded;
        }
      }
    } catch {
      // ignore invalid optional token
    }
  }
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (!roles.includes(req.user.role)) {
      recordSecurityEvent({
        eventType: roles.includes('admin') ? 'UNAUTHORIZED_ADMIN_PROBE' : 'PRIVILEGE_ESCALATION_ATTEMPT',
        severity: 'high',
        userId: req.user.id,
        ipAddress: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { userRole: req.user.role, requiredRoles: roles },
        blocked: true
      });
      return res.status(403).json({ error: 'Insufficient permissions for this action' });
    }
    next();
  };
}

export function requireReauth(req, res, next) {
  const token = req.headers['x-reauth-token'];
  if (!token) {
    return res.status(428).json({ error: 'Step-up re-authentication required for sensitive action', code: 'REAUTH_REQUIRED' });
  }
  try {
    const decoded = verifyToken(token);
    if (decoded.type !== 'reauth' || decoded.id !== req.user?.id || decoded.sid !== req.user?.sid) {
      return res.status(403).json({ error: 'Invalid re-authentication token' });
    }
    next();
  } catch {
    return res.status(428).json({ error: 'Re-authentication token expired; please re-authenticate', code: 'REAUTH_REQUIRED' });
  }
}

export function requireApiKeyScope(requiredScope) {
  return (req, res, next) => {
    const rawKey = req.headers['x-api-key'];
    if (!rawKey) return res.status(401).json({ error: 'X-API-Key header required' });
    const db = getDb();
    const record = db
      .prepare('SELECT * FROM api_keys WHERE key_hash = ? AND is_active = 1')
      .get(hashToken(rawKey));
    if (!record || (record.expires_at && new Date(record.expires_at) <= new Date())) {
      recordSecurityEvent({
        eventType: 'INVALID_API_KEY',
        severity: 'medium',
        ipAddress: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        blocked: true
      });
      return res.status(401).json({ error: 'Invalid or expired API key' });
    }
    const scopes = record.scopes.split(',').map((s) => s.trim());
    if (requiredScope && !scopes.includes(requiredScope) && !scopes.includes('*')) {
      return res.status(403).json({ error: 'API key lacks required scope' });
    }
    db.prepare("UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?").run(record.id);
    req.apiKey = record;
    next();
  };
}
