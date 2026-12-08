import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import test from 'node:test';
import { hashPassword } from '../lib/accounts.js';
import { dayLength, studioDay } from '../lib/hr-policy.js';
import { createApi } from '../lib/workspace-api.js';
import { financeReport } from '../public/finance-report.js';
import { sqliteAdapter } from '../sqlite-adapter.js';
import { openStore } from '../store.js';

const password = 'Synthetic workspace test passphrase';
const date = studioDay(Date.now());
const shootDay = studioDay(Date.now() + 3 * dayLength);
const iso = (clock) => `${shootDay}T${clock}:00+05:30`;
const permits = (status) => ({ status });

async function workspace(t) {
  const raw = openStore(new DatabaseSync(':memory:'));
  t.after(() => raw.close());
  const db = sqliteAdapter(raw);
  const hash = await hashPassword(password);
  for (const [id, name, company, role, admin] of [
    [1, 'owner', null, 'Administrator', 1], [2, 'concept', 'concept', 'General Employee', 0],
    [3, 'rio', 'rio', 'Digital Marketing Executive', 0], [4, 'manager', 'rio', 'Rio Ad Agency Manager', 0],
    [5, 'both', 'both', 'Social Media Management - Concept', 0], [6, 'legacy', null, 'General Employee', 0],
  ]) {
    await db.run(`INSERT INTO employees(id,name,role,email,color,is_admin,password_hash,company,permission_role)
      VALUES (?,?,?,?,'sage',?,?,?,?)`, id, name, role, `${name}@example.invalid`, admin, hash, company, role);
  }
  const api = createApi(db);
  let ip = 0;
  async function signIn(name) {
    let cookie;
    const address = `192.0.2.${++ip}`;
    const call = (path, body) => api({ method: body === undefined ? 'GET' : 'POST', socket: { remoteAddress: address },
      headers: { 'content-type': 'application/json', cookie },
      async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)); } },
    { setHeader(_name, token) { cookie = token.split(';')[0]; } }, `/api/${path}`);
    await call('login', { email: `${name}@example.invalid`, password });
    return call;
  }
  return { db, admin: await signIn('owner'), concept: await signIn('concept'), rio: await signIn('rio'),
    manager: await signIn('manager'), both: await signIn('both'), legacy: await signIn('legacy'), signIn };
}

function proposal(company, title, employeeId, from = '10:00', to = '12:00') {
  return { company, title, employeeId, startAt: iso(from), endAt: iso(to), location: 'Office courtyard', shootType: 'Product photography',
    clientName: title + ' client', clientPhone: company === 'rio' ? '9000000012' : '9000000013', latitude: 17.38, longitude: 78.48,
    requestKey: randomUUID(), priority: 'high', description: 'Catalog photos', requirements: 'Daylight', deliverables: '24 stills' };
}

test('employee company assignment and the marketing role stay independent of administrative privileges', async (t) => {
  const { admin, rio, legacy, db } = await workspace(t);
  const roles = await admin('roles');
  assert.ok(!roles.some((entry) => entry.role === 'Digital Marketing Executive'));
  const added = await admin('employees', { name: 'Marketing lead', email: 'new@example.invalid', password,
    role: 'Marketing and outreach', department: 'Media', accessRole: 'Digital Marketing Executive', company: 'both' });
  assert.equal(added.is_admin, 0);
  assert.equal(added.role, 'Marketing and outreach');
  assert.equal(added.company, 'both');
  const updated = await admin('employees', { name: added.name, email: added.email, id: added.id,
    editRevision: added.edit_revision, company: 'concept' });
  assert.equal(updated.permission_role, 'Digital Marketing Executive');
  assert.equal(updated.company, 'concept');
  await assert.rejects(admin('employees', { ...added, editRevision: added.edit_revision, company: 'rio' }), permits(409));
  await assert.rejects(rio('employees', { ...updated, company: 'rio' }), permits(403));
  assert.equal((await legacy('session')).actor.company, null);
  assert.equal((await rio('session')).actor.permission_role, 'Digital Marketing Executive');
  assert.deepEqual((await rio('session')).actor.permissions, []);
  await assert.rejects(rio('employee-insights'), permits(403));
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM employees WHERE id = ?', added.id)).n, 1);
  assert.match((await db.get("SELECT details FROM business_audit WHERE action = 'Company assignment updated'")).details, /"before":"both","after":"concept"/);
});

