import { removeWorkspaceManagement } from '../scripts/migration/workspace-29-schema.js';
import { installInsightsSchema } from '../lib/insights-schema.js';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { hashPassword } from '../lib/accounts.js';
import { personalAttendance } from '../lib/employee-attendance.js';
import { createApi } from '../lib/workspace-api.js';
import { sqliteAdapter } from '../sqlite-adapter.js';
import { openStore } from '../store.js';

const at = (day, hour) => Date.parse(day + 'T' + hour + ':00+05:30');
const minute = 60_000;
const secret = 'Confidential synthetic evaluation — keep out of exports';
const recordingDay = '2026-11-23';

async function fixture(t, { disk = false } = {}) {
  const directory = disk ? await mkdtemp(join(tmpdir(), 'concept-insights-')) : null;
  const path = directory ? join(directory, 'workspace.sqlite') : ':memory:';
  let raw, db, api;
  function connect() {
    raw = openStore(new DatabaseSync(path));
    db = sqliteAdapter(raw);
    api = createApi(db);
  }
  connect();
  t.after(async () => {
    raw.close();
    if (directory) await rm(directory, { recursive: true, force: true });
  });
  const password = 'Synthetic insights passphrase';
  const hashed = await hashPassword(password);
  for (const [id, name, admin] of [[1,'Administrator',1],[2,'=Synthetic editor',0],[3,'Synthetic reviewer',0]]) {
    await db.run(`INSERT INTO employees(id,name,email,role,color,is_admin,password_hash,employment_start)
      VALUES (?,?,?,'Photographer','sage',?,?,?)`, id, name, 'user' + id + '@example.invalid', admin, hashed, recordingDay);
  }
  function client() {
    let cookie;
    return async (path, body) => {
      let csv;
      let headers;
      const req = {
        method: body === undefined ? 'GET' : 'POST',
        socket: { remoteAddress: '127.0.0.1' },
        headers: { cookie, 'content-type': 'application/json' },
        async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify(body)); },
      };
      const response = {
        setHeader(_key, value) { cookie = value.split(';')[0]; },
        writeHead(status, metadata) { assert.equal(status, 200); headers = metadata; },
        end(value) { csv = value; },
      };
      const result = await api(req, response, '/api/' + path);
      return csv === undefined ? result : { csv, headers };
    };
  }
  const admin = client(), staff = client(), reviewer = client();
  for (const [id, call] of [[1,admin],[2,staff],[3,reviewer]]) {
    await call('login', { email: 'user' + id + '@example.invalid', password });
  }
  return {
    get db() { return db; }, get raw() { return raw; },
    signInReviewer: () => reviewer('login', { email: 'user3@example.invalid', password }), get api() { return api; }, admin, staff, reviewer, anonymous: client(),
    restart() { if (!directory) throw new Error('Use a file-backed fixture.'); raw.close(); connect(); },
  };
}

test('insights, revenue, individual worksheets and CSV authorize administrators only, including for explicit employee IDs', async (t) => {
  const f = await fixture(t);
  await f.admin('roles/assign', { employeeId: 3, role: 'Photographer' });
  await f.admin('roles', { role: 'Photographer', permissions: ['review-attendance', 'review-tasks'] });
  assert.equal((await f.reviewer('session')).actor, null);
  await f.signInReviewer();
  await assert.rejects(f.anonymous('employee-insights'), { status: 401 });
  await assert.rejects(f.anonymous('employee-insights/weekly.csv', { weekEnd: '2026-11-28' }), { status: 401 });
  for (const employee of [f.staff, f.reviewer]) {
    for (const [route, payload] of [
      ['employee-insights'], ['employee-insights/trend', { employeeId: 2 }],
      ['employee-insights/weekly', { employeeId: 2, weekEnd: '2026-11-28' }],
      ['employee-insights/weekly.csv', { weekEnd: '2026-11-28' }],
      ['employee-insights/notes', { action: 'list', employeeId: 2 }],
      ['employee-insights/notes', { action: 'save', employeeId: 2, kind: 'evaluation', note: secret }],
      ['employee-insights/settings', { localTime: '02:00' }],
      ['worksheet', { date: recordingDay, period: 'day', employeeId: 2 }],
      ['worksheet/remark', { date: recordingDay, employeeId: 2, remark: secret }],
      ['revenue/report', { date: recordingDay, period: 'all', employeeId: 2 }],
      ['attendance/review-shift', { id: 1, status: 'accepted', note: secret }],
    ]) await assert.rejects(employee(route, payload), { status: 403 });
  }
  assert.deepEqual((await f.reviewer('reviews')).shifts, []);
  assert.equal((await f.admin('worksheet', { date: recordingDay, period: 'day', employeeId: 2 })).employee.id, 2);
  assert.equal((await f.admin('employee-insights')).localTime, '00:15');
});

