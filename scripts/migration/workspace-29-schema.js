// Run only on an isolated compatibility copy or a synthetic earlier-schema fixture.
export function removeWorkspaceManagement(db) {
  db.exec('DROP TABLE shoot_submissions; DROP INDEX payment_transaction_ref; DROP INDEX expenses_project;');
  const columns = {
    employees: ['company'], clients: [], projects: ['company'],
    tasks: ['company','created_by','created_at','shoot_type','description','requirements','deliverables','shoot_notes'],
    payments: ['method','transaction_ref','invoice_ref','locked_at'],
    expenses: ['company','project_id','shoot_id','method','vendor','description','locked_at'],
    hr_requests: [], work_logs: [], announcements: [], payslips: ['company'], holidays: [], office: [],
    project_resources: [], private_files: [],
  };
  for (const [table, names] of Object.entries(columns)) {
    for (const column of [...names, 'edit_revision']) db.exec(`ALTER TABLE ${table} DROP COLUMN ${column}`);
  }
  db.exec('PRAGMA user_version = 29;');
}