test('employees submit, edit and track company-scoped shoots through approval without inheriting ledger access', async (t) => {
  const { admin, rio, manager, concept, both, legacy, db } = await workspace(t);
  await admin('roles', { role: 'Rio Ad Agency Manager', permissions: ['review-shoots'] });
  const raw = proposal('rio', 'Rio production', 3);
  const pending = await rio('shoot-submissions', { ...raw, crew: [5], income: '999.00' });
  assert.equal(pending.status, 'pending');
  assert.equal(pending.created_by, 3);
  assert.ok(pending.created_at);
  assert.equal((await rio('shoot-submissions', { ...raw, crew: [5] })).id, pending.id);
  await assert.rejects(rio('shoot-submissions', { ...raw, crew: [5], requestKey: randomUUID() }), permits(409));
  await assert.rejects(rio('shoot-submissions', { ...raw, company: 'concept' }), permits(403));
  await assert.rejects(legacy('shoot-submissions', raw), permits(403));
  await assert.rejects(rio('tasks', { ...raw, category: 'Photo shoot' }), permits(403));
  await assert.rejects(rio('payments', {}), permits(403));
  await assert.rejects(concept('shoot-submissions', { ...raw, company: 'concept', id: pending.id, employeeId: 2 }), permits(404));
  assert.equal((await both('state')).shootSubmissions.length, 0);
  assert.equal((await manager('state')).shootSubmissions[0].id, pending.id);
  assert.equal((await rio('state')).tasks.length, 0);
  assert.deepEqual((await rio('shoot-submissions/crew')).map((person) => person.id).sort(), [3, 4, 5]);
  const edited = await rio('shoot-submissions', { ...raw, id: pending.id, editRevision: pending.edit_revision, location: 'Roof terrace', crew: [5] });
  await assert.rejects(manager('shoot-submissions/review', { id: pending.id, status: 'approved', editRevision: pending.edit_revision }), permits(409));
  await assert.rejects(rio('shoot-submissions/review', { id: edited.id, status: 'approved', editRevision: edited.edit_revision }), permits(403));
  await assert.rejects(concept('shoot-submissions/revise', { ...raw, id: edited.id }), permits(403));
  const revised = await manager('shoot-submissions/revise', { ...raw, id: edited.id, editRevision: edited.edit_revision,
    location: 'Roof terrace', crew: [5], deliverables: 'Revised review brief' });
  assert.equal(revised.created_by, 3);
  const approval = await manager('shoot-submissions/review', { id: revised.id, status: 'approved', editRevision: revised.edit_revision });
  assert.equal(approval.status, 'approved');
  await assert.rejects(manager('shoot-submissions/review', { id: edited.id, status: 'approved', editRevision: edited.edit_revision }), permits(409));
  const booked = (await admin('state')).tasks.find((entry) => entry.id === approval.task_id);
  assert.deepEqual([booked.company, booked.location, booked.created_by, booked.income_paise, booked.priority], ['rio', 'Roof terrace', 3, 0, 1]);
  assert.equal((await rio('state')).tasks.some((row) => Object.hasOwn(row, 'income_paise')), false);
  assert.equal((await both('state')).tasks[0].id, booked.id);
  const changed = await admin('tasks', { ...raw, id: booked.id, editRevision: booked.edit_revision, category: 'Photo shoot',
    company: 'rio', clientId: booked.client_id, crew: [5], deliverables: '32 stills', shootNotes: 'Revised delivery', income: '200' });
  assert.equal(changed.id, booked.id);
  assert.equal(changed.deliverables, '32 stills');
  assert.equal((await both('state')).tasks[0].deliverables, '32 stills');
  assert.equal((await db.get('SELECT COUNT(*) AS n FROM tasks')).n, 1);
  const conflicting = await rio('shoot-submissions', { ...raw, title: 'Overlapping request', requestKey: randomUUID() });
  assert.match(conflicting.warning, /unavailable/);
  await assert.rejects(manager('shoot-submissions/review', { id: conflicting.id, status: 'approved' }), permits(409));
  const conceptDraft = await concept('shoot-submissions', proposal('concept', 'Concept footage', 2));
  await assert.rejects(manager('shoot-submissions/review', { id: conceptDraft.id, status: 'approved' }), permits(404));
  await admin('shoot-submissions/review', { id: conceptDraft.id, status: 'declined', reason: 'Client rescheduled' });
  assert.equal((await concept('state')).shootSubmissions[0].status, 'declined');
  assert.ok((await rio('state')).operationNotices.some((entry) => entry.title === 'Shoot submission approved'));
});

