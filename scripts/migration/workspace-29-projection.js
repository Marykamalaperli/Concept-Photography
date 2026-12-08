import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { restoreBackup, verifyDatabase } from '../database-backup.js';
import { removeWorkspaceManagement } from './workspace-29-schema.js';
import { workspaceSchemaVersion } from '../../lib/workspace-management-schema.js';

// The complete schema 30 backup remains the authoritative recovery copy.
export async function projectWorkspace29(backup, destination) {
  if (verifyDatabase(backup).schema !== workspaceSchemaVersion) throw new Error('Choose a verified schema 30 backup.');
  const target = await restoreBackup(backup, destination);
  const db = new DatabaseSync(target);
  let summary;
  try {
    db.exec('PRAGMA foreign_keys = ON; BEGIN IMMEDIATE;');
    try {
      const submissions = db.prepare('SELECT status, COUNT(*) AS records FROM shoot_submissions GROUP BY status').all();
      const tables = ['employees','clients','projects','tasks','attendance','payments','expenses','payslips','private_files','auth_sessions'];
      const preservedRows = Object.fromEntries(tables.map((table) => [table, db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n]));
      removeWorkspaceManagement(db);
      if (db.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || db.prepare('PRAGMA foreign_key_check').get()) {
        throw new Error('The projected database failed integrity checks.');
      }
      for (const table of tables) {
        if (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n !== preservedRows[table]) throw new Error('Projection changed record counts.');
      }
      db.prepare(`INSERT INTO business_audit(subject, record_id, action, occurred_at, details) VALUES ('database recovery', 1, ?, ?, ?)`)
        .run('schema 29 compatibility copy verified', Date.now(), JSON.stringify({ from: workspaceSchemaVersion, submissions }));
      summary = { schema: 29, submissionsInProtectedBackup: submissions, recordsPreserved: preservedRows };
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  } finally {
    db.close();
  }
  return summary;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.platform !== 'win32') process.umask(0o077);
  const [backup, destination] = process.argv.slice(2);
  try {
    if (!backup || !destination) throw new Error('Usage: node scripts/migration/workspace-29-projection.js VERIFIED_BACKUP NEW_DATABASE');
    console.log(JSON.stringify(await projectWorkspace29(backup, destination), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
