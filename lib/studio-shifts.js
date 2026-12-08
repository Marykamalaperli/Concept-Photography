import { dayStart, studioDay, validDay, weekday } from './hr-policy.js';
import { notifyAdmins, recordBusinessAudit } from './studio-notices.js';

const minute = 60_000;
export const studioShiftTemplates = {
  A: { name: 'Shift A · Morning', start: 480, end: 1020, break: 60, net: 480, early: 5, late: 10 },
  B: { name: 'Shift B · Regular', start: 600, end: 1140, break: 60, net: 480, early: 5, late: 10 },
  C: { name: 'Shift C · Alternate', start: 600, end: 1110, break: 30, net: 480, early: 5, late: 10 },
};
export const outsideClockWindow = 'You are outside your assigned clock-in window. Please submit an attendance request for administrator approval.';

export function activeStudioShift(store, employee, date) {
  return store.get(`SELECT * FROM studio_shift_assignments WHERE employee_id=? AND effective_from<=?
    AND (effective_to IS NULL OR effective_to>=?) AND (weekdays & ?)<>0 ORDER BY priority DESC,effective_from DESC,id DESC LIMIT 1`,
  employee, date, date, 1 << weekday(date));
}

const hhmm = (value) => [Math.floor(value / 60), value % 60].map((part) => String(part).padStart(2, '0')).join(':');

export function settingsForShift(settings, shift) {
  return shift ? { ...settings, work_start: hhmm(shift.start_minute), work_end: hhmm(shift.end_minute),
    required_minutes: shift.net_minutes, personal_break_paid: 0, studioShift: shift } : settings;
}

export function clockPermitted(shift, now) {
  if (!shift) return true;
  const at = Math.floor((now - dayStart(studioDay(now))) / minute);
  return at >= shift.start_minute - shift.early_minutes && at <= shift.start_minute + shift.late_minutes;
}

