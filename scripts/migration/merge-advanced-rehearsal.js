import { lstat, mkdir, mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { advancedSchemaVersion } from '../../lib/advanced-studio-schema.js';
import { openWorkspaceDatabase } from '../../lib/workspace-database.js';
import { fileStoragePath } from '../../lib/local-files.js';
import { verifyAttachments, verifyDatabase } from '../database-backup.js';
import { financeTotals, isHash, pick, planHash, priorIdentity, quote, reconcileFinance,
  requireThat, reviewAccess, reviewShifts, safeId, same, verifyExpense } from './advanced-transfer-policy.js';

const version = advancedSchemaVersion;
const livePath = '/var/lib/concept-workspace/data/workforce.sqlite';
const outputName = 'workspace.sqlite';
const transfer = 'advanced-studio-rehearsal-v1';
const action = 'advanced rehearsal business change imported';
const employeeFields = ['company','permission_role'];
const expenseFields = ['company','method','vendor','voided_at','voided_by','void_reason'];
const changedTables = { employees:employeeFields, expenses:expenseFields, studio_shift_assignments:null };
const subjects = { employees:'employee account', expenses:'expense', studio_shift_assignments:'shift assignment' };
const authTables = ['auth_sessions','access_audit','business_audit'];
const pathKey = (path) => process.platform === 'win32' ? path.toLowerCase() : path;
const sourceIdentity = (info) => [info.dev,info.ino];

async function info(path) {
  try { return await lstat(path,{bigint:true}); } catch (error) { if (error.code !== 'ENOENT') throw error; }
}

async function canonical(path) {
  const absolute = resolve(path);
  try { return await realpath(absolute); } catch (error) {
    const parent = dirname(absolute);
    if (error.code !== 'ENOENT' || parent === absolute) throw error;
    return join(await canonical(parent),basename(absolute));
  }
}

export async function protectedPaths() {
  const paths = await Promise.all([livePath,process.env.DATABASE_PATH].filter(Boolean).map(canonical));
  const metadata = await Promise.all(paths.map(info));
  return { keys:new Set(paths.map(pathKey)), identities:metadata.filter(Boolean).map(sourceIdentity) };
}

async function sourcePath(input, protectedFiles) {
  requireThat(typeof input === 'string' && input, 'Supply an explicit snapshot path.');
  const original = await info(resolve(input));
  requireThat(original?.isFile() && !original.isSymbolicLink(), 'Use a regular snapshot file, with its real path.');
  const path = await realpath(resolve(input));
  const verified = await info(path);
  requireThat(verified?.isFile() && !protectedFiles.keys.has(pathKey(path)) &&
    !protectedFiles.identities.some((identity) => same(identity,sourceIdentity(verified))),
  'The live database is protected. Supply an independent snapshot.');
  return { path, identity:sourceIdentity(verified) };
}

async function destination(input, protectedFiles) {
  requireThat(typeof input === 'string' && input, 'Supply a new private output directory.');
  const absolute = resolve(input);
  const path = join(await realpath(dirname(absolute)),basename(absolute));
  requireThat(!protectedFiles.keys.has(pathKey(path)) && !protectedFiles.keys.has(pathKey(join(path,outputName))) &&
    !await info(path), 'Choose a new private directory. Production and existing paths are protected.');
  return path;
}

async function snapshot(source, file, expected, attachmentOverride) {
  const journal = await info(source.path + '-journal');
  const wal = await info(source.path + '-wal');
  const shm = await info(source.path + '-shm');
  // SQLite can create a missing shared-memory file even with a read-only connection.
  requireThat(!journal && (!wal || wal.isFile() && shm?.isFile()), 'Supply a clean SQLite backup or a valid WAL snapshot with its SHM file.');
  const reader = new DatabaseSync(source.path,{readOnly:true});
  try {
    const { user_version } = reader.prepare('PRAGMA user_version').get();
    requireThat(expected.includes(user_version), 'Unexpected snapshot schema ' + user_version + '. Expected ' + expected.join(' or ') + '.');
    await backup(reader,file);
  } finally { reader.close(); }
  requireThat(same(source.identity,sourceIdentity(await info(source.path))), 'A snapshot source was replaced during backup.');
  const copied = new DatabaseSync(file);
  try { copied.exec('PRAGMA journal_mode=DELETE'); } finally { copied.close(); }
  const { schema } = verifyDatabase(file);
  requireThat(expected.includes(schema), 'The copied snapshot has the wrong schema.');
  const files = fileStoragePath(source.path,attachmentOverride);
  const storage = await info(files);
  requireThat(!storage || storage.isDirectory() && !storage.isSymbolicLink(), 'Use an ordinary private attachment directory.');
  const count = await verifyAttachments(file,files,undefined,{includeRetained:true});
  return { schema, files, count };
}

function schemaObjects(db, schema) {
  return db.prepare(`SELECT type,name,tbl_name,sql FROM ${schema}.sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name`).all();
}
function tablesFor(db) {
  const objects = schemaObjects(db,'main');
  for (const schema of ['baseline','saved','production']) {
    requireThat(same(schemaObjects(db,schema),objects), 'The schema 31 table definitions do not match.');
  }
  return new Map(objects.filter(({type}) => type === 'table').map(({name}) => {
    const info = db.prepare('SELECT name,pk FROM pragma_table_info(?) ORDER BY cid').all(name);
    const keys = info.filter(({pk}) => pk).sort((a,b) => a.pk-b.pk).map((row) => row.name);
    requireThat(keys.length, 'Unexpected table without a primary key: ' + name);
    return [name,{ name, sql:quote(name), columns:info.map((row) => row.name), keys }];
  }));
}

function differences(db, table, first, second, { fields = table.columns, omit = [], limit = 1 } = {}) {
  const projection = fields.map((field) => quote(field) + ' COLLATE BINARY').join(', ');
  const excluded = omit.length ? ' WHERE ' + quote(table.keys[0]) + ' NOT IN (SELECT value FROM json_each(?))' : '';
  const select = (scope) => `SELECT ${projection} FROM ${scope}.${table.sql}${excluded}`;
  return db.prepare(`${select(first)} EXCEPT ${select(second)} LIMIT ?`).all(...(omit.length ? [JSON.stringify(omit),JSON.stringify(omit)] : []),limit);
}

function changedIds(db, table, from, to) {
  const columns = table.columns.map((name) => quote(name) + ' COLLATE BINARY AS ' + quote(name)).join(',');
  return db.prepare(`SELECT id FROM (SELECT ${columns} FROM ${from}.${table.sql}
    EXCEPT SELECT ${columns} FROM ${to}.${table.sql}) ORDER BY id`).all().map(({id}) => id);
}

function row(db, schema, {sql}, id) {
  return db.prepare(`SELECT * FROM ${schema}.${sql} WHERE id=?`).get(id);
}

function excludedCounts(db, table, fields) {
  const k = table.keys.map((key) => 's.' + quote(key) + '=b.' + quote(key)).join(' AND ');
  const query = (select, scope, other) => db.prepare(`SELECT ${select} FROM ${scope}.${table.sql} s
    WHERE NOT EXISTS(SELECT 1 FROM ${other}.${table.sql} b WHERE ${k})`).get().n;
  const updates = fields.map((name) => 's.' + quote(name) + ' IS NOT b.' + quote(name)).join(' OR ');
  return { inserted:query('COUNT(*) AS n','saved','baseline'), deleted:query('COUNT(*) AS n','baseline','saved'),
    updated:db.prepare(`SELECT COUNT(*) AS n FROM saved.${table.sql} s JOIN baseline.${table.sql} b ON ${k}
      WHERE ${updates}`).get().n };
}

function discover(db,tables,now) {
  const changes = [];
  const ignored = {};
  for (const table of tables.values()) {
    const {name,columns} = table;
    if (authTables.includes(name)) {
      ignored[name] = excludedCounts(db,table,columns.filter((key) => !table.keys.includes(key)));
      continue;
    }
    if (name === 'operation_notices') {
      const fields = columns.filter((key) => key !== 'read_at');
      requireThat(!differences(db,table,'baseline','saved',{fields}).length,'Unexpected change to existing rehearsal notification content.');
      ignored[name] = excludedCounts(db,table,['read_at']);
      continue;
    }
    if (!Object.hasOwn(changedTables,name)) {
      requireThat(!differences(db,table,'baseline','saved').length && !differences(db,table,'saved','baseline').length,
        'Unexpected rehearsal change in ' + name + '.');
      continue;
    }
    const inserts = name === 'studio_shift_assignments';
    const fields = changedTables[name];
    const metadata = name === 'employees' ? ['last_sign_in_at','edit_revision'] : ['edit_revision'];
    let metadataOnly = 0;
    let metadataWithBusiness = 0;
    requireThat(inserts ? !differences(db,table,'baseline','saved').length :
      !differences(db,table,'baseline','saved',{fields:['id']}).length && !differences(db,table,'saved','baseline',{fields:['id']}).length,
    'Unexpected deletion, insertion or shift edit in ' + name + '.');
    for (const id of changedIds(db,table,'saved','baseline')) {
      requireThat(safeId(id),'Invalid record identity in ' + name + '.');
      const saved = row(db,'saved',table,id);
      const production = row(db,'production',table,id);
      if (inserts) {
        requireThat(!production,'Production shift ID collision: ' + id + '.');
        changes.push({ table:name,id,before:null,after:{...saved},fields:columns });
        continue;
      }
      const baseline = row(db,'baseline',table,id);
      const changed = columns.filter((key) => !same(saved[key],baseline[key]));
      requireThat(changed.every((key) => fields.includes(key) || metadata.includes(key)),
        'Unexpected rehearsal fields in ' + name + ' ' + id + '.');
      const business = changed.filter((key) => fields.includes(key));
      if (!business.length) {
        metadataOnly++;
        continue;
      }
      if (changed.some((key) => metadata.includes(key))) metadataWithBusiness++;
      const relevant = columns.filter((key) => !metadata.includes(key));
      requireThat(production && same(pick(production,relevant),pick(baseline,relevant)),
        'Concurrent production edit or missing record in ' + name + ' ' + id + '.');
      requireThat(Number.isSafeInteger(saved.edit_revision) && saved.edit_revision > baseline.edit_revision &&
        Number.isSafeInteger(production.edit_revision) && Number.isSafeInteger(production.edit_revision+1),
      'Invalid business revision in ' + name + ' ' + id + '.');
      if (name === 'expenses') verifyExpense(db,id,saved,now);
      changes.push({ table:name,id,fields:business,before:pick(baseline,fields),after:pick(saved,fields),
        ...(name === 'expenses' && { amountPaise:saved.amount_paise }) });
    }
    if (!inserts) ignored[name] = { metadataOnly, metadataWithBusiness };
  }
  return {changes,ignored};
}

function apply(db,tables,changes,plan,previous,now) {
  const before = financeTotals(db,'production');
  const records = [];
  const audit = db.prepare(`INSERT INTO business_audit(actor_id,subject,record_id,action,occurred_at,details)
    VALUES (NULL,?,?,?,?,?) RETURNING id`);
  db.exec('BEGIN IMMEDIATE');
  try {
    for (const change of changes) {
      const { table:name,id,fields,after } = change;
      const table = tables.get(name);
      const prior = row(db,'production',table,id);
      let expected;
      if (prior) {
        const changed = pick(after,fields);
        const revision = prior.edit_revision + 1;
        db.prepare(`UPDATE ${table.sql} SET ${fields.map((column) => quote(column)+'=?').join(',')},edit_revision=? WHERE id=?`)
          .run(...Object.values(changed),revision,id);
        expected = {...prior,...changed,edit_revision:revision};
      } else {
        db.prepare(`INSERT INTO ${table.sql}(${fields.map(quote).join(',')}) VALUES (${fields.map(() => '?').join(',')})`)
          .run(...fields.map((key) => after[key]));
        expected = after;
      }
      requireThat(same({...row(db,'main',table,id)},expected),'An imported record differs from the approved change.');
      records.push(audit.get(subjects[name],id,action,now,JSON.stringify({ transfer,plan,previous,...change,
        editRevision:expected.edit_revision ?? null })).id);
    }
    for (const table of tables.values()) {
      const omit = table.name === 'business_audit' ? records : changes.filter(({table:name}) => name === table.name).map(({id}) => id);
      requireThat(!differences(db,table,'production','main',{omit}).length && !differences(db,table,'main','production',{omit}).length,
        'An unrelated production record changed in ' + table.name + '.');
    }
    requireThat(priorIdentity(db,'main',previous.plan) === previous.identity,'An original schema 30 import was altered.');
    requireThat(!db.prepare('PRAGMA main.foreign_key_check').get() &&
      db.prepare('PRAGMA main.integrity_check').get().integrity_check === 'ok','Candidate database failed verification.');
    const financial = reconcileFinance(before,financeTotals(db,'main'),changes.filter(({table}) => table === 'expenses'));
    db.exec('COMMIT');
    return { financial,auditRecords:records.length };
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

async function writeReport(path, result) {
  await writeFile(path,JSON.stringify(result,null,2)+'\n',{flag:'wx',mode:0o600});
}

async function publish(work, output, reportName, result, includeDatabase) {
  await mkdir(output,{mode:0o700});
  try {
    await writeReport(join(output,reportName),result);
    if (includeDatabase) {
      const file = join(work,outputName);
      if (await info(fileStoragePath(file))) await rename(fileStoragePath(file),fileStoragePath(join(output,outputName)));
      await rename(file,join(output,outputName));
    }
  } catch (error) {
    await rm(output,{recursive:true,force:true});
    throw error;
  }
}

async function copyProductionFiles(candidate, production, attached) {
  const count = await verifyAttachments(candidate,production.files,fileStoragePath(candidate),{includeRetained:true});
  requireThat(count === production.count && count === await verifyAttachments(candidate,fileStoragePath(candidate),undefined,{includeRetained:true}),
    'Candidate attachments do not match the production snapshot.');
  return {sources:attached.map((item) => item.count),merged:count};
}

// The pinned release creates schema 30. This step prepares a separate, verified schema 31 copy.
export async function stageAdvancedProduction({production,productionFiles,outputDir,previousPlan}) {
  requireThat(isHash(previousPlan),'Supply the original reviewed schema 30 plan hash.');
  const protectedFiles = await protectedPaths();
  const source = await sourcePath(production,protectedFiles);
  const output = await destination(outputDir,protectedFiles);
  const work = await mkdtemp(join(dirname(output),'advanced-stage-'));
  try {
    const candidate = join(work,outputName);
    const metadata = await snapshot(source,candidate,[30,version],productionFiles);
    const original = new DatabaseSync(candidate,{readOnly:true});
    let identity;
    try {
      requireThat(original.prepare('SELECT kind FROM installation WHERE id=1').get()?.kind === 'workspace','Production input must be a workspace snapshot.');
      identity = priorIdentity(original,'main',previousPlan);
    } finally { original.close(); }
    const staged = openWorkspaceDatabase(candidate,join(work,'internal-backups'));
    try {
      requireThat(priorIdentity(staged,'main',previousPlan) === identity,'Staging altered prior import events.');
      staged.exec('PRAGMA wal_checkpoint(TRUNCATE); PRAGMA journal_mode=DELETE');
    } finally { staged.close(); }
    requireThat(verifyDatabase(candidate).schema === version,'Production staging did not reach schema 31.');
    const attachments = await copyProductionFiles(candidate,metadata,[metadata]);
    const result = { inputSchema:metadata.schema,outputSchema:version,previous:{plan:previousPlan,identity,events:8},attachments,
      database:join(output,outputName) };
    await publish(work,output,'stage-verification.json',result,true);
    return result;
  } finally { await rm(work,{recursive:true,force:true}); }
}

export async function mergeAdvancedRehearsal({ baseline,rehearsal,production,baselineFiles,rehearsalFiles,productionFiles,previousPlan,
  dryRun = false,reportDir,outputDir,expectedPlan,approvedAccess,approvedOverlaps }) {
  requireThat(isHash(previousPlan),'Supply the original reviewed schema 30 plan hash.');
  requireThat(dryRun ? !outputDir && !expectedPlan && !approvedAccess && !approvedOverlaps : outputDir && !reportDir && isHash(expectedPlan),
    'Use dry run with a private report directory, or apply with a new output directory and the reviewed plan.');
  const protectedFiles = await protectedPaths();
  const sources = await Promise.all([baseline,rehearsal,production].map((file) => sourcePath(file,protectedFiles)));
  requireThat(new Set(sources.map(({path}) => pathKey(path))).size === 3 &&
    sources.every(({identity},index) => !sources.slice(0,index).some((source) => same(source.identity,identity))),
  'Use three distinct snapshot files.');
  const output = dryRun && !reportDir ? null : await destination(dryRun ? reportDir : outputDir,protectedFiles);
  const work = await mkdtemp(join(output ? dirname(output) : tmpdir(),'advanced-merge-'));
  try {
    const schemas = ['baseline','saved','production'];
    const copies = schemas.map((name) => join(work,name+'.sqlite'));
    const candidate = join(work,outputName);
    const attached = [];
    for (const [index,file] of [baselineFiles,rehearsalFiles,productionFiles].entries()) {
      attached.push(await snapshot(sources[index],copies[index],[version],file));
    }
    const base = new DatabaseSync(copies[2],{readOnly:true});
    try { await backup(base,candidate); } finally { base.close(); }
    const db = new DatabaseSync(candidate);
    let result;
    try {
      db.exec('PRAGMA foreign_keys=ON;');
      for (const [index,schema] of schemas.entries()) db.prepare(`ATTACH DATABASE ? AS ${schema}`).run(copies[index]);
      requireThat(db.prepare('SELECT kind FROM installation WHERE id=1').get()?.kind === 'workspace','Production input must be a workspace snapshot.');
      requireThat(!db.prepare(`SELECT 1 FROM business_audit WHERE action=? AND
        CASE WHEN json_valid(details) THEN json_extract(details,'$.transfer') END=?`).get(action,transfer),'This schema 31 transfer was already imported.');
      const identities = schemas.map((schema) => priorIdentity(db,schema,previousPlan));
      requireThat(identities.every((identity) => identity === identities[0]),'The original eight import identities differ between inputs.');
      const previous = { plan:previousPlan,identity:identities[0],events:8 };
      const tables = tablesFor(db);
      const now = Date.now();
      const {changes,ignored} = discover(db,tables,now);
      requireThat(changes.length,'The rehearsal contains no supported business changes.');
      const access = reviewAccess(db,changes);
      const shifts = reviewShifts(db,changes.filter(({table}) => table === 'studio_shift_assignments').map(({after}) => after),now);
      const plan = planHash({ transfer,previous,changes,access,shiftReviews:shifts.reviewed,overlaps:shifts.overlaps });
      const accessPlan = access.length ? planHash({plan,access}) : null;
      const overlapPlan = shifts.overlaps.length ? planHash({plan,overlaps:shifts.overlaps}) : null;
      if (!dryRun) {
        requireThat(plan === expectedPlan,'The snapshot differences do not match the reviewed schema 31 plan.');
        requireThat(accessPlan === (approvedAccess ?? null),'Explicit owner approval of the exact employee access review is required.');
        requireThat(overlapPlan === (approvedOverlaps ?? null),'Explicit owner approval of the exact shift overlaps is required.');
      }
      if (access.some(({before,after}) => before.role !== after.role)) {
        const roles = access.filter(({before,after}) => before.role !== after.role).map(({employeeId}) => employeeId);
        // Preserve production sessions and surface the effective access change in the private report.
        ignored.sessionsForRoleChangedEmployees = { preserved:true, employeeIds:roles };
      }
      const verification = apply(db,tables,changes,plan,previous,now);
      result = { mode:dryRun ? 'dry-run' : 'merged',transfer,plan,accessPlan,overlapPlan,previous,
        changes,access,shifts,ignored,financialPaise:verification.financial,importAuditEvents:verification.auditRecords,
        verification:{ preservedProductionRows:true,historicalAttendance:true,integrity:true,foreignKeys:true } };
    } finally { db.close(); }
    requireThat(verifyDatabase(candidate).schema === version,'Standalone merged database failed verification.');
    result.verification.attachments = await copyProductionFiles(candidate,attached[2],attached);
    if (output) {
      if (!dryRun) result.database = join(output,outputName);
      await publish(work,output,'advanced-transfer-review.json',result,!dryRun);
    }
    return result;
  } finally { await rm(work,{recursive:true,force:true}); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  if (process.platform !== 'win32') process.umask(0o077);
  try {
    const { values } = parseArgs({ options:{
      baseline:{type:'string'},rehearsal:{type:'string'},production:{type:'string'},'baseline-files':{type:'string'},
      'rehearsal-files':{type:'string'},'production-files':{type:'string'},'previous-plan':{type:'string'},
      'output-dir':{type:'string'},'report-dir':{type:'string'},'expect-plan':{type:'string'},'approve-access':{type:'string'},
      'approve-overlaps':{type:'string'},'dry-run':{type:'boolean'},'stage-production':{type:'boolean'},
    }});
    const input = { baseline:values.baseline,rehearsal:values.rehearsal,production:values.production,
      baselineFiles:values['baseline-files'],rehearsalFiles:values['rehearsal-files'],productionFiles:values['production-files'],
      previousPlan:values['previous-plan'],dryRun:values['dry-run'],reportDir:values['report-dir'],outputDir:values['output-dir'],
      expectedPlan:values['expect-plan'],approvedAccess:values['approve-access'],approvedOverlaps:values['approve-overlaps'] };
    if (values['stage-production']) {
      requireThat(!input.baseline && !input.rehearsal && !input.dryRun && !input.reportDir && !input.expectedPlan &&
        !input.approvedAccess && !input.approvedOverlaps && !input.baselineFiles && !input.rehearsalFiles,
      'Production staging accepts only a production snapshot, its attachments, the prior plan and a new output directory.');
      const result = await stageAdvancedProduction(input);
      console.log(JSON.stringify({database:result.database,schema:result.outputSchema,previousEvents:result.previous.events}));
    } else {
      requireThat(!input.dryRun || input.reportDir,'Save the dry run to a new private --report-dir.');
      const result = await mergeAdvancedRehearsal(input);
      console.log(JSON.stringify({ mode:result.mode,plan:result.plan,accessPlan:result.accessPlan,overlapPlan:result.overlapPlan,
        report:resolve(input.reportDir ?? input.outputDir,'advanced-transfer-review.json'),database:result.database }));
    }
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
