import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getDb } from '../db/database.js';
import { encryptField, decryptField, hashToken } from './cryptoService.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_DIR = path.join(__dirname, '..', 'backups');

export function createEncryptedBackup() {
  if (!fs.existsSync(BACKUP_DIR)) fs.mkdirSync(BACKUP_DIR, { recursive: true });
  const db = getDb();

  const tables = [
    'departments', 'categories', 'subcategories', 'complaints',
    'root_cause_clusters', 'interventions', 'promotional_banners',
    'announcements', 'faqs', 'security_incidents'
  ];

  const payload = {
    createdAt: new Date().toISOString(),
    schemaVersion: '002_enterprise_security_schema',
    tables: {}
  };

  for (const t of tables) {
    payload.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
  }

  const json = JSON.stringify(payload);
  const checksum = hashToken(json);
  const encrypted = encryptField(json);

  const filename = `backup-${Date.now()}.enc.json`;
  const fullPath = path.join(BACKUP_DIR, filename);
  fs.writeFileSync(fullPath, JSON.stringify({ checksum, ciphertext: encrypted }, null, 2));

  return {
    filename,
    checksum,
    sizeBytes: fs.statSync(fullPath).size,
    tableCounts: Object.fromEntries(tables.map((t) => [t, payload.tables[t].length]))
  };
}

export function verifyEncryptedBackup(filename) {
  if (!filename || filename.includes('..') || filename.includes('/') || filename.includes('\\')) {
    throw new Error('Invalid backup filename');
  }
  const fullPath = path.join(BACKUP_DIR, filename);
  if (!fs.existsSync(fullPath)) {
    throw new Error('Backup file not found');
  }
  const raw = JSON.parse(fs.readFileSync(fullPath, 'utf8'));
  const decryptedJson = decryptField(raw.ciphertext);
  if (!decryptedJson) {
    throw new Error('Backup decryption failed or tampered');
  }
  const actualChecksum = hashToken(decryptedJson);
  if (actualChecksum !== raw.checksum) {
    throw new Error('Backup integrity checksum mismatch');
  }
  const parsed = JSON.parse(decryptedJson);
  return {
    verified: true,
    createdAt: parsed.createdAt,
    schemaVersion: parsed.schemaVersion,
    tableCounts: Object.fromEntries(Object.entries(parsed.tables).map(([k, v]) => [k, v.length]))
  };
}

export function listEncryptedBackups() {
  if (!fs.existsSync(BACKUP_DIR)) return [];
  return fs
    .readdirSync(BACKUP_DIR)
    .filter((f) => f.endsWith('.enc.json'))
    .sort()
    .reverse()
    .slice(0, 10)
    .map((f) => ({
      filename: f,
      sizeBytes: fs.statSync(path.join(BACKUP_DIR, f)).size
    }));
}
