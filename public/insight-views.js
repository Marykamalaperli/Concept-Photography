import { printReport } from './print-report.js';

const sections = [['individual', 'Individual report'], ['weekly', 'Weekly reports'], ['notes', 'Confidential notes']];
const categories = { observation: 'Observation', evaluation: 'Performance review', feedback: 'Management feedback' };

export function createInsightViews(ui) {
  const { state, actor, heading, e, viewLink, actionButton, entryForm, empty, table, worksheet, request, render,
    mutate, openDialog, day, time, duration, money, today } = ui;
  let mode = 'individual';
  let archive;
  let archiveFailed = false;
  let loadingArchive;
  let weekly;
  let noteList;
  let notesEmployee;
  let generation = 0;

  function employeeSelect(id, all = false, label = 'Employee') {
    return `<label class="full"><span>${label}</span><select name="employeeId" aria-label="${label}" ${all ? '' : 'required'}>
      ${all ? '<option value="">Entire workforce</option>' : '<option value="">Choose employee</option>'}
      ${state().employees.filter((person) => !person.is_admin).map((person) =>
        `<option value="${person.id}" ${person.id === Number(id) ? 'selected' : ''}>${e(person.name)}</option>`).join('')}</select></label>`;
  }

  function definition(values) {
    return `<dl class="footage-fields">${values.map(([label, value]) => `<div><dt>${label}</dt><dd>${value}</dd></div>`).join('')}</dl>`;
  }

  function weeklyDetails({ name, role, summary: s }) {
    const ratio = s.eligible ? s.eligibleCompleted + ' of ' + s.eligible : 'No eligible tasks';
    return `<section class="panel"><div class="panel-head"><div><h2>${e(name)}</h2><p>${e(role)}</p></div></div>
      ${definition([
        ['Required hours', duration(s.required)], ['Actual hours', duration(s.actual)], ['Overtime', duration(s.overtime)],
        ['Working-hour shortfall', duration(s.shortfall)], ['Attendance days', s.attendanceDays], ['Approved leave days', s.leave],
        ['Late arrivals', s.late], ['Early departures', s.early], ['Away between work intervals', duration(s.away)],
        ['Office work', duration(s.office)], ['Shoot work', duration(s.shoot)], ['Official travel', duration(s.travel)],
        ['Lunch', duration(s.lunch)], ['Personal breaks', duration(s.personal)], ['GPS interruptions', s.gpsInterruptions],
        ['Recorded time with uncertain GPS', duration(s.verificationUncertain)], ['Completed tasks', s.completed], ['Pending tasks', s.pending],
        ['Rescheduled bookings or tasks', s.rescheduled], ['Eligible tasks completed', ratio], ['Verified time on schedule', s.scheduleMs ?
          Math.round(s.inScheduleMs * 100 / s.scheduleMs) + '%' : 'No verified timing comparison'],
        ['Shoot participation', s.shoots], ['Revenue allocated', money(s.revenuePaise)],
      ])}</section>
      <section class="panel"><h2>Daily working hours</h2>
        ${table('Daily working hours', ['Date','Required','Recorded','Overtime'], s.days.map((row) =>
          [e(row.date), duration(row.required), duration(row.actual), duration(row.overtime)]))}</section>
      <section class="panel"><h2>Task timings</h2>${s.comparisons.length ?
        table('Task duration comparison', ['Task','Status','Estimate','Recorded'], s.comparisons.map((task) =>
          [e(task.title), e(task.status), task.estimateMs == null ? '—' : duration(task.estimateMs), duration(task.actualMs)])) :
        empty('No timed tasks were recorded.')}</section>
      <section class="panel"><h2>Approved attendance corrections</h2>${s.corrections.length ?
        table('Approved corrections', ['Date','In','Out'], s.corrections.map((item) =>
          [e(item.day_from), item.clock_in == null ? '—' : time(item.clock_in), item.clock_out == null ? '—' : time(item.clock_out)])) :
        empty('No approved corrections.')}</section>
      <section class="panel"><h2>Worksheet remarks</h2>${s.remarks.length ?
        table('Worksheet remarks', ['Date','Remark'], s.remarks.map((item) => [e(item.work_day), e(item.remark)])) :
        empty('No worksheet remarks recorded.')}</section>
      <section class="panel"><h2>Upcoming priorities</h2>${s.priorities.length ?
        table('Priorities recorded for this report', ['Task','Scheduled (IST)'], s.priorities.map((task) =>
          [e(task.title), task.is_unscheduled ? 'Flexible timing' : day(task.start_at) + ' · ' + time(task.start_at)])) :
        empty('No upcoming work priorities were recorded.')}</section>`;
  }

  function weeklyOutput() {
    const { batch, rows, employeeId } = weekly;
    const totals = rows.reduce((sum, { summary }) => ({
      required: sum.required + summary.required, actual: sum.actual + summary.actual,
      overtime: sum.overtime + summary.overtime, pending: sum.pending + summary.pending,
    }), { required: 0, actual: 0, overtime: 0, pending: 0 });
    const tableRows = rows.map(({ name, summary: s, employee_id }) => [e(name), duration(s.required), duration(s.actual),
      duration(s.overtime), duration(s.shortfall), s.completed, s.pending, money(s.revenuePaise),
      actionButton('Open employee report', 'insight-weekly-person', 'arrow-right', 'secondary', employee_id)]);
    return `<div id="weekly-insight-print" class="operation-stack">
      <section class="panel"><div class="panel-head"><div><h2 data-print-exclude>${employeeId ? 'Employee weekly summary' : 'Weekly workforce overview'}</h2>
        <p>${e(batch.week_start)} to ${e(batch.week_end)} · Generated ${day(batch.generated_at)} at ${time(batch.generated_at)} IST</p></div></div>
        <p class="hr-muted">Approved leave, official travel and GPS interruptions are shown separately. Scheduling comparisons use eligible work only.</p>
        ${employeeId ? '' : definition([['Employees', rows.length], ['Required hours', duration(totals.required)],
          ['Recorded hours', duration(totals.actual)], ['Overtime', duration(totals.overtime)], ['Pending tasks', totals.pending]])}
        ${!employeeId && rows.length ? table('Weekly workforce', ['Employee','Required','Actual','Overtime','Shortfall','Completed','Pending','Allocated','Actions'], tableRows) : ''}
        ${rows.length ? '' : empty('There were no active employees for this reporting period.')}</section>
      ${employeeId && rows.length ? weeklyDetails(rows[0]) : ''}</div>`;
  }

  function weeklyPage() {
    const recent = archive?.batches[0];
    return `<section class="panel report-filters">
      <div class="panel-head"><div><h2>Weekly report archive</h2>
        <p>Reports are prepared at ${e(archive?.localTime ?? '00:15')} IST on the configured weekly day off. Reports cover the dates since the previous weekly close.</p></div>
        ${archive ? `<div class="card-actions">${actionButton('Refresh archive', 'insight-refresh', 'refresh-cw', 'secondary')}
          ${actionButton('Change report time', 'insight-schedule', 'settings', 'secondary')}</div>` : ''}</div>
      ${archiveFailed ? actionButton('Retry archive', 'insight-archive', 'refresh-cw', 'secondary') : ''}
      ${!archive && !archiveFailed ? '<p role="status">Loading weekly archive…</p>' : ''}
      ${recent ? `<p class="hr-muted">Latest report ends ${e(recent.week_end)} · ${recent.employee_count} employees.</p>` :
        archive ? empty('No weekly reports are available yet.') : ''}
      ${entryForm('employee-insights/weekly', `
        <label>Week-ending date<input name="weekEnd" type="date" max="${today()}" value="${e(weekly?.batch.week_end ?? recent?.week_end)}" required></label>
        ${employeeSelect(weekly?.employeeId, true, 'Report scope')}`, 'Load weekly report', false)}
      ${archive?.batches.length > 1 ? `<details class="insight-archive-dates"><summary>Prepared report dates</summary>
        <ul>${archive.batches.map((batch) => `<li><button type="button" class="hr-text-button" data-action="insight-prepared-week"
          data-value="${e(batch.week_end)}">Open ${e(batch.week_start)} to ${e(batch.week_end)}</button></li>`).join('')}</ul></details>` : ''}</section>
      ${weekly ? `<div class="card-actions">${actionButton('Export weekly CSV', 'insight-weekly-csv', 'download', 'secondary')}
        ${actionButton('Print weekly report', 'insight-weekly-print', 'printer', 'secondary')}</div>${weeklyOutput()}` : ''}`;
  }

  function notesPage() {
    return `<section class="panel report-filters">
      <div class="panel-head"><div><h2>Confidential management notes</h2><p>Notes and follow-ups stay in Employee Insights. Employee-visible feedback is entered separately when reviewing a shift.</p></div>
      ${noteList ? actionButton('Add confidential note', 'insight-note', 'plus') : ''}</div>
      ${entryForm('employee-insights/notes/list', employeeSelect(notesEmployee), 'View confidential notes', false)}
      </section>${noteList ? `<section class="panel private-management-notes"><div class="panel-head"><div><h2>${e(noteList.employee.name)}</h2>
      <p>${e(noteList.employee.role)}</p></div></div>
      ${noteList.notes.length ? noteList.notes.map((note) => `<article class="hr-entry management-note">
        <div><h3>${categories[note.kind]}</h3><p class="hr-muted">${day(note.updated_at)} · ${e(note.editor)}</p>
        <p class="hr-message">${e(note.note)}</p>
        ${note.follow_up ? `<p class="hr-message"><strong>Follow-up</strong> · ${e(note.follow_up)}</p>` : ''}
        ${note.review_on ? `<p class="hr-muted">Review on ${e(note.review_on)}</p>` : ''}</div>
        ${actionButton('Edit note', 'insight-note', 'pencil', 'secondary', note.id)}
      </article>`).join('') : empty('No confidential notes recorded.')}
      ${noteList.next ? actionButton('Earlier notes', 'insight-earlier-notes', 'arrow-right', 'secondary', noteList.next) : ''}</section>` : ''}`;
  }

  function page() {
    const title = heading('Employee Insights', 'Attendance, work history and management reports for studio administrators.',
      viewLink('team', 'Employee directory'));
    if (!state().employees.some((person) => !person.is_admin)) {
      return `${title}<section class="panel">${empty('Employee insights will appear after work and attendance records become available.')}</section>`;
    }
    return `${title}
      <nav class="insight-tabs" aria-label="Employee Insights sections">${sections.map(([key, label]) =>
        `<button class="filter" type="button" data-action="insight-mode" data-value="${key}" aria-pressed="${mode === key}">${label}</button>`).join('')}
      </nav><div class="operation-stack">
        ${mode === 'individual' ? worksheet.page(true) : mode === 'weekly' ? weeklyPage() : notesPage()}
      </div>`;
  }

  async function loadArchive() {
    if (archive || loadingArchive) return;
    const version = generation;
    archiveFailed = false;
    loadingArchive = request('employee-insights');
    try {
      const result = await loadingArchive;
      if (version === generation) archive = result;
    } catch {
      if (version === generation) archiveFailed = true;
    } finally {
      if (version === generation) {
        loadingArchive = undefined;
        if (mode === 'weekly') render();
      }
    }
  }

  async function loadWeekly({ weekEnd, employeeId }) {
    const version = generation;
    const result = await request('employee-insights/weekly', { weekEnd, employeeId });
    if (version !== generation || mode !== 'weekly') return;
    weekly = { ...result, employeeId };
    render();
  }

  async function loadNotes(employeeId, beforeId) {
    const version = generation;
    const result = await request('employee-insights/notes', { action: 'list', employeeId, beforeId });
    if (version !== generation || mode !== 'notes') return;
    notesEmployee = employeeId;
    if (beforeId && noteList?.employee.id === result.employee.id) {
      noteList = { ...result, notes: [...noteList.notes, ...result.notes] };
    } else noteList = result;
    render();
  }

  function noteForm(id) {
    if (!noteList) return;
    const note = noteList.notes.find((item) => item.id === id);
    openDialog(note ? 'Edit confidential note' : 'Add confidential note', e(noteList.employee.name),
      entryForm('employee-insights/notes/save', `
        <input type="hidden" name="employeeId" value="${noteList.employee.id}">
        <input type="hidden" name="action" value="save">
        ${note ? `<input type="hidden" name="id" value="${note.id}"><input type="hidden" name="version" value="${note.updated_at}">` : ''}
        <label class="full">Category<select name="kind" aria-label="Category">${Object.entries(categories).map(([key, label]) =>
          `<option value="${key}" ${key === note?.kind ? 'selected' : ''}>${label}</option>`).join('')}</select></label>
        <label class="full">Confidential note<textarea name="note" autocomplete="off" maxlength="3000" rows="5" required>${e(note?.note)}</textarea></label>
        <label class="full">Follow-up<textarea name="followUp" autocomplete="off" maxlength="800" rows="3">${e(note?.follow_up)}</textarea></label>
        <label>Review date<input type="date" name="reviewOn" value="${e(note?.review_on)}"></label>`, 'Save confidential note'));
  }

  async function download() {
    const response = await fetch('/api/employee-insights/weekly.csv', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ weekEnd: weekly.batch.week_end, employeeId: weekly.employeeId }),
    });
    if (!response.ok) throw new Error('The weekly report could not be downloaded. Check your session and try again.');
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = 'employee-week-' + weekly.batch.week_end + '.csv';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function setMode(key) {
    if (!sections.some(([id]) => id === key)) return;
    if (mode !== key) {
      noteList = undefined;
      notesEmployee = undefined;
    }
    mode = key;
    render();
    document.querySelector('.insight-tabs [aria-pressed="true"]')?.focus();
    if (mode === 'weekly') void loadArchive();
  }

  const actions = {
    'insight-mode': (_button, key) => setMode(key),
    'insight-archive': () => { void loadArchive(); },
    'insight-refresh': () => { archive = undefined; void loadArchive(); },
    'insight-prepared-week': (button, weekEnd) => mutate(button, () => loadWeekly({ weekEnd, employeeId: weekly?.employeeId })),
    'insight-schedule': () => openDialog('Weekly report generation time', 'Reports run in IST on the configured weekly day off.',
      entryForm('employee-insights/settings', `<label>Generation time (IST)<input name="localTime" type="time"
        value="${e(archive?.localTime ?? '00:15')}" required></label>`, 'Save generation time')),
    'insight-note': (_button, _value, id) => noteForm(id),
    'insight-earlier-notes': (button, _value, id) => mutate(button, () => loadNotes(notesEmployee, id)),
    'insight-weekly-person': (button, _value, id) => mutate(button, () => loadWeekly({ weekEnd: weekly.batch.week_end, employeeId: id })),
    'insight-weekly-csv': (button) => mutate(button, download),
    'insight-weekly-print': () => weekly && printReport({
      title: weekly.employeeId ? 'Weekly employee report' : 'Weekly workforce overview',
      period: weekly.batch.week_start + ' to ' + weekly.batch.week_end,
      subject: weekly.employeeId ? weekly.rows[0]?.name : 'Concept Photography workforce',
      source: document.querySelector('#weekly-insight-print'),
    }),
  };

  function reset() {
    generation++;
    mode = 'individual';
    archive = weekly = noteList = notesEmployee = loadingArchive = undefined;
    archiveFailed = false;
  }

  return {
    actions, page, loadWeekly, loadNotes, reset,
    savedSettings(result) {
      if (archive) archive = { ...archive, localTime: result.localTime };
      render();
    },
  };
}
