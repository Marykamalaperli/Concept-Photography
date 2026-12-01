import { settingsAt } from './business-settings.js';
import { dayLength, dayStart, studioDay, validDay, weekday } from './hr-policy.js';
import { notifyAdmins, recordBusinessAudit } from './studio-notices.js';

const noteKinds = ['observation', 'evaluation', 'feedback'];
const scheduled = (date, time) => Date.parse(date + 'T' + time + ':00+05:30');
const statusNames = { observation: 'Observation', evaluation: 'Performance review', feedback: 'Management feedback' };

export function weeklySummary(report, contribution, priorities) {
  const totals = {
    required: 0, actual: 0, overtime: 0, shortfall: 0, attendanceDays: 0, leave: 0, late: 0, early: 0,
    office: 0, shoot: 0, travel: 0, lunch: 0, personal: 0, away: 0, verificationUncertain: 0,
  };
  for (const day of report.days) {
    for (const field of ['required', 'actual', 'overtime', 'office', 'shoot', 'travel', 'lunch', 'personal', 'away', 'verificationUncertain']) {
      totals[field] += day[field];
    }
    totals.shortfall += day.remaining;
    totals.attendanceDays += Number(day.in != null || day.out != null);
    totals.leave += day.approvedLeave;
    if (!day.verificationUncertain && !day.approvedLeave) {
      totals.late += Number(day.late > 0);
      totals.early += Number(day.early > 0);
    }
  }
  const elapsed = new Map();
  for (const session of report.sessions) {
    const time = Math.min(session.end_at ?? report.now, report.end, report.now) - Math.max(session.start_at, report.start);
    elapsed.set(session.task_id, (elapsed.get(session.task_id) ?? 0) + Math.max(0, time));
  }
  const tasks = report.tasks.filter((task) => task.assigned || elapsed.has(task.id));
  const comparisons = tasks.filter((task) => task.category !== 'Photo shoot').map((task) => ({
    title: task.title,
    estimateMs: task.is_unscheduled ? null : task.estimate * 60_000,
    actualMs: elapsed.get(task.id) ?? 0,
    status: task.completed_at != null && task.completed_at < report.end && task.completed_at <= report.now ? 'Completed' :
      task.shoot_status === 'cancelled' ? 'Cancelled' : task.rescheduled ? 'Rescheduled' : 'Pending',
  }));
  const wasCompleted = (task) => task.completed_at >= report.start && task.completed_at < report.end && task.completed_at <= report.now;
  return {
    ...totals,
    days: report.days.map(({ date, required, actual, overtime }) => ({ date, required, actual, overtime })),
    completed: tasks.filter((task) => task.category !== 'Photo shoot' && wasCompleted(task)).length,
    pending: tasks.filter((task) => task.category !== 'Photo shoot' && task.assigned && task.shoot_status !== 'cancelled' &&
      (task.completed_at == null || task.completed_at > report.now)).length,
    rescheduled: tasks.filter((task) => task.assigned && task.rescheduled).length,
    shoots: report.performance.shoots,
    eligible: report.performance.eligible,
    eligibleCompleted: report.performance.completed,
    scheduleMs: report.performance.recorded,
    inScheduleMs: report.performance.within,
    revenuePaise: contribution.total,
    gpsInterruptions: report.gaps.length,
    corrections: report.corrections.map(({ day_from, clock_in, clock_out }) => ({ day_from, clock_in, clock_out })),
    remarks: report.remarks.filter((remark) => remark.scope === 'admin').map(({ work_day, remark }) => ({ work_day, remark })),
    comparisons,
    priorities,
  };
}

