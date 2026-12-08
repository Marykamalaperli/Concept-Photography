import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { dayLength, dayStart, studioDay, validDay, weekday } from '../../lib/hr-policy.js';
import { staffRoles } from '../../lib/staff-roles.js';
import { studioShiftTemplates } from '../../lib/studio-shifts.js';
import { outgoingCash } from '../../lib/studio-billing.js';

export const priorTransfer = 'workforce-rehearsal-2026-12-08';
export const priorAction = 'rehearsal business change imported';
export const requireThat = (condition, message) => { if (!condition) throw new Error(message); };
export const same = isDeepStrictEqual;
export const isHash = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
export const quote = (name) => '"' + name.replaceAll('"', '""') + '"';
export const pick = (row, fields) => Object.fromEntries(fields.map((key) => [key, row[key]]));
export const safeId = (id) => Number.isSafeInteger(id) && id > 0 && id <= 2147483647;

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, canonical(value[key])]));
  }
  return value;
}
export const planHash = (value) => createHash('sha256').update(JSON.stringify(canonical(value))).digest('hex');

const priorTypes = {
  client: ['clients', ['id'], 1, 0], expense: ['expenses', ['id'], 1, 0],
  task: ['tasks', ['id'], 1, 2], 'shoot crew': ['shoot_crew', ['employee_id','task_id'], 3, 0],
};
export function priorIdentity(db, schema, plan) {
  const rows = db.prepare(`SELECT subject,record_id,details,actor_id FROM ${schema}.business_audit WHERE action=? AND
    CASE WHEN json_valid(details) THEN json_extract(details,'$.transfer') END=?`).all(priorAction, priorTransfer);
  requireThat(rows.length === 8, 'Expected all eight original schema 30 import events in ' + schema + '.');
  const counts = Object.fromEntries(Object.keys(priorTypes).map((type) => [type, [0,0]]));
  const identities = new Set();
  for (const { subject, record_id, details, actor_id } of rows) {
    const event = JSON.parse(details);
    requireThat(actor_id === null && Object.hasOwn(priorTypes, subject) && event.plan === plan && ['insert','update'].includes(event.change),
      'An original schema 30 audit event does not match the approved plan in ' + schema + '.');
    const [table, keys] = priorTypes[subject];
    requireThat(event.key && same(Object.keys(event.key).sort(), keys) && Object.values(event.key).every(safeId) &&
      record_id === (event.key.id ?? event.key.task_id) && event.after && keys.every((key) => event.after[key] === event.key[key]) &&
      (event.change === 'insert' ? event.before === null : event.before && keys.every((key) => event.before[key] === event.key[key])) &&
      Array.isArray(event.fields), 'An original schema 30 audit event has an invalid business identity.');
    const values = keys.map((key) => event.key[key]);
    const identity = subject + ':' + values.join('/');
    requireThat(!identities.has(identity), 'Duplicate original schema 30 business identity.');
    identities.add(identity);
    requireThat(db.prepare(`SELECT 1 FROM ${schema}.${table} WHERE ${keys.map((key) => key + '=?').join(' AND ')}`).get(...values),
      'An originally imported business identity is missing in ' + schema + '.');
    counts[subject][Number(event.change === 'update')]++;
  }
  requireThat(Object.entries(counts).every(([subject, count]) => same(count, priorTypes[subject].slice(2))), 'Original schema 30 import counts differ.');
  return planHash(rows.map((row) => planHash([row.subject,row.record_id,JSON.parse(row.details)])).sort());
}

const companyScope = (company) => company === 'both' ? ['concept','rio'] : company ? [company] : [];
const grants = (db, scope, role) => db.prepare(`SELECT permission FROM ${scope}.role_permissions
  WHERE role=? ORDER BY permission`).all(role).map(({ permission }) => permission);
const staffIdentity = ['id','email','employee_code','is_admin'];

