import { getDb } from '../db/database.js';
import { recordSecurityEvent } from '../services/threatDetector.js';

const WAF_RULES = [
  {
    type: 'WAF_PATH_TRAVERSAL',
    severity: 'high',
    regex: /(\.\.\/|\.\.\\|%2e%2e%2f|%2e%2e\\)/i
  },
  {
    type: 'WAF_XSS_ATTEMPT',
    severity: 'high',
    regex: /(<\s*script\b|javascript\s*:|on(error|load|click|mouseover)\s*=|<\s*iframe\b)/i
  },
  {
    type: 'WAF_SQL_INJECTION',
    severity: 'critical',
    regex: /(\bunion\s+(all\s+)?select\b|\bdrop\s+table\b|\binsert\s+into\b|\bdelete\s+from\b|('\s*or\s+'?1'?\s*=\s*'?1)|(--\s*$)|(\bsleep\s*\(\s*\d+\s*\)))/i
  },
  {
    type: 'WAF_COMMAND_INJECTION',
    severity: 'critical',
    regex: /(;\s*(cat|ls|id|whoami|uname|rm|curl|wget|powershell|cmd)\b|\|\s*(sh|bash|cmd|powershell)\b|\$\([^)]+\)|`[^`]+`|\bchild_process\b)/i
  },
  {
    type: 'WAF_SSRF_ATTEMPT',
    severity: 'high',
    regex: /(169\.254\.169\.254|metadata\.google\.internal|file:\/\/|gopher:\/\/|dict:\/\/)/i
  }
];

const requestVolumeMap = new Map();

export function securityHeadersMiddleware(_req, res, next) {
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: https://*.tile.openstreetmap.org",
      "connect-src 'self'",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'"
    ].join('; ')
  );
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
  next();
}

function collectStrings(value, acc = []) {
  if (typeof value === 'string') acc.push(value);
  else if (Array.isArray(value)) value.forEach((v) => collectStrings(v, acc));
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => collectStrings(v, acc));
  return acc;
}

export function wafAndAbuseMiddleware(req, res, next) {
  // 1. Unusual API Volume Detection
  const ip = req.ip || 'unknown';
  const now = Date.now();
  const entry = requestVolumeMap.get(ip) || { count: 0, windowStart: now };
  if (now - entry.windowStart > 60_000) {
    entry.count = 1;
    entry.windowStart = now;
  } else {
    entry.count += 1;
  }
  requestVolumeMap.set(ip, entry);

  if (entry.count === 120) {
    recordSecurityEvent({
      eventType: 'UNUSUAL_API_VOLUME',
      severity: 'medium',
      ipAddress: ip,
      endpoint: req.originalUrl,
      method: req.method,
      details: { requestsInMinute: entry.count }
    });
  }

  // 2. HTTP Parameter Pollution (HPP) Protection
  for (const [k, v] of Object.entries(req.query || {})) {
    if (Array.isArray(v)) {
      recordSecurityEvent({
        eventType: 'WAF_HPP_ATTEMPT',
        severity: 'medium',
        ipAddress: ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { param: k },
        blocked: true
      });
      return res.status(400).json({ error: `Duplicate query parameter '${k}' rejected` });
    }
  }

  // 3. Inspection of URL, query, and JSON body strings
  const decodedUrl = (() => {
    try {
      return decodeURIComponent(req.originalUrl || '');
    } catch {
      return req.originalUrl || '';
    }
  })();

  const candidates = [decodedUrl, ...collectStrings(req.query), ...collectStrings(req.body)];
  for (const text of candidates) {
    for (const rule of WAF_RULES) {
      if (rule.regex.test(text)) {
        recordSecurityEvent({
          eventType: rule.type,
          severity: rule.severity,
          userId: req.user?.id || null,
          ipAddress: ip,
          endpoint: req.originalUrl,
          method: req.method,
          details: { sample: text.slice(0, 120) },
          blocked: true
        });
        return res.status(403).json({ error: 'Request blocked by Web Application Firewall', code: rule.type });
      }
    }
  }

  next();
}

export function csrfProtectionMiddleware(allowedOrigins) {
  return (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

    const origin = req.headers.origin;
    if (origin && !allowedOrigins.includes(origin)) {
      recordSecurityEvent({
        eventType: 'CSRF_ORIGIN_MISMATCH',
        severity: 'high',
        ipAddress: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        details: { origin },
        blocked: true
      });
      return res.status(403).json({ error: 'Cross-origin request blocked by CSRF policy' });
    }

    // Block simple cross-site HTML form POSTs lacking custom header or JSON content-type
    const contentType = req.headers['content-type'] || '';
    const hasCustomHeader = Boolean(req.headers['x-requested-with'] || req.headers.authorization || req.headers['x-api-key']);
    if (!hasCustomHeader && contentType.includes('application/x-www-form-urlencoded')) {
      recordSecurityEvent({
        eventType: 'CSRF_MISSING_TOKEN_HEADER',
        severity: 'high',
        ipAddress: req.ip,
        endpoint: req.originalUrl,
        method: req.method,
        blocked: true
      });
      return res.status(403).json({ error: 'CSRF protection: missing required request verification header' });
    }

    next();
  };
}

export function requireReplayProtection(req, res, next) {
  const nonce = req.headers['x-idempotency-nonce'];
  const ts = req.headers['x-request-timestamp'];

  if (!nonce || !ts) {
    return res.status(400).json({ error: 'Replay protection headers (X-Idempotency-Nonce, X-Request-Timestamp) required' });
  }

  const reqTime = Number(ts);
  if (!Number.isFinite(reqTime) || Math.abs(Date.now() - reqTime) > 5 * 60 * 1000) {
    return res.status(400).json({ error: 'Request timestamp expired or invalid' });
  }

  const db = getDb();
  db.prepare("DELETE FROM used_nonces WHERE datetime(expires_at) < datetime('now')").run();
  const existing = db.prepare('SELECT 1 FROM used_nonces WHERE nonce = ?').get(String(nonce));
  if (existing) {
    recordSecurityEvent({
      eventType: 'REPLAY_ATTACK_DETECTED',
      severity: 'high',
      userId: req.user?.id || null,
      ipAddress: req.ip,
      endpoint: req.originalUrl,
      method: req.method,
      blocked: true
    });
    return res.status(409).json({ error: 'Replay detected: request nonce already consumed' });
  }

  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO used_nonces (nonce, expires_at) VALUES (?, ?)').run(String(nonce), expiresAt);
  next();
}
