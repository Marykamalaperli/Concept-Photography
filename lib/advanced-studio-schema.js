export const advancedSchemaVersion = 31;

// Keep the approved schema-30 merge tool independent of application startup.
export function installAdvancedStudio(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    if (db.prepare('PRAGMA user_version').get().user_version >= advancedSchemaVersion) {
      db.exec('COMMIT');
      return;
    }
    db.exec(`
      CREATE TABLE studio_shift_assignments (
        id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id),
        effective_from TEXT NOT NULL, effective_to TEXT, weekdays INTEGER NOT NULL CHECK(weekdays BETWEEN 1 AND 127),
        priority INTEGER NOT NULL CHECK(priority BETWEEN 0 AND 2), name TEXT NOT NULL,
        start_minute INTEGER NOT NULL, end_minute INTEGER NOT NULL, break_minutes INTEGER NOT NULL,
        gross_minutes INTEGER NOT NULL, net_minutes INTEGER NOT NULL, early_minutes INTEGER NOT NULL, late_minutes INTEGER NOT NULL,
        changed_by INTEGER NOT NULL REFERENCES employees(id), created_at INTEGER NOT NULL,
        CHECK(effective_to IS NULL OR effective_to >= effective_from)
      ) STRICT;
      CREATE INDEX studio_shifts_by_employee ON studio_shift_assignments(employee_id, effective_from, priority, id);
      CREATE TABLE studio_clock_attempts (
        id INTEGER PRIMARY KEY, employee_id INTEGER NOT NULL REFERENCES employees(id), work_date TEXT NOT NULL,
        assignment_id INTEGER NOT NULL REFERENCES studio_shift_assignments(id), attempted_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX studio_attempts_by_employee ON studio_clock_attempts(employee_id, work_date, attempted_at);
      CREATE TABLE studio_exception_links (
        request_id INTEGER PRIMARY KEY REFERENCES hr_requests(id), attempt_id INTEGER NOT NULL REFERENCES studio_clock_attempts(id)
      ) STRICT;
      CREATE TABLE studio_departure_reviews (
        attendance_id INTEGER PRIMARY KEY REFERENCES attendance(id), assignment_id INTEGER NOT NULL REFERENCES studio_shift_assignments(id),
        reason TEXT NOT NULL, shortfall_minutes INTEGER NOT NULL, emergency INTEGER NOT NULL CHECK(emergency IN (0,1)), recorded_at INTEGER NOT NULL
      ) STRICT;
      ALTER TABLE tasks ADD COLUMN personal_date_only INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE tasks ADD COLUMN personal_deadline TEXT;
      ALTER TABLE tasks ADD COLUMN personal_request_key TEXT;
      CREATE UNIQUE INDEX studio_personal_request_key ON tasks(created_by,personal_request_key) WHERE personal_request_key IS NOT NULL;
      ALTER TABLE tasks ADD COLUMN personal_archived_at INTEGER;
      ALTER TABLE payments ADD COLUMN voided_at INTEGER;
      ALTER TABLE payments ADD COLUMN voided_by INTEGER REFERENCES employees(id);
      ALTER TABLE payments ADD COLUMN void_reason TEXT;
      ALTER TABLE expenses ADD COLUMN voided_at INTEGER;
      ALTER TABLE expenses ADD COLUMN voided_by INTEGER REFERENCES employees(id);
      ALTER TABLE expenses ADD COLUMN void_reason TEXT;

      CREATE TABLE studio_billing_profiles (
        company TEXT PRIMARY KEY CHECK(company IN ('concept','rio')), details TEXT NOT NULL, edit_revision INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE studio_billing_documents (
        id INTEGER PRIMARY KEY, company TEXT NOT NULL CHECK(company IN ('concept','rio')),
        kind TEXT NOT NULL CHECK(kind IN ('quote','invoice')), number TEXT NOT NULL,
        date_on TEXT NOT NULL, due_on TEXT, status TEXT NOT NULL CHECK(status IN ('draft','issued','accepted','rejected','void')),
        client_id INTEGER REFERENCES clients(id), task_id INTEGER REFERENCES tasks(id), project_id INTEGER REFERENCES projects(id),
        quote_id INTEGER REFERENCES studio_billing_documents(id), details TEXT NOT NULL,
        subtotal_paise INTEGER NOT NULL, tax_paise INTEGER NOT NULL, withholding_paise INTEGER NOT NULL, total_paise INTEGER NOT NULL,
        edit_revision INTEGER NOT NULL DEFAULT 0, changed_at INTEGER NOT NULL, changed_by INTEGER NOT NULL REFERENCES employees(id),
        UNIQUE(company,number), UNIQUE(quote_id)
      ) STRICT;
      CREATE INDEX studio_documents_by_period ON studio_billing_documents(company, date_on);
      CREATE TABLE studio_billing_templates (
        id INTEGER PRIMARY KEY, company TEXT NOT NULL CHECK(company IN ('concept','rio')), name TEXT NOT NULL COLLATE NOCASE,
        terms TEXT NOT NULL, edit_revision INTEGER NOT NULL DEFAULT 0, changed_by INTEGER NOT NULL REFERENCES employees(id),
        changed_at INTEGER NOT NULL, UNIQUE(company,name)
      ) STRICT;
      CREATE TABLE studio_billing_requests (
        actor_id INTEGER NOT NULL REFERENCES employees(id), request_key TEXT NOT NULL,
        document_id INTEGER NOT NULL REFERENCES studio_billing_documents(id), PRIMARY KEY(actor_id,request_key)
      ) STRICT;
      CREATE TABLE studio_billing_revisions (
        document_id INTEGER NOT NULL REFERENCES studio_billing_documents(id), revision INTEGER NOT NULL,
        snapshot TEXT NOT NULL, reason TEXT NOT NULL, changed_by INTEGER NOT NULL REFERENCES employees(id), changed_at INTEGER NOT NULL,
        PRIMARY KEY(document_id, revision)
      ) STRICT;
      CREATE TABLE studio_billing_sequences (
        company TEXT NOT NULL, kind TEXT NOT NULL, period TEXT NOT NULL, sequence INTEGER NOT NULL,
        PRIMARY KEY(company, kind, period)
      ) STRICT;
      CREATE TABLE studio_cash_entries (
        id INTEGER PRIMARY KEY, company TEXT NOT NULL CHECK(company IN ('concept','rio')),
        kind TEXT NOT NULL CHECK(kind IN ('income','advance','balance','receipt','refund','expense','adjustment-in','adjustment-out')),
        name TEXT NOT NULL, category TEXT NOT NULL, amount_paise INTEGER NOT NULL CHECK(amount_paise > 0),
        date_on TEXT NOT NULL, method TEXT, reference TEXT, notes TEXT, client_id INTEGER REFERENCES clients(id),
        task_id INTEGER REFERENCES tasks(id), project_id INTEGER REFERENCES projects(id), invoice_id INTEGER REFERENCES studio_billing_documents(id),
        reconciled_at INTEGER, voided_at INTEGER, voided_by INTEGER REFERENCES employees(id), void_reason TEXT,
        edit_revision INTEGER NOT NULL DEFAULT 0, request_key TEXT, request_actor_id INTEGER REFERENCES employees(id), changed_at INTEGER NOT NULL,
        changed_by INTEGER NOT NULL REFERENCES employees(id), UNIQUE(request_actor_id,request_key)
      ) STRICT;
      CREATE INDEX studio_cash_by_period ON studio_cash_entries(company,date_on);
      CREATE UNIQUE INDEX studio_cash_reference ON studio_cash_entries(company,reference COLLATE NOCASE) WHERE reference IS NOT NULL AND voided_at IS NULL;
      ALTER TABLE payments ADD COLUMN billing_invoice_id INTEGER REFERENCES studio_billing_documents(id);

      CREATE TABLE studio_shoot_register (
        id INTEGER PRIMARY KEY, shoot_id INTEGER UNIQUE REFERENCES tasks(id), company TEXT NOT NULL CHECK(company IN ('concept','rio')),
        date_on TEXT NOT NULL, shoot TEXT NOT NULL, services TEXT NOT NULL, deliverables TEXT NOT NULL,
        work_progress TEXT NOT NULL, promotion TEXT NOT NULL, required TEXT NOT NULL, copy TEXT NOT NULL,
        client_reference TEXT NOT NULL, edit_revision INTEGER NOT NULL DEFAULT 0,
        changed_by INTEGER NOT NULL REFERENCES employees(id), changed_at INTEGER NOT NULL, request_key TEXT, request_actor_id INTEGER REFERENCES employees(id),
        UNIQUE(request_actor_id,request_key)
      ) STRICT;
      CREATE INDEX studio_register_by_period ON studio_shoot_register(date_on, company);

      CREATE TABLE studio_equipment (
        id INTEGER PRIMARY KEY, asset_code TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
        stock INTEGER NOT NULL CHECK(stock > 0), condition TEXT NOT NULL, notes TEXT NOT NULL,
        company TEXT NOT NULL CHECK(company IN ('concept','rio','both')), category TEXT NOT NULL, serial TEXT,
        edit_revision INTEGER NOT NULL DEFAULT 0
      ) STRICT;
      CREATE TABLE studio_equipment_checkouts (
        id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL REFERENCES tasks(id), lead_id INTEGER NOT NULL REFERENCES employees(id),
        equipment_id INTEGER NOT NULL REFERENCES studio_equipment(id), quantity INTEGER NOT NULL CHECK(quantity > 0),
        version INTEGER NOT NULL, declaration TEXT NOT NULL, checkout_condition TEXT NOT NULL, checked_out_at INTEGER NOT NULL,
        accepted_at INTEGER, return_status TEXT CHECK(return_status IN ('returned','damaged','missing','mismatch','separate','retained')),
        checkout_details TEXT NOT NULL DEFAULT '{}', return_details TEXT, returned_quantity INTEGER,
        return_declaration TEXT,
        return_notes TEXT, submitted_at INTEGER, inspected_at INTEGER, inspected_by INTEGER REFERENCES employees(id),
        inspection_status TEXT CHECK(inspection_status IN ('verified','partial','missing','damaged','maintenance','investigation')), inspection_notes TEXT,
        edit_revision INTEGER NOT NULL DEFAULT 0, UNIQUE(task_id,equipment_id,version)
      ) STRICT;
      CREATE INDEX studio_equipment_by_custodian ON studio_equipment_checkouts(lead_id, inspected_at);
      PRAGMA user_version = ${advancedSchemaVersion};
    `);
    if (db.prepare('PRAGMA foreign_key_check').get() || db.prepare('PRAGMA quick_check').get().quick_check !== 'ok') {
      throw new Error('The workspace database did not pass schema-31 validation.');
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