function verifyEmployee(db, id, { admin = false, active = false } = {}) {
  const people = ['baseline','saved','production'].map((scope) => db.prepare(`SELECT * FROM ${scope}.employees WHERE id=?`).get(id));
  const live = people[2];
  requireThat(live && people.every((person) => person && same(pick(person, staffIdentity), pick(live, staffIdentity))) &&
    (!admin || live.is_admin === 1) && (!(active || admin) || !live.archived && !live.deactivated),
  'A required employee or administrator identity changed or is unavailable.');
  return live;
}

export function reviewAccess(db, changes) {
  return changes.filter(({ table }) => table === 'employees').map(({ id, before, after }) => {
    const person = verifyEmployee(db, id);
    requireThat(!person.is_admin && !person.archived && staffRoles.includes(after.permission_role) &&
      [null,'concept','rio','both'].includes(after.company), 'Invalid employee company or role for employee ' + id + '.');
    const [previousGrants,nextGrants] = [before.permission_role,after.permission_role].map((role) => {
      const permissions = grants(db, 'production', role);
      requireThat(same(permissions, grants(db, 'baseline', role)) && same(permissions, grants(db, 'saved', role)),
        'A role permission definition changed between rehearsal and production.');
      return permissions;
    });
    return { employeeId:id, name:person.name, employeeCode:person.employee_code,
      before:{ company:before.company, role:before.permission_role, grants:previousGrants },
      after:{ company:after.company, role:after.permission_role, grants:nextGrants },
      grantsAdded:nextGrants.filter((grant) => !previousGrants.includes(grant)),
      grantsRemoved:previousGrants.filter((grant) => !nextGrants.includes(grant)),
      companyScopeAdded:companyScope(after.company).filter((scope) => !companyScope(before.company).includes(scope)),
    };
  });
}

const boundedText = (value, max) => value === null || typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= max;
export function verifyExpense(db, id, row, now) {
  requireThat([null,'concept','rio'].includes(row.company) && boundedText(row.method, 140) && boundedText(row.vendor, 140) &&
    Number.isSafeInteger(row.amount_paise) && row.amount_paise >= 0, 'Invalid company, payment details or amount for expense ' + id + '.');
  requireThat([row.voided_at,row.voided_by,row.void_reason].every((value) => value === null) ||
    Number.isSafeInteger(row.voided_at) && row.voided_at > 0 && row.voided_at <= now &&
    safeId(row.voided_by) && row.void_reason !== null && boundedText(row.void_reason, 500),
  'Incomplete or invalid reversal metadata for expense ' + id + '.');
  if (row.voided_by !== null) verifyEmployee(db, row.voided_by, { admin:true });
  const task = row.shoot_id === null ? null : db.prepare('SELECT company,category,project_id FROM production.tasks WHERE id=?').get(row.shoot_id);
  const project = row.project_id === null ? null : db.prepare('SELECT company FROM production.projects WHERE id=?').get(row.project_id);
  requireThat((row.shoot_id === null || task?.category === 'Photo shoot') && (row.project_id === null || project) &&
    (!task || !project || task.project_id === row.project_id) && (!task?.company || task.company === row.company) &&
    (!project?.company || project.company === row.company), 'Expense company conflicts with its production shoot or project.');
}

const timing = ['start_minute','end_minute','break_minutes','gross_minutes','net_minutes','early_minutes','late_minutes'];
const shiftPolicy = ['employee_id','effective_from','effective_to','weekdays','priority', ...timing];
const lastDay = '9999-12-31';
const applies = (shift, day) => shift.effective_from <= day && day <= (shift.effective_to ?? lastDay) && Boolean(shift.weekdays & 1 << weekday(day));
const precedence = (a,b) => b.priority - a.priority || b.effective_from.localeCompare(a.effective_from) || b.id - a.id;

function overlapBetween(a,b) {
  const from = [a.effective_from,b.effective_from].sort()[1];
  const to = [a.effective_to ?? lastDay,b.effective_to ?? lastDay].sort()[0];
  const weekdays = a.weekdays & b.weekdays;
  for (let n = 0; weekdays && n < 7 && dayStart(from) + n * dayLength <= dayStart(to); n++) {
    if (weekdays & 1 << ((weekday(from) + n) % 7)) return { from,to:to === lastDay ? null : to,weekdays };
  }
  return null;
}

