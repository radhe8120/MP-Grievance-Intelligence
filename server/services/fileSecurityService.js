import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const PRIVATE_UPLOAD_DIR = path.join(__dirname, '..', 'private_uploads');
if (!fs.existsSync(PRIVATE_UPLOAD_DIR)) fs.mkdirSync(PRIVATE_UPLOAD_DIR, { recursive: true });

const SIGNATURES = {
  'image/jpeg': (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  'image/png': (buf) => buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47,
  'image/webp': (buf) =>
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP',
  'application/pdf': (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  'image/svg+xml': (buf) => {
    const txt = buf.toString('utf8').toLowerCase();
    return txt.includes('<svg') && !txt.includes('<script') && !/on[a-z]+\s*=/.test(txt);
  }
};

const EXECUTABLE_OR_MALICIOUS_PATTERNS = [
  Buffer.from([0x4d, 0x5a]), // Windows PE/EXE MZ header
  Buffer.from([0x7f, 0x45, 0x4c, 0x46]) // Linux ELF header
];

export function validateAndScanUploadedFile(filePath, declaredMime) {
  const buf = fs.readFileSync(filePath);

  // 1. Heuristic Malware / Executable Signature Scan
  for (const sig of EXECUTABLE_OR_MALICIOUS_PATTERNS) {
    if (buf.subarray(0, sig.length).equals(sig)) {
      fs.unlinkSync(filePath);
      throw new Error('Security block: executable binary signature detected');
    }
  }

  const headAscii = buf.subarray(0, Math.min(buf.length, 4096)).toString('utf8').toLowerCase();
  if (declaredMime !== 'application/pdf' && (headAscii.includes('<?php') || headAscii.includes('<script'))) {
    fs.unlinkSync(filePath);
    throw new Error('Security block: embedded script payload detected in uploaded file');
  }

  // 2. Magic-Byte Signature Verification matching declared MIME
  const validator = SIGNATURES[declaredMime];
  if (!validator || !validator(buf)) {
    fs.unlinkSync(filePath);
    throw new Error(`File signature does not match declared type (${declaredMime})`);
  }

  // 3. Compute SHA-256 checksum for integrity
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
  return { sha256, sizeBytes: buf.length };
}

export function sanitizeFilename(name) {
  return path.basename(String(name || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
}
