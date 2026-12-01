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
    },
    {
      name: '002_enterprise_security_schema',
      sql: `
        ALTER TABLE users ADD COLUMN mfa_enabled INTEGER DEFAULT 0;
        ALTER TABLE users ADD COLUMN mfa_secret_enc TEXT;
        ALTER TABLE users ADD COLUMN mfa_method TEXT DEFAULT 'totp';
        ALTER TABLE users ADD COLUMN failed_login_count INTEGER DEFAULT 0;
        ALTER TABLE users ADD COLUMN locked_until TEXT;
        ALTER TABLE users ADD COLUMN is_suspended INTEGER DEFAULT 0;
        ALTER TABLE users ADD COLUMN password_changed_at TEXT;

        ALTER TABLE audit_logs ADD COLUMN severity TEXT DEFAULT 'info';
        ALTER TABLE audit_logs ADD COLUMN prev_hash TEXT;
        ALTER TABLE audit_logs ADD COLUMN entry_hash TEXT;

        ALTER TABLE complaint_documents ADD COLUMN sha256_hash TEXT;
        ALTER TABLE complaint_documents ADD COLUMN storage_zone TEXT DEFAULT 'private';

        CREATE TABLE IF NOT EXISTS user_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          session_id TEXT NOT NULL UNIQUE,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          refresh_token_hash TEXT NOT NULL,
          device_fingerprint TEXT,
          ip_address TEXT,
          user_agent TEXT,
          mfa_verified INTEGER DEFAULT 0,
          is_revoked INTEGER DEFAULT 0,
          expires_at TEXT NOT NULL,
          last_active_at TEXT DEFAULT (datetime('now')),
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS otp_challenges (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          purpose TEXT NOT NULL CHECK(purpose IN ('login_mfa', 'password_reset', 'email_verify')),
          code_hash TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          attempts INTEGER DEFAULT 0,
          consumed INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS security_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          event_type TEXT NOT NULL,
          severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
          user_id INTEGER REFERENCES users(id),
          ip_address TEXT,
          endpoint TEXT,
          method TEXT,
          details TEXT,
          blocked INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS security_incidents (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          incident_code TEXT NOT NULL UNIQUE,
          title TEXT NOT NULL,
          severity TEXT NOT NULL CHECK(severity IN ('low', 'medium', 'high', 'critical')),
          status TEXT DEFAULT 'open' CHECK(status IN ('open', 'investigating', 'contained', 'resolved')),
          source_event_id INTEGER REFERENCES security_events(id),
          affected_user_id INTEGER REFERENCES users(id),
          assigned_to INTEGER REFERENCES users(id),
          containment_notes TEXT,
          created_at TEXT DEFAULT (datetime('now')),
          resolved_at TEXT
        );

        CREATE TABLE IF NOT EXISTS api_keys (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          key_name TEXT NOT NULL,
          key_prefix TEXT NOT NULL,
          key_hash TEXT NOT NULL UNIQUE,
          scopes TEXT NOT NULL,
          created_by INTEGER REFERENCES users(id),
          is_active INTEGER DEFAULT 1,
          expires_at TEXT,
          last_used_at TEXT,
          created_at TEXT DEFAULT (datetime('now')),
          revoked_at TEXT
        );

        CREATE TABLE IF NOT EXISTS used_nonces (
          nonce TEXT PRIMARY KEY,
          expires_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS security_scans (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          triggered_by INTEGER REFERENCES users(id),
          overall_status TEXT NOT NULL,
          findings_json TEXT NOT NULL,
          created_at TEXT DEFAULT (datetime('now'))
        );
      `
    },
    {
      name: '003_smart_complaint_system',
      sql: `
        ALTER TABLE complaints ADD COLUMN citizen_name_enc TEXT;
        ALTER TABLE complaints ADD COLUMN citizen_mobile_enc TEXT;
        ALTER TABLE complaints ADD COLUMN citizen_email_enc TEXT;
        ALTER TABLE complaints ADD COLUMN tehsil TEXT;
        ALTER TABLE complaints ADD COLUMN village_ward TEXT;
        ALTER TABLE complaints ADD COLUMN incident_date TEXT;
        ALTER TABLE complaints ADD COLUMN geo_lat REAL;
        ALTER TABLE complaints ADD COLUMN geo_lng REAL;
        ALTER TABLE complaints ADD COLUMN workflow_stage TEXT DEFAULT 'submitted';
        ALTER TABLE complaints ADD COLUMN sentiment TEXT DEFAULT 'neutral';
        ALTER TABLE complaints ADD COLUMN ai_summary TEXT;
        ALTER TABLE complaints ADD COLUMN ai_workflow TEXT;
        ALTER TABLE complaints ADD COLUMN expected_resolution_at TEXT;
        ALTER TABLE complaints ADD COLUMN is_escalated INTEGER DEFAULT 0;
        ALTER TABLE complaints ADD COLUMN escalated_reason TEXT;
        ALTER TABLE complaints ADD COLUMN action_taken TEXT;
        ALTER TABLE complaints ADD COLUMN additional_info_requested TEXT;
        ALTER TABLE complaints ADD COLUMN rating INTEGER;
        ALTER TABLE complaints ADD COLUMN citizen_feedback TEXT;

        CREATE TABLE IF NOT EXISTS complaint_history (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          complaint_id INTEGER NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
          stage TEXT NOT NULL,
          status TEXT NOT NULL,
          actor_id INTEGER REFERENCES users(id),
          actor_role TEXT DEFAULT 'system',
          note TEXT,
          is_public INTEGER DEFAULT 1,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS notifications (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
          complaint_id INTEGER REFERENCES complaints(id) ON DELETE CASCADE,
          type TEXT NOT NULL,
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          is_read INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS escalation_policies (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          priority TEXT NOT NULL UNIQUE CHECK(priority IN ('critical', 'high', 'medium', 'low')),
          sla_hours INTEGER NOT NULL,
          auto_escalate_after_hours INTEGER NOT NULL,
          repeat_threshold INTEGER DEFAULT 3,
          updated_by INTEGER REFERENCES users(id),
          updated_at TEXT DEFAULT (datetime('now'))
        );
      `
    },
    {
      name: '004_performance_indexes',
      sql: `
        CREATE INDEX IF NOT EXISTS idx_complaints_district ON complaints(district);
        CREATE INDEX IF NOT EXISTS idx_complaints_dept ON complaints(department_id);
        CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
        CREATE INDEX IF NOT EXISTS idx_complaints_citizen ON complaints(citizen_id);
        CREATE INDEX IF NOT EXISTS idx_complaints_created ON complaints(created_at);
        CREATE INDEX IF NOT EXISTS idx_history_complaint ON complaint_history(complaint_id);
        CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read);
        CREATE INDEX IF NOT EXISTS idx_sessions_user ON user_sessions(user_id, is_revoked);
        CREATE INDEX IF NOT EXISTS idx_sec_events_ip_type ON security_events(ip_address, event_type, created_at);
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
