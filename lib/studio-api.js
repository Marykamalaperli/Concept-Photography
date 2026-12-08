import { createStudioBilling } from './studio-billing.js';
import { createStudioRegister } from './studio-register.js';
import { createStudioEquipment } from './studio-equipment.js';
import { createStudioShifts } from './studio-shifts.js';
import { billingPdfModel, documentArtwork, financeExport, financePdfModel, registerExport, registerPdfModel, spreadsheet, studioCsv, studioPdf } from './studio-documents.js';
import { studioDay, validDay } from './hr-policy.js';
import { checkEditRevision } from './edit-revision.js';
import { recordBusinessAudit } from './studio-notices.js';

const exportsByType = {
  csv: ['text/csv; charset=utf-8', studioCsv],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', spreadsheet],
};
const time = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'short', timeStyle: 'short' });
const timeLabel = (timestamp) => timestamp ? time.format(timestamp) : '';

export function createStudioApi(db, options, helpers) {
  const { RequestError, idValue, text, hours } = helpers;
  const billing = createStudioBilling(db, helpers);
  const equipment = createStudioEquipment(db, helpers);
  const register = createStudioRegister(db, helpers);
  const shifts = createStudioShifts(db, helpers);
  const formatMinutes = (value) => Math.floor((value ?? 0) / 60_000);

  function download(res, body, type, name, inline = false) {
    res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'private, no-store',
      'Content-Disposition': (inline ? 'inline' : 'attachment') + '; filename="' + name + '"',
      'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'" });
    res.end(body);
  }

  async function exportModel(res, model, name, attachment) {
    return download(res, await studioPdf(model, options), 'application/pdf', name + '.pdf', !attachment);
  }

  async function get(req, res, path, actor, now) {
    const query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
    switch (path) {
      case '/api/studio/finance': return billing.list(actor, query);
      case '/api/studio/document': return billing.getDocument(actor, query.id);
      case '/api/studio/register': return register.list(actor, query, now);
      case '/api/studio/equipment': return equipment.list(actor);
      case '/api/studio/shifts': return shifts.list(actor, now);
      case '/api/studio/document.pdf': {
        const row = await billing.getDocument(actor, query.id);
        return exportModel(res, billingPdfModel(row), 'document-' + row.id, query.download);
      }
      case '/api/studio/letterhead': {
        const company = query.company || 'concept';
        if (!['concept','rio'].includes(company)) throw new RequestError('Unknown letterhead.', 404);
        const artwork = await documentArtwork(options.directory, company);
        if (!artwork) throw new RequestError('No letterhead is installed for this company.', 404);
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=3600' });
        res.end(artwork);
        return;
      }
      case '/api/studio/attendance.pdf': {
        if (!actor.is_admin) throw new RequestError('Only administrators can export the attendance worksheet.', 403);
        const report = await hours.worksheet({ employeeId: query.employee, date: query.date || studioDay(now), period: query.period || 'week' }, actor, now);
        const person = await db.get('SELECT company FROM employees WHERE id=?', report.employee.id);
        const company = person.company === 'both' ? undefined : person.company || 'concept';
        const model = { company, title: 'Attendance worksheet', subtitle: report.employee.name + ' · ' + report.from + ' to ' + report.to, sections: [
          { headers: ['Date','Clock in','Clock out','Gross min','Break min','Net min','Target min','Overtime min','Remaining min'],
            rows: report.days.map((row) => [row.date,timeLabel(row.in),timeLabel(row.out),formatMinutes(row.gross),formatMinutes(row.breakDuration),
              formatMinutes(row.actual),formatMinutes(row.required),formatMinutes(row.overtime),formatMinutes(row.remaining)]) },
          { title: 'Approved time corrections', headers: ['Date','Approved in','Approved out','Reason'],
            rows: report.corrections.map((row) => [row.day_from,timeLabel(row.clock_in),timeLabel(row.clock_out),row.reason]) },
        ] };
        return exportModel(res, model, 'attendance-' + report.from, query.download);
      }
      case '/api/studio/equipment.pdf': {
        if (!actor.is_admin) throw new RequestError('Only administrators can export equipment verification.', 403);
        if (query.company && !['concept','rio'].includes(query.company)) throw new RequestError('Choose a valid company.');
        const { checkouts } = await equipment.list(actor);
        const model = { company: query.company || null, title: 'Equipment Return Verification', subtitle: studioDay(now), sections: [{
          headers: ['Shoot / lead','Item / asset','Quantity','Declared return','Physical verification','Findings'],
          rows: checkouts.filter((item) => !query.company || item.company === query.company).map((item) => [
            item.shoot_name + '\n' + item.lead_name,item.equipment_name + '\n' + item.asset_code,item.quantity,
            item.return_status ?? 'Awaiting declaration',item.inspection_status ?? 'Awaiting verification',item.inspection_notes ?? item.return_notes,
          ]),
        }] };
        return exportModel(res, model, 'equipment-' + studioDay(now), query.download);
      }
      default: {
        const parts = path.match(/^\/api\/studio\/(finance|register)\.(pdf|csv|xlsx)$/);
        if (!parts) throw new RequestError('Route not found.', 404);
        const [, reportType, format] = parts;
        const isFinance = reportType === 'finance';
        const report = isFinance ? await billing.list(actor, query) : await register.list(actor, query, now);
        const name = isFinance ? 'finance-report' : 'shoot-register-' + report.month;
        const company = ['concept','rio'].includes(query.company) ? query.company : null;
        if (format === 'pdf') return exportModel(res, isFinance ? financePdfModel(report, company,
          [query.from, query.to].filter(Boolean).join(' to ') || 'All dates') : registerPdfModel(report, company), name, query.download);
        const [type, generate] = exportsByType[format];
        return download(res, generate(isFinance ? financeExport(report, company) : registerExport(report)), type, name + '.' + format);
      }
    }
  }

  const actions = {
    '/api/studio/finance': billing.cash,
    '/api/studio/billing-profile': billing.profile,
    '/api/studio/billing-template': billing.template,
    '/api/studio/document': billing.document,
    '/api/studio/register': register.save,
    '/api/studio/equipment': equipment.save,
    '/api/studio/equipment/checkout': equipment.checkout,
    '/api/studio/equipment/return': equipment.submitReturn,
    '/api/studio/equipment/inspect': equipment.inspect,
    '/api/studio/shifts': shifts.assign,
    '/api/studio/shifts/exception': shifts.exception,
  };

  function post(path, body, actor, now) {
    const handler = actions[path];
    if (!handler) throw new RequestError('Route not found.', 404);
    return handler(body, actor, now);
  }

  async function archivePersonalTask(body, actor, now) {
    return db.transaction(async (store) => {
      const task = await store.get('SELECT * FROM tasks WHERE id=?', idValue(body.id));
      if (!personalTask(task, actor)) throw new RequestError('Choose a personal task you can manage.', 403);
      checkEditRevision(body, task, RequestError);
      if (task.completed_at || task.personal_archived_at || await store.get('SELECT 1 FROM task_sessions WHERE task_id=?', task.id)) {
        throw new RequestError('Only unused personal tasks can be archived.', 409);
      }
      const reason = text(body.reason, 'archive reason', 400);
      await store.run("UPDATE tasks SET personal_archived_at=?,shoot_status='cancelled',edit_revision=edit_revision+1 WHERE id=?", now, task.id);
      await store.run('DELETE FROM reminders WHERE task_id=?',task.id);
      await recordBusinessAudit(store, actor.id, 'task', task.id, 'personal task archived', now, { reason, before: task });
      return { id: task.id };
    });
  }

  return { get, post, equipment, shifts, archivePersonalTask };
}

export function personalTask(task, actor) {
  return task && (actor.is_admin || task.employee_id === actor.id) && task.employee_id === task.created_by &&
    task.category !== 'Photo shoot' && !task.is_open && !task.daily_plan_id && !task.project_id && !task.parent_shoot_id &&
    !task.evidence_required && task.work_state === 'ready';
}

export function personalTaskDate(body, RequestError) {
  if (!body.personalDate) return null;
  if (!validDay(body.personalDate)) throw new RequestError('Choose a valid scheduled date.');
  return Date.parse(body.personalDate + 'T12:00:00+05:30');
}