export function weeklyReportCsv(batch, rows) {
  const header = ['Employee','From','Through','Required minutes','Actual minutes','Overtime minutes','Shortfall minutes','Attendance days',
    'Approved leave days','Late arrivals','Early departures','Office minutes','Shoot minutes','Travel minutes','Lunch minutes',
    'Personal break minutes','Away minutes','Unverified minutes','Completed tasks','Pending tasks','Rescheduled tasks','Shoot participation',
    'Revenue allocated (INR)','GPS interruptions','Approved corrections','Eligible tasks','Eligible completed','Within schedule minutes','Evaluated minutes',
    'Task duration comparisons','Worksheet remarks','Upcoming priorities'];
  const minutes = (value) => (value / 60_000).toFixed(2);
  const lines = rows.map(({ name, summary: s }) => [
    name, batch.week_start, batch.week_end, ...[s.required,s.actual,s.overtime,s.shortfall].map(minutes),
    s.attendanceDays,s.leave,s.late,s.early,...[s.office,s.shoot,s.travel,s.lunch,s.personal,s.away,s.verificationUncertain].map(minutes),
    s.completed,s.pending,s.rescheduled,s.shoots,(s.revenuePaise / 100).toFixed(2),s.gpsInterruptions,s.corrections.length,
    s.eligible,s.eligibleCompleted,minutes(s.inScheduleMs),minutes(s.scheduleMs),
    s.comparisons.map((task) => task.title + ' (' + task.status + ', estimate ' + (task.estimateMs == null ? 'unknown' : minutes(task.estimateMs)) +
      ', recorded ' + minutes(task.actualMs) + ' min)').join(' | '),
    s.remarks.map((item) => item.work_day + ' ' + item.remark).join(' | '),
    s.priorities.map((item) => item.title).join(' | '),
  ]);
  const cell = (value) => {
    const data = String(value ?? '');
    return '"' + (typeof value === 'string' && /^[\s]*[=+@\-]/.test(data) ? "'" : '') + data.replaceAll('"', '""') + '"';
  };
  return '\uFEFF' + [header,...lines].map((line) => line.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function createEmployeeInsights(db, { hours, revenue, RequestError, idValue, text, optional }) {
  function authorized(actor) {
    if (!actor?.is_admin) throw new RequestError('Employee Insights is available to administrators only.', 403);
  }

  async function employee(store, input) {
    const person = await store.get('SELECT id, name, role, employment_start FROM employees WHERE id = ? AND archived = 0', idValue(input));
    if (!person) throw new RequestError('Employee not found.', 404);
    return person;
  }

  function workforce(store, through) {
    return store.all(`SELECT id, name, role, employment_start FROM employees
      WHERE is_admin = 0 AND archived = 0 AND deactivated = 0 AND (employment_start IS NULL OR employment_start <= ?)
      ORDER BY id`, through);
  }

  async function prepareMonthly(store, close) {
    const through = studioDay(close - 1);
    const start = dayStart(through.slice(0, 7) + '-01');
    for (const person of await workforce(store, through)) {
      const worksheet = await hours.worksheetWindow(person, start, close, close, store);
      const contribution = await revenue.reportInRange(person, start, close, store);
      const totals = worksheet.days.reduce((sum, item) => ({
        required: sum.required + item.required, actual: sum.actual + item.actual, overtime: sum.overtime + item.overtime,
      }), { required: 0, actual: 0, overtime: 0 });
      await store.run(`INSERT INTO monthly_employee_reports(month_end, employee_id, required_ms, recorded_ms, overtime_ms,
        eligible_tasks, eligible_completed, revenue_paise) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`,
      through, person.id, totals.required, totals.actual, totals.overtime, worksheet.performance.eligible,
      worksheet.performance.completed, contribution.total);
    }
  }

  async function prepareWeekly(now = Date.now()) {
    return db.transaction(async (store) => {
      const schedule = await store.get('SELECT local_time, next_day FROM insight_schedule WHERE id = 1');
      const today = studioDay(now);
      let day = schedule.next_day ?? studioDay(dayStart(today) - 7 * dayLength);
      let generated = null;
      for (let index = 0; index < 14 && day <= today; index++) {
        const policy = await settingsAt(store, day);
        const weekly = weekday(day) === policy.week_off;
        const monthly = day.endsWith('-01');
        if ((weekly || monthly) && scheduled(day, schedule.local_time) > now) break;
        const end = dayStart(day);
        if (monthly) await prepareMonthly(store, end);
        if (weekly) {
          const weekEnd = studioDay(end - 1);
          const previous = await store.get('SELECT week_end FROM weekly_report_batches WHERE week_end < ? ORDER BY week_end DESC LIMIT 1', weekEnd);
          const start = previous ? dayStart(previous.week_end) + dayLength : end - 7 * dayLength;
          const weekStart = studioDay(start);
          const staff = await workforce(store, weekEnd);
          const inserted = staff.length && (await store.run(
            'INSERT INTO weekly_report_batches(week_end, week_start, generated_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
            weekEnd, weekStart, now,
          )).changes;
          if (inserted) {
            for (const person of staff) {
              const worksheet = await hours.worksheetWindow(person, start, end, end, store);
              const contribution = await revenue.reportInRange(person, start, end, store);
              const priorities = await store.all(`SELECT t.title, t.start_at, t.is_unscheduled
                FROM tasks t JOIN task_assignments a ON a.task_id = t.id
                WHERE a.employee_id = ? AND t.shoot_status = 'booked' AND (t.completed_at IS NULL OR t.completed_at >= ?)
                  AND (t.is_unscheduled = 1 OR (t.start_at >= ? AND t.start_at < ?))
                ORDER BY t.emergency DESC, t.priority DESC, t.is_unscheduled, t.start_at LIMIT 5`,
              person.id, end, end, end + 7 * dayLength);
              await store.run('INSERT INTO weekly_employee_reports(week_end, employee_id, summary) VALUES (?, ?, ?)',
                weekEnd, person.id, JSON.stringify(weeklySummary(worksheet, contribution, priorities)));
            }
            if (staff.length) await notifyAdmins(store, 'weekly-report:' + weekEnd, 'Weekly employee reports ready',
              weekStart + ' to ' + weekEnd + ' · Open Employee Insights.', now);
            generated = { weekStart, weekEnd, employees: staff.length };
          }
        }
        day = studioDay(dayStart(day) + dayLength);
        // Bound each maintenance cycle to one workforce batch.
        if (generated || monthly) break;
      }
      if (day !== schedule.next_day) await store.run('UPDATE insight_schedule SET next_day = ? WHERE id = 1', day);
      return generated;
    });
  }

  async function archive(actor) {
    authorized(actor);
    const [schedule, batches] = await Promise.all([
      db.get('SELECT local_time FROM insight_schedule WHERE id = 1'),
      db.all(`SELECT b.week_end, b.week_start, b.generated_at, COUNT(r.employee_id) AS employee_count
        FROM weekly_report_batches b LEFT JOIN weekly_employee_reports r ON r.week_end = b.week_end
        GROUP BY b.week_end ORDER BY b.week_end DESC LIMIT 52`),
    ]);
    return { localTime: schedule.local_time, batches };
  }

  async function weekly(actor, body, now) {
    authorized(actor);
    if (!validDay(body.weekEnd)) throw new RequestError('Choose a valid week-ending date.');
    const employeeId = body.employeeId == null || body.employeeId === '' ? null : idValue(body.employeeId);
    if (employeeId === null && body.employeeId != null && body.employeeId !== '') throw new RequestError('Choose a valid employee.');
    return db.transaction(async (store) => {
      const batch = await store.get('SELECT * FROM weekly_report_batches WHERE week_end = ?', body.weekEnd);
      if (!batch) throw new RequestError('A weekly report is unavailable for this date.', 404);
      const rows = await store.all(`SELECT r.employee_id, e.name, e.role, r.summary FROM weekly_employee_reports r
        JOIN employees e ON e.id = r.employee_id WHERE r.week_end = ? ${employeeId === null ? '' : 'AND r.employee_id = ?'}
        ORDER BY e.name, r.employee_id`, body.weekEnd, ...(employeeId === null ? [] : [employeeId]));
      if (employeeId !== null && !rows.length) throw new RequestError('This employee has no report for that week.', 404);
      await recordBusinessAudit(store, actor.id, 'weekly employee reports', employeeId ?? Number(batch.week_end.replaceAll('-', '')), body.format === 'csv' ? 'exported' : 'viewed', now,
        { weekEnd: body.weekEnd });
      return { batch, rows: rows.map((item) => ({ ...item, summary: JSON.parse(item.summary) })) };
    });
  }

  async function trend(actor, input) {
    authorized(actor);
    const person = await employee(db, input);
    const [weekly, monthly] = await Promise.all([db.all(`SELECT week_end,
      json_extract(summary, '$.required') AS required, json_extract(summary, '$.actual') AS actual,
      json_extract(summary, '$.eligible') AS eligible, json_extract(summary, '$.eligibleCompleted') AS completed,
      json_extract(summary, '$.revenuePaise') AS revenue
      FROM weekly_employee_reports WHERE employee_id = ? ORDER BY week_end DESC LIMIT 12`, person.id),
      db.all(`SELECT month_end, required_ms AS required, recorded_ms AS actual, overtime_ms AS overtime,
        eligible_tasks AS eligible, eligible_completed AS completed, revenue_paise AS revenue
        FROM monthly_employee_reports WHERE employee_id = ? ORDER BY month_end DESC LIMIT 12`, person.id),
    ]);
    return { weekly: weekly.reverse(), monthly: monthly.reverse() };
  }

  async function settings(actor, body, now) {
    authorized(actor);
    if (typeof body.localTime !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(body.localTime)) {
      throw new RequestError('Enter a valid report generation time in IST.');
    }
    return db.transaction(async (store) => {
      const current = await store.get('SELECT local_time FROM insight_schedule WHERE id = 1');
      await store.run('UPDATE insight_schedule SET local_time = ? WHERE id = 1', body.localTime);
      await recordBusinessAudit(store, actor.id, 'employee insights settings', 1, 'weekly generation time changed', now,
        { before: current.local_time, after: body.localTime });
      return { localTime: body.localTime };
    });
  }

  async function notes(actor, body, now) {
    authorized(actor);
    return db.transaction(async (store) => {
      const person = await employee(store, body.employeeId);
      if (body.action === 'list') {
        const before = body.beforeId == null ? null : idValue(body.beforeId);
        if (before === null && body.beforeId != null) throw new RequestError('Choose a valid notes page.');
        const rows = await store.all(`SELECT n.*, created.name AS author, updated.name AS editor FROM management_notes n
          JOIN employees created ON created.id = n.created_by JOIN employees updated ON updated.id = n.updated_by
          WHERE n.employee_id = ? AND (? IS NULL OR n.id < ?) ORDER BY n.id DESC LIMIT 26`, person.id, before, before);
        await recordBusinessAudit(store, actor.id, 'confidential employee notes', person.id, 'viewed', now, { beforeId: before });
        return { employee: person, notes: rows.slice(0, 25), next: rows.length > 25 ? rows[24].id : null };
      }
      if (body.action !== 'save' || !noteKinds.includes(body.kind)) throw new RequestError('Choose a valid evaluation type.');
      const note = text(body.note, 'confidential note', 3000);
      const followUp = optional(body.followUp, 'follow-up', 800);
      const reviewOn = body.reviewOn || null;
      if (reviewOn !== null && !validDay(reviewOn)) throw new RequestError('Choose a valid review date.');
      let row;
      if (body.id != null && body.id !== '') {
        row = await store.get(`UPDATE management_notes SET kind = ?, note = ?, follow_up = ?, review_on = ?, updated_by = ?,
          updated_at = max(?, updated_at + 1) WHERE id = ? AND employee_id = ? AND updated_at = ? RETURNING id`,
        body.kind, note, followUp, reviewOn, actor.id, now, idValue(body.id), person.id, Number(body.version) || 0);
        if (!row) throw new RequestError('This note has changed. Reload the evaluation before editing.', 409);
      } else {
        row = await store.get(`INSERT INTO management_notes(employee_id, kind, note, follow_up, review_on, created_by, created_at, updated_by, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`, person.id, body.kind, note, followUp, reviewOn, actor.id, now, actor.id, now);
      }
      await recordBusinessAudit(store, actor.id, 'confidential employee notes', person.id, body.id ? 'updated' : 'created', now,
        { noteId: row.id, category: statusNames[body.kind] });
      return row;
    });
  }

  return { prepareWeekly, archive, weekly, trend, settings, notes };
}