test('private observations are auditable, versioned and kept apart from shared correction feedback and exports', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-11-28', '18:00') });
  const f = await fixture(t);
  const shift = await f.db.get(`INSERT INTO attendance(employee_id,clock_in,clock_out,in_location,last_verified_at)
    VALUES (2,?,?,'{}',?) RETURNING id`, at(recordingDay,'09:00'), at(recordingDay,'17:00'), at(recordingDay,'17:00'));
  const review = await f.db.get(`INSERT INTO shift_reviews(employee_id,attendance_id,work_day,ended_at,required_ms,recorded_ms,location_unverified)
    VALUES (2,?,?,?,28800000,28000000,1) RETURNING id`, shift.id, recordingDay, at(recordingDay,'17:00'));
  await f.admin('attendance/review-shift', { id: review.id, status: 'accepted', note: secret, feedback: 'Shared: check your correction.' });
  const payload = { action: 'save', employeeId: 2, kind: 'evaluation', note: secret, followUp: 'Discuss next week.', reviewOn: '2026-12-02' };
  const record = await f.admin('employee-insights/notes', payload);
  const listed = await f.admin('employee-insights/notes', { action: 'list', employeeId: 2 });
  assert.equal(listed.notes[0].note, secret);
  await f.admin('employee-insights/notes', { ...payload, id: record.id, version: listed.notes[0].updated_at, followUp: 'Follow-up arranged.' });
  await assert.rejects(f.admin('employee-insights/notes', { ...payload, id: record.id, version: listed.notes[0].updated_at }), { status: 409 });
  await assert.rejects(f.admin('employee-insights/notes', { ...payload, employeeId: 3, id: record.id, version: listed.notes[0].updated_at + 1 }), { status: 409 });

  const snapshot = await f.staff('state');
  assert.match(JSON.stringify(snapshot.operationNotices), /Shared: check your correction/);
  assert.doesNotMatch(JSON.stringify(snapshot), /Confidential synthetic evaluation|management_notes|shiftReviews|revenueSummary|attendanceGaps/);
  const audit = (await f.admin('operations/audit')).filter((row) => row.subject === 'confidential employee notes');
  assert.ok(audit.some((row) => row.action === 'viewed'));
  assert.ok(audit.some((row) => row.action === 'created'));
  assert.ok(audit.some((row) => row.action === 'updated'));
  assert.doesNotMatch(JSON.stringify(audit), /Confidential synthetic evaluation/);
  assert.doesNotMatch(JSON.stringify(await f.admin('worksheet', { date: recordingDay, period: 'day', employeeId: 2 })), /Follow-up arranged/);
  assert.equal((await f.staff('attendance/offline-key')).private_key, undefined);
});

