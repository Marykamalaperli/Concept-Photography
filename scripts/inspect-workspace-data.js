import { existsSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

const businessTables = ['employees', 'office', 'clients', 'projects', 'tasks', 'attendance', 'task_sessions', 'work_periods',
  'work_logs', 'shift_reviews', 'daily_plans', 'payments', 'expenses', 'payslips', 'hr_requests', 'holidays', 'announcements',
  'reminders', 'operation_notices', 'footage_checks', 'revenue_allocations', 'management_notes', 'weekly_report_batches',
  'weekly_employee_reports', 'monthly_employee_reports', 'private_files'];

try {
  const path = process.env.DATABASE_PATH;
  if (!path || path === ':memory:' || !existsSync(path)) throw new Error('Set DATABASE_PATH to the existing SQLite database you want to inspect.');
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    const schema = db.prepare('PRAGMA user_version').get().user_version;
    const tables = new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all().map(({ name }) => name));
    if (!tables.has('employees')) throw new Error('This file is not a Concept Photography workspace database.');
    const installation = tables.has('installation') ? db.prepare('SELECT kind, rehearsal_id FROM installation WHERE id = 1').get() : null;
    const counts = Object.fromEntries(businessTables.filter((table) => tables.has(table))
      .map((table) => [table, db.prepare('SELECT COUNT(*) AS count FROM ' + table).get().count]));
    console.log(JSON.stringify({ schema, provenance: installation?.kind ?? 'legacy-unclassified',
      ...(installation?.rehearsal_id ? { rehearsalId: installation.rehearsal_id } : {}), counts }, null, 2));
  } finally {
    db.close();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
