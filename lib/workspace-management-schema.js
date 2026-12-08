export const workspaceSchemaVersion = 30;

export function installWorkspaceManagement(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      ALTER TABLE employees ADD COLUMN company TEXT CHECK (company IN ('concept','rio','both'));
      ALTER TABLE employees ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE clients ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE projects ADD COLUMN company TEXT CHECK (company IN ('concept','rio'));
      ALTER TABLE projects ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE tasks ADD COLUMN company TEXT CHECK (company IN ('concept','rio'));
      ALTER TABLE tasks ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE tasks ADD COLUMN created_by INTEGER REFERENCES employees(id);
      ALTER TABLE tasks ADD COLUMN created_at INTEGER;
      ALTER TABLE tasks ADD COLUMN shoot_type TEXT;
      ALTER TABLE tasks ADD COLUMN description TEXT;
      ALTER TABLE tasks ADD COLUMN requirements TEXT;
      ALTER TABLE tasks ADD COLUMN deliverables TEXT;
      ALTER TABLE tasks ADD COLUMN shoot_notes TEXT;
      ALTER TABLE payments ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE payments ADD COLUMN method TEXT;
      ALTER TABLE payments ADD COLUMN transaction_ref TEXT;
      ALTER TABLE payments ADD COLUMN invoice_ref TEXT;
      ALTER TABLE payments ADD COLUMN locked_at INTEGER;
      CREATE UNIQUE INDEX payment_transaction_ref ON payments(transaction_ref COLLATE NOCASE) WHERE transaction_ref IS NOT NULL;
      ALTER TABLE expenses ADD COLUMN company TEXT CHECK (company IN ('concept','rio'));
      ALTER TABLE expenses ADD COLUMN project_id INTEGER REFERENCES projects(id);
      ALTER TABLE expenses ADD COLUMN shoot_id INTEGER REFERENCES tasks(id);
      ALTER TABLE expenses ADD COLUMN vendor TEXT;
      ALTER TABLE expenses ADD COLUMN method TEXT;
      ALTER TABLE expenses ADD COLUMN description TEXT;
      ALTER TABLE expenses ADD COLUMN locked_at INTEGER;
      ALTER TABLE expenses ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      CREATE INDEX expenses_project ON expenses(project_id, spent_on);
      ALTER TABLE hr_requests ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE work_logs ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE announcements ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE payslips ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE payslips ADD COLUMN company TEXT CHECK (company IN ('concept','rio','both'));
      ALTER TABLE holidays ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE office ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE project_resources ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE private_files ADD COLUMN edit_revision INTEGER NOT NULL DEFAULT 0;
      CREATE TABLE shoot_submissions (
        id INTEGER PRIMARY KEY,
        created_by INTEGER NOT NULL REFERENCES employees(id),
        company TEXT NOT NULL CHECK (company IN ('concept','rio')),
        payload TEXT NOT NULL CHECK (json_valid(payload)),
        fingerprint TEXT NOT NULL,
        request_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        edit_revision INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','declined')),
        decided_by INTEGER REFERENCES employees(id),
        decided_at INTEGER,
        decision_note TEXT,
        task_id INTEGER UNIQUE REFERENCES tasks(id),
        UNIQUE (created_by, request_key)
      ) STRICT;
      CREATE INDEX shoot_submissions_review ON shoot_submissions(status, company, updated_at);
      CREATE UNIQUE INDEX shoot_submission_pending_fingerprint ON shoot_submissions(created_by, fingerprint) WHERE status = 'pending';
      PRAGMA user_version = ${workspaceSchemaVersion};
    `);
    if (db.prepare('PRAGMA foreign_key_check').get() || db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') {
      throw new Error('The workspace database did not pass migration validation.');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
