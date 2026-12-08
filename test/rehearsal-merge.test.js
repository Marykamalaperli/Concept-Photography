import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileStoragePath } from '../lib/local-files.js';
import { openWorkspaceDatabase } from '../lib/workspace-database.js';
import { createBackup, restoreBackup } from '../scripts/database-backup.js';
import { openStore } from '../store.js';
import { mergeRehearsal } from '../scripts/migration/merge-rehearsal.js';
import { removeWorkspaceManagement } from '../scripts/migration/workspace-29-schema.js';

const day = '2026-12-08';
const when = Date.parse(`${day}T10:00:00+05:30`);
const attachment = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/njcAAAAASUVORK5CYII=', 'base64');
const digest = (data) => createHash('sha256').update(data).digest('hex');

function write(path, change) {
  const db = new DatabaseSync(path);
  try {
    db.exec('PRAGMA foreign_keys = ON;');
    return change(db);
  } finally {
    db.exec('PRAGMA journal_mode = DELETE;');
    db.close();
  }
}

function inspect(path, query, ...parameters) {
  const db = new DatabaseSync(path, { readOnly: true });
  try { return db.prepare(query).all(...parameters); }
  finally { db.close(); }
}

async function fixtures(t) {
  const home = await mkdtemp(join(tmpdir(), 'workforce-merge-test-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const input = { baseline: join(home, 'baseline.sqlite'), rehearsal: join(home, 'saved.sqlite'), production: join(home, 'latest.sqlite') };
  const privateId = randomUUID();
  const retainedId = randomUUID();
  write(input.baseline, (db) => {
    openStore(db);
    db.exec(`UPDATE installation SET kind = 'workspace' WHERE id=1;
      INSERT INTO employees(id,name,role,email,color,is_admin) VALUES
        (2,'Fixture owner','Administrator','owner@example.invalid','sage',1),
        (3,'Fixture photographer','Photographer','photo@example.invalid','sage',0),
        (4,'Fixture editor','Editor','editor@example.invalid','sage',0),
        (5,'Fixture operator','Operator','operator@example.invalid','sage',0);
      INSERT INTO clients(id,name,phone) VALUES(20,'Existing customer','9000000001');
      INSERT INTO projects(id,client_id,name,category,created_at) VALUES(80,20,'Campaign','Studio',1);
      INSERT INTO tasks(id,title,employee_id,start_at,estimate,location,category,income_paise,client_id,project_id)
      VALUES(100,'First booking',3,${when},90,'Studio','Photo shoot',102500,20,80),
        (102,'Second booking',3,${when + 86400000},90,'Studio','Photo shoot',200000,20,80),
        (104,'Untouched booking',4,${when + 172800000},90,'Studio','Photo shoot',40000,20,80);
      INSERT INTO shoot_crew(task_id,employee_id) VALUES(100,4);
      INSERT INTO payments(id,task_id,amount_paise,paid_on) VALUES(200,100,37500,'${day}'),(202,102,30000,'${day}');
      INSERT INTO expenses(id,name,category,amount_paise,spent_on) VALUES(300,'Existing supplies','Office',15000,'${day}');
      INSERT INTO auth_sessions(token_hash,employee_id,expires_at) VALUES('starting-session',2,${when + 86400000});
      INSERT INTO access_audit(id,actor_id,subject_id,action,occurred_at) VALUES(25,2,2,'Original login',${when});
      INSERT INTO operation_notices(id,employee_id,event_key,title,message,created_at)
        VALUES(10,2,'system:original','Existing notice','Before rehearsal',${when});
      INSERT INTO business_audit(id,actor_id,subject,record_id,action,occurred_at)
        VALUES(40,2,'task',100,'created',${when});`);
    const register = db.prepare(`INSERT INTO private_files(id,kind,record_id,uploaded_by,name,media_type,byte_length,sha256,created_at,removed_at)
      VALUES (?,'task',100,2,?,'image/png',?,?,?,?)`);
    register.run(privateId, 'reference.png', attachment.length, digest(attachment), when, null);
    register.run(retainedId, 'superseded.png', attachment.length, digest(attachment), when, when);
    removeWorkspaceManagement(db);
  });
  for (const path of [input.rehearsal, input.production]) await copyFile(input.baseline, path);
  for (const path of Object.values(input)) {
    await mkdir(fileStoragePath(path));
    await writeFile(join(fileStoragePath(path), privateId), attachment);
    await writeFile(join(fileStoragePath(path), retainedId), attachment);
  }
  write(input.rehearsal, (db) => {
    openStore(db);
    db.exec(`INSERT INTO clients(id,name,phone) VALUES(21,'Approved customer','+919000000007');
      INSERT INTO tasks(id,title,employee_id,start_at,estimate,location,category,income_paise,client_id,created_by,created_at,company,shoot_type)
        VALUES(106,'Approved booking',3,${when + 259200000},60,'Studio','Photo shoot',72500,21,2,${when},'rio','Product');
      INSERT INTO expenses(id,name,category,amount_paise,spent_on,shoot_id,company)
        VALUES(303,'Approved supplies','Office',5250,'${day}',106,'rio');
      UPDATE tasks SET deliverables='Edited deliverables', description='Edited description', edit_revision=1
        WHERE id=100;
      UPDATE tasks SET payment_due_on='2026-12-10', requirements='Edited requirements', shoot_type='Product', edit_revision=1
        WHERE id=102;
      INSERT INTO shoot_crew(task_id,employee_id) VALUES(100,5),(106,4),(106,5);
      INSERT INTO auth_sessions(token_hash,employee_id,expires_at) VALUES('rehearsal-only-session',2,${when + 86400000});
      INSERT INTO access_audit(id,actor_id,subject_id,action,occurred_at) VALUES(26,2,2,'Rehearsal login',${when});
      UPDATE employees SET last_sign_in_at=${when} WHERE id=2;
      INSERT INTO operation_notices(id,employee_id,event_key,title,message,created_at)
        VALUES(11,2,'system:rehearsal','Rehearsal notice','Rehearsal only',${when});
      UPDATE operation_notices SET read_at=${when} WHERE id=10;
      INSERT INTO business_audit(id,actor_id,subject,record_id,action,occurred_at)
        VALUES(41,2,'task',106,'Rehearsal audit row',${when});`);
  });
  write(input.production, (db) => db.exec(`
    INSERT INTO operation_notices(id,employee_id,event_key,title,message,created_at)
      VALUES(11,2,'system:production','Production notice','Keep this record',${when});
    INSERT INTO auth_sessions(token_hash,employee_id,expires_at) VALUES('production-session',2,${when + 86400000});
    INSERT INTO payments(id,task_id,amount_paise,paid_on) VALUES(204,100,1000,'${day}');
    INSERT INTO business_audit(id,actor_id,subject,record_id,action,occurred_at)
      VALUES(41,2,'payment',204,'Production audit row',${when});
    UPDATE tasks SET title='Production-only edit' WHERE id=104;
    UPDATE employees SET last_sign_in_at=${when + 1} WHERE id=2;`));
  return { input, home, privateId, retainedId };
}

const dryRun = (input) => mergeRehearsal({ ...input, dryRun: true });

test('three-way rehearsal transfer preserves the approved IDs and every other production row', async (t) => {
  const { input, home, privateId, retainedId } = await fixtures(t);
  const checksums = await Promise.all(Object.values(input).map(async (path) => digest(await readFile(path))));
  const before = await readdir(home);
  const dry = await dryRun(input);
  assert.equal(dry.mode, 'dry-run');
  assert.deepEqual(await readdir(home), before);
  assert.deepEqual(dry.schemas, [29, 30, 29]);
  assert.deepEqual(dry.records.reduce((counts, entry) => {
    counts[entry.change] = (counts[entry.change] ?? 0) + 1;
    return counts;
  }, {}), { insert: 6, update: 2 });
  assert.deepEqual(dry.excluded.operation_notices, { inserted: 1, updated: 1 });
  assert.deepEqual(dry.financialPaise.delta, { expected: 72500, received: 0, spent: 5250, outstanding: 72500, cash: -5250 });
  assert.deepEqual(dry.verification.attachments, { sources: [2, 2, 2], merged: 2 });
  const outputDir = join(home, 'new');
  // Independent activity after rehearsal does not change the approved plan.
  write(input.production, (db) => db.exec(`INSERT INTO operation_notices (employee_id,event_key,title,message,created_at)
    VALUES(2,'system:fresh','Fresh production notice','Keep this too',${when})`));
  checksums[2] = digest(await readFile(input.production));
  const merged = await mergeRehearsal({ ...input, outputDir, expectedPlan: dry.plan });
  assert.equal(merged.plan, dry.plan);
  assert.equal(basename(merged.database), 'workspace.sqlite');
  assert.deepEqual(merged.verification, { unaffectedProductionRows: true, foreignKeys: true, integrity: true, attachments: { sources: [2, 2, 2], merged: 2 } });
  assert.equal(inspect(merged.database, 'SELECT title FROM tasks WHERE id=104')[0].title, 'Production-only edit');
  assert.equal(inspect(merged.database, 'SELECT client_id FROM tasks WHERE id=106')[0].client_id, 21);
  assert.equal(inspect(merged.database, 'SELECT edit_revision FROM tasks WHERE id=100')[0].edit_revision, 1);
  assert.equal(inspect(merged.database, 'SELECT shoot_id FROM expenses WHERE id=303')[0].shoot_id, 106);
  assert.deepEqual(inspect(merged.database, 'SELECT employee_id FROM shoot_crew WHERE task_id=100 ORDER BY employee_id').map(({ employee_id }) => employee_id), [4, 5]);
  assert.deepEqual(inspect(merged.database, 'SELECT employee_id FROM shoot_crew WHERE task_id=106 ORDER BY employee_id').map(({ employee_id }) => employee_id), [4, 5]);
  for (const table of ['payments', 'auth_sessions', 'access_audit', 'operation_notices']) {
    const columns = inspect(input.production, `PRAGMA table_info(${table})`).map(({ name }) => name).join(',');
    assert.deepEqual(inspect(merged.database, `SELECT ${columns} FROM ${table}`), inspect(input.production, `SELECT ${columns} FROM ${table}`));
  }
  assert.equal(inspect(merged.database, 'SELECT last_sign_in_at FROM employees WHERE id=2')[0].last_sign_in_at, when + 1);
  const entries = inspect(merged.database, 'SELECT actor_id, details FROM business_audit WHERE action=?', 'rehearsal business change imported');
  assert.equal(entries.length, 8);
  assert.ok(entries.every((row) => row.actor_id === null && JSON.parse(row.details).plan === dry.plan));
  assert.equal(inspect(merged.database, 'SELECT COUNT(*) AS n FROM business_audit WHERE action=?', 'Production audit row')[0].n, 1);
  assert.equal(inspect(merged.database, 'SELECT COUNT(*) AS n FROM business_audit WHERE action=?', 'Rehearsal audit row')[0].n, 0);
  for (const id of [privateId, retainedId]) assert.deepEqual(await readFile(join(fileStoragePath(merged.database), id)), attachment);
  assert.deepEqual(await Promise.all(Object.values(input).map(async (path) => digest(await readFile(path)))), checksums);
  await assert.rejects(mergeRehearsal({ ...input, outputDir, expectedPlan: dry.plan }), /existing paths are protected/);
  await assert.rejects(dryRun({ ...input, production: merged.database }), /already present/);
});

for (const [label, target, sql, expected] of [
  ['conflicting primary key', 'production', "INSERT INTO clients(id,name,phone) VALUES(21,'Independent client','9000000021')", /ID collision/],
  ['concurrent edit of a target task', 'production', "UPDATE tasks SET title='Production change' WHERE id=100", /Concurrent production edit/],
  ['duplicate client number', 'production', "INSERT INTO clients(id,name,phone) VALUES(22,'Another client','9000000007')", /already has.*mobile/],
  ['unexpected task field', 'rehearsal', "UPDATE tasks SET location='Unexpected location' WHERE id=100", /Unexpected updated field/],
  ['unexpected business change', 'rehearsal', 'UPDATE payments SET amount_paise=1 WHERE id=200', /Unexpected rehearsal changes in payments/],
  ['unexpected crew insertion', 'rehearsal', 'INSERT INTO shoot_crew(task_id,employee_id) VALUES(102,4)', /Unexpected rehearsal change count/],
  ['unexpected access edit', 'rehearsal', "UPDATE employees SET permission_role='Photographer' WHERE id=3", /Unexpected rehearsal deletion or change in employees/],
  ['missing related record', 'production', 'DELETE FROM employees WHERE id=5', /reference|constraint/],
]) {
  test(`rehearsal merge stops for ${label}`, async (t) => {
    const { input } = await fixtures(t);
    write(input[target], (db) => db.exec(sql));
    await assert.rejects(dryRun(input), expected, label);
  });
}

test('merge verifies the reviewed plan and rejects attachment corruption and live output', async (t) => {
  const { input, home, privateId } = await fixtures(t);
  const outputDir = join(home, 'new');
  await assert.rejects(mergeRehearsal({ ...input, outputDir, expectedPlan: '0'.repeat(64) }), /reviewed dry-run plan/);
  const approved = await dryRun(input);
  const live = process.env.DATABASE_PATH;
  process.env.DATABASE_PATH = outputDir;
  try {
    await assert.rejects(mergeRehearsal({ ...input, outputDir, expectedPlan: approved.plan }), /paths are protected/, 'configured live path must be rejected');
  } finally {
    if (live === undefined) delete process.env.DATABASE_PATH;
    else process.env.DATABASE_PATH = live;
  }
  await writeFile(join(fileStoragePath(input.production), privateId), Buffer.alloc(attachment.length));
  await assert.rejects(mergeRehearsal({ ...input, outputDir, expectedPlan: approved.plan }), /checksum mismatch/, 'corrupt attachment must be rejected');
  assert.ok(!(await readdir(home)).includes('new'));
});

test('merge rejects live-style WAL sidecars and aliased sources', async (t) => {
  const { input } = await fixtures(t);
  await assert.rejects(dryRun({ ...input, baseline: input.production }), /distinct snapshot files/, 'aliased snapshots must be rejected');
  await writeFile(input.production + '-wal', 'incomplete');
  await assert.rejects(dryRun(input), /without SQLite sidecars/, 'WAL sidecars must be rejected');
});

test('a production unique constraint fails closed during the simulated transaction', async (t) => {
  const { input } = await fixtures(t);
  write(input.rehearsal, (db) => db.exec(`UPDATE tasks SET category='Editing', parent_shoot_id=100, income_paise=0 WHERE id=106;
    UPDATE expenses SET shoot_id=NULL WHERE id=303`));
  write(input.production, (db) => db.exec(`INSERT INTO tasks(id,title,employee_id,start_at,estimate,location,category,parent_shoot_id)
    VALUES(107,'Production editing',3,${when},60,'Studio','Editing',100)`));
  await assert.rejects(dryRun(input), /SQLite constraint/, 'frozen production editing constraint must be checked');
});

test('staged schema 29 transfer and direct 30 upgrade preserve reviewed changes and recoverable attachments', async (t) => {
  const { input, home, privateId, retainedId } = await fixtures(t);
  const plan = await dryRun(input);
  const merged = await mergeRehearsal({ ...input, outputDir:join(home,'staged'), expectedPlan:plan.plan });
  const before = [input.rehearsal,merged.database].map((path) => Object.fromEntries(
    ['employees','clients','expenses','tasks','shoot_crew','payments','private_files','business_audit','auth_sessions'].map((table) => {
      const columns = inspect(path,`PRAGMA table_info(${table})`).map(({ name }) => name).join(',');
      return [table,{columns,rows:inspect(path,`SELECT ${columns} FROM ${table} ORDER BY 1,2`)}];
    })));
  for (const [index,path] of [input.rehearsal,merged.database].entries()) {
    const opened = openWorkspaceDatabase(path,join(home,'migration-snapshots'));
    assert.equal(opened.prepare('PRAGMA user_version').get().user_version,31);
    assert.equal(opened.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    assert.deepEqual(opened.prepare('PRAGMA foreign_key_check').all(),[]);
    opened.close();
    for (const [table,{columns,rows}] of Object.entries(before[index])) {
      assert.deepEqual(inspect(path,`SELECT ${columns} FROM ${table} ORDER BY 1,2`),rows);
    }
  }
  const stages = await readdir(join(home,'migration-snapshots'));
  assert.equal(stages.length,2);
  for (const stage of stages) assert.equal(inspect(join(home,'migration-snapshots',stage,'workspace.sqlite'),'PRAGMA user_version')[0].user_version,30);
  assert.equal(inspect(merged.database,"SELECT COUNT(*) AS n FROM business_audit WHERE action='rehearsal business change imported'")[0].n,8);
  for (const id of [privateId,retainedId]) assert.deepEqual(await readFile(join(fileStoragePath(merged.database),id)),attachment);
  const backup = await createBackup(merged.database,join(home,'backups'));
  const restored = join(home,'restored.sqlite');
  await restoreBackup(backup,restored);
  assert.equal(inspect(restored,'PRAGMA user_version')[0].user_version,31);
  assert.deepEqual(await readFile(join(fileStoragePath(restored),privateId)),attachment);
});
