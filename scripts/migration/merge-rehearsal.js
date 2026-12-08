import { createHash } from 'node:crypto';
import { constants, createReadStream } from 'node:fs';
import { chmod, copyFile, lstat, mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual, parseArgs } from 'node:util';
import { fileStoragePath } from '../../lib/local-files.js';
import { workspaceSchemaVersion } from '../../lib/workspace-management-schema.js';
import { openStore } from '../../store.js';
import { verifyAttachments, verifyDatabase } from '../database-backup.js';

const transfer = 'workforce-rehearsal-2026-12-08';
const action = 'rehearsal business change imported';
const livePath = '/var/lib/concept-workspace/data/workforce.sqlite';
const publishedFile = 'workspace.sqlite';
const taskFields = ['deliverables', 'description', 'edit_revision', 'payment_due_on', 'requirements', 'shoot_type'];
const approved = { clients: [1, 0], tasks: [1, 2], expenses: [1, 0], shoot_crew: [3, 0] };
const subjects = { clients: 'client', tasks: 'task', expenses: 'expense', shoot_crew: 'shoot crew' };
const excluded = {
  access_audit: { inserts: true }, auth_sessions: { inserts: true }, business_audit: { inserts: true },
  employees: { updates: ['last_sign_in_at'] }, operation_notices: { inserts: true, updates: ['read_at'] },
};
const quote = (identifier) => '"' + identifier.replaceAll('"', '""') + '"';
const assert = (condition, message) => { if (!condition) throw new Error(message); };
const same = isDeepStrictEqual;
const sorted = (values) => [...values].sort();
const isHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

async function hashFile(path) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(path)) hash.update(chunk);
  return hash.digest('hex');
}

