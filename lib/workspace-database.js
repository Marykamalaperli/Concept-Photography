import { mkdirSync, mkdtempSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openStore } from '../store.js';
import { advancedSchemaVersion, installAdvancedStudio } from './advanced-studio-schema.js';

export function openWorkspaceDatabase(path, backupDirectory, { allowRehearsal = false } = {}) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA busy_timeout = 5000;');
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (!allowRehearsal && version >= 29 && db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='installation'").get() &&
        db.prepare('SELECT kind FROM installation WHERE id = 1').get()?.kind === 'rehearsal') {
      throw new Error('This database belongs to an isolated rehearsal. Choose the persistent workspace database.');
    }
    if (version > advancedSchemaVersion) throw new Error('The database belongs to a newer workspace release.');
    if (path !== ':memory:' && version >= 1 && version < advancedSchemaVersion) {
      const directory = resolve(backupDirectory || join(dirname(path), 'migration-backups'));
      mkdirSync(directory, { recursive: true, mode: 0o700 });
      const snapshot = join(mkdtempSync(join(directory, `before-schema-${advancedSchemaVersion}-`)), 'workspace.sqlite');
      db.prepare('VACUUM INTO ?').run(snapshot);
      const checked = new DatabaseSync(snapshot, { readOnly: true });
      try {
        if (checked.prepare('PRAGMA integrity_check').get().integrity_check !== 'ok' || checked.prepare('PRAGMA foreign_key_check').get()) {
          throw new Error('The pre-migration database snapshot failed verification.');
        }
      } finally {
        checked.close();
      }
      console.log('Verified pre-migration database snapshot: ' + snapshot);
    }
    openStore(db);
    if (!allowRehearsal && db.prepare('SELECT kind FROM installation WHERE id = 1').get().kind === 'rehearsal') {
      throw new Error('This database belongs to an isolated rehearsal. Choose the persistent workspace database.');
    }
    installAdvancedStudio(db);
    return db;
  } catch (error) {
    db.close();
    throw error;
  }
}
