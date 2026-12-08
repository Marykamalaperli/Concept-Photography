import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { zipSync } from 'fflate';
import { createHash, randomUUID } from 'node:crypto';
import { copyFile, cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { fileStoragePath } from '../lib/local-files.js';
import { verifyAdvancedRecovery } from '../scripts/migration/advanced-recovery-manifest.js';
import { dayLength, studioDay } from '../lib/hr-policy.js';
import { mergeAdvancedRehearsal, stageAdvancedProduction } from '../scripts/migration/merge-advanced-rehearsal.js';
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

async function advancedFixtures(t) {
  const { input, home, privateId, retainedId } = await fixtures(t);
  const approved = await dryRun(input);
  const merged = await mergeRehearsal({ ...input, outputDir:join(home,'approved-30'), expectedPlan:approved.plan });
  write(merged.database,(db) => {
    const insert = db.prepare("INSERT INTO employees(id,name,role,email,color) VALUES(?,?, 'Fixture Staff', ?, 'sage')");
    for (let id = 6; id <= 9; id++) insert.run(id,'Fixture staff '+id,'staff'+id+'@example.invalid');
    db.exec("INSERT INTO role_permissions(role,permission) VALUES('Studio Assistant','manage-finance'); UPDATE employees SET company='rio' WHERE id=3");
    const notice = db.prepare("INSERT INTO operation_notices(employee_id,event_key,title,message,created_at) VALUES(2,?,'Existing notice','Preserve read state',?)");
    for (let index=0; index<30; index++) notice.run('system:shared-review:'+index,when);
  });
  const baseline = (await stageAdvancedProduction({ production:merged.database,outputDir:join(home,'prepared-31'),
    previousPlan:approved.plan })).database;
  const rehearsal = join(home,'new-rehearsal.sqlite');
  const production = join(home,'frozen-production-copy.sqlite');
  for (const path of [rehearsal,production]) {
    await copyFile(baseline,path);
    await cp(fileStoragePath(baseline),fileStoragePath(path),{recursive:true});
  }
  const now = Date.now();
  const from = studioDay(now + 3 * dayLength);
  const to = studioDay(now + 7 * dayLength);
  const past = now - 6 * dayLength;
  const assignments = `INSERT INTO studio_shift_assignments(id,employee_id,effective_from,effective_to,weekdays,priority,name,start_minute,
    end_minute,break_minutes,gross_minutes,net_minutes,early_minutes,late_minutes,changed_by,created_at)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`;
  write(rehearsal,(db) => {
    db.exec(`UPDATE employees SET company='both',permission_role='Studio Assistant',edit_revision=edit_revision+1,last_sign_in_at=${now} WHERE id=3;
      UPDATE employees SET company='concept',edit_revision=edit_revision+1,last_sign_in_at=${now} WHERE id IN(4,6);
      UPDATE employees SET permission_role='Photo Editor',edit_revision=edit_revision+1 WHERE id=5;
      UPDATE employees SET last_sign_in_at=${now} WHERE id IN(2,7,8);
      UPDATE expenses SET company='concept',method='bank',vendor='Fixture vendor',edit_revision=edit_revision+1 WHERE id=300;
      UPDATE expenses SET voided_at=${now},voided_by=2,void_reason='Fixture reversal',edit_revision=edit_revision+1 WHERE id=303;
      INSERT INTO access_audit(actor_id,subject_id,action,occurred_at) VALUES(2,2,'Rehearsal only',${now});
      INSERT INTO auth_sessions(token_hash,employee_id,expires_at) VALUES('rehearsal-only-session',2,${now + dayLength});
      DELETE FROM auth_sessions WHERE token_hash='starting-session';
      INSERT INTO operation_notices(employee_id,event_key,title,message,created_at)
        VALUES(2,'system:new-rehearsal','Rehearsal notice','Temporary',${now}),(3,'system:new-rehearsal','Rehearsal notice','Temporary',${now});
      UPDATE operation_notices SET read_at=${now} WHERE event_key='system:original' OR event_key LIKE 'system:shared-review:%'`);
    const audit = db.prepare("INSERT INTO business_audit(subject,record_id,action,occurred_at) VALUES('fixture',2,'Rehearsal event',?)");
    for (let index=0; index<25; index++) audit.run(now);
    const add = db.prepare(assignments);
    for (let index=0; index<8; index++) {
      const c = index === 2;
      add.run(index+1, index+2,from,index === 1 ? to : null,127,index === 1 ? 1 : 0,
        c ? 'Shift C · Alternate' : 'Shift B · Regular',600,c ? 1110 : 1140,c ? 30 : 60,c ? 510 : 540,480,5,10,2,now-1000);
    }
  });
  write(production,(db) => {
    db.exec(`UPDATE business_audit SET id=id+1000,occurred_at=${now} WHERE action='rehearsal business change imported';
      INSERT INTO business_audit(subject,record_id,action,occurred_at) VALUES('database recovery',1,'backup verified',${now});
      UPDATE employees SET last_sign_in_at=${now+2000} WHERE id=3;
      INSERT INTO auth_sessions(token_hash,employee_id,expires_at) VALUES('frozen-production-session',3,${now + dayLength});
      INSERT INTO payments(task_id,amount_paise,paid_on) VALUES(106,1600,'${day}');
      INSERT INTO attendance(employee_id,clock_in,clock_out,in_location) VALUES(3,${past},${past+3600000},'{}');`);
    db.prepare(assignments).run(80,3,studioDay(past),null,127,0,'Shift A · Morning',480,1020,60,540,480,5,10,2,past);
  });
  return { home, privateId, retainedId, staged30:merged.database, prior:approved.plan,
    args:{ baseline,rehearsal,production,previousPlan:approved.plan }, past };
}

test('advanced transfer stages 30 and 31, preserves original imports and changes only approved production records', async (t) => {
  const { args,home,privateId,retainedId,staged30,prior } = await advancedFixtures(t);
  const direct = await stageAdvancedProduction({production:args.production,outputDir:join(home,'restaged-31'),previousPlan:prior});
  assert.equal(direct.inputSchema,31);
  assert.equal(direct.outputSchema,31);
  await assert.rejects(mergeAdvancedRehearsal({...args,production:staged30,dryRun:true}),/Expected 31/);
  const dry = await mergeAdvancedRehearsal({...args,dryRun:true,reportDir:join(home,'review')});
  assert.equal(dry.previous.events,8);
  assert.deepEqual(dry.ignored.employees,{metadataOnly:3,metadataWithBusiness:4});
  assert.deepEqual(dry.ignored.auth_sessions,{inserted:1,updated:0,deleted:1});
  assert.deepEqual(dry.ignored.access_audit,{inserted:1,updated:0,deleted:0});
  assert.deepEqual(dry.ignored.business_audit,{inserted:25,updated:0,deleted:0});
  assert.deepEqual(dry.ignored.operation_notices,{inserted:2,updated:31,deleted:0});
  assert.equal(dry.changes.length,14);
  assert.deepEqual(dry.access.find(({employeeId}) => employeeId===3).grantsAdded,['manage-finance']);
  assert.deepEqual(dry.shifts.reviewed.find(({template}) => template==='C').shiftC,{gross:510,break:30,net:480,separateConfirmationStored:false});
  assert.equal(dry.shifts.overlaps.length,1);
  assert.equal(dry.financialPaise.delta.concept.spent,'15000');
  assert.equal(dry.financialPaise.delta.rio.spent,'-5250');
  assert.equal(dry.financialPaise.delta.consolidated.cash,'-9750');
  assert.equal(dry.financialPaise.delta.includingUnclassified.cash,'5250');
  assert.equal(dry.financialPaise.delta.rio.reversedExpenses,'1');
  const privateReport = JSON.parse(await readFile(join(home,'review','advanced-transfer-review.json'),'utf8'));
  assert.equal(privateReport.plan,dry.plan);
  const apply = {...args,outputDir:join(home,'approved-31'),expectedPlan:dry.plan};
  await assert.rejects(mergeAdvancedRehearsal({...apply,expectedPlan:'0'.repeat(64)}),/do not match the reviewed schema 31 plan/);
  await assert.rejects(mergeAdvancedRehearsal(apply),/employee access review/);
  await assert.rejects(mergeAdvancedRehearsal({...apply,approvedAccess:dry.accessPlan}),/exact shift overlaps/);
  assert.ok(!(await readdir(home)).includes('approved-31'));
  const writer = new DatabaseSync(args.production);
  try {
    writer.exec(`PRAGMA journal_mode=WAL; PRAGMA wal_autocheckpoint=0;
    INSERT INTO operation_notices(employee_id,event_key,title,message,created_at)
    VALUES(2,'system:after-owner-review','Production-only notice','This must survive',${Date.now()});`);
    await mergeAdvancedRehearsal({...apply,approvedAccess:dry.accessPlan,approvedOverlaps:dry.overlapPlan});
    assert.ok((await readdir(home)).includes(basename(args.production) + '-wal'));
  } finally { writer.close(); }
  const output = join(apply.outputDir,'workspace.sqlite');
  const approved = JSON.parse(await readFile(join(apply.outputDir,'advanced-transfer-review.json'),'utf8'));
  assert.equal(approved.importAuditEvents,14);
  assert.equal(inspect(output,'PRAGMA user_version')[0].user_version,31);
  assert.equal(inspect(output,'PRAGMA integrity_check')[0].integrity_check,'ok');
  assert.deepEqual(inspect(output,'PRAGMA foreign_key_check'),[]);
  const employees = inspect(output,'SELECT id,company,permission_role,last_sign_in_at,edit_revision FROM employees WHERE id IN (3,7) ORDER BY id');
  assert.equal(employees[0].company,'both');
  assert.equal(employees[0].permission_role,'Studio Assistant');
  assert.equal(employees[0].last_sign_in_at,inspect(args.production,'SELECT last_sign_in_at FROM employees WHERE id=3')[0].last_sign_in_at);
  assert.equal(employees[1].last_sign_in_at,null);
  assert.equal(inspect(output,'SELECT COUNT(*) AS n FROM studio_shift_assignments')[0].n,9);
  assert.equal(inspect(output,'SELECT vendor FROM expenses WHERE id=300')[0].vendor,'Fixture vendor');
  assert.equal(inspect(output,'SELECT void_reason FROM expenses WHERE id=303')[0].void_reason,'Fixture reversal');
  assert.equal(inspect(output,"SELECT COUNT(*) AS n FROM business_audit WHERE action='rehearsal business change imported'")[0].n,8);
  for (const table of ['auth_sessions','access_audit','operation_notices','attendance','payments','clients','tasks','shoot_crew']) {
    assert.deepEqual(inspect(output,`SELECT * FROM ${table} ORDER BY 1,2`),inspect(args.production,`SELECT * FROM ${table} ORDER BY 1,2`));
  }
  for (const id of [privateId,retainedId]) assert.deepEqual(await readFile(join(fileStoragePath(output),id)),attachment);
  await assert.rejects(mergeAdvancedRehearsal({...args,production:output,dryRun:true}),/already imported/);
});

for (const [label,target,statement,pattern] of [
  ['concurrent employee edits','production',"UPDATE employees SET company='concept' WHERE id=3",/Concurrent production edit/],
  ['concurrent expense edits','production',"UPDATE expenses SET vendor='Independent vendor' WHERE id=300",/Concurrent production edit/],
  ['changed effective-role grants','production',"INSERT INTO role_permissions VALUES('Studio Assistant','manage-attachments')",/role permission definition changed/],
  ['unauthorized escalation','rehearsal',"INSERT INTO role_permissions VALUES('Studio Assistant','manage-attachments')",/Unexpected rehearsal change in role_permissions/],
  ['invalid shift timing','rehearsal',"UPDATE studio_shift_assignments SET break_minutes=31 WHERE id=3",/Invalid timing/],
  ['unrecognized role','rehearsal',"UPDATE employees SET permission_role='Administrator' WHERE id=3",/Invalid employee company or role/],
  ['unexpected deletion','rehearsal',"DELETE FROM expenses WHERE id=300",/Unexpected deletion/],
  ['tampered prior transfer','production',"UPDATE business_audit SET details=json_set(details,'$.plan','incorrect') WHERE action='rehearsal business change imported'",/does not match the approved plan/],
]) {
  test('advanced transfer rejects ' + label, async (t) => {
    const { args } = await advancedFixtures(t);
    write(args[target],(db) => db.exec(statement));
    await assert.rejects(mergeAdvancedRehearsal({...args,dryRun:true}),pattern);
  });
}

test('advanced transfer rejects duplicate shift IDs and changes to recorded attendance', async (t) => {
  const { args,past } = await advancedFixtures(t);
  write(args.production,(db) => db.exec('UPDATE studio_shift_assignments SET id=1 WHERE id=80'));
  await assert.rejects(mergeAdvancedRehearsal({...args,dryRun:true}),/shift ID collision/);
  write(args.production,(db) => {
    db.exec('UPDATE studio_shift_assignments SET id=80 WHERE id=1');
    db.prepare('INSERT INTO attendance(employee_id,clock_in,clock_out,in_location) VALUES(3,?,?,?)').run(Date.now()-60000,Date.now(),'{}');
  });
  write(args.rehearsal,(db) => db.prepare('UPDATE studio_shift_assignments SET effective_from=?,created_at=? WHERE id=2').run(studioDay(Date.now()),past));
  await assert.rejects(mergeAdvancedRehearsal({...args,dryRun:true}),/would change recorded production attendance/);
});

test('advanced recovery verifies the original DOCX, installed art, private assets and attachments after decryption', async (t) => {
  const { args,home,privateId,retainedId } = await advancedFixtures(t);
  const initial = await mergeAdvancedRehearsal({...args,dryRun:true});
  const directory = join(home,'recovery-package');
  await mergeAdvancedRehearsal({...args,outputDir:directory,expectedPlan:initial.plan,approvedAccess:initial.accessPlan,approvedOverlaps:initial.overlapPlan});
  const artwork = Buffer.from([0xff,0xd8,0xff,0xd9]);
  const letterheadSha = digest(artwork);
  await mkdir(join(directory,'document-assets'));
  await mkdir(join(directory,'fonts'));
  await mkdir(join(directory,'private-config'));
  await writeFile(join(directory,'concept-letterhead.docx'),zipSync({'word/media/image2.jpeg':artwork}));
  await writeFile(join(directory,'document-assets','concept-letterhead.jpg'),artwork);
  await writeFile(join(directory,'fonts','synthetic.woff2'),'Synthetic font fixture');
  await writeFile(join(directory,'private-config','workspace.env'),'TEST_ONLY=yes');
  const manifest = await verifyAdvancedRecovery({directory,letterheadSha});
  assert.equal(manifest.attachments,2);
  assert.equal(manifest.schema,31);
  await assert.rejects(verifyAdvancedRecovery({directory,letterheadSha:'a'.repeat(64),verify:true}),/fails its approved checksum/);
  assert.deepEqual(await verifyAdvancedRecovery({directory,letterheadSha,verify:true}),manifest);
  if (process.platform === 'linux' && process.env.PATH && (await readdir('/usr/bin')).includes('gpg')) {
    const exec = promisify(execFile);
    const archive = join(home,'fixture.tar');
    const encrypted = join(home,'fixture.tar.gpg');
    const passphrase = join(home,'test-key');
    const restored = join(home,'decrypted');
    const encryptHome = join(home,'encrypt-keyring');
    const decryptHome = join(home,'decrypt-keyring');
    await writeFile(passphrase,randomUUID()+randomUUID(),{mode:0o600});
    for (const path of [restored,encryptHome,decryptHome]) await mkdir(path,{mode:0o700});
    await exec('tar',['-cf',archive,'-C',directory,'.']);
    const keys = ['--batch','--pinentry-mode','loopback','--no-symkey-cache','--passphrase-file',passphrase];
    await exec('gpg',['--homedir',encryptHome,...keys,'--cipher-algo','AES256','--output',encrypted,'--symmetric',archive]);
    const decrypted = join(home,'recovered.tar');
    await exec('gpg',['--homedir',decryptHome,...keys,'--output',decrypted,'--decrypt',encrypted]);
    await exec('tar',['-xf',decrypted,'-C',restored]);
    assert.deepEqual(await verifyAdvancedRecovery({directory:restored,letterheadSha,verify:true}),manifest);
    for (const id of [privateId,retainedId]) assert.deepEqual(await readFile(join(restored,'workspace.sqlite.files',id)),attachment);
    assert.deepEqual(await readFile(join(restored,'workspace.sqlite')),await readFile(join(directory,'workspace.sqlite')));
  }
  await writeFile(join(directory,'fonts','synthetic.woff2'),'Altered fixture');
  await assert.rejects(verifyAdvancedRecovery({directory,letterheadSha,verify:true}),/differ from their verified manifest/);
});