async function statIfPresent(path) {
  try { return await lstat(path, { bigint: true }); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

const fileStamp = ({ dev, ino, size, mtimeNs, ctimeNs }) => [dev, ino, size, mtimeNs, ctimeNs];
const fileIdentity = ({ dev, ino }) => [dev, ino];
const pathKey = (path) => process.platform === 'win32' ? path.toLowerCase() : path;

async function canonicalPath(path) {
  const absolute = resolve(path);
  try { return await realpath(absolute); }
  catch (error) {
    const parent = dirname(absolute);
    if (error.code !== 'ENOENT' || parent === absolute) throw error;
    return join(await canonicalPath(parent), basename(absolute));
  }
}

async function snapshotStamp(path) {
  for (const suffix of ['-wal', '-shm', '-journal']) {
    assert(!await statIfPresent(path + suffix), 'Use a closed, standalone backup snapshot without SQLite sidecars.');
  }
  const info = await statIfPresent(path);
  assert(info?.isFile() && !info.isSymbolicLink(), 'Every database source must be a regular snapshot file.');
  return fileStamp(info);
}

async function copySnapshot(input, staged, expectedVersion) {
  const before = await snapshotStamp(input);
  await copyFile(input, staged, constants.COPYFILE_EXCL);
  await chmod(staged, 0o600);
  const digest = await hashFile(staged);
  assert(same(before, await snapshotStamp(input)) && digest === await hashFile(input), 'A source changed during the snapshot copy.');
  const { schema } = verifyDatabase(staged);
  assert(expectedVersion.includes(schema), `Unexpected source schema ${schema}. Check the snapshot order.`);
  const files = fileStoragePath(input);
  const dir = await statIfPresent(files);
  assert(!dir || dir.isDirectory() && !dir.isSymbolicLink(), 'Use an ordinary companion .files directory for each snapshot.');
  const attachments = await verifyAttachments(staged, files, undefined, { includeRetained: true });
  return { schema, digest, attachments, stamp: before, files };
}

function normalize(path) {
  const db = new DatabaseSync(path);
  try {
    openStore(db);
    db.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode = DELETE;');
  } finally { db.close(); }
  assert(verifyDatabase(path).schema === workspaceSchemaVersion, 'Snapshot normalization failed.');
}

function objects(db, schema) {
  return db.prepare(`SELECT type, name, tbl_name, sql FROM ${schema}.sqlite_schema ORDER BY type, name`).all();
}

function describe(db, object) {
  const info = db.prepare('SELECT name, pk FROM pragma_table_info(?, ?) ORDER BY cid').all(object.name, 'main');
  const columns = info.map(({ name }) => name);
  const keys = info.filter(({ pk }) => pk).sort((a, b) => a.pk - b.pk).map(({ name }) => name);
  return { name: object.name, sql: quote(object.name), columns, keys };
}

const key = (table, row) => Object.fromEntries(table.keys.map((column) => [column, row[column]]));
const byKey = (table) => table.keys.map((column) => `${quote(column)} = ?`).join(' AND ');
const recordName = ({ name }, values) => `${name} ${Object.values(values).join('/')}`;

function rowFor(db, schema, table, values) {
  return db.prepare(`SELECT * FROM ${schema}.${table.sql} WHERE ${byKey(table)}`).get(...Object.values(values));
}

function diff(db, table, left, right, { columns = table.columns, ignore = [], limit = 1 } = {}) {
  const projection = columns.map((name) => `${quote(name)} COLLATE BINARY AS ${quote(name)}`).join(', ');
  const where = ignore.length ? ` WHERE NOT (${ignore.map(() => `(${byKey(table)})`).join(' OR ')})` : '';
  const select = (schema) => `SELECT ${projection} FROM ${schema}.${table.sql}${where}`;
  return db.prepare(`${select(left)} EXCEPT ${select(right)} LIMIT ${limit}`).all(
    ...ignore.flatMap(Object.values), ...ignore.flatMap(Object.values));
}

function verifyExcluded(db, table, rule) {
  const columns = table.columns.filter((name) => !rule.updates?.includes(name));
  assert(!diff(db, table, 'baseline', 'rehearsal', { columns }).length,
    `Unexpected rehearsal deletion or change in ${table.name}.`);
  assert(rule.inserts || !diff(db, table, 'rehearsal', 'baseline', { columns }).length,
    `Unexpected rehearsal insertion in ${table.name}.`);
  const count = (schema) => db.prepare(`SELECT COUNT(*) AS n FROM ${schema}.${table.sql}`).get().n;
  const join = table.keys.map((name) => `r.${quote(name)} = b.${quote(name)} COLLATE BINARY`).join(' AND ');
  const updated = rule.updates ? db.prepare(`SELECT COUNT(*) AS n FROM baseline.${table.sql} b
    JOIN rehearsal.${table.sql} r ON ${join} WHERE ${rule.updates.map((name) => `r.${quote(name)} IS NOT b.${quote(name)}`).join(' OR ')}`).get().n : 0;
  return { inserted: count('rehearsal') - count('baseline'), updated };
}

function findChanges(db, tables) {
  const changes = [];
  const ignored = {};
  const modifiedTaskFields = new Set();
  for (const table of tables) {
    if (Object.hasOwn(excluded, table.name)) {
      ignored[table.name] = verifyExcluded(db, table, excluded[table.name]);
      continue;
    }
    const expected = approved[table.name];
    if (!Object.hasOwn(approved, table.name)) {
      assert(!diff(db, table, 'baseline', 'rehearsal').length && !diff(db, table, 'rehearsal', 'baseline').length,
        `Unexpected rehearsal changes in ${table.name}.`);
      continue;
    }
    const limit = expected[0] + expected[1] + 1;
    const afterRows = diff(db, table, 'rehearsal', 'baseline', { limit });
    const beforeRows = diff(db, table, 'baseline', 'rehearsal', { limit });
    assert(afterRows.length === limit - 1 && beforeRows.length === expected[1],
      `Unexpected rehearsal change count in ${table.name}.`);
    for (const before of beforeRows) {
      assert(rowFor(db, 'rehearsal', table, key(table, before)), `Rehearsal deletes a row in ${table.name}.`);
    }
    for (const after of afterRows) {
      const values = key(table, after);
      const before = rowFor(db, 'baseline', table, values) ?? null;
      const fields = table.columns.filter((column) => !before || !same(before[column], after[column]));
      if (before) {
        assert(table.name === 'tasks' && fields.every((name) => taskFields.includes(name)),
          `Unexpected updated field in ${recordName(table, values)}.`);
        assert(fields.includes('edit_revision') && after.edit_revision > before.edit_revision,
          `Rehearsal has an invalid revision in ${recordName(table, values)}.`);
        for (const field of fields) modifiedTaskFields.add(field);
      }
      changes.push({ table: table.name, key: values, before, after, fields });
    }
  }
  assert(same(sorted(modifiedTaskFields), taskFields), 'Updated task fields do not match the approved set.');
  return { changes, ignored };
}

function verifyProductionConflicts(db, tables, changes) {
  for (const change of changes) {
    const table = tables.get(change.table);
    const production = rowFor(db, 'production', table, change.key);
    const label = recordName(table, change.key);
    if (!change.before) assert(!production, `Production ID collision in ${label}.`);
    else assert(same(production, change.before), `Concurrent production edit or missing row in ${label}.`);
  }
  const client = changes.find(({ table }) => table === 'clients').after;
  const phoneKey = (phone) => phone.replace(/[^\d]/g, '').replace(/^(?:0091|91)(?=[6-9]\d{9}$)/, '');
  for (const { phone } of db.prepare('SELECT phone FROM production.clients').iterate()) {
    assert(phoneKey(phone) !== phoneKey(client.phone), 'A production client already has the rehearsal client’s mobile number.');
  }
  for (const { table, after } of changes) {
    if (table !== 'shoot_crew') continue;
    const shoot = tables.get('tasks');
    const identity = { id: after.task_id };
    const prior = rowFor(db, 'baseline', shoot, identity);
    if (prior) assert(same(prior, rowFor(db, 'production', shoot, identity)), `Production changed the booking for crew assignment ${after.task_id}/${after.employee_id}.`);
  }
}

function totals(db, schema) {
  return db.prepare(`SELECT
    COALESCE((SELECT SUM(CASE WHEN shoot_status = 'cancelled' THEN
      COALESCE((SELECT SUM(amount_paise) FROM ${schema}.payments p WHERE p.task_id = t.id), 0)
      ELSE income_paise END) FROM ${schema}.tasks t WHERE category = 'Photo shoot'), 0) AS expected,
    COALESCE((SELECT SUM(amount_paise) FROM ${schema}.payments), 0) AS received,
    COALESCE((SELECT SUM(amount_paise) FROM ${schema}.expenses), 0) AS spent`).get();
}

function validateRelationships(db, changes) {
  for (const { table, after } of changes) {
    if (table === 'tasks' && after.category === 'Photo shoot') {
      const { paid } = db.prepare('SELECT COALESCE(SUM(amount_paise), 0) AS paid FROM payments WHERE task_id = ?').get(after.id);
      assert(after.income_paise >= 0 && paid <= after.income_paise, `Invalid balance for task ${after.id}.`);
    }
    if (table === 'tasks' && after.category === 'Photo shoot' && after.project_id !== null) {
      const project = db.prepare('SELECT client_id, company FROM projects WHERE id = ?').get(after.project_id);
      assert(project && project.client_id === after.client_id && (!project.company || !after.company || project.company === after.company),
        `The project does not match imported task ${after.id}.`);
    }
    if (table === 'expenses') {
      const shoot = after.shoot_id === null ? null : db.prepare('SELECT category, company, project_id FROM tasks WHERE id = ?').get(after.shoot_id);
      const project = after.project_id === null ? null : db.prepare('SELECT company FROM projects WHERE id = ?').get(after.project_id);
      assert((after.shoot_id === null || shoot?.category === 'Photo shoot') &&
        (after.project_id === null || project) && (!shoot || !project || shoot.project_id === after.project_id) &&
        (!shoot?.company || shoot.company === after.company) && (!project?.company || project.company === after.company),
      'The imported expense does not match its linked production shoot, project and company.');
    }
  }
}

function applyPlan(db, tables, changes, plan) {
  const deltas = { expected: 0, received: 0, spent: 0 };
  const auditIds = [];
  const timestamp = Date.now();
  const writeAudit = db.prepare(`INSERT INTO business_audit (actor_id, subject, record_id, action, occurred_at, details)
    VALUES (NULL, ?, ?, ?, ?, ?)`);
  db.exec('BEGIN IMMEDIATE; PRAGMA defer_foreign_keys = ON;');
  try {
    for (const name of ['clients', 'tasks', 'expenses', 'shoot_crew']) {
      for (const change of changes.filter(({ table }) => table === name)) {
        const { before, after, fields, key: values } = change;
        const table = tables.get(name);
        if (before) {
          db.prepare(`UPDATE ${table.sql} SET ${fields.map((field) => `${quote(field)} = ?`).join(', ')} WHERE ${byKey(table)}`)
            .run(...fields.map((field) => after[field]), ...Object.values(values));
        } else {
          db.prepare(`INSERT INTO ${table.sql} (${fields.map(quote).join(', ')}) VALUES (${fields.map(() => '?').join(', ')})`)
            .run(...fields.map((field) => after[field]));
        }
        assert(same(rowFor(db, 'main', table, values), after), `The production insert policy changed ${recordName(table, values)}.`);
        if (!before && name === 'tasks' && after.category === 'Photo shoot' && after.shoot_status !== 'cancelled') deltas.expected += after.income_paise;
        if (name === 'expenses') deltas.spent += after.amount_paise;
        const details = { transfer, plan, change: before ? 'update' : 'insert', key: values, fields, before, after };
        const audit = writeAudit.run(subjects[name], values.id ?? values.task_id, action, timestamp, JSON.stringify(details));
        auditIds.push({ id: audit.lastInsertRowid });
      }
    }
    validateRelationships(db, changes);
    assert(!db.prepare('PRAGMA main.foreign_key_check').get(), 'An approved change has a missing or mismatched reference.');
    assert(db.prepare('PRAGMA main.integrity_check').get().integrity_check === 'ok', 'Merged database failed integrity verification.');
    for (const table of tables.values()) {
      const ignore = table.name === 'business_audit' ? auditIds : changes.filter((entry) => entry.table === table.name).map((entry) => entry.key);
      assert(!diff(db, table, 'production', 'main', { ignore }).length && !diff(db, table, 'main', 'production', { ignore }).length,
        `An unrelated production row changed in ${table.name}.`);
    }
    const before = totals(db, 'production');
    const after = totals(db, 'main');
    for (const metric of Object.keys(deltas)) assert(after[metric] === before[metric] + deltas[metric], `Financial reconciliation failed for ${metric}.`);
    db.exec('COMMIT');
    return { before, after, delta: { ...deltas, outstanding: deltas.expected - deltas.received, cash: deltas.received - deltas.spent }, auditRecords: auditIds.length };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export async function mergeRehearsal({ baseline, rehearsal, production, outputDir, expectedPlan, dryRun = false }) {
  assert([baseline, rehearsal, production].every((value) => typeof value === 'string' && value), 'Supply three explicit snapshot paths.');
  assert(dryRun ? !outputDir && !expectedPlan : outputDir && isHash(expectedPlan), 'Use --dry-run or an output directory and the reviewed plan hash.');
  const livePaths = [livePath, ...(process.env.DATABASE_PATH ? [process.env.DATABASE_PATH] : [])];
  const configuredLive = new Set((await Promise.all(livePaths.map(canonicalPath))).map(pathKey));
  const sources = await Promise.all([baseline, rehearsal, production].map(async (input) => {
    const path = resolve(input);
    assert(!(await statIfPresent(path))?.isSymbolicLink(), 'Use the real snapshot file path.');
    const actual = await realpath(path);
    assert(!configuredLive.has(pathKey(actual)), 'The live database is protected. Supply a fresh production backup.');
    return actual;
  }));
  const identities = await Promise.all(sources.map(async (source) => fileIdentity(await lstat(source, { bigint: true }))));
  assert(new Set(sources.map(pathKey)).size === 3 && identities.every((value, index) => !identities.slice(0, index).some((other) => same(value, other))),
    'Supply three distinct snapshot files.');
  const output = outputDir ? join(await realpath(dirname(resolve(outputDir))), basename(resolve(outputDir))) : null;
  if (output) {
    assert(!configuredLive.has(pathKey(output)) && !configuredLive.has(pathKey(join(output, publishedFile))) && !await statIfPresent(output),
      'Choose a new isolated output directory. Production and existing paths are protected.');
  }
  const directory = await mkdtemp(join(output ? dirname(output) : tmpdir(), 'workspace-rehearsal-merge-'));
  let createdOutput = false;
  try {
    const copies = ['baseline', 'rehearsal', 'production'].map((name) => join(directory, name + '.sqlite'));
    const versions = [[29], [workspaceSchemaVersion], [29, workspaceSchemaVersion]];
    const snapshots = [];
    for (const [index, path] of copies.entries()) snapshots.push(await copySnapshot(sources[index], path, versions[index]));
    copies.forEach(normalize);
    const candidate = join(directory, publishedFile);
    await copyFile(copies[2], candidate, constants.COPYFILE_EXCL);
    await chmod(candidate, 0o600);
    const db = new DatabaseSync(candidate);
    let report;
    try {
      db.exec('PRAGMA foreign_keys = ON;');
      for (const [index, schema] of ['baseline', 'rehearsal', 'production'].entries()) db.prepare(`ATTACH DATABASE ? AS ${schema}`).run(copies[index]);
      const schema = objects(db, 'main');
      for (const source of ['baseline', 'rehearsal', 'production']) assert(same(schema, objects(db, source)), 'Normalized workspace schemas differ.');
      assert(!db.prepare(`SELECT 1 FROM business_audit WHERE action = ? AND json_extract(details, '$.transfer') = ?`).get(action, transfer),
        'This rehearsal transfer is already present in the production snapshot.');
      assert(snapshots[2].schema === 29, 'The reviewed transfer requires a schema 29 production snapshot.');
      assert(db.prepare('SELECT kind FROM installation WHERE id = 1').get()?.kind !== 'rehearsal', 'The production snapshot is marked as a rehearsal database.');
      const tables = new Map(schema.filter(({ type }) => type === 'table').map((object) => [object.name, describe(db, object)]));
      assert(Object.keys(approved).every((name) => tables.get(name)?.keys.length), 'An approved business table is missing.');
      const { changes, ignored } = findChanges(db, tables.values());
      const plan = createHash('sha256').update(JSON.stringify([transfer, snapshots[0].digest, snapshots[1].digest, changes])).digest('hex');
      assert(dryRun || expectedPlan === plan, 'The rehearsal inputs differ from the reviewed dry-run plan.');
      verifyProductionConflicts(db, tables, changes);
      const reconciliation = applyPlan(db, tables, changes, plan);
      const records = changes.map(({ table, key, before, fields }) => ({ table, key, change: before ? 'update' : 'insert', ...(before ? { fields } : {}) }));
      report = { mode: dryRun ? 'dry-run' : 'merged', transfer, plan, schemas: snapshots.map(({ schema }) => schema), outputSchema: workspaceSchemaVersion,
        sourceChecksums: snapshots.map(({ digest }) => digest), records, excluded: ignored, financialPaise: reconciliation,
        verification: { unaffectedProductionRows: true, foreignKeys: true, integrity: true } };
    } finally { db.close(); }
    assert(verifyDatabase(candidate).schema === workspaceSchemaVersion, 'Standalone merged database failed verification.');
    const attachmentDirectory = fileStoragePath(candidate);
    const count = await verifyAttachments(candidate, snapshots[2].files, attachmentDirectory, { includeRetained: true });
    assert(count === snapshots[2].attachments && count === await verifyAttachments(candidate, attachmentDirectory, undefined, { includeRetained: true }),
      'Merged attachments do not match the production snapshot.');
    for (const [index, input] of sources.entries()) {
      const snapshot = snapshots[index];
      assert(same(snapshot.stamp, await snapshotStamp(input)) && snapshot.digest === await hashFile(input), 'A source snapshot changed during the merge.');
      assert(snapshot.attachments === await verifyAttachments(copies[index], snapshot.files, undefined, { includeRetained: true }), 'Source attachments changed during the merge.');
    }
    report.verification.attachments = { sources: snapshots.map(({ attachments }) => attachments), merged: count };
    if (output) {
      await mkdir(output, { mode: 0o700 });
      createdOutput = true;
      if (count) await rename(attachmentDirectory, fileStoragePath(join(output, publishedFile)));
      await rename(candidate, join(output, publishedFile));
      report.database = join(output, publishedFile);
    }
    return report;
  } catch (error) {
    if (createdOutput) await rm(output, { recursive: true, force: true });
    if (error.code === 'ERR_SQLITE_ERROR' && (error.errcode & 255) === 19) {
      throw new Error('An approved row conflicts with a production SQLite constraint. Nothing was published.');
    }
    throw error;
  } finally { await rm(directory, { recursive: true, force: true }); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.platform !== 'win32') process.umask(0o077);
  try {
    const { values } = parseArgs({ options: {
      baseline: { type: 'string' }, rehearsal: { type: 'string' }, production: { type: 'string' },
      'dry-run': { type: 'boolean' }, 'output-dir': { type: 'string' }, 'expect-plan': { type: 'string' },
    } });
    console.log(JSON.stringify(await mergeRehearsal({ ...values, dryRun: values['dry-run'], outputDir: values['output-dir'], expectedPlan: values['expect-plan'] }), null, 2));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
