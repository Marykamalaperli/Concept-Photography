import { removeWorkspaceManagement } from '../scripts/migration/workspace-29-schema.js';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { primaryAdministrator } from '../lib/account-schema.js';
import { hashPassword, passwordMatches } from '../lib/accounts.js';
import { createApi } from '../lib/workspace-api.js';
import { openWorkspaceDatabase } from '../lib/workspace-database.js';
import { seedDemo } from '../scripts/demo.js';
import { sqliteAdapter } from '../sqlite-adapter.js';
import { openStore } from '../store.js';

const password = () => randomBytes(20).toString('base64url');
const companyProfile = {
  name: primaryAdministrator.name, email: primaryAdministrator.email, companyName: primaryAdministrator.name,
  timezoneConfirmed: true, confirmPolicies: true,
};

async function temporary(t) {
  const directory = await mkdtemp(join(tmpdir(), 'concept-accounts-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return directory;
}

async function command(script, path, args = [], input = '') {
  const child = spawn(process.execPath, [script, ...args], {
    env: { ...process.env, DATABASE_PATH: path }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8').on('data', (value) => { stdout += value; });
  child.stderr.setEncoding('utf8').on('data', (value) => { stderr += value; });
  child.stdin.on('error', (error) => { if (error.code !== 'EPIPE') child.kill(); });
  child.stdin.end(input);
  return { code: (await once(child, 'close'))[0], stdout, stderr };
}

function clients(db, options) {
  const api = createApi(sqliteAdapter(db), options);
  let index = 0;
  return () => {
    let token, cookie;
    const address = '192.0.2.' + ++index;
    async function call(path, body, extra = {}) {
      const headers = { ...extra, 'content-type': 'application/json', cookie: token };
      const req = { method: body === undefined ? 'GET' : 'POST', socket: { remoteAddress: address }, headers,
        async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); } };
      return api(req, { setHeader(_name, value) { cookie = value; token = value.split(';')[0]; } }, '/api/' + path);
    }
    return { call, cookie: () => cookie };
  };
}

function change(call, currentPassword, replacement = password()) {
  return call('profile/password', { currentPassword, password: replacement, confirmPassword: replacement });
}

test('clean provisioning is idempotent, requires first-use security, and recovers the intended primary administrator', async (t) => {
  const directory = await temporary(t);
  const path = join(directory, 'workspace.sqlite');
  const initial = password();
  const replacement = password();
  const recovery = password();
  const adminScript = 'scripts/create-local-admin.js';
  let result = await command(adminScript, path, [], initial);
  assert.equal(result.code, 0, result.stderr);
  assert.ok(!result.stdout.includes(initial) && !result.stderr.includes(initial));
  const db = openWorkspaceDatabase(path);
  try {
    const counts = await command('scripts/inspect-workspace-data.js', path);
    assert.equal(counts.code, 0);
    const inspected = JSON.parse(counts.stdout);
    assert.equal(inspected.schema, 30);
    assert.equal(inspected.provenance, 'workspace');
    assert.deepEqual(Object.entries(inspected.counts).filter(([, count]) => count > 0), [['employees', 1]]);
    const original = db.prepare('SELECT * FROM employees').get();
    assert.equal(original.name, primaryAdministrator.name);
    assert.equal(original.email, primaryAdministrator.email);
    assert.equal(original.role, primaryAdministrator.role);
    assert.equal(original.is_admin, 1);
    assert.ok(await passwordMatches(initial, original.password_hash));
    result = await command(adminScript, path, [], password());
    assert.equal(result.code, 0, result.stderr);
    assert.match(result.stdout, /already exists/);
    assert.equal(db.prepare('SELECT password_hash FROM employees').get().password_hash, original.password_hash);
    assert.throws(() => db.prepare('UPDATE employees SET deactivated = 1 WHERE id = ?').run(original.id), /must remain active/);
    assert.throws(() => db.prepare('DELETE FROM employees WHERE id = ?').run(original.id), /cannot be deleted/);
    const client = clients(db, { secureCookies: true });
    const admin = client(), previous = client(), guest = client();
    const login = (value, email = primaryAdministrator.email) => ({ email, password: value });
    await assert.rejects(guest.call('signup', { ...login(initial) }), { status: 401 });
    const start = await admin.call('login', login(initial));
    assert.equal(start.actor.password_change_required, 1);
    assert.match(admin.cookie(), /HttpOnly; SameSite=Strict; Secure$/);
    assert.doesNotMatch(JSON.stringify(start), /password_hash/);
    await previous.call('login', login(initial));
    await assert.rejects(admin.call('state'), { status: 428 });
    await assert.rejects(admin.call('employee-insights'), { status: 428 });
    await assert.rejects(admin.call('employees', { role: 'Super Administrator' }), { status: 428 });
    await assert.rejects(admin.call('account/setup', companyProfile), { status: 409 });
    await assert.rejects(change(admin.call, initial, initial), { status: 400 });
    await assert.rejects(admin.call('profile/password', { currentPassword: initial, password: replacement, confirmPassword: initial }), { status: 400 });
    await assert.rejects(admin.call('profile/password', { currentPassword: initial, password: replacement, confirmPassword: replacement }, {
      origin: 'https://outside.example.invalid', 'sec-fetch-site': 'cross-site',
    }), { status: 403 });
    const rotated = await change(admin.call, initial, replacement);
    assert.equal(rotated.actor.password_change_required, 0);
    assert.equal((await previous.call('session')).actor, null);
    await assert.rejects(previous.call('login', login(initial)), { status: 401 });
    await assert.rejects(admin.call('state'), { status: 428 });
    await assert.rejects(admin.call('account/setup', { ...companyProfile, timezoneConfirmed: false }), { status: 400 });
    await admin.call('account/setup', companyProfile);
    assert.ok((await admin.call('state')).actor.is_admin);
    assert.equal(db.prepare('SELECT COUNT(*) AS total FROM weekly_report_batches').get().total, 0);
    const regular = password();
    await change(admin.call, replacement, regular);
    assert.equal((await admin.call('session')).actor, null);
    await admin.call('login', login(regular));
    const expense = await admin.call('expenses', { name: 'Test office supplies', category: 'Office', amount: '20', date: '2026-11-30' });
    for (const args of [['--recover', primaryAdministrator.email], ['--recover', 'wrong@example.invalid', '--confirm']]) {
      assert.equal((await command(adminScript, path, args, recovery)).code, 1);
    }
    result = await command(adminScript, path, ['--recover', primaryAdministrator.email, '--confirm'], recovery);
    assert.equal(result.code, 0, result.stderr);
    assert.ok(!result.stdout.includes(recovery) && !result.stderr.includes(recovery));
    await assert.rejects(admin.call('state'), { status: 401 });
    await assert.rejects(admin.call('login', login(regular)), { status: 401 });
    await admin.call('login', login(recovery));
    await assert.rejects(admin.call('state'), { status: 428 });
    const postRecovery = await change(admin.call, recovery);
    assert.equal(postRecovery.actor.profile_setup_required, 0);
    assert.equal((await admin.call('state')).expenses[0].id, expense.id);
    assert.ok((await admin.call('access-audit')).some((event) => event.action === 'Administrator password recovered locally'));
    await assert.rejects(admin.call('employees/access', { id: original.id, status: 'archived' }), { status: 403 });
    const logs = JSON.stringify(await admin.call('access-audit'));
    for (const secret of [initial, replacement, regular, recovery]) assert.ok(!logs.includes(secret));
  } finally {
    db.close();
  }
  const reopened = openWorkspaceDatabase(path);
  try { assert.equal(reopened.prepare('SELECT COUNT(*) AS total FROM employees').get().total, 1); }
  finally { reopened.close(); }
});

test('employee invitations, profile edits, credential actions and archive lifecycle preserve role boundaries and records', async (t) => {
  const db = openStore(new DatabaseSync(':memory:'));
  t.after(() => db.close());
  const adminPassword = password();
  db.prepare(`INSERT INTO employees(name,role,email,color,is_admin,password_hash) VALUES('Test operator','Administrator','admin@example.invalid','sand',1,?)`)
    .run(await hashPassword(adminPassword));
  const client = clients(db);
  const admin = client(), staff = client(), other = client();
  await admin.call('login', { email: 'admin@example.invalid', password: adminPassword });
  const published = await admin.call('company/setup', { companyName: 'Fixture Studio', timezoneConfirmed: true });
  assert.equal(published.company_name, 'Fixture Studio');
  const initial = password();
  const payload = { name: 'Fixture Employee', email: 'employee@example.invalid', password: initial, department: 'Editing',
    role: 'Junior Editor', assignedLocation: 'Office', phone: '+91 9000000001', employmentType: 'Full-time',
    employmentStart: '2026-11-24', supervisorId: 1, postalAddress: 'Synthetic address', emergencyContact: 'Synthetic contact' };
  const created = await admin.call('employees', payload);
  assert.match(created.employee_code, /^CP-[0-9A-F]{10}$/);
  assert.equal(created.permission_role, 'General Employee');
  assert.equal(created.password_change_required, 1);
  assert.equal(created.supervisor_id, 1);
  assert.equal(created.department, 'Editing');
  assert.equal(created.account_status, 'active');
  assert.ok(!JSON.stringify(created).includes(initial));
  await assert.rejects(admin.call('employees', { ...payload, email: payload.email.toUpperCase() }), { status: 409 });
  const custom = await admin.call('employees', { ...payload, name: 'Second Employee', email: 'second@example.invalid',
    employeeCode: 'studio-02', requirePasswordChange: false, accessRole: 'Social Media Management - Concept' });
  assert.equal(custom.employee_code, 'STUDIO-02');
  assert.equal(custom.permission_role, 'Social Media Management - Concept');
  assert.equal(custom.password_change_required, 0);
  const social = client();
  const socialLogin = await social.call('login', { email: custom.email, password: initial });
  assert.equal(socialLogin.actor.is_admin, 0);
  assert.deepEqual(socialLogin.actor.permissions, []);
  await social.call('account/setup', { confirmPolicies: true });
  await assert.rejects(social.call('reviews'), { status: 403 });
  await assert.rejects(social.call('roles', { role: custom.permission_role, permissions: ['review-plans'] }), { status: 403 });
  await admin.call('roles', { role: custom.permission_role, permissions: ['review-plans'] });
  assert.ok((await admin.call('roles')).some((row) => row.role === custom.permission_role && row.permission === 'review-plans'));
  assert.deepEqual((await social.call('session')).actor.permissions, ['review-plans']);
  await assert.rejects(social.call('employee-insights'), { status: 403 });
  await assert.rejects(admin.call('employees', { ...payload, email: 'third@example.invalid', employeeCode: 'studio-02' }), { status: 409 });
  await assert.rejects(admin.call('employees', { id: custom.id, name: custom.name, email: custom.email, supervisorId: custom.id }), { status: 400 });
  await staff.call('login', { email: payload.email, password: initial });
  await assert.rejects(staff.call('state'), { status: 428 });
  const permanent = password();
  await change(staff.call, initial, permanent);
  await assert.rejects(staff.call('state'), { status: 428 });
  await assert.rejects(staff.call('profile/photo', { employeeId: 1, fileId: null }), { status: 428 });
  await assert.rejects(staff.call('account/setup', { confirmPolicies: false }), { status: 400 });
  await staff.call('account/setup', { confirmPolicies: true, is_admin: 1, email: 'takeover@example.invalid' });
  assert.equal((await staff.call('session')).actor.email, payload.email);
  const own = await staff.call('state');
  assert.equal(own.employees.length, 1);
  assert.equal(own.actor.is_admin, 0);
  assert.equal(Object.hasOwn(own.employees[0], 'emergency_contact'), false);
  for (const route of ['employees', 'employees/reset-password', 'employees/access', 'employees/revoke-sessions', 'roles/assign', 'profile/identity', 'company/setup']) {
    await assert.rejects(staff.call(route, { id: 1, is_admin: 1 }), { status: 403 });
  }
  await assert.rejects(staff.call('employee-insights'), { status: 403 });
  assert.equal((await admin.call('state')).employees.find((row) => row.id === created.id).last_sign_in_at > 0, true);
  const email = 'crew@example.invalid';
  const edited = await admin.call('employees', { id: created.id, name: 'Updated employee', email, accessRole: 'Rio Ad Agency Manager' });
  assert.equal(edited.permission_role, 'Rio Ad Agency Manager');
  assert.equal(edited.department, 'Editing');
  assert.equal((await staff.call('session')).actor, null);
  await assert.rejects(staff.call('login', { email: payload.email, password: permanent }), { status: 401 });
  const rioManager = await staff.call('login', { email, password: permanent });
  assert.equal(rioManager.actor.is_admin, 0);
  assert.deepEqual(rioManager.actor.permissions, []);
  await assert.rejects(staff.call('employee-insights'), { status: 403 });
  await admin.call('roles/assign', { employeeId: custom.id, role: 'Rio Ad Agency Manager' });
  assert.equal((await social.call('session')).actor, null);
  const reassigned = await social.call('login', { email: custom.email, password: initial });
  assert.equal(reassigned.actor.permission_role, 'Rio Ad Agency Manager');
  assert.deepEqual(reassigned.actor.permissions, []);
  await other.call('login', { email, password: permanent });
  await admin.call('employees/revoke-sessions', { id: created.id });
  assert.equal((await other.call('session')).actor, null);
  const temporaryPassword = password();
  const reset = await admin.call('employees/reset-password', { id: created.id, password: temporaryPassword });
  assert.doesNotMatch(JSON.stringify(reset), /password_hash/);
  assert.ok(!JSON.stringify(reset).includes(temporaryPassword));
  await assert.rejects(staff.call('login', { email, password: permanent }), { status: 401 });
  assert.equal((await staff.call('login', { email, password: temporaryPassword })).actor.password_change_required, 1);
  const newPermanent = password();
  await change(staff.call, temporaryPassword, newPermanent);
  const now = Date.now();
  db.prepare("INSERT INTO attendance(employee_id,clock_in,in_location) VALUES(?,?,'{}')").run(created.id, now - 1000);
  db.prepare("INSERT INTO tasks(title,employee_id,start_at,estimate,location,category) VALUES('Test assignment',?,?,30,'Office','Editing')").run(created.id, now);
  await admin.call('employees/access', { id: created.id, status: 'suspended' });
  assert.equal((await staff.call('session')).actor, null);
  assert.equal((await admin.call('state')).attendance[0].out_reason, 'account-deactivated');
  await assert.rejects(staff.call('login', { email, password: newPermanent }), { status: 401 });
  await admin.call('employees/access', { id: created.id, status: 'active' });
  await staff.call('login', { email, password: newPermanent });
  await admin.call('employees/access', { id: created.id, status: 'deactivated' });
  await admin.call('employees/access', { id: created.id, status: 'archived' });
  await assert.rejects(admin.call('employees/access', { id: created.id, status: 'active' }), { status: 409 });
  const snapshot = await admin.call('state');
  assert.equal(snapshot.employees.find((row) => row.id === created.id).account_status, 'archived');
  assert.ok(snapshot.attendance.some((row) => row.employee_id === created.id));
  assert.ok(snapshot.tasks.some((row) => row.employee_id === created.id));
  assert.equal((await admin.call('employees/access', { id: created.id, status: 'deactivated', restore: true })).account_status, 'deactivated');
  await admin.call('employees/access', { id: created.id, status: 'active' });
  await staff.call('login', { email, password: newPermanent });
  const history = await admin.call('audit/search', { employeeId: created.id });
  for (const action of ['Employee created','Login email changed','Access role changed','Employee sessions revoked',
    'Password reset by administrator','Employee suspended','Employee deactivated','Employee archived','Employee restored']) {
    assert.ok(history.rows.some((row) => row.action === action), action);
  }
  assert.ok(history.rows.every((row) => row.record_id === created.id));
});

test('rehearsal seeding refuses existing files and production startup blocks marked rehearsal databases', async (t) => {
  const directory = await temporary(t);
  const live = join(directory, 'workspace.sqlite');
  let db = openWorkspaceDatabase(live);
  db.close();
  await assert.rejects(seedDemo(live), /require a new database file/);
  const rehearsal = join(directory, 'rehearsal.sqlite');
  assert.equal((await seedDemo(rehearsal)).length, 2);
  assert.throws(() => openWorkspaceDatabase(rehearsal), /isolated rehearsal/);
  db = openWorkspaceDatabase(rehearsal, undefined, { allowRehearsal: true });
  assert.equal(db.prepare('SELECT kind FROM installation').get().kind, 'rehearsal');
  assert.equal(db.prepare('SELECT COUNT(*) AS total FROM employees WHERE is_admin = 1').get().total, 1);
  db.close();
  const probe = await command('scripts/inspect-workspace-data.js', rehearsal);
  assert.equal(JSON.parse(probe.stdout).provenance, 'rehearsal');
  const existing = join(directory, 'existing.sqlite');
  await writeFile(existing, '');
  await assert.rejects(seedDemo(existing), /require a new database file/);
  assert.deepEqual((await readdir(directory)).filter((name) => name.includes('migration-backups')), []);
});

test('opening a prior workspace makes a verified pre-migration snapshot and preserves accounts, sessions and business records', async (t) => {
  const directory = await temporary(t);
  const path = join(directory, 'upgraded.sqlite');
  const backups = join(directory, 'backups');
  const secret = password();
  const hash = await hashPassword(secret);
  const db = openStore(new DatabaseSync(path));
  db.prepare("INSERT INTO employees(id,name,role,email,color,is_admin,password_hash) VALUES(1,'Test owner','Administrator','owner@example.invalid','sage',1,?)").run(hash);
  db.prepare("INSERT INTO employees(id,name,role,email,color,password_hash,deactivated) VALUES(2,'Test crew','Editor','crew@example.invalid','sage',?,1)").run(hash);
  db.exec("INSERT INTO expenses(name,category,amount_paise,spent_on) VALUES('Verified expense','Office',3200,'2026-11-01');");
  const client = clients(db)();
  await client.call('login', { email: 'owner@example.invalid', password: secret });
  // Reverse the additive migrations to exercise startup from the prior schema.
  removeWorkspaceManagement(db);
  db.exec('DROP INDEX unique_employee_code; DROP TRIGGER protect_primary_admin_access; DROP TRIGGER protect_primary_admin_delete; DROP TABLE installation;');
  for (const column of ['employee_code','department','postal_address','emergency_contact','employment_type','employment_status',
    'supervisor_id','assigned_location','access_state','password_change_required','profile_setup_required','policies_confirmed_at','last_sign_in_at']) {
    db.exec('ALTER TABLE employees DROP COLUMN ' + column);
  }
  db.exec('PRAGMA user_version = 28;');
  db.close();

  const upgraded = openWorkspaceDatabase(path, backups);
  try {
    assert.equal(upgraded.prepare('PRAGMA user_version').get().user_version, 30);
    assert.equal(upgraded.prepare('SELECT kind FROM installation').get().kind, 'legacy-unclassified');
    const employees = upgraded.prepare('SELECT * FROM employees ORDER BY id').all();
    assert.deepEqual(employees.map((row) => [row.id, row.password_hash, row.password_change_required, row.profile_setup_required, row.deactivated]),
      [[1, hash, 0, 0, 0], [2, hash, 0, 0, 1]]);
    assert.ok(employees[0].last_sign_in_at > 0);
    assert.equal(upgraded.prepare('SELECT COUNT(*) AS count FROM auth_sessions').get().count, 1);
    assert.equal(upgraded.prepare('SELECT amount_paise FROM expenses').get().amount_paise, 3200);
    const [snapshotDirectory] = await readdir(backups);
    const verified = new DatabaseSync(join(backups, snapshotDirectory, 'workspace.sqlite'), { readOnly: true });
    try {
      assert.equal(verified.prepare('PRAGMA user_version').get().user_version, 28);
      assert.equal(verified.prepare('PRAGMA integrity_check').get().integrity_check, 'ok');
      assert.equal(verified.prepare('SELECT password_hash FROM employees WHERE id = 1').get().password_hash, hash);
      assert.equal(verified.prepare('SELECT amount_paise FROM expenses').get().amount_paise, 3200);
    } finally { verified.close(); }
  } finally { upgraded.close(); }
  const restarted = openWorkspaceDatabase(path, backups);
  restarted.close();
  assert.equal((await readdir(backups)).length, 1);
});
