import { belongsToCompany, companyLabel, companyNames } from './companies.js';
import { dailyHours } from './work-hours.js';
import { assignedTo } from './attendance-policy.js';
import { dayStart, dayLength, dateRange, weekday, isDayOff, leaveDays, leaveLedger, timeForDay } from './hr-policy.js';

const monthFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', month: 'long', year: 'numeric' });
const monthShort = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', month: 'short' });
const dailyFormat = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', weekday: 'short', day: 'numeric', month: 'short' });
const leaveLabels = { casual: 'Casual leave', half: 'Half-day leave', unpaid: 'Unpaid leave' };
const lanes = [['todo', 'To do'], ['progress', 'In progress'], ['blocked', 'Blocked'], ['done', 'Done']];
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const getMonth = (period, offset = 0) => {
  const [year, month] = period.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 7);
};
const monthTitle = (period) => monthFormat.format(dayStart(period + '-01'));
const monthEnd = (period, date) => date(dayStart(getMonth(period, 1) + '-01') - dayLength);
const dayLabel = (date) => dailyFormat.format(dayStart(date));
const elapsedClock = (ms) => {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60].map((value) => String(value).padStart(2, '0')).join(':');
};
const bookingState = (shoot) => shoot.completed_at ? 'done' : shoot.shoot_status || 'booked';
const bookingLabels = { pending: 'Pending approval', booked: 'Booked', postponed: 'Postponed', done: 'Done', cancelled: 'Cancelled' };
const bookingColors = { pending: 'sand', booked: 'lavender', postponed: 'sand', done: 'sage', cancelled: 'neutral' };

import { printReport } from './print-report.js';

