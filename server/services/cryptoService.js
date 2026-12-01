import crypto from 'node:crypto';

const DEFAULT_DEV_KEY = 'dev-only-mp-grievance-field-encryption-key-32b';
let cachedKey = null;

function getEncryptionKey() {
  if (cachedKey) return cachedKey;
  const raw = process.env.FIELD_ENCRYPTION_KEY || DEFAULT_DEV_KEY;
  if (process.env.NODE_ENV === 'production' && raw === DEFAULT_DEV_KEY) {
    throw new Error('FIELD_ENCRYPTION_KEY must be set in production');
  }
  cachedKey = crypto.scryptSync(raw, 'mp-grievance-v2-salt', 32);
  return cachedKey;
}

export function encryptField(plaintext) {
  if (plaintext === null || plaintext === undefined || plaintext === '') return null;
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `enc:v1:${iv.toString('base64')}:${tag.toString('base64')}:${encrypted.toString('base64')}`;
}

export function decryptField(payload) {
  if (!payload || typeof payload !== 'string') return payload;
  if (!payload.startsWith('enc:v1:')) return payload;
  const parts = payload.split(':');
  if (parts.length !== 5) return null;
  try {
    const [, , ivB64, tagB64, dataB64] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
    decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataB64, 'base64')),
      decipher.final()
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

export function hashToken(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

export function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateNumericOtp(digits = 6) {
  const max = 10 ** digits;
  const num = crypto.randomInt(0, max);
  return String(num).padStart(digits, '0');
}

// --- RFC 6238 TOTP Implementation (Base32 + HMAC-SHA1) ---
const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(length = 20) {
  const bytes = crypto.randomBytes(length);
  let secret = '';
  for (let i = 0; i < bytes.length; i++) {
    secret += BASE32_ALPHABET[bytes[i] % 32];
  }
  return secret;
}

function base32Decode(str) {
  const clean = str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function computeTotpCode(secret, timeStepOffset = 0, stepSeconds = 30) {
  const key = base32Decode(secret);
  const counter = Math.floor(Date.now() / 1000 / stepSeconds) + timeStepOffset;
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const hmac = crypto.createHmac('sha1', key).update(buf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

export function verifyTotp(secret, token) {
  if (!secret || !token || !/^\d{6}$/.test(String(token).trim())) return false;
  const clean = String(token).trim();
  for (const offset of [-1, 0, 1]) {
    const expected = computeTotpCode(secret, offset);
    if (crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(clean))) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email, secret, issuer = 'MPGrievanceAI') {
  return `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(email)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
}

export function validatePasswordStrength(password) {
  const issues = [];
  if (typeof password !== 'string' || password.length < 10) {
    issues.push('Minimum 10 characters required');
  }
  if (!/[A-Z]/.test(password || '')) issues.push('At least 1 uppercase letter');
  if (!/[a-z]/.test(password || '')) issues.push('At least 1 lowercase letter');
  if (!/[0-9]/.test(password || '')) issues.push('At least 1 digit');
  if (!/[^A-Za-z0-9]/.test(password || '')) issues.push('At least 1 special character');
  return { valid: issues.length === 0, issues };
}

const SENSITIVE_KEYS = new Set([
  'password', 'password_hash', 'otp', 'code', 'token', 'accessToken',
  'refreshToken', 'secret', 'mfa_secret', 'mfa_secret_enc', 'authorization'
]);

export function redactSensitive(obj) {
  if (!obj || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(redactSensitive);
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (SENSITIVE_KEYS.has(k) || SENSITIVE_KEYS.has(k.toLowerCase())) {
      out[k] = '[REDACTED]';
    } else if (v && typeof v === 'object') {
      out[k] = redactSensitive(v);
    } else {
      out[k] = v;
    }
  }
  return out;
}