function validateShift(shift, now) {
  const values = timing.map((key) => shift[key]);
  requireThat(safeId(shift.id) && safeId(shift.employee_id) && safeId(shift.changed_by) &&
    shift.name && boundedText(shift.name, 100) && Number.isSafeInteger(shift.created_at) && shift.created_at > 0 && shift.created_at <= now &&
    validDay(shift.effective_from) && shift.effective_from >= studioDay(shift.created_at) &&
    (shift.effective_to === null || validDay(shift.effective_to) && shift.effective_to >= shift.effective_from) &&
    Number.isInteger(shift.weekdays) && shift.weekdays >= 1 && shift.weekdays <= 127 &&
    [0,1,2].includes(shift.priority) && (shift.priority === 0 || shift.effective_to !== null) &&
    values.every((n) => Number.isInteger(n) && n >= 0 && n <= 1439) &&
    shift.gross_minutes === shift.end_minute - shift.start_minute && shift.net_minutes > 0 &&
    shift.net_minutes === shift.gross_minutes - shift.break_minutes &&
    shift.early_minutes <= shift.start_minute && shift.late_minutes < shift.gross_minutes, 'Invalid timing or date for shift ' + shift.id + '.');
  const match = Object.entries(studioShiftTemplates).find(([, policy]) => policy.name === shift.name);
  if (!match) return 'custom';
  const [label,{start,end,break:pause,net,early,late}] = match;
  requireThat(same(values,[start,end,pause,end-start,net,early,late]), 'Stored timing differs from the named policy for shift ' + shift.id + '.');
  return label;
}

function recordedDays(db, id, from, today, now) {
  const start = dayStart(from);
  const end = dayStart(today) + dayLength;
  const ranges = db.prepare(`SELECT clock_in AS start,COALESCE(clock_out,?) AS end FROM production.attendance
    WHERE employee_id=? AND clock_in<? AND COALESCE(clock_out,?)>=?
    UNION ALL SELECT start_at,COALESCE(end_at,?) FROM production.work_periods
    WHERE employee_id=? AND start_at<? AND COALESCE(end_at,?)>=?`).all(now,id,end,now,start,now,id,end,now,start);
  const dates = new Set(db.prepare(`SELECT work_date AS day FROM production.studio_clock_attempts WHERE employee_id=? AND work_date BETWEEN ? AND ?
    UNION SELECT day_from FROM production.hr_requests WHERE employee_id=? AND day_from BETWEEN ? AND ? AND kind='time' AND status='approved'
    UNION SELECT work_day FROM production.shift_reviews WHERE employee_id=? AND work_day BETWEEN ? AND ?`).all(
    id,from,today,id,from,today,id,from,today).map(({day}) => day));
  for (const row of ranges) {
    for (let tick = dayStart(studioDay(Math.max(start, row.start))); tick <= Math.min(end-1,row.end); tick += dayLength) dates.add(studioDay(tick));
  }
  return dates;
}