export function createHrViews(ui) {
  const { actor, state, manager, e, icon, tag, heading, viewLink, empty, actionButton, time, timeInput, day, today,
    money, duration, employee, table, clockCard, attendanceTable, sessionsFor, activeSession, taskHasWork, entryForm, openDialog, applyAction, render,
    shootEndLabel } = ui;
  let attendanceMonth = '';
  let attendancePerson = '';
  let attendanceCompany = '';
  let payrollCompany = '';
  let shootMonth = '';
  let shootFilter = 'all';
  let shootView = 'calendar';
  let taskFilter = 'all';

  const panel = (title, body, actions = '', className = '') => `<section class="panel hr-panel ${className}">
    <header class="hr-panel-head"><h2>${title}</h2>${actions}</header><div class="hr-panel-body">${body}</div></section>`;
  const button = (label, action, symbol, id) => actionButton(label, action, symbol, 'secondary', id);
  const field = (label, content, full = false) => `<label${full ? ' class="full"' : ''}>${label}${content}</label>`;
  const options = (items, selected) => items.map(([key, label]) =>
    `<option value="${e(key)}" ${String(selected) === String(key) ? 'selected' : ''}>${e(label)}</option>`).join('');
  const companyOptions = (selected, all = false) => options([['', all ? 'All companies' : 'Company review needed'],
    ...Object.entries(companyNames), ...(all ? [['review', 'Company review needed']] : [])], selected);
  const membershipMatch = (row, filter) => !filter || (filter === 'review' ? !row.company : filter === 'both' ? row.company === 'both' : belongsToCompany(row.company, filter));
  const employees = (company) => state().employees.filter((person) => membershipMatch(person, company)).map((person) => [person.id, person.name]);
  const personal = (records, person = actor().id) => records.filter((record) => record.employee_id === person);
  const calendarTag = (shoot) => tag(bookingLabels[bookingState(shoot)], bookingColors[bookingState(shoot)]);
  const dateTile = (date) => `<span class="hr-date-tile"><strong>${Number(date.slice(8))}</strong><small>${monthShort.format(dayStart(date))}</small></span>`;
  const hrRequests = (kind, person = actor().id) => personal(state().hrRequests, person).filter((request) => request.kind === kind);
  const announcementRows = (items, edit = false) => items.length ? items.map((item) => `<article class="hr-entry">
    <div><h3>${e(item.title)}</h3><span class="hr-muted">${dayLabel(day(item.published_at))}</span><p class="hr-message">${e(item.message)}</p></div>
    ${edit ? button('Edit', 'announcement-edit', 'pencil', item.id) : ''}</article>`).join('') : empty('No announcements yet.');

  function monthPicker(period, action, latest = false) {
    return `<div class="hr-month"><button class="icon-button" type="button" data-action="${action}" data-value="-1" aria-label="Previous month">${icon('chevron-left')}</button>
      <strong>${monthTitle(period)}</strong>
      <button class="icon-button" type="button" data-action="${action}" data-value="1" aria-label="Next month" ${latest ? 'disabled' : ''}>${icon('chevron-right')}</button></div>`;
  }

  function dailyReport(person, dates, now) {
    const records = personal(state().attendance, person.id);
    const requests = hrRequests('time', person.id);
    const { days } = leaveLedger(state().hrRequests, person, state().hrSettings, state().holidays);
    const personalTimes = manager() ? null : new Map(state().personalAttendance.map((entry) => [entry.date, entry]));
    return dates.map((date) => {
      const correction = requests.find((request) => request.day_from === date && request.status === 'approved');
      const pending = requests.find((request) => request.day_from === date && request.status === 'pending');
      const basic = personalTimes?.get(date);
      const times = manager() ? timeForDay(records, date, now, correction) : {
        in: correction?.clock_in ?? basic?.in,
        out: correction?.clock_out ?? basic?.out,
      };
      const off = isDayOff(date, state().hrSettings, state().holidays);
      const leave = days.get(date);
      const employed = person.employment_start && date >= person.employment_start;
      const present = times.in != null || times.out != null;
      const missing = !present && !off && employed && date < day(now) ? 1 - (leave?.units ?? 0) : 0;
      const officeStart = state().hrSettings.work_start;
      const late = manager() && times.in != null && times.in > Date.parse(`${date}T${officeStart}:00+05:30`) &&
        !off && records.some((record) => day(record.clock_in) === date && record.site && !JSON.parse(record.site).taskId);
      const status = present ? late ? tag('Late', 'sand') : tag('Present', 'sage') :
        leave ? tag('On leave', leave.unpaid ? 'sand' : 'sage') :
          off ? tag(state().holidays.some((holiday) => holiday.day === date) ? 'Holiday' : 'Week off', 'neutral') :
            date === day(now) ? tag('Not in yet', 'neutral') : missing ? tag('Check-in missing', 'sand') : tag('No record', 'neutral');
      const work = new Set((manager() ? personal(state().sessions, person.id) : [])
        .filter((entry) => entry.start_at < dayStart(date) + dayLength && (entry.end_at ?? now) > dayStart(date))
        .map((entry) => entry.task_id));
      const logs = personal(state().workLogs, person.id).filter((entry) => entry.day === date).length;
      return { date, times, correction, pending, status, off, leave, present, missing, work: work.size + logs };
    });
  }

  const timeRequestButton = (date, label = 'Request change') =>
    `<button type="button" class="hr-text-button" data-action="time-request" data-value="${e(date)}">${label}</button>`;

  let attendancePrintScope;
  let calendarPrint;

  function attendance() {
    const now = Date.now();
    const candidates = state().employees.filter((record) => membershipMatch(record, attendanceCompany));
    const person = candidates.find((record) => record.id === Number(attendancePerson)) ?? (attendanceCompany ? candidates[0] : actor());
    if (!person) return `${heading('Attendance', 'Daily hours and time-change requests.')}<section class="panel hr-toolbar">
      ${field('Company', `<select id="hr-attendance-company">${companyOptions(attendanceCompany, true)}</select>`)}${empty('No employees match this company.')}</section>`;
    const end = attendanceMonth && attendanceMonth !== today().slice(0, 7) ? monthEnd(attendanceMonth, day) : today();
    const start = attendanceMonth ? attendanceMonth + '-01' : day(dayStart(end) - 13 * dayLength);
    const data = dailyReport(person, dateRange(start, end), now).reverse();
    attendancePrintScope = { period: start + ' to ' + end, subject: person.name };
    const rows = data.map(({ date, times, correction, pending, status, work, off, present }) => [
      `<strong>${dayLabel(date)}</strong>`, times.in == null ? '—' : time(times.in), times.out == null ? '—' : time(times.out),
      ...(manager() ? [times.total > 0 ? duration(times.total) : '—'] : []),
      `<div class="hr-inline">${status}${correction ? tag('Corrected', 'lavender') : ''}</div>`, ...(manager() ? [work] : []),
      pending ? tag('Change pending', 'sand') : person.id === actor().id && (!off || present) && (!person.employment_start || date >= person.employment_start)
        ? timeRequestButton(date) : '—',
    ]);
    const requests = hrRequests('time', person.id);
    const showRows = !manager() || !person.is_admin || requests.length || data.some((entry) => entry.present || entry.work > 0);
    const controls = `<div class="hr-toolbar">${monthPicker(attendanceMonth || today().slice(0, 7), 'attendance-month', !attendanceMonth || attendanceMonth === today().slice(0, 7))}
      ${attendanceMonth ? button('Last 14 days', 'attendance-recent', 'calendar-days') : ''}
      ${manager() ? field('Company', `<select id="hr-attendance-company">${companyOptions(attendanceCompany, true)}</select>`) +
        field('Employee', `<select id="hr-attendance-person">${options(employees(attendanceCompany), person.id)}</select>`) : ''}</div>`;
    return `${heading('Attendance', manager() ? 'Daily hours, time-change requests, and verified location records.' :
      'Review your check-in and check-out times and request a correction if needed.',
      manager() && showRows ? actionButton('Print or save PDF', 'print-attendance', 'printer', 'secondary') : '')}
      <div class="hr-attendance-layout">${person.id === actor().id ? clockCard() : ''}${panel(attendanceMonth ? monthTitle(attendanceMonth) : 'Last 14 days',
        controls + `<div id="attendance-print">${showRows ? table('Daily attendance', manager() ? ['Date', 'In', 'Out', 'Hours', 'Status', 'Tasks', 'Time change'] : ['Date', 'In', 'Out', 'Status', 'Time change'], rows) :
          empty('No attendance records available for the selected period.')}</div>`)}</div>
      ${panel(person.id === actor().id ? 'My time-change requests' : 'Time-change requests', requestRows(requests), '', 'hr-section')}
      ${manager() ? panel('Verified clock records', attendanceTable(personal(state().attendance, person.id), true), '', 'hr-section') : ''}`;
  }

  function requestRows(entries, review = false) {
    const settings = state().hrSettings;
    return entries.length ? entries.map((request) => {
      const isLeave = request.kind === 'leave';
      const person = employee(request.employee_id);
      const date = dayLabel(request.day_from) + (request.day_from === request.day_to ? '' : ' – ' + dayLabel(request.day_to));
      const count = leaveDays(request, settings, state().holidays).length;
      const detail = isLeave ? date : [
        request.clock_in != null ? 'In ' + time(request.clock_in) : '', request.clock_out != null ? 'Out ' + time(request.clock_out) : '',
      ].filter(Boolean).join(' · ');
      const title = isLeave ? `${leaveLabels[request.leave_type]} · ${request.leave_type === 'half' ? '½ day' : count + (count === 1 ? ' day' : ' days')}` : date;
      const colors = { pending: 'sand', approved: 'sage', declined: 'peach', cancelled: 'neutral' };
      const status = request.status[0].toUpperCase() + request.status.slice(1);
      return `<article class="hr-entry"><div><h3>${title}${review ? ` · ${e(person?.name)}` : ''}</h3><p class="hr-muted">${detail}</p><p class="hr-message">${e(request.reason)}</p></div>
        <div class="hr-inline">${tag(status, colors[request.status])}
          ${request.status === 'pending' ? review ? `${button('Approve', 'hr-approve', 'check', request.id)}${button('Decline', 'hr-decline', 'x', request.id)}` :
            request.employee_id === actor().id ? button('Edit request', 'hr-edit', 'pencil', request.id) + button('Cancel', 'hr-cancel', 'x', request.id) : '' : ''}
        </div></article>`;
    }).join('') : empty('No requests yet.');
  }

  function balance() {
    return leaveLedger(state().hrRequests, actor(), state().hrSettings, state().holidays).balance(today());
  }

  function leaveBalance() {
    const { available, used, earned } = balance();
    return `<div class="hr-balance"><span class="hr-large">${available}</span><strong>casual days left</strong>
      <p class="hr-muted">${used} used of ${earned} earned · +${state().hrSettings.monthly_leave} each month</p>
      <progress aria-label="Casual leave used" max="${earned || 1}" value="${used}"></progress></div>`;
  }

  function holidaysList(items, edit = false) {
    return items.length ? items.map((holiday) => `<article class="hr-entry hr-holiday">${dateTile(holiday.day)}
      <div><h3>${e(holiday.name)}</h3><p class="hr-muted">${dayLabel(holiday.day)} ${holiday.day.slice(0, 4)}</p></div>
      ${edit ? `<button type="button" class="hr-text-button" data-action="holiday-edit" data-value="${e(holiday.day)}">Edit</button>` : ''}</article>`).join('') : empty('No holidays on this list.');
  }

  function leave() {
    const year = today().slice(0, 4);
    return `${heading('Leave & holidays', 'See your allowance and submit requests for review.', actionButton('Apply for leave', 'leave-request', 'calendar-plus'))}
      <div class="hr-two">
        ${panel('Leave balance · ' + year, leaveBalance())}
        ${panel('Company holidays', holidaysList(state().holidays.filter((holiday) => manager() || holiday.day >= year + '-01-01')),
          manager() ? button('Add holiday', 'holiday-edit', 'plus') : '')}
      </div>
      ${panel('My leave requests', requestRows(hrRequests('leave')), '', 'hr-section')}`;
  }

  function shootRows(items) {
    return items.length ? items.map((shoot) => `<article class="hr-entry hr-shoot-row">
      ${bookingState(shoot) === 'postponed' ? `<span class="hr-date-tile">${icon('calendar-clock')}</span>` : dateTile(day(shoot.start_at))}
      <div><button type="button" class="hr-title-button" data-action="${shoot.proposal ? 'shoot-submission-view' : 'details'}" data-id="${shoot.id}">${e(shoot.title)}</button>
      <p class="hr-muted">${bookingState(shoot) === 'postponed' ? e(shoot.location) :
        `${time(shoot.start_at)} – ${shootEndLabel(shoot)} · ${e(shoot.location)}`}${shoot.crew?.length ? ' · ' + e(shoot.crew.map((member) => member.employee_id === actor().id ? 'You' : member.name).join(', ')) : ''}</p></div>
      ${calendarTag(shoot)}</article>`).join('') : empty('No shoots to show.');
  }

  function shootCalendar() {
    const currentDay = today();
    const currentPeriod = currentDay.slice(0, 7);
    const period = shootMonth || currentPeriod;
    const start = period + '-01';
    const dates = dateRange(start, monthEnd(period, day));
    const pending = state().shootSubmissions.filter((row) => row.status === 'pending' && row.created_by === actor().id)
      .map((row) => ({ ...row, proposal: true, shoot_status: 'pending', start_at: Date.parse(row.startAt), estimate:
        (Date.parse(row.endAt) - Date.parse(row.startAt)) / 60000, employee_id: actor().id, crew: [] }));
    const visible = [...state().tasks,...pending].filter((task) => task.category === 'Photo shoot' &&
      (shootFilter === 'all' || (shootFilter === 'mine' ? assignedTo(task, actor().id) : bookingState(task) === shootFilter)))
      .sort((a, b) => a.start_at - b.start_at);
    const agenda = visible.filter((shoot) => bookingState(shoot) !== 'postponed' && day(shoot.start_at).startsWith(period));
    const postponed = visible.filter((shoot) => bookingState(shoot) === 'postponed');
    const byDay = new Map();
    for (const shoot of agenda) {
      const date = day(shoot.start_at);
      if (!byDay.has(date)) byDay.set(date, []);
      byDay.get(date).push(shoot);
    }
    const holidays = new Map(state().holidays.map((item) => [item.day, item.name]));
    const trailing = (7 - (dates.length + weekday(start)) % 7) % 7;
    const days = dates.map((date) => {
      const holiday = holidays.get(date);
      const shoots = byDay.get(date) ?? [];
      return `<div class="hr-calendar-day ${date === currentDay ? 'today' : ''}">
        <span class="hr-calendar-number" aria-label="${dayLabel(date)}">${Number(date.slice(8))}</span>
        ${holiday ? `<span class="hr-calendar-holiday">${e(holiday)}</span>` : ''}
        ${shoots.slice(0, 2).map((shoot) => `<button type="button" class="hr-calendar-event ${bookingState(shoot)}" data-action="${shoot.proposal ? 'shoot-submission-view' : 'details'}" data-id="${shoot.id}" title="${e(shoot.title)}">
          <time>${time(shoot.start_at)}</time><span>${e(shoot.title)}</span><span class="sr-only">, ${bookingLabels[bookingState(shoot)]}</span></button>`).join('')}
        ${shoots.length > 2 ? `<button type="button" class="calendar-overflow" data-action="shoot-day" data-value="${date}"
          aria-label="Show all ${shoots.length} shoots on ${dayLabel(date)}">+${shoots.length - 2} more</button>` : ''}
      </div>`;
    });
    const agendaDates = dates.filter((date) => byDay.has(date) || holidays.has(date));
    const agendaDay = (date) =>
      `<section class="agenda-day" aria-labelledby="agenda-${date}">
        <h3 id="agenda-${date}" tabindex="-1"><time datetime="${date}">${dayLabel(date)}</time>
          ${date === currentDay ? '<span>Today</span>' : ''}</h3>
        ${holidays.has(date) ? `<p class="agenda-holiday">${icon('calendar-heart')}${e(holidays.get(date))}</p>` : ''}
        ${byDay.has(date) ? shootRows(byDay.get(date)) : ''}
      </section>`;
    const currentDates = agendaDates.filter((date) => period !== currentPeriod || date >= currentDay);
    const earlierDates = period === currentPeriod ? agendaDates.filter((date) => date < currentDay) : [];
    const agendaList = currentDates.map(agendaDay).join('') ||
      empty(earlierDates.length ? 'No upcoming shoots or holidays this month.' : 'No shoots or holidays in this month.');
    const controls = `<div class="hr-toolbar calendar-toolbar">${monthPicker(period, 'shoot-month')}
      <div class="hr-inline">${button('Today', 'shoot-today', 'calendar-days')}
      ${field('Show', `<select id="hr-shoot-filter">${options([['all', manager() ? 'All shoots' : 'My shoots'],
        ...(manager() ? [['mine', 'Assigned to me']] : []), ...Object.entries(bookingLabels)], shootFilter)}</select>`)}
      <div class="calendar-switch" role="group" aria-label="Calendar layout">
        ${['calendar', 'agenda'].map((mode) => `<button type="button" class="filter" data-action="shoot-view"
          data-value="${mode}" aria-pressed="${shootView === mode}">${mode === 'calendar' ? 'Month grid' : 'Agenda'}</button>`).join('')}
      </div></div></div>`;
    calendarPrint = () => {
      const columns = ['Date', 'Time (IST)', 'Shoot', 'Location', 'Crew', 'Status'];
      const entries = (shoots, undated) => shoots.map((shoot) => [
        undated ? '—' : day(shoot.start_at),
        undated ? '—' : time(shoot.start_at) + ' – ' + shootEndLabel(shoot),
        e(shoot.title), e(shoot.location), e((shoot.crew ?? []).map((member) => member.name).join(', ') || '—'),
        bookingLabels[bookingState(shoot)],
      ]);
      const companies = [...new Set([...agenda,...postponed].map((row) => row.company || 'concept'))];
      printReport({ title: 'Shoot schedule', period: monthTitle(period), company: companies.length === 1 ? companies[0] : companies.length ? null : 'concept',
        subject: shootFilter === 'all' ? (manager() ? 'All visible shoots' : 'My shoots') :
          shootFilter === 'mine' ? 'Assigned to me' : bookingLabels[shootFilter],
        content: `<h2>Scheduled shoots</h2>${agenda.length ? table('Scheduled shoots', columns, entries(agenda, false)) : empty('No shoots this month.')}
          ${postponed.length ? '<h2>Postponed shoots awaiting a date</h2>' + table('Postponed shoots', columns, entries(postponed, true)) : ''}`,
      });
    };
    return `${heading('Shoot calendar', 'Browse bookings and scheduled holidays in IST.',
      `<div class="card-actions">${manager() ? actionButton('Book shoot', 'new-shoot', 'plus') : actionButton('Schedule Shoot', 'shoot-submission-add', 'plus')}
        ${actionButton('Print or save PDF', 'print-calendar', 'printer', 'secondary')}</div>`)}
      ${controls}${shootView === 'calendar' ? `<section class="hr-calendar" aria-label="Shoot calendar for ${monthTitle(period)}">
        ${weekdays.map((name) => `<strong class="hr-calendar-weekday">${name.slice(0, 3)}</strong>`).join('')}
        ${'<div class="hr-calendar-blank" aria-hidden="true"></div>'.repeat(weekday(start))}
        ${days.join('')}${'<div class="hr-calendar-blank" aria-hidden="true"></div>'.repeat(trailing)}
      </section>
      <div class="hr-calendar-legend">${Object.keys(bookingLabels).map((key) => tag(bookingLabels[key], bookingColors[key])).join('')}</div>` : ''}
      <div class="hr-two hr-agenda">
        ${panel(`${monthTitle(period)} · ${agenda.length} ${agenda.length === 1 ? 'shoot' : 'shoots'}`,
          agendaList + (earlierDates.length ? `<details class="agenda-archive"><summary>Earlier this month · ${earlierDates.length}
            ${earlierDates.length === 1 ? 'day' : 'days'}</summary>${earlierDates.map(agendaDay).join('')}</details>` : ''))}
        ${panel('Postponed shoots', postponed.length ? shootRows(postponed) : empty('No shoots are waiting for a new date.'))}
      </div>`;
  }

  function taskStage(task) {
    if (task.completed_at) return 'done';
    if (task.blocked_reason || task.work_state === 'reschedule') return 'blocked';
    if (task.work_state === 'review' || taskHasWork(task)) return 'progress';
    return 'todo';
  }

  function boardTasks() {
    return state().tasks.filter((task) => task.category !== 'Photo shoot' && !task.is_open &&
      (taskFilter === 'all' || assignedTo(task, Number(taskFilter))));
  }

  function taskBoard() {
    const now = Date.now();
    const tasks = boardTasks().filter((task) => !task.completed_at || now - task.completed_at < 14 * dayLength);
    const open = tasks.filter((task) => !task.completed_at);
    const overdue = open.filter((task) => !task.is_unscheduled && task.work_state === 'ready' && task.start_at + task.estimate * 60_000 < now).length;
    const next = !manager() && open.filter((task) => task.work_state === 'ready' && !task.blocked_reason && !activeSession(task))
      .sort((a, b) => (b.priority - a.priority) || (a.is_unscheduled - b.is_unscheduled) || (a.start_at - b.start_at))[0];
    const actions = actionButton(manager() ? 'Assign task' : 'Add task', 'new-board-task', 'plus');
    return `${heading('Tasks', 'Manage your work from assignment to completion.', actions)}
      <div class="hr-toolbar">${manager() ? field('Show', `<select id="hr-task-filter">${options([['all', 'All employees'], ...employees()], taskFilter)}</select>`)
        : '<span>Assigned to me</span>'}<span class="hr-muted">${open.length} open · ${overdue} overdue</span></div>
      ${next ? `<section class="panel next-work"><div><h2>Next available task</h2>
        <p>${e(next.title)} · ${next.is_unscheduled ? 'Unscheduled' : dayLabel(day(next.start_at))}</p></div>
        ${actionButton('Open task', 'details', 'arrow-right', 'secondary', next.id)}</section>` : ''}
      <div class="hr-board">${lanes.map(([key, title]) => {
        const items = tasks.filter((task) => taskStage(task) === key);
        return `<section class="hr-lane ${key}"><header><h2>${title}</h2><span>${items.length}</span></header>
          ${items.length ? items.map((task) => `<article class="hr-task">
            <button type="button" class="hr-title-button" data-action="details" data-id="${task.id}">${e(task.title)}</button>
            <p>${e(task.category)} · ${task.is_unscheduled ? 'Unscheduled' : dayLabel(day(task.start_at))}</p>${manager() ? `<p>${e(employee(task.employee_id)?.name)}</p>` : ''}
            ${task.priority ? tag('Priority', 'peach') : ''}${task.blocked_reason ? `<p class="hr-message">${e(task.blocked_reason)}</p>` : ''}
            ${task.work_state === 'reschedule' ? tag('Needs rescheduling', 'sand') : ''}${task.work_state === 'review' ? tag('In review', 'lavender') : ''}
            ${activeSession(task) ? tag('Timer running', 'sage') : ''}
          </article>`).join('') : empty(key === 'done' ? 'Tasks finished in the past two weeks appear here.' : 'Nothing here yet.')}</section>`;
      }).join('')}</div>`;
  }

  function trackedWork(person, date, now) {
    return state().tasks.filter((task) => assignedTo(task, person)).flatMap((task) => {
      const start = dayStart(date);
      const end = start + dayLength;
      const entries = sessionsFor(task).filter((entry) => entry.employee_id === person && entry.start_at < end && (entry.end_at ?? now) >= start);
      if (!entries.length) return [];
      const total = entries.reduce((sum, entry) => sum + Math.max(0, Math.min(entry.end_at ?? now, end) - Math.max(start, entry.start_at)), 0);
      return [{ task, total }];
    });
  }

  function workRows(person, date, limit = Infinity) {
    const notes = personal(state().workLogs, person).filter((entry) => entry.day === date);
    const tracked = trackedWork(person, date, Date.now());
    const entries = [
      ...tracked.map(({ task, total }) => `<article class="hr-entry"><div>
        <button type="button" class="hr-title-button" data-action="details" data-id="${task.id}">${e(task.title)}</button><p class="hr-muted">${manager() ? 'Timer' : 'Current task'}</p>
        </div>${manager() ? '<strong>' + duration(total) + '</strong>' : ''}</article>`),
      ...notes.map((entry) => `<article class="hr-entry"><div><h3 class="hr-message">${e(entry.note)}</h3><p class="hr-muted">Work log</p></div>
        <div class="hr-inline">${entry.minutes ? `<strong>${duration(entry.minutes * 60_000)}</strong>` : ''}
          ${person === actor().id || manager() ? button('Edit work log', 'work-log-edit', 'pencil', entry.id) : ''}</div></article>`),
    ];
    return entries.slice(0, limit).join('') || empty('No work logged.');
  }

  function workLog() {
    const now = Date.now();
    const dates = new Set([today(), ...state().workLogs.map((entry) => entry.day)]);
    for (const entry of state().sessions) {
      for (const date of dateRange(day(entry.start_at), day(entry.end_at ?? now))) dates.add(date);
    }
    const employeeIds = manager() ? state().employees.map(({ id }) => id) : [actor().id];
    return `${heading('Work log', manager() ? 'Review the team’s tracked tasks and manual work entries.' : 'Review tracked tasks and add notes for other work.',
      actionButton('Log work', 'work-log', 'plus'))}
      <div class="stack">${[...dates].sort().reverse().flatMap((date) => employeeIds.filter((id) => (id === actor().id && date === today()) ||
        personal(state().workLogs, id).some((entry) => entry.day === date) || trackedWork(id, date, Date.now()).length).map((id) =>
        panel(`${date === today() ? 'Today' : dayLabel(date)}${manager() ? ' · ' + e(employee(id)?.name) : ''}`, workRows(id, date)))).join('')}</div>`;
  }

  function payslipRows(items, admin = false) {
    return items.length ? table('Payslips', [...(admin ? ['Employee', 'Company'] : []), 'Pay period', 'Gross pay', 'Deductions', 'Net pay', 'Notes', 'Actions'],
      items.map((item) => [...(admin ? [e(employee(item.employee_id)?.name), e(companyLabel(item.company))] : []), monthTitle(item.period),
        money(item.gross_paise), money(item.deductions_paise), `<strong>${money(item.gross_paise - item.deductions_paise)}</strong>`, e(item.note || '—'),
        `<div class="card-actions">${actionButton('Print payslip', 'print-payslip', 'printer', 'secondary', item.id)}
          ${admin ? button('Edit', 'payslip-edit', 'pencil', item.id) : ''}</div>`])) : empty('No payslips have been published.');
  }

  function payroll() {
    return `${heading('Payslips', manager() ? 'Publish monthly payslips and review payroll records.' : 'View your published monthly payslips.',
      manager() ? actionButton('Publish payslip', 'payslip-edit', 'plus') : '')}${panel(manager() ? 'Published payslips' : 'My payslips', (manager() ? `<div class="hr-toolbar">${field('Company', `<select id="hr-payroll-company">${companyOptions(payrollCompany, true)}</select>`)}</div>` : '') +
        payslipRows(state().payslips.filter((item) => !payrollCompany || (item.company || 'review') === payrollCompany), manager()))}`;
  }

  function announcements() {
    return `${heading('Announcements', 'Updates from Concept Photography.',
      manager() ? actionButton('Post announcement', 'announcement-edit', 'plus') : '')}
      ${panel('Company announcements', announcementRows(state().announcements, manager()))}`;
  }

  function approvals() {
    const entries = [...state().hrRequests].sort((first, second) =>
      Number(second.status === 'pending') - Number(first.status === 'pending') || second.requested_at - first.requested_at);
    return `<div class="hr-two hr-section">${panel('Leave requests', requestRows(entries.filter((request) => request.kind === 'leave'), true))}
      ${panel('Time-change requests', requestRows(entries.filter((request) => request.kind === 'time'), true))}</div>`;
  }

  function todayActions(tasks, now) {
    const data = state();
    const date = today();
    const active = data.sessions.find((session) => session.end_at === null);
    const activeWork = active && data.tasks.find((task) => task.id === active.task_id);
    const ready = tasks.filter((task) => task.id !== activeWork?.id && task.work_state === 'ready' && !task.blocked_reason);
    const next = ready.find((task) => !task.is_unscheduled && task.start_at + task.estimate * 60_000 > now) ??
      ready.find((task) => task.is_unscheduled);
    const approved = data.plans.find((plan) => plan.work_day === date && plan.status === 'approved');
    const planned = approved ? data.tasks.filter((task) => task.daily_plan_id === approved.id).length : 0;
    const unscheduled = tasks.filter((task) => task.is_unscheduled).length;
    const requests = data.hrRequests.filter((entry) => entry.status === 'pending').length +
      data.taskChanges.filter((entry) => entry.status === 'pending').length +
      data.requests.filter((entry) => entry.status === 'pending').length +
      data.plans.filter((entry) => entry.status === 'submitted').length +
      data.tasks.filter((task) => task.work_state === 'review').length;
    const nextPlan = data.plans.filter((plan) => plan.work_day > date && !['superseded', 'rejected'].includes(plan.status))
      .sort((first, second) => first.work_day.localeCompare(second.work_day) || second.revision - first.revision)[0];
    const describe = (task, fallback) => task ?
      `<button class="hr-title-button" type="button" data-action="details" data-id="${task.id}">${e(task.title)}</button>` : fallback;
    return `<dl class="balance-list dashboard-queues">
      <div><dt>Active task</dt><dd>${describe(activeWork, 'No timer running')}</dd></div>
      <div><dt>Next available task</dt><dd>${describe(next, 'No upcoming work')}${next?.is_unscheduled ? '<small>Flexible timing</small>' : ''}</dd></div>
      <div><dt>Approved plan today</dt><dd>${approved ? planned + (planned === 1 ? ' task' : ' tasks') : 'No approved plan'}</dd></div>
      <div><dt>Unscheduled assignments</dt><dd>${unscheduled}</dd></div>
      <div><dt>Items awaiting approval</dt><dd>${requests}</dd></div>
      <div><dt>Next-day plan</dt><dd>${nextPlan ? dayLabel(nextPlan.work_day) + ' · ' + e(nextPlan.status) :
        'Submit by ' + e(data.hrSettings.plan_deadline ?? '17:30') + ' IST'}</dd></div>
    </dl>`;
  }

  function dashboard(guideIntro = '') {
    const now = Date.now();
    const date = today();
    const open = boardTasks().filter((task) => !task.completed_at);
    const todays = open.filter((task) => !task.is_unscheduled && day(task.start_at) === date);
    const upcoming = open.filter((task) => task.is_unscheduled || day(task.start_at) > date);
    const shoots = state().tasks.filter((task) => task.category === 'Photo shoot' && bookingState(task) === 'booked' &&
      task.start_at + task.estimate * 60_000 > now).sort((a, b) => a.start_at - b.start_at);
    const footage = state().footageChecks.filter((item) => ['assigned', 'returned', 'incident'].includes(item.status));
    const taskRows = (items, message) => items.length ? items.slice(0, 4).map((task) => `<article class="hr-entry">
      <div><button type="button" class="hr-title-button" data-action="details" data-id="${task.id}">${e(task.title)}</button>
        <p class="hr-muted">${task.is_unscheduled ? 'Flexible timing' : dayLabel(day(task.start_at)) + ' · ' + time(task.start_at) + ' IST'}</p>
        ${task.delivery_due_at ? `<p class="hr-muted">Delivery ${dayLabel(day(task.delivery_due_at))} · ${time(task.delivery_due_at)} IST</p>` : ''}
      </div>${task.priority ? tag('Priority', 'peach') : ''}</article>`).join('') : empty(message);
    const work = workRows(actor().id, date, 3);
    return `${heading('My Dashboard', e(actor().name) + ' · ' + e(actor().role), '', dayLabel(date) + ' · IST')}
      ${guideIntro}
      <div class="hr-dashboard employee-dashboard employee-daily-desk">
        ${clockCard()}
        ${panel('Work priorities', todayActions(open, now), viewLink('daily-plans', 'Open daily plans'), 'employee-priorities')}
        ${panel('Today’s tasks', taskRows(todays, 'No tasks scheduled for today.'), viewLink('task-board', 'All tasks'), 'hr-span')}
        ${panel('Upcoming shoots', shootRows(shoots.slice(0, 4)), viewLink('shoot-calendar', 'Calendar'), 'hr-span')}
        ${upcoming.length ? panel('Upcoming tasks', taskRows(upcoming, ''), viewLink('schedule', 'My schedule'), 'hr-span') : ''}
        ${footage.length ? panel('Footage to verify', footage.slice(0, 4).map((item) => `<article class="hr-entry">
          <div><strong>${e(item.shoot_title)}</strong><p class="hr-muted">${e(item.shoot_location)}</p></div>
          ${item.status === 'returned' ? tag('Returned', 'sand') : item.status === 'incident' ? tag('Issue reported', 'peach') : tag('Assigned', 'sage')}</article>`
        ).join(''), viewLink('footage', 'Submit footage verification'), 'hr-span') : ''}
        ${panel('Requests and records', `<ul class="employee-shortcuts">
          <li>${viewLink('attendance', 'Attendance and time corrections')}</li>
          <li>${viewLink('leave', 'Leave requests and holidays')}</li>
          <li>${viewLink('payroll', 'My payslips')}</li>
          <li>${viewLink('notifications', 'Notifications')}</li>
        </ul>`, button('My profile', 'profile', 'user-round'), 'hr-span')}
        ${panel('Today’s work log', work, viewLink('work-log', 'Log work'), 'hr-span')}
        ${state().announcements.length ? panel('Announcements', announcementRows(state().announcements.slice(0, 2)),
          viewLink('announcements', 'All updates'), 'hr-full') : ''}
      </div>`;
  }

  function requestForm(kind, date, item) {
    const isLeave = kind === 'leave';
    const times = !isLeave && (item ? { in: item.clock_in, out: item.clock_out } : dailyReport(actor(), [date], Date.now())[0].times);
    openDialog(item ? isLeave ? 'Edit leave request' : 'Edit time-change request' : isLeave ? 'Apply for leave' : 'Request a time change',
      isLeave ? 'Half-day leave uses half a casual day. Leave beyond your earned balance is counted as unpaid.' :
        'Approved changes appear in your daily attendance report.', entryForm('hr/requests', `
        <input type="hidden" name="kind" value="${kind}">
        ${item ? `<input type="hidden" name="id" value="${item.id}"><input type="hidden" name="editRevision" value="${item.edit_revision}">` : ''}
        ${field(isLeave ? 'From' : 'Date', `<input type="date" name="from" value="${date}" required ${isLeave ? '' : `max="${today()}"`}>`, !isLeave)}
        ${isLeave ? field('To', `<input type="date" name="to" value="${item?.day_to ?? date}" required>`) +
          field('Leave type', `<select name="leaveType">${options(Object.entries(leaveLabels), item?.leave_type ?? 'casual')}</select>`, true) :
          field('Check-in time (IST)', `<input type="time" name="clockIn" value="${times.in == null ? '' : timeInput.format(times.in)}">`) +
          field('Check-out time (IST)', `<input type="time" name="clockOut" value="${times.out == null ? '' : timeInput.format(times.out)}">`)}
        ${field('Reason', `<textarea name="reason" rows="3" required maxlength="800">${e(item?.reason)}</textarea>`, true)}`, item ? 'Save changes' : 'Send request'));
  }

  function settingsForm() {
    const values = state().hrSettings;
    const number = (label, name, value, min, max) => field(label,
      `<input name="${name}" type="number" min="${min}" max="${max}" required value="${value}">`);
    const optionalDays = (label, name, value, min, placeholder) => field(label,
      `<input name="${name}" type="number" min="${min}" max="3650" value="${e(value)}" placeholder="${placeholder}">`);
    const clock = (label, name, value, required = false) => field(label,
      `<input name="${name}" type="time" ${required ? 'required' : ''} value="${e(value)}">`);
    const switchField = (label, name, value) => field(label, `<select name="${name}">
      <option value="true"${value ? ' selected' : ''}>Enabled</option>
      <option value="false"${!value ? ' selected' : ''}>Disabled</option></select>`);
    const group = (title, fields) => `<fieldset class="full form-grid settings-fields"><legend>${title}</legend>${fields}</fieldset>`;
    const tomorrow = day(dayStart(today()) + dayLength);
    openDialog('Business policy', 'Work rules apply from the selected date. GPS, new-task evidence, and retention settings apply when saved.',
      entryForm('hr/settings', `
        ${field('Work policy effective from (IST)', `<input name="effectiveFrom" type="date" value="${tomorrow}" min="${today()}" required>`, true)}
        ${group('Working hours and leave',
          clock('Office opens (IST)', 'workStart', values.work_start) + clock('Office closes (IST)', 'workEnd', values.work_end) +
          field('Weekly day off', `<select name="weekOff">${options(weekdays.map((label, index) => [index, label]), values.week_off)}</select>`) +
          number('Casual leave days per month', 'monthlyLeave', values.monthly_leave, 0, 31) +
          number('Required minutes per day', 'requiredMinutes', values.required_minutes, 0, 1440) +
          number('Minutes before overtime counts', 'overtimeGrace', values.overtime_grace_minutes, 0, 120))}
        ${group('Breaks and travel',
          clock('Lunch starts (IST)', 'lunchStart', values.lunch_start) +
          number('Lunch target, minutes', 'lunchMinutes', values.lunch_minutes, 5, 180) +
          number('Personal break warning, minutes', 'personalBreakMinutes', values.personal_break_minutes, 5, 180) +
          switchField('Count personal breaks during a shift', 'personalBreakPaid', values.personal_break_paid) +
          switchField('Count official travel outside shifts', 'travelPaid', values.travel_paid))}
        ${group('GPS verification',
          number('Office radius, metres', 'officeRadius', values.office_radius_m, 50, 100) +
          number('Shoot radius, metres', 'shootRadius', values.shoot_radius_m, 50, 100) +
          number('Maximum GPS accuracy, metres', 'maxAccuracy', values.max_accuracy_m, 5, 100) +
          number('Interruption grace, minutes', 'verificationGraceMinutes', values.verification_grace_minutes, 2, 60) +
          number('Boundary confirmations', 'boundarySamples', values.boundary_samples, 2, 4) +
          number('Between confirmations, milliseconds', 'boundaryDelay', values.boundary_delay_ms, 1000, 5000))}
        ${group('Scheduling and review',
          clock('Daily plan deadline (IST)', 'planDeadline', values.plan_deadline, true) +
          number('Task reminder before finish, minutes', 'reminderMinutes', values.task_reminder_minutes, 0, 120) +
          switchField('Require attachments for new tasks', 'attachmentRequired', values.attachment_required))}
        ${group('Data retention in days',
          optionalDays('Removed attachments', 'removedFileDays', values.removed_file_days, 7, 'Server default') +
          optionalDays('Local backups', 'backupDays', values.backup_days, 1, 'Server default') +
          optionalDays('Precise GPS fixes from closed shifts', 'attendanceFixDays', values.attendance_fix_days, 30, 'Keep indefinitely') +
          optionalDays('Detailed business audit metadata', 'auditDetailDays', values.audit_detail_days, 30, 'Keep indefinitely') +
          '<p class="full hr-muted">Shift totals, verified sites and audit event summaries are retained. Older backups follow their own cleanup schedule.</p>')}
        ${field('Reason for change', '<input name="reason" maxlength="350">', true)}`, 'Save policy'));
  }

  function holidayForm(date) {
    const existing = state().holidays.find((holiday) => holiday.day === date);
    openDialog(existing ? 'Edit holiday' : 'Add holiday', '', entryForm('hr/holidays', `
      ${existing ? `<input type="hidden" name="editRevision" value="${existing.edit_revision}">` : ''}
      ${field('Date', `<input type="date" name="day" value="${existing?.day ?? today()}" required ${existing ? 'readonly' : ''}>`)}
      ${field('Holiday name', `<input name="name" required maxlength="100" value="${e(existing?.name)}">`)}
      ${existing ? `<div class="full">${button('Remove holiday', 'holiday-remove', 'trash-2')}</div>` : ''}`, 'Save holiday'));
  }

  function payslipForm(id) {
    const item = state().payslips.find((record) => record.id === id);
    openDialog(item ? 'Adjust payslip' : 'Publish payslip', 'Payslips are visible to the selected employee when saved.',
      entryForm('hr/payslips', `
      ${field('Employee', `<select name="employeeId" required ${item ? 'disabled' : ''}>${options(employees(), item?.employee_id)}</select>`)}
      ${field('Pay period', `<input type="month" name="period" value="${item?.period ?? today().slice(0, 7)}" max="${today().slice(0, 7)}" required ${item ? 'readonly' : ''}>`)}
      ${item ? `<input type="hidden" name="employeeId" value="${item.employee_id}"><input type="hidden" name="id" value="${item.id}">
        <input type="hidden" name="editRevision" value="${item.edit_revision}">` : ''}
      ${field('Company / Organisation', `<select name="company">${companyOptions(item?.company)}</select>`)}
      ${field('Gross pay (₹)', `<input name="gross" type="number" min="0" max="999999999.99" step="0.01" value="${item ? item.gross_paise / 100 : ''}" required>`)}
      ${field('Deductions (₹)', `<input name="deductions" type="number" min="0" max="999999999.99" step="0.01" value="${item ? item.deductions_paise / 100 : 0}" required>`)}
      ${field('Notes', `<textarea name="note" maxlength="800" rows="3">${e(item?.note)}</textarea>`, true)}
      ${item ? field('Adjustment reason', '<textarea name="correctionReason" required maxlength="350" rows="2"></textarea>', true) : ''}`, item ? 'Save changes' : 'Publish payslip'));
  }

  function announcementForm(id) {
    const item = state().announcements.find((record) => record.id === id);
    openDialog(item ? 'Edit announcement' : 'Post announcement', 'Everyone in the workspace can see announcements.',
      entryForm('hr/announcements', `
      ${item ? `<input type="hidden" name="id" value="${id}"><input type="hidden" name="editRevision" value="${item.edit_revision}">` : ''}
      ${field('Title', `<input name="title" maxlength="100" required value="${e(item?.title)}">`, true)}
      ${field('Message', `<textarea name="message" rows="4" maxlength="1600" required>${e(item?.message)}</textarea>`, true)}
      ${item ? `<div class="full">${button('Remove announcement', 'announcement-remove', 'trash-2', id)}</div>` : ''}`, 'Save announcement'));
  }

  function logForm(item) {
    openDialog(item ? 'Edit work log' : 'Log work', 'Use this for work outside the task timer.', entryForm('hr/work-logs', `
      ${item ? `<input type="hidden" name="id" value="${item.id}"><input type="hidden" name="editRevision" value="${item.edit_revision}">` : ''}
      ${field('Date', `<input type="date" name="day" max="${today()}" value="${item?.day ?? today()}" required>`)}
      ${field('Minutes', `<input name="minutes" type="number" min="0" max="1440" value="${item?.minutes ?? 0}" required>`)}
      ${field('Work summary', `<textarea name="note" maxlength="600" rows="4" required>${e(item?.note)}</textarea>`, true)}`, item ? 'Save changes' : 'Save log'));
  }

  function blockForm(task) {
    openDialog('Block task', e(task.title), entryForm('task-action', `
      <input type="hidden" name="taskId" value="${task.id}"><input type="hidden" name="action" value="block">
      ${field('What’s blocking this task?', `<textarea name="reason" maxlength="400" rows="3" required>${e(task.blocked_reason)}</textarea>`, true)}`, 'Block task'));
  }

  const actions = {
    'print-attendance': () => manager() && printReport({
      title: 'Attendance and working hours', company: ['concept','rio'].includes(attendanceCompany) ? attendanceCompany : attendanceCompany === 'both' ? null : 'concept', ...attendancePrintScope, source: document.querySelector('#attendance-print'),
    }),
    'print-calendar': () => calendarPrint?.(),
    'print-payslip': (_button, _value, id) => {
      const item = state().payslips.find((row) => row.id === id);
      if (!item) return;
      printReport({ title: 'Monthly payslip', company: item.company === 'both' ? null : item.company || 'concept', period: monthTitle(item.period),
        subject: employee(item.employee_id)?.name || actor().name,
        content: table('Pay breakdown', ['Gross pay', 'Deductions', 'Net pay'], [[
          money(item.gross_paise), money(item.deductions_paise), money(item.gross_paise - item.deductions_paise),
        ]]) + (item.note ? `<h2>Pay note</h2><p>${e(item.note)}</p>` : ''),
      });
    },
    'attendance-month': (_, value) => { attendanceMonth = getMonth(attendanceMonth || today().slice(0, 7), Number(value)); render(); },
    'attendance-recent': () => { attendanceMonth = ''; render(); },
    'shoot-month': (_, value) => { shootMonth = getMonth(shootMonth || today().slice(0, 7), Number(value)); render(); },
    'shoot-today': () => {
      shootMonth = '';
      render();
      const heading = document.getElementById('agenda-' + today());
      if (heading && (shootView === 'agenda' || matchMedia('(max-width: 720px)').matches)) {
        heading.focus();
        heading.scrollIntoView({ block: 'start' });
      } else {
        document.querySelector('[data-action="shoot-today"]')?.focus();
      }
    },
    'shoot-view': (_button, value) => {
      shootView = value;
      render();
      document.querySelector('.calendar-switch [aria-pressed="true"]')?.focus();
    },
    'shoot-day': (_button, value) => {
      const date = document.getElementById('agenda-' + value);
      const archive = date?.closest('details');
      if (archive) archive.open = true;
      date?.focus();
      date?.scrollIntoView({ block: 'start' });
    },
    'time-request': (_, value) => requestForm('time', value),
    'leave-request': () => requestForm('leave', today()),
    'hr-edit': (_, __, id) => {
      const item = state().hrRequests.find((row) => row.id === id);
      if (item) requestForm(item.kind, item.day_from, item);
    },
    'hr-settings': settingsForm,
    'holiday-edit': (_, value) => holidayForm(value),
    'holiday-remove': (button) => {
      if (confirm('Remove this holiday from the company calendar?')) {
        applyAction(button, 'hr/holidays', { day: button.form.elements.day.value, editRevision: button.form.elements.editRevision?.value, remove: true }, 'Holiday removed.', true);
      }
    },
    'payslip-edit': (_, __, id) => payslipForm(id),
    'announcement-edit': (_, __, id) => announcementForm(id),
    'announcement-remove': (button, _, id) => {
      if (confirm('Remove this announcement?')) applyAction(button, 'hr/announcements', { id, editRevision: state().announcements.find((row) => row.id === id)?.edit_revision, remove: true }, 'Announcement removed.', true);
    },
    'work-log': () => logForm(),
    'work-log-edit': (_, __, id) => logForm(state().workLogs.find((row) => row.id === id)),
    'block-task': (_, __, id) => blockForm(state().tasks.find((task) => task.id === id)),
    'hr-approve': (button, _, id) => applyAction(button, 'hr/review', { id, editRevision: state().hrRequests.find((row) => row.id === id)?.edit_revision, status: 'approved' }, 'Request approved.'),
    'hr-decline': (button, _, id) => applyAction(button, 'hr/review', { id, editRevision: state().hrRequests.find((row) => row.id === id)?.edit_revision, status: 'declined' }, 'Request declined.'),
    'hr-cancel': (button, _, id) => applyAction(button, 'hr/review', { id, editRevision: state().hrRequests.find((row) => row.id === id)?.edit_revision, status: 'cancelled' }, 'Request cancelled.'),
  };
  const filters = {
    'hr-attendance-company': (value) => { attendanceCompany = value; attendancePerson = ''; },
    'hr-payroll-company': (value) => { payrollCompany = value; },
    'hr-attendance-person': (value) => { attendancePerson = value; },
    'hr-shoot-filter': (value) => { shootFilter = value; },
    'hr-task-filter': (value) => { taskFilter = value; },
  };

  function hoursToday() {
    const { hrSettings, holidays, attendance, workPeriods, hrRequests } = state();
    return dailyHours({ attendance: personal(attendance), periods: workPeriods, requests: personal(hrRequests), settings: hrSettings,
      holidays, employee: actor(), date: today(), now: Date.now() });
  }

  return {
    dashboard, attendance, leave, shootCalendar, taskBoard, workLog, payroll, announcements, approvals, actions, filters,
    todayClock() {
      return elapsedClock(hoursToday().actual);
    },
    workTarget() {
      const { actual, required, remaining, overtime } = hoursToday();
      return { actual, required, remaining, aboveTarget: overtime };
    },
    timeRequestButton,
    officeHours() {
      const settings = state().hrSettings;
      if (!settings?.work_start) return '';
      return `Office ${time(Date.parse(today() + 'T' + settings.work_start + ':00+05:30'))} – ${time(Date.parse(today() + 'T' + settings.work_end + ':00+05:30'))} IST`;
    },
    reset() {
      attendanceMonth = attendancePerson = shootMonth = '';
      shootFilter = taskFilter = 'all';
      shootView = 'calendar';
    },
  };
}
