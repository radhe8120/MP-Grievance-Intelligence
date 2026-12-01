import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

let db;

export function getDb() {
  if (!db) {
    const dbPath = process.env.DB_PATH || path.join(__dirname, 'grievance.sqlite');
    db = new DatabaseSync(dbPath);
    if (dbPath !== ':memory:') {
      db.exec('PRAGMA journal_mode = WAL;');
    }
    db.exec('PRAGMA foreign_keys = ON;');
  }
  return db;
}

export function runMigrations() {
  const database = getDb();

  database.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      applied_at TEXT DEFAULT (datetime('now'))
    );
  `);

  const migrations = [
    {
      name: '001_initial_schema',
      sql: `
        CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          phone TEXT,
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK(role IN ('citizen', 'officer', 'admin')),
          department_id INTEGER,
          district TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS departments (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          code TEXT NOT NULL UNIQUE,
          name_en TEXT NOT NULL,
          name_hi TEXT NOT NULL,
          description_en TEXT,
          description_hi TEXT,
          sla_hours INTEGER DEFAULT 72,
          is_active INTEGER DEFAULT 1
        );

        CREATE TABLE IF NOT EXISTS categories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          department_id INTEGER NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
          code TEXT NOT NULL UNIQUE,
          name_en TEXT NOT NULL,
          name_hi TEXT NOT NULL,
          is_emergency INTEGER DEFAULT 0,
          emergency_guidance_en TEXT,
          emergency_guidance_hi TEXT,
          is_active INTEGER DEFAULT 1,
          sort_order INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS subcategories (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
          code TEXT NOT NULL UNIQUE,
          name_en TEXT NOT NULL,
          name_hi TEXT NOT NULL,
          is_emergency INTEGER DEFAULT 0,
          is_active INTEGER DEFAULT 1,
          sort_order INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS complaints (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          reference_number TEXT NOT NULL UNIQUE,
          citizen_id INTEGER REFERENCES users(id),
          department_id INTEGER REFERENCES departments(id),
          category_id INTEGER REFERENCES categories(id),
          subcategory_id INTEGER REFERENCES subcategories(id),
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          language TEXT DEFAULT 'en',
          district TEXT NOT NULL,
          location_area TEXT,
          status TEXT DEFAULT 'submitted' CHECK(status IN ('submitted', 'under_review', 'in_progress', 'resolved', 'reopened')),
          priority TEXT DEFAULT 'medium' CHECK(priority IN ('low', 'medium', 'high', 'critical')),
          is_emergency INTEGER DEFAULT 0,
          assigned_officer_id INTEGER REFERENCES users(id),
          ai_predicted_department TEXT,
          ai_predicted_category TEXT,
          ai_predicted_subcategory TEXT,
          ai_intent TEXT,
          ai_keywords TEXT,
          ai_confidence REAL DEFAULT 0.0,
          ai_reason TEXT,
          ai_cluster_id INTEGER,
          similar_complaint_ids TEXT,
          human_verified_classification INTEGER DEFAULT 0,
          resolution_notes TEXT,
          reopened_count INTEGER DEFAULT 0,
          is_synthetic INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now')),
          resolved_at TEXT
        );

        CREATE TABLE IF NOT EXISTS complaint_documents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
          original_name TEXT NOT NULL,
          stored_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          size_bytes INTEGER NOT NULL,
          uploaded_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS root_cause_clusters (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cluster_code TEXT NOT NULL UNIQUE,
          title_en TEXT NOT NULL,
          title_hi TEXT NOT NULL,
          department_id INTEGER REFERENCES departments(id),
          district TEXT NOT NULL,
          category_id INTEGER REFERENCES categories(id),
          complaint_count INTEGER DEFAULT 0,
          reopened_rate REAL DEFAULT 0.0,
          trend_direction TEXT DEFAULT 'rising',
          problem_summary TEXT NOT NULL,
          supporting_evidence TEXT NOT NULL,
          possible_root_causes TEXT NOT NULL,
          alternative_explanations TEXT,
          confidence_level TEXT DEFAULT 'medium',
          recommended_investigation TEXT,
          preventive_intervention TEXT,
          verification_status TEXT DEFAULT 'ai_hypothesis' CHECK(verification_status IN ('ai_hypothesis', 'under_investigation', 'confirmed', 'dismissed')),
          verified_by INTEGER REFERENCES users(id),
          is_synthetic INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS interventions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          cluster_id INTEGER REFERENCES root_cause_clusters(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          department_id INTEGER REFERENCES departments(id),
          district TEXT,
          assigned_officer_id INTEGER REFERENCES users(id),
          status TEXT DEFAULT 'planned' CHECK(status IN ('planned', 'in_progress', 'completed')),
          effectiveness_score REAL,
          created_by INTEGER REFERENCES users(id),
          created_at TEXT DEFAULT (datetime('now')),
          completed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS promotional_banners (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          slot_number INTEGER NOT NULL UNIQUE CHECK(slot_number BETWEEN 1 AND 6),
          title_en TEXT NOT NULL,
          title_hi TEXT NOT NULL,
          message_en TEXT NOT NULL,
          message_hi TEXT NOT NULL,
          image_url TEXT NOT NULL,
          is_active INTEGER DEFAULT 1,
          sort_order INTEGER DEFAULT 0,
          updated_by INTEGER REFERENCES users(id),
          updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS announcements (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          title_en TEXT NOT NULL,
          title_hi TEXT NOT NULL,
          content_en TEXT NOT NULL,
          content_hi TEXT NOT NULL,
          is_active INTEGER DEFAULT 1,
          created_by INTEGER REFERENCES users(id),
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS faqs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          question_en TEXT NOT NULL,
          question_hi TEXT NOT NULL,
          answer_en TEXT NOT NULL,
          answer_hi TEXT NOT NULL,
          category TEXT DEFAULT 'general',
          is_active INTEGER DEFAULT 1,
          sort_order INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS ai_feedback (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
          predicted_category TEXT,
          corrected_category TEXT NOT NULL,
          officer_id INTEGER REFERENCES users(id),
          notes TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER REFERENCES users(id),
          action TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_id TEXT,
          details TEXT,
          ip_address TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        );
      `
    }
  ];

  const checkStmt = database.prepare('SELECT 1 FROM schema_migrations WHERE name = ?');
  const insertStmt = database.prepare('INSERT INTO schema_migrations (name) VALUES (?)');

  for (const m of migrations) {
    const exists = checkStmt.get(m.name);
    if (!exists) {
      database.exec(m.sql);
      insertStmt.run(m.name);
    }
  }
}