export function reviewShifts(db, shifts, now) {
  const reviewed = shifts.map((shift) => {
    const template = validateShift(shift, now);
    const employee = verifyEmployee(db, shift.employee_id, {active:true});
    const admin = verifyEmployee(db, shift.changed_by, {admin:true});
    return { assignmentId:shift.id, employee:employee.name, administrator:admin.name, template,
      ...(template === 'C' && { shiftC:{ gross:shift.gross_minutes, break:shift.break_minutes, net:shift.net_minutes, separateConfirmationStored:false } }) };
  });
  const overlaps = [];
  let daysChecked = 0;
  for (const id of new Set(shifts.map(({ employee_id }) => employee_id))) {
    const added = shifts.filter((shift) => shift.employee_id === id);
    const existing = db.prepare('SELECT * FROM production.studio_shift_assignments WHERE employee_id=? ORDER BY id').all(id);
    const before = [...existing].sort(precedence);
    const after = [...existing,...added].sort(precedence);
    for (const shift of added) {
      for (const other of [...existing,...added.filter((entry) => entry.id < shift.id)]) {
        const overlap = overlapBetween(shift,other);
        if (!overlap) continue;
        requireThat(!same(pick(shift,shiftPolicy),pick(other,shiftPolicy)), 'Duplicate shift policy for assignment ' + shift.id + '.');
        overlaps.push({ imported:shift.id, other:other.id, preferred:[shift,other].sort(precedence)[0].id, ...overlap,
          importedPolicy:pick(shift,shiftPolicy), otherPolicy:pick(other,shiftPolicy) });
      }
    }
    const from = added.map(({ effective_from }) => effective_from).sort()[0];
    if (from > studioDay(now)) continue;
    for (const date of recordedDays(db,id,from,studioDay(now),now)) {
      daysChecked++;
      const old = before.find((shift) => applies(shift,date));
      const revised = after.find((shift) => applies(shift,date));
      requireThat(old === revised || old && revised && same(pick(old,timing),pick(revised,timing)),
        'An assignment would change recorded production attendance for employee ' + id + ' on ' + date + '.');
    }
  }
  return { reviewed, overlaps, daysChecked };
}

const metrics = ['received','spent','activeExpenses','activeExpensePaise','reversedExpenses','reversedExpensePaise'];
const groups = ['concept','rio','unclassified','consolidated','includingUnclassified'];
const emptyTotals = () => Object.fromEntries(groups.map((group) => [group,Object.fromEntries(metrics.map((name) => [name,0n]))]));
function addCash(totals, company, metric, amount) {
  const group = company ?? 'unclassified';
  totals[group][metric] += amount;
  totals.includingUnclassified[metric] += amount;
  if (company) totals.consolidated[metric] += amount;
}

function applyExpense(totals, row, sign) {
  if (row.voided_at === null) {
    addCash(totals,row.company,'spent',row.amount_paise * sign);
    addCash(totals,row.company,'activeExpensePaise',row.amount_paise * sign);
  } else addCash(totals,row.company,'reversedExpensePaise',row.amount_paise * sign);
  addCash(totals,row.company,row.voided_at === null ? 'activeExpenses' : 'reversedExpenses',sign);
}

export function financeTotals(db, scope) {
  const totals = emptyTotals();
  const entries = db.prepare(`SELECT t.company, 'legacy-payment' AS kind, p.amount_paise FROM ${scope}.payments p
    JOIN ${scope}.tasks t ON t.id=p.task_id WHERE p.voided_at IS NULL
    UNION ALL SELECT company,kind,amount_paise FROM ${scope}.studio_cash_entries WHERE voided_at IS NULL`);
  entries.setReadBigInts(true);
  for (const row of entries.iterate()) addCash(totals,row.company,outgoingCash.has(row.kind) ? 'spent' : 'received',row.amount_paise);
  const expenses = db.prepare(`SELECT company,amount_paise,voided_at FROM ${scope}.expenses`);
  expenses.setReadBigInts(true);
  for (const row of expenses.iterate()) applyExpense(totals,row,1n);
  return totals;
}

export function reconcileFinance(before, after, expenses) {
  const delta = emptyTotals();
  for (const expense of expenses) {
    applyExpense(delta,{...expense.before,amount_paise:BigInt(expense.amountPaise)},-1n);
    applyExpense(delta,{...expense.after,amount_paise:BigInt(expense.amountPaise)},1n);
  }
  for (const group of groups) {
    requireThat(metrics.every((metric) => after[group][metric] === before[group][metric] + delta[group][metric]),
      'Cash and expense reconciliation failed for ' + group + '.');
  }
  const serialize = (source) => Object.fromEntries(groups.map((group) => {
    const { received,spent } = source[group];
    return [group,Object.fromEntries(Object.entries({...source[group],cash:received-spent}).map(([key,value]) => [key,String(value)]))];
  }));
  return { before:serialize(before), after:serialize(after), delta:serialize(delta) };
}
