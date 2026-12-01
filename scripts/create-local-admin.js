import { existsSync } from 'node:fs';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { hashPassword, passwordMatches, validPassword } from '../lib/accounts.js';
import { primaryAdministrator } from '../lib/account-schema.js';
import { openWorkspaceDatabase } from '../lib/workspace-database.js';

async function readPassword(prompt) {
  if (!process.stdin.isTTY) {
    let input = '';
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      input += chunk;
      if (input.length > 130) throw new Error('Use a password between 12 and 128 characters.');
    }
    return input.replace(/\r?\n$/, '');
  }
  const hidden = new Writable({ write(_chunk, _encoding, callback) { callback(); } });
  const terminal = createInterface({ input: process.stdin, output: hidden, terminal: true });
  const ask = async (label) => {
    process.stderr.write(label + ': ');
    try { return await terminal.question(''); }
    finally { process.stderr.write('\n'); }
  };
  try {
    const password = await ask(prompt);
    if (password !== await ask('Confirm temporary password')) throw new Error('Passwords do not match.');
    return password;
  } finally {
    terminal.close();
  }
}

if (process.platform !== 'win32') process.umask(0o077);

const primary = (db) => db.prepare('SELECT id, email, password_hash FROM employees WHERE is_admin = 1 AND archived = 0').get();

async function main() {
  const [mode, target, confirmation, ...rest] = process.argv.slice(2);
  const fresh = mode === undefined;
  const recovery = mode === '--recover' && confirmation === '--confirm';
  const enrollment = mode === '--enroll-existing' && confirmation === undefined;
  const selectedEmail = target?.trim().toLowerCase();
  if (!fresh && (!selectedEmail || selectedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(selectedEmail) ||
      (!recovery && !enrollment) || rest.length)) {
    throw new Error('Use create-local-admin, --enroll-existing EMAIL, or --recover EMAIL --confirm.');
  }
  const path = process.env.DATABASE_PATH || fileURLToPath(new URL('../data/workforce.sqlite', import.meta.url));
  if (!fresh) {
    if (path === ':memory:' || !existsSync(path)) throw new Error('Choose the existing workspace database before account recovery or enrollment.');
  }
  const db = openWorkspaceDatabase(path, process.env.BACKUP_DIRECTORY);
  try {
    const existing = primary(db);
    if (fresh && existing) {
      console.log('The primary administrator already exists.');
      return;
    }
    if (!fresh && (!existing || selectedEmail !== existing.email.toLowerCase())) {
      throw new Error('That email does not identify the primary administrator in this database.');
    }
    if (enrollment && existing.password_hash) throw new Error('The administrator is already enrolled. Use the explicit recovery command if needed.');
    if (fresh && db.prepare('SELECT 1 FROM employees LIMIT 1').get()) {
      throw new Error('This database already contains accounts. Reconcile its existing administrator before provisioning.');
    }
    const password = await readPassword(fresh ? 'Initial administrator password' : 'New temporary administrator password');
    if (!validPassword(password)) throw new Error('Use a password between 12 and 128 characters without control characters.');
    if (existing?.password_hash && await passwordMatches(password, existing.password_hash)) {
      throw new Error('Choose a temporary password different from the current password.');
    }
    const hash = await hashPassword(password);
    const now = Date.now();
    db.exec('BEGIN IMMEDIATE');
    try {
      const current = primary(db);
      if (fresh) {
        if (current || db.prepare('SELECT 1 FROM employees LIMIT 1').get()) throw new Error('Accounts changed during provisioning. Recheck the workspace.');
        const { name, role, email } = primaryAdministrator;
        const employee = db.prepare(`
          INSERT INTO employees(name, role, email, color, is_admin, password_hash, password_change_required, profile_setup_required)
          VALUES(?,?,?,'peach',1,?,1,1) RETURNING id
        `).get(name, role, email, hash);
        db.prepare('INSERT INTO access_audit(actor_id, subject_id, action, occurred_at) VALUES(NULL,?,?,?)')
          .run(employee.id, 'Primary administrator provisioned locally', now);
      } else {
        if (current?.id !== existing.id || current.email !== existing.email || current.password_hash !== existing.password_hash) {
          throw new Error('Administrator credentials changed during setup. Retry.');
        }
        db.prepare('UPDATE employees SET password_hash = ?, password_change_required = 1, deactivated = 0, access_state = NULL WHERE id = ?').run(hash, current.id);
        for (const table of ['auth_sessions', 'calendar_feeds', 'push_subscriptions']) {
          db.prepare('DELETE FROM ' + table + ' WHERE employee_id = ?').run(current.id);
        }
        db.prepare('INSERT INTO access_audit(actor_id, subject_id, action, occurred_at) VALUES(NULL,?,?,?)')
          .run(current.id, recovery ? 'Administrator password recovered locally' : 'Existing administrator enrolled locally', now);
      }
      db.exec('COMMIT');
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
    console.log(fresh ? 'Primary administrator provisioned. Replace the initial password at first sign-in.' : 'Administrator credential updated. Replace the temporary password at next sign-in.');
  } finally {
    db.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
