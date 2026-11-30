export function installInsightsSchema(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      CREATE TABLE insight_schedule (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        local_time TEXT NOT NULL DEFAULT '00:15',
        next_day TEXT
      ) STRICT;
      INSERT INTO insight_schedule(id) VALUES (1);
      CREATE TABLE weekly_report_batches (
        week_end TEXT PRIMARY KEY, week_start TEXT NOT NULL, generated_at INTEGER NOT NULL
      ) STRICT;
      CREATE TABLE weekly_employee_reports (
        week_end TEXT NOT NULL REFERENCES weekly_report_batches(week_end) ON DELETE CASCADE,
        employee_id INTEGER NOT NULL REFERENCES employees(id),
        summary TEXT NOT NULL CHECK (json_valid(summary)), PRIMARY KEY (week_end, employee_id)
      ) STRICT;
      CREATE INDEX weekly_reports_by_employee ON weekly_employee_reports(employee_id, week_end DESC);
      CREATE TABLE monthly_employee_reports (
        month_end TEXT NOT NULL, employee_id INTEGER NOT NULL REFERENCES employees(id),
        required_ms INTEGER NOT NULL, recorded_ms INTEGER NOT NULL, overtime_ms INTEGER NOT NULL,
        eligible_tasks INTEGER NOT NULL, eligible_completed INTEGER NOT NULL, revenue_paise INTEGER NOT NULL,
        PRIMARY KEY (month_end, employee_id)
      ) STRICT;
      CREATE INDEX monthly_reports_by_employee ON monthly_employee_reports(employee_id, month_end DESC);
      CREATE TABLE management_notes (
        id INTEGER PRIMARY KEY,
        employee_id INTEGER NOT NULL REFERENCES employees(id),
        kind TEXT NOT NULL CHECK (kind IN ('observation', 'evaluation', 'feedback')),
        note TEXT NOT NULL,
        follow_up TEXT,
        review_on TEXT,
        created_by INTEGER NOT NULL REFERENCES employees(id), created_at INTEGER NOT NULL,
        updated_by INTEGER NOT NULL REFERENCES employees(id), updated_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX management_notes_employee ON management_notes(employee_id, updated_at DESC, id DESC);
      UPDATE operation_notices SET message = substr(message, 1, 10) || ' · Open Attendance to review your recorded times.'
        WHERE event_key LIKE 'shift-reviewed:%';
      UPDATE operation_notices SET message = 'Open Attendance to view your clock times or request a correction.'
        WHERE title = 'Shift recorded for review';
      PRAGMA user_version = 28;
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}
