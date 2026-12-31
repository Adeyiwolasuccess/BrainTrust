import type { DatabaseSync } from 'node:sqlite';

interface Migration {
  version: number;
  name: string;
  sql: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: '001_initial_schema',
    sql: `
      CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        day_rollover_hour INTEGER NOT NULL DEFAULT 3,
        theme TEXT NOT NULL DEFAULT 'dark',
        default_pomodoro_preset TEXT NOT NULL DEFAULT '25/5',
        custom_focus_minutes INTEGER NOT NULL DEFAULT 45,
        custom_break_minutes INTEGER NOT NULL DEFAULT 10,
        sound_enabled INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS tracks (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        slug TEXT NOT NULL UNIQUE,
        color TEXT NOT NULL,
        icon TEXT NOT NULL,
        weekly_target_minutes INTEGER NOT NULL DEFAULT 180,
        sort_order INTEGER NOT NULL DEFAULT 0,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS goals (
        id TEXT PRIMARY KEY,
        track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        target_date TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS commitments (
        id TEXT PRIMARY KEY,
        track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
        goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
        title TEXT NOT NULL,
        schedule_type TEXT NOT NULL,
        days_of_week TEXT NOT NULL DEFAULT '[1,2,3,4,5]',
        weekly_quota_count INTEGER,
        metric_unit TEXT NOT NULL DEFAULT 'minutes',
        target_value REAL NOT NULL,
        floor_value REAL,
        grace_days_per_week INTEGER NOT NULL DEFAULT 1,
        archived INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS check_ins (
        id TEXT PRIMARY KEY,
        commitment_id TEXT NOT NULL REFERENCES commitments(id) ON DELETE CASCADE,
        logical_date TEXT NOT NULL,
        status TEXT NOT NULL,
        metric_value REAL NOT NULL DEFAULT 0,
        friction_tag TEXT,
        note TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL,
        UNIQUE(commitment_id, logical_date)
      );
      CREATE INDEX IF NOT EXISTS idx_check_ins_date ON check_ins(logical_date);

      CREATE TABLE IF NOT EXISTS focus_sessions (
        id TEXT PRIMARY KEY,
        track_id TEXT NOT NULL REFERENCES tracks(id) ON DELETE CASCADE,
        commitment_id TEXT REFERENCES commitments(id) ON DELETE SET NULL,
        goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
        logical_date TEXT NOT NULL,
        intention TEXT NOT NULL DEFAULT '',
        preset TEXT NOT NULL DEFAULT '25/5',
        planned_minutes INTEGER NOT NULL,
        actual_minutes REAL NOT NULL DEFAULT 0,
        overtime_minutes REAL NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'in_progress',
        outcome TEXT,
        reflection TEXT NOT NULL DEFAULT '',
        started_at TEXT NOT NULL,
        ended_at TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_focus_sessions_date ON focus_sessions(logical_date);

      CREATE TABLE IF NOT EXISTS daily_intentions (
        id TEXT PRIMARY KEY,
        logical_date TEXT NOT NULL,
        position INTEGER NOT NULL CHECK (position IN (1, 2, 3)),
        title TEXT NOT NULL,
        track_id TEXT REFERENCES tracks(id) ON DELETE SET NULL,
        commitment_id TEXT REFERENCES commitments(id) ON DELETE SET NULL,
        completed INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        UNIQUE(logical_date, position)
      );

      CREATE TABLE IF NOT EXISTS notes (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        slug TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'study_note',
        logical_date TEXT,
        track_id TEXT REFERENCES tracks(id) ON DELETE SET NULL,
        goal_id TEXT REFERENCES goals(id) ON DELETE SET NULL,
        body TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        word_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_notes_type_date ON notes(type, logical_date);

      CREATE TABLE IF NOT EXISTS note_links (
        id TEXT PRIMARY KEY,
        source_note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        target_title TEXT NOT NULL,
        target_title_lower TEXT NOT NULL,
        UNIQUE(source_note_id, target_title_lower)
      );
      CREATE INDEX IF NOT EXISTS idx_note_links_target ON note_links(target_title_lower);

      CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
        title,
        body,
        tags,
        content='notes',
        content_rowid='rowid'
      );

      CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
        INSERT INTO notes_fts(rowid, title, body, tags)
        VALUES (new.rowid, new.title, new.body, new.tags);
      END;

      CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, body, tags)
        VALUES ('delete', old.rowid, old.title, old.body, old.tags);
      END;

      CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
        INSERT INTO notes_fts(notes_fts, rowid, title, body, tags)
        VALUES ('delete', old.rowid, old.title, old.body, old.tags);
        INSERT INTO notes_fts(rowid, title, body, tags)
        VALUES (new.rowid, new.title, new.body, new.tags);
      END;
    `,
  },
  {
    version: 2,
    name: '002_phase2_digital_brain',
    sql: `
      ALTER TABLE settings ADD COLUMN vault_sync_dir TEXT NOT NULL DEFAULT '';
      ALTER TABLE notes ADD COLUMN writing_stage TEXT;
      ALTER TABLE notes ADD COLUMN word_target INTEGER;
      ALTER TABLE notes ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE notes ADD COLUMN vault_path TEXT;

      CREATE TABLE IF NOT EXISTS saved_searches (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        query TEXT NOT NULL DEFAULT '',
        note_type TEXT,
        track_id TEXT REFERENCES tracks(id) ON DELETE SET NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 3,
    name: '003_universal_personalization',
    sql: `
      ALTER TABLE settings ADD COLUMN display_name TEXT NOT NULL DEFAULT '';
      ALTER TABLE settings ADD COLUMN accent_color TEXT NOT NULL DEFAULT 'emerald';
      ALTER TABLE settings ADD COLUMN ui_density TEXT NOT NULL DEFAULT 'comfortable';
      ALTER TABLE settings ADD COLUMN auto_vault_sync INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE settings ADD COLUMN onboarding_completed INTEGER NOT NULL DEFAULT 0;
    `,
  },
  {
    version: 4,
    name: '004_brain_upgrades',
    sql: `
      CREATE TABLE IF NOT EXISTS flashcards (
        id TEXT PRIMARY KEY,
        note_id TEXT NOT NULL REFERENCES notes(id) ON DELETE CASCADE,
        front TEXT NOT NULL,
        back TEXT NOT NULL,
        ease_factor REAL NOT NULL DEFAULT 2.5,
        interval_days INTEGER NOT NULL DEFAULT 0,
        repetitions INTEGER NOT NULL DEFAULT 0,
        due_date TEXT NOT NULL,
        last_reviewed_at TEXT,
        created_at TEXT NOT NULL,
        UNIQUE(note_id, front)
      );
      CREATE INDEX IF NOT EXISTS idx_flashcards_due ON flashcards(due_date);
    `,
  },
  // Version 5 (005_phase4_cloud_and_auth) is reserved for suspended Milestone 4.
  {
    version: 6,
    name: '006_focus_music',
    sql: `
      ALTER TABLE settings ADD COLUMN music_dir TEXT NOT NULL DEFAULT '';

      CREATE TABLE IF NOT EXISTS music_presets (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'Custom',
        provider TEXT NOT NULL,
        source_url TEXT NOT NULL,
        embed_url TEXT NOT NULL,
        created_at TEXT NOT NULL
      );
    `,
  },
  {
    version: 7,
    name: '007_text_size',
    sql: `
      ALTER TABLE settings ADD COLUMN text_size TEXT NOT NULL DEFAULT 'default';
    `,
  },
  {
    version: 8,
    name: '008_milestone4_auth_cloud_sharing',
    sql: `
      ALTER TABLE settings ADD COLUMN skip_welcome_screen INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE settings ADD COLUMN cloud_sync_url TEXT NOT NULL DEFAULT '';
      ALTER TABLE settings ADD COLUMN cloud_sync_enabled INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE settings ADD COLUMN last_cloud_sync_at TEXT;

      CREATE TABLE IF NOT EXISTS accounts (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        display_name TEXT NOT NULL DEFAULT '',
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS auth_sessions (
        token_hash TEXT PRIMARY KEY,
        account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
        remember INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at);

      CREATE TABLE IF NOT EXISTS shared_snapshots (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        title TEXT NOT NULL,
        summary_json TEXT NOT NULL,
        revoked INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
    `,
  },
];

export function runMigrations(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (applied.has(migration.version)) continue;
    db.exec('BEGIN;');
    try {
      db.exec(migration.sql);
      db.prepare('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)').run(
        migration.version,
        migration.name,
        new Date().toISOString(),
      );
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }
  }
}