test('weekly reports honor IST timing and historical policy and reconcile once across restart and monthly close', async (t) => {
  t.mock.timers.enable({ apis: ['Date'], now: at('2026-11-28', '18:00') });
  const f = await fixture(t, { disk: true });
  await f.admin('employee-insights/settings', { localTime: '01:00' });
  await assert.rejects(f.admin('employee-insights/settings', { localTime: '25:00' }), { status: 400 });
  await f.db.run("UPDATE insight_schedule SET next_day = '2026-11-29'");
  await f.db.run(`INSERT INTO attendance(employee_id,clock_in,clock_out,in_location,site,last_verified_at)
    VALUES(2,?,?,'{}','{"name":"Office"}',?)`, at(recordingDay,'09:00'), at(recordingDay,'17:00'), at(recordingDay,'17:00'));
  await f.db.run(`INSERT INTO work_periods(employee_id,kind,start_at,end_at) VALUES(2,'lunch',?,?)`,
    at(recordingDay,'12:30'), at(recordingDay,'13:00'));
  await f.db.run(`INSERT INTO hr_requests(employee_id,kind,day_from,day_to,leave_type,reason,requested_at,decided_at,status)
    VALUES (2,'leave','2026-11-24','2026-11-24','casual','Approved synthetic leave',?,?,'approved')`,
  at('2026-11-23','10:00'), at('2026-11-23','11:00'));
  const task = await f.db.get(`INSERT INTO tasks(title,employee_id,start_at,estimate,location,category,completed_at)
    VALUES ('Synthetic edit',2,?,60,'Office','Editing',?) RETURNING id`, at(recordingDay,'09:00'), at(recordingDay,'10:00'));
  await f.db.run('INSERT INTO task_sessions(task_id,employee_id,start_at,end_at) VALUES(?,2,?,?)',
    task.id, at(recordingDay,'09:00'), at(recordingDay,'09:45'));
  await f.admin('worksheet/remark', { date: recordingDay, employeeId: 2, remark: 'Worksheet planning note' });
  await f.admin('employee-insights/notes', { action: 'save', employeeId: 2, kind: 'evaluation', note: secret });

  assert.equal(await f.api.prepareWeekly(at('2026-11-29','00:59')), null);
  assert.deepEqual((await f.admin('employee-insights')).batches, []);
  const result = await f.api.prepareWeekly(at('2026-11-29','01:00'));
  assert.deepEqual(result, { weekStart: '2026-11-22', weekEnd: '2026-11-28', employees: 2 });
  const consolidated = await f.admin('employee-insights/weekly', { weekEnd: result.weekEnd });
  const row = consolidated.rows.find((item) => item.employee_id === 2);
  assert.equal(row.summary.required, 5 * 480 * minute);
  assert.equal(row.summary.actual, 450 * minute);
  assert.equal(row.summary.leave, 1);
  assert.equal(row.summary.lunch, 30 * minute);
  assert.equal(row.summary.attendanceDays, 1);
  assert.equal(row.summary.completed, 1);
  assert.equal(row.summary.comparisons[0].actualMs, 45 * minute);
  assert.equal(row.summary.comparisons[0].estimateMs, 60 * minute);
  assert.equal(row.summary.days.length, 7);
  assert.equal(row.summary.remarks[0].remark, 'Worksheet planning note');
  assert.doesNotMatch(JSON.stringify(consolidated), /Confidential synthetic evaluation/);
  const exportFile = await f.admin('employee-insights/weekly.csv', { weekEnd: result.weekEnd, employeeId: 2 });
  assert.equal(exportFile.headers['Cache-Control'], 'private, no-store');
  assert.match(exportFile.csv, /"'=Synthetic editor"/);
  assert.match(exportFile.csv, /Worksheet planning note/);
  assert.doesNotMatch(exportFile.csv, /Confidential synthetic evaluation/);
  f.restart();
  assert.equal(await f.api.prepareWeekly(at('2026-11-29','02:00')), null);
  assert.equal((await f.db.get('SELECT COUNT(*) AS count FROM weekly_report_batches')).count, 1);
  assert.equal((await f.db.get("SELECT COUNT(*) AS count FROM operation_notices WHERE event_key LIKE 'weekly-report:%'")).count, 1);
  assert.equal((await f.admin('state')).operationNotices.filter((item) => item.title === 'Weekly employee reports ready').length, 1);
  assert.equal((await f.staff('state')).operationNotices.filter((item) => item.title === 'Weekly employee reports ready').length, 0);
  await f.api.prepareWeekly(at('2026-12-01','01:00'));
  const trend = await f.admin('employee-insights/trend', { employeeId: 2 });
  assert.equal(trend.monthly[0].month_end, '2026-11-30');
  assert.equal(trend.monthly[0].actual, 450 * minute);
  assert.equal(trend.weekly[0].actual, 450 * minute);
});

test('employee attendance collapses boundary history into first and last daily times in IST', () => {
  const date = '2026-11-23';
  const next = '2026-11-24';
  const now = at(next,'09:00');
  const records = [
    { clock_in: at(date,'10:00'), clock_out: at(date,'12:00'), in_location: secret },
    { clock_in: at(date,'13:00'), clock_out: at(date,'15:00'), out_reason: 'geofence' },
    { clock_in: at(date,'23:00'), clock_out: null },
  ];
  assert.deepEqual(personalAttendance(records, now), [
    { date: next, in: at(next,'00:00'), out: null },
    { date, in: at(date,'10:00'), out: at(next,'00:00') },
  ]);
});

test('schema upgrade removes private text from previously generated shift-review notifications', async (t) => {
  const f = await fixture(t, { disk: true });
  await f.db.run(`INSERT INTO operation_notices(employee_id,event_key,title,message,created_at)
    VALUES(2,'shift-reviewed:1:1','Shift review updated',?,?)`, recordingDay + ' · ' + secret, Date.now());
  removeWorkspaceManagement(f.raw);
  for (const name of ['management_notes','monthly_employee_reports','weekly_employee_reports','weekly_report_batches','insight_schedule']) {
    await f.db.run('DROP TABLE ' + name);
  }
  installInsightsSchema(f.raw);
  await f.db.run('PRAGMA user_version = 29');
  f.restart();
  assert.doesNotMatch(JSON.stringify(await f.staff('state')), /Confidential synthetic evaluation/);
  assert.equal((await f.db.get('PRAGMA user_version')).user_version, 30);
});
