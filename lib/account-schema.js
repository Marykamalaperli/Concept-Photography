export const accountSchemaVersion = 29;

export const primaryAdministrator = {
  name: 'Concept Photography',
  email: 'conceptphotography07@gmail.com',
  role: 'Super Administrator',
};

export const accountStatusSql = `CASE
  WHEN archived = 1 OR access_state = 'archived' THEN 'archived'
  WHEN deactivated = 1 AND access_state = 'suspended' THEN 'suspended'
  WHEN deactivated = 1 THEN 'deactivated'
  WHEN password_hash IS NULL THEN 'credentials-needed'
  ELSE 'active' END`;
export const employeeCodeSql = "COALESCE(employee_code, printf('CP-%05d', id))";

export function installAccountSchema(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      ALTER TABLE employees ADD COLUMN employee_code TEXT COLLATE NOCASE;
      ALTER TABLE employees ADD COLUMN department TEXT;
      ALTER TABLE employees ADD COLUMN postal_address TEXT;
      ALTER TABLE employees ADD COLUMN emergency_contact TEXT;
      ALTER TABLE employees ADD COLUMN employment_type TEXT;
      ALTER TABLE employees ADD COLUMN employment_status TEXT NOT NULL DEFAULT 'employed'
        CHECK(employment_status IN ('employed','on-leave','departed'));
      ALTER TABLE employees ADD COLUMN supervisor_id INTEGER REFERENCES employees(id);
      ALTER TABLE employees ADD COLUMN assigned_location TEXT;
      ALTER TABLE employees ADD COLUMN access_state TEXT CHECK(access_state IN ('suspended','archived'));
      ALTER TABLE employees ADD COLUMN password_change_required INTEGER NOT NULL DEFAULT 0 CHECK(password_change_required IN (0,1));
      ALTER TABLE employees ADD COLUMN profile_setup_required INTEGER NOT NULL DEFAULT 0 CHECK(profile_setup_required IN (0,1));
      ALTER TABLE employees ADD COLUMN policies_confirmed_at INTEGER;
      ALTER TABLE employees ADD COLUMN last_sign_in_at INTEGER;
      UPDATE employees SET last_sign_in_at = (
        SELECT MAX(occurred_at) FROM access_audit WHERE subject_id = employees.id AND action = 'Signed in'
      );
      CREATE UNIQUE INDEX unique_employee_code ON employees (${employeeCodeSql} COLLATE NOCASE);
      CREATE TRIGGER protect_primary_admin_access BEFORE UPDATE OF is_admin, archived, deactivated ON employees
      WHEN OLD.is_admin = 1 AND OLD.archived = 0 AND OLD.deactivated = 0
        AND (NEW.is_admin != 1 OR NEW.archived != 0 OR NEW.deactivated != 0)
      BEGIN
        SELECT RAISE(ABORT, 'The primary administrator must remain active.');
      END;
      CREATE TRIGGER protect_primary_admin_delete BEFORE DELETE ON employees
      WHEN OLD.is_admin = 1 AND OLD.archived = 0
      BEGIN
        SELECT RAISE(ABORT, 'The primary administrator cannot be deleted.');
      END;
      CREATE TABLE installation (
        id INTEGER PRIMARY KEY CHECK(id = 1),
        kind TEXT NOT NULL CHECK(kind IN ('workspace','rehearsal','legacy-unclassified')),
        company_name TEXT NOT NULL DEFAULT 'Concept Photography',
        timezone_confirmed_at INTEGER,
        checklist_dismissed INTEGER NOT NULL DEFAULT 0 CHECK(checklist_dismissed IN (0,1)),
        rehearsal_id TEXT
      ) STRICT;
      INSERT INTO installation(id,kind,checklist_dismissed)
        SELECT 1, CASE WHEN has_records THEN 'legacy-unclassified' ELSE 'workspace' END, has_records
        FROM (SELECT EXISTS(SELECT 1 FROM employees UNION ALL SELECT 1 FROM office UNION ALL SELECT 1 FROM clients
          UNION ALL SELECT 1 FROM expenses UNION ALL SELECT 1 FROM projects LIMIT 1) AS has_records);
      PRAGMA user_version = ${accountSchemaVersion};
      COMMIT;
    `);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