test('ledger corrections recalculate balances and remain versioned, audited and company scoped', async (t) => {
  const { admin, concept, manager, db } = await workspace(t);
  await admin('roles', { role: 'Rio Ad Agency Manager', permissions: ['manage-finance'] });
  const client = await admin('clients', { name: 'Synthetic client', phone: '9000000007' });
  const project = await admin('projects', { clientId: client.id, name: 'Rio campaign', company: 'rio', category: 'Campaign' });
  const create = { ...proposal('rio', 'Ledger booking', 3), category: 'Photo shoot', projectId: project.id, clientId: client.id, income: '1000.00' };
  const shoot = await admin('tasks', create);
  const sibling = await admin('tasks', { ...proposal('concept', 'Concept booking', 2), category: 'Photo shoot', income: '500.00' });
  const dateFields = { taskId: shoot.id, amount: '450.25', date, category: 'Advance', method: 'UPI', transactionRef: 'SYNTH-REF-123' };
  const payment = await manager('payments', dateFields);
  await assert.rejects(manager('payments', { ...dateFields, transactionRef: 'synth-ref-123' }), permits(409));
  await assert.rejects(manager('payments', { ...dateFields, taskId: sibling.id, transactionRef: 'SYNTH-REF-124' }), permits(403));
  await assert.rejects(concept('ledger'), permits(403));
  const locked = await admin('ledger/reconcile', { kind: 'payment', id: payment.id, editRevision: payment.edit_revision });
  await assert.rejects(manager('payments', { ...dateFields, id: payment.id, editRevision: locked.edit_revision }), permits(403));
  await assert.rejects(admin('payments', { ...dateFields, id: payment.id, editRevision: locked.edit_revision }), permits(409));
  const revised = await admin('payments', { ...dateFields, id: payment.id, editRevision: locked.edit_revision, amount: '500.75', correctionReason: 'Bank statement rounding correction' });
  assert.equal(revised.amount_paise, 50075);
  await assert.rejects(admin('payments', { ...dateFields, id: payment.id, editRevision: locked.edit_revision, correctionReason: 'Stale correction' }), permits(409));
  const expenses = { name: 'Studio supplies', category: 'Materials', amount: '70.25', date, company: 'rio', shootId: shoot.id,
    vendor: 'Synthetic vendor', method: 'Bank transfer', description: 'Printing materials' };
  const expense = await manager('expenses', expenses);
  await assert.rejects(manager('expenses', { ...expenses, company: 'concept', id: expense.id, editRevision: expense.edit_revision }), permits(400));
  const corrected = await manager('expenses', { ...expenses, id: expense.id, editRevision: expense.edit_revision, amount: '80.25' });
  assert.equal(corrected.project_id, project.id);
  await assert.rejects(admin('ledger/shoot-value', { taskId: shoot.id, editRevision: shoot.edit_revision, amount: '500.00' }), permits(400));
  await admin('ledger/shoot-value', { taskId: shoot.id, editRevision: shoot.edit_revision, amount: '1200.00', correctionReason: 'Updated written quote' });
  const ledger = await manager('ledger');
  assert.deepEqual(ledger.tasks.map((item) => item.id), [shoot.id]);
  const report = financeReport(ledger, '', date, studioDay);
  assert.deepEqual([report.received, report.spent, report.net, report.outstanding], [50075, 8025, 42050, 69925]);
  const projectReport = await admin('projects/detail', { id: project.id });
  assert.equal(projectReport.spent, 8025);
  const audit = JSON.parse((await db.get("SELECT details FROM business_audit WHERE action = 'reconciled payment corrected'")).details);
  assert.deepEqual([audit.before.amount_paise, audit.after.amount_paise, audit.company], [45025, 50075, 'rio']);
});