export function createStudioShifts(db, { RequestError, idValue, text, optional, hr, hours }) {
  const admin = (actor) => {
    if (!actor.is_admin) throw new RequestError('Only administrators can assign shifts.', 403);
  };

  async function assign(body, actor, now, transaction) {
    admin(actor);
    const template = Object.hasOwn(studioShiftTemplates,body.template) ? studioShiftTemplates[body.template] : undefined;
    if (!template && body.template !== 'custom') throw new RequestError('Choose a shift template or a custom shift.');
    if (body.template === 'C' && body.confirmAlternate !== true) {
      throw new RequestError('Confirm 8 hours 30 minutes gross, a 30-minute break and 8 hours net for Shift C.');
    }
    const number = (name, from, to) => {
      const raw = template?.[name] ?? body[name];
      const value = raw === '' || raw === undefined ? NaN : Number(raw);
      if (!Number.isInteger(value) || value < from || value > to) throw new RequestError('Enter valid shift minutes for ' + name + '.');
      return value;
    };
    const start = number('start', 0, 1439);
    const end = number('end', 1, 1439);
    const breaks = number('break', 0, 1438);
    const net = number('net', 1, 1439);
    const early = number('early', 0, start);
    const late = number('late', 0, Math.max(0, end - start - 1));
    if (end - start - breaks !== net) throw new RequestError('The same-day shift duration minus the scheduled break must equal the net target.');
    const from = body.from;
    const to = body.to || null;
    const today = studioDay(now);
    if (!validDay(from) || from < today || to && (!validDay(to) || to < from)) {
      throw new RequestError('Choose an effective date today or later and a valid end date.');
    }
    const mask = Number(body.weekdays ?? 127);
    const priority = Number(body.priority || 0);
    if (!Number.isInteger(mask) || mask < 1 || mask > 127 || ![0, 1, 2].includes(priority) || priority > 0 && !to) {
      throw new RequestError('Choose weekdays and an end date for temporary or shoot-day overrides.');
    }
    const apply = async (store) => {
      const person = await store.get('SELECT id FROM employees WHERE id=? AND archived=0 AND deactivated=0', idValue(body.employeeId));
      if (!person) throw new RequestError('Choose an active employee.', 404);
      if (from === today && await store.get(`SELECT 1 FROM attendance WHERE employee_id=? AND clock_in>=?
        UNION ALL SELECT 1 FROM studio_clock_attempts WHERE employee_id=? AND work_date=?`, person.id, dayStart(today), person.id, today)) {
        throw new RequestError('Attendance has already been recorded for today. Choose a later effective date.', 409);
      }
      const name = template?.name ?? text(body.name, 'shift name', 100);
      const row = await store.get(`INSERT INTO studio_shift_assignments(employee_id,effective_from,effective_to,weekdays,priority,name,start_minute,end_minute,
        break_minutes,gross_minutes,net_minutes,early_minutes,late_minutes,changed_by,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
      person.id, from, to, mask, priority, name, start, end, breaks, end - start, net, early, late, actor.id, now);
      await recordBusinessAudit(store, actor.id, 'shift assignment', row.id, 'assigned', now, { after: row });
      return row;
    };
    return transaction ? apply(transaction) : db.transaction(apply);
  }

  async function recordAttempt(store, employee, shift, now) {
    const date = studioDay(now);
    return await store.get(`SELECT id FROM studio_clock_attempts WHERE employee_id=? AND attempted_at>=? AND work_date=? ORDER BY id DESC LIMIT 1`,
      employee, now - 60_000, date) ?? await store.get(`INSERT INTO studio_clock_attempts(employee_id,work_date,assignment_id,attempted_at)
        VALUES (?,?,?,?) RETURNING id`, employee, date, shift.id, now);
  }

  async function exception(body, actor, now) {
    return db.transaction(async (store) => {
      const attempt = await store.get('SELECT * FROM studio_clock_attempts WHERE employee_id=? AND id=?', actor.id, idValue(body.attemptId));
      if (!attempt) throw new RequestError('Clock-in attempt not found.', 404);
      const request = await hr.submit({ kind: 'time', from: attempt.work_date, clockIn: body.clockIn, clockOut: body.clockOut, reason: body.reason }, actor, now, store);
      await store.run('INSERT INTO studio_exception_links(request_id,attempt_id) VALUES (?,?)', request.id, attempt.id);
      await notifyAdmins(store, 'clock-exception:' + request.id, 'Attendance request pending', actor.name + ' · ' + attempt.work_date, now);
      return request;
    });
  }

  async function list(actor, now) {
    const today = studioDay(now);
    const own = await activeStudioShift(db, actor.id, today);
    const attempts = await db.all(`SELECT a.id,a.work_date,a.attempted_at,s.name AS shift_name,r.status,r.id AS request_id
      FROM studio_clock_attempts a JOIN studio_shift_assignments s ON s.id=a.assignment_id
      LEFT JOIN studio_exception_links l ON l.attempt_id=a.id LEFT JOIN hr_requests r ON r.id=l.request_id
      WHERE a.employee_id=? ORDER BY a.attempted_at DESC LIMIT 40`, actor.id);
    const summary = own ? await db.transaction((store) => hours.dayWithPolicy(store, actor.id, today, now)) : null;
    if (!actor.is_admin) return { own, attempts, summary };
    const employees = await db.all('SELECT id,name FROM employees WHERE archived=0 AND deactivated=0 ORDER BY name');
    const assignments = await db.all(`SELECT s.*,e.name AS employee_name FROM studio_shift_assignments s
      JOIN employees e ON e.id=s.employee_id ORDER BY s.effective_from DESC,s.id DESC LIMIT 300`);
    const pending = await db.all(`SELECT r.id,r.edit_revision,r.clock_in,r.clock_out,r.reason,r.day_from,a.id AS attempt_id,a.attempted_at,s.name AS shift_name,e.name AS employee_name
      FROM studio_exception_links l JOIN hr_requests r ON r.id=l.request_id JOIN studio_clock_attempts a ON a.id=l.attempt_id
      JOIN studio_shift_assignments s ON s.id=a.assignment_id JOIN employees e ON e.id=r.employee_id WHERE r.status='pending' ORDER BY r.requested_at`);
    const departures = await db.all(`SELECT d.*,a.clock_out,e.name AS employee_name FROM studio_departure_reviews d
      JOIN attendance a ON a.id=d.attendance_id JOIN employees e ON e.id=a.employee_id ORDER BY d.recorded_at DESC LIMIT 100`);
    return { own, attempts, summary, employees, assignments, pending, departures };
  }

  async function departure(store, latest, body, actor, now, automated = false) {
    if (!latest) return;
    const recordingTime = latest.clock_out ?? now;
    const day = studioDay(recordingTime);
    const summary = await hours.dayWithPolicy(store, actor.id, day, recordingTime);
    if (!summary?.studioShift || !summary.remaining || await store.get('SELECT 1 FROM studio_departure_reviews WHERE attendance_id=?', latest.id)) return;
    const remaining = Math.ceil(summary.remaining / minute);
    const reason = optional(body.departureReason, 'departure reason', 500) || (automated ? 'Automatic departure or location unavailable' :
      body.emergency === true ? 'Emergency departure' : null);
    if (!reason) throw new RequestError('Record a reason before ending this shift. ' + remaining + ' working minutes remain.', 409);
    await store.run(`INSERT INTO studio_departure_reviews(attendance_id,assignment_id,reason,shortfall_minutes,emergency,recorded_at)
      VALUES (?,?,?,?,?,?)`, latest.id, summary.studioShift.id, reason, remaining, Number(body.emergency === true), now);
    await notifyAdmins(store, 'departure:' + latest.id, 'Shift shortfall needs review', actor.name + ' · ' + remaining + ' min · ' + day, now);
  }
  return { assign, list, recordAttempt, exception, departure };
}