test('pending HR requests, work logs, announcements and resource edits preserve record IDs and approval boundaries', async (t) => {
  const { admin, concept, rio } = await workspace(t);
  const item = await concept('hr/work-logs', { day: date, minutes: 30, note: 'Initial draft' });
  await assert.rejects(rio('hr/work-logs', { id: item.id, day: date, minutes: 45, note: 'Attempt' }), permits(404));
  const edited = await concept('hr/work-logs', { id: item.id, editRevision: item.edit_revision, day: date, minutes: 45, note: 'Correct minutes' });
  assert.equal(edited.id, item.id);
  const body = { kind: 'leave', from: '2027-01-11', to: '2027-01-11', leaveType: 'casual', reason: 'Personal day' };
  const leave = await concept('hr/requests', body);
  const updated = await concept('hr/requests', { ...body, id: leave.id, editRevision: leave.edit_revision, reason: 'Date confirmed' });
  await assert.rejects(admin('hr/review', { id: updated.id, status: 'approved', editRevision: leave.edit_revision }), permits(409));
  await admin('hr/review', { id: updated.id, status: 'approved', editRevision: updated.edit_revision });
  await assert.rejects(concept('hr/requests', { ...body, id: updated.id, editRevision: updated.edit_revision + 1 }), permits(409));
  const notice = await admin('hr/announcements', { title: 'Studio update', message: 'First edition' });
  const published = await admin('hr/announcements', { id: notice.id, editRevision: notice.edit_revision, title: notice.title, message: 'Revised edition' });
  assert.equal(published.id, notice.id);
  assert.equal((await rio('state')).announcements[0].message, 'Revised edition');
  const client = await admin('clients', { name: 'Resource customer', phone: '9000000090' });
  const project = await admin('projects', { clientId: client.id, name: 'Resource project', category: 'Campaign', company: 'concept' });
  const resource = await admin('projects/resource', { projectId: project.id, kind: 'reference', title: 'Guide', url: 'https://example.invalid/guide' });
  const replacement = await admin('projects/resource', { ...resource, projectId: project.id, editRevision: resource.edit_revision, url: 'https://example.invalid/revised' });
  assert.equal(replacement.id, resource.id);
  await assert.rejects(concept('projects/resource', { ...replacement, projectId: project.id }), permits(403));
});


test('editing handoffs retain a lead, share the assignment with the editing crew and reject crew reassignment during work', async (t) => {
  const { admin, concept, both } = await workspace(t);
  const shoot = await admin('tasks', { ...proposal('concept', 'Shoot handoff', 2), category:'Photo shoot', income:'200' });
  await admin('shoot-done', { taskId: shoot.id });
  const body = { title: 'Shared edit', category:'Editing', location:'Office', parentShootId:shoot.id, company:'concept', employeeId:2, crew:[5],
    startAt:iso('14:00'), endAt:iso('15:00'), deliveryDueAt:iso('17:00') };
  const editing = await admin('tasks', body);
  const team = (await both('state')).tasks.find((row) => row.id === editing.id);
  assert.deepEqual(team.crew.map((row) => row.employee_id).sort(), [2,5]);
  await both('task-action', { taskId: editing.id, action:'start' });
  await assert.rejects(both('task-action', { taskId: editing.id, action:'block', reason:'Attempt' }), permits(403));
  await assert.rejects(admin('tasks', { ...body, id:editing.id, editRevision:editing.edit_revision, crew:[] }), permits(409));
  await both('task-action', { taskId: editing.id, action:'pause' });
  await concept('task-action', { taskId: editing.id, action:'acknowledge' });
  await concept('task-action', { taskId: editing.id, action:'start' });
  await concept('task-action', { taskId: editing.id, action:'submit-completion', report:'All editing delivered.' });
  await admin('operations/completion', { taskId: editing.id, decision:'approve' });
  assert.ok((await both('state')).tasks.find((row) => row.id === editing.id).completed_at);
});
