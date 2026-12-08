import { dayStart, studioDay, validDay } from './hr-policy.js';
import { checkEditRevision } from './edit-revision.js';
import { recordBusinessAudit } from './studio-notices.js';

export const shootRegisterFields = [
  ['DATE', 'date_on'], ['SHOOT', 'shoot'], ['SERVICES', 'services'], ['DELIVERABLES', 'deliverables'],
  ['WORK PROGRESS', 'work_progress'], ['PROMOTION', 'promotion'], ['REQUIRED', 'required'], ['COPY', 'copy'], ['Client / project reference', 'client_reference'],
];
export const shootRegisterDetails = [
  ['Company','company'], ['Start (IST)','time'], ['Category','category'], ['Location','location'],
  ['Lead','lead'], ['Crew','crew'], ['Editing team','editing'], ['Delivery deadline (IST)','delivery'],
  ['Status','status'], ['Schedule notes','notes'],
];
const columns = shootRegisterFields.slice(2).map(([, key]) => key);
const localTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' });
const localDateTime = new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' });

export function createStudioRegister(db, { RequestError, idValue, text, optional }) {
  function admin(actor) {
    if (!actor.is_admin) throw new RequestError('The monthly shoot register is available to administrators only.', 403);
  }
  function save(body, actor, now) {
    admin(actor);
    return db.transaction(async (store) => {
      const current = body.id ? await store.get('SELECT * FROM studio_shoot_register WHERE id=?', idValue(body.id)) : null;
      if (body.id && !current) throw new RequestError('Register entry not found.', 404);
      const taskId = idValue(body.taskId) || current?.shoot_id || null;
      const task = taskId ? await store.get("SELECT id,title,company,start_at FROM tasks WHERE id=? AND category='Photo shoot'", taskId) : null;
      if (taskId && !task) throw new RequestError('Shoot not found.', 404);
      if (current && current.shoot_id !== taskId) throw new RequestError('Keep the original shoot linked to this entry.');
      if (task && !current && await store.get('SELECT 1 FROM studio_shoot_register WHERE shoot_id=?', task.id)) throw new RequestError('This shoot already has a register entry.', 409);
      checkEditRevision(body, current, RequestError);
      const company = task?.company ?? body.company;
      const date = task ? studioDay(task.start_at) : body.date_on;
      if (!['concept','rio'].includes(company) || !validDay(date)) throw new RequestError('Choose a date and a company. Classify an unassigned booking from the shoot schedule.');
      const key = !current && optional(body.requestKey, 'request ID', 100);
      const replay = key && await store.get('SELECT * FROM studio_shoot_register WHERE request_actor_id=? AND request_key=?', actor.id, key);
      if (replay) return replay;
      const values = [company, date, task?.title ?? text(body.shoot, 'shoot title', 200),
        ...columns.map((name) => optional(body[name], name.replaceAll('_', ' '), 1300) ?? ''), actor.id, now];
      const row = current ? await store.get(`UPDATE studio_shoot_register SET company=?,date_on=?,shoot=?,services=?,deliverables=?,work_progress=?,
        promotion=?,required=?,copy=?,client_reference=?,changed_by=?,changed_at=?,edit_revision=edit_revision+1 WHERE id=? RETURNING *`, ...values, current.id) :
        await store.get(`INSERT INTO studio_shoot_register(company,date_on,shoot,services,deliverables,work_progress,promotion,required,copy,
          client_reference,changed_by,changed_at,shoot_id,request_key,request_actor_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
        ...values, taskId, key || null, actor.id);
      await recordBusinessAudit(store, actor.id, 'shoot register', row.id, 'register entry saved', now, { company, before: current, after: row });
      return row;
    });
  }

  async function list(actor, query, now) {
    admin(actor);
    const month = query.month || studioDay(now).slice(0, 7);
    const startDay = month + '-01';
    if (!validDay(startDay)) throw new RequestError('Choose a valid month.');
    const start = dayStart(startDay);
    const endDay = studioDay(start + 32 * 86_400_000).slice(0, 7) + '-01';
    const end = dayStart(endDay);
    const bookings = await db.all(`
      SELECT r.id,r.shoot_id,r.edit_revision,t.id AS task_id,t.title AS shoot,t.start_at,t.estimate,t.company,t.shoot_type AS category,t.location,
        t.employee_id,staff.name AS lead,t.client_id,c.name AS client,t.project_id,t.shoot_notes AS notes,
        COALESCE(r.services,t.description,'') AS services,COALESCE(r.deliverables,t.deliverables,'') AS deliverables,COALESCE(r.required,t.requirements,'') AS required,
        COALESCE(r.work_progress,'') AS work_progress, COALESCE(r.promotion,'') AS promotion, COALESCE(r.copy,'') AS copy,
        COALESCE(r.client_reference,c.name,'') AS client_reference,
        CASE WHEN t.completed_at IS NOT NULL THEN 'done' ELSE t.shoot_status END AS status,
        (SELECT group_concat(e.name, ', ') FROM shoot_crew a JOIN employees e ON e.id=a.employee_id WHERE a.task_id=t.id) AS crew,
        (SELECT group_concat(DISTINCT a.employee_id) FROM task_assignments a WHERE a.task_id=t.id) AS member_ids,
        (SELECT group_concat(DISTINCT e.name) FROM tasks edit JOIN task_assignments a ON a.task_id=edit.id JOIN employees e ON e.id=a.employee_id
          WHERE edit.parent_shoot_id=t.id) AS editing,
        (SELECT MAX(delivery_due_at) FROM tasks edit WHERE edit.parent_shoot_id=t.id) AS delivery_due
        FROM tasks t JOIN employees staff ON staff.id=t.employee_id LEFT JOIN clients c ON c.id=t.client_id
        LEFT JOIN studio_shoot_register r ON r.shoot_id=t.id WHERE t.category='Photo shoot' AND t.start_at>=? AND t.start_at<? LIMIT 1501`, start, end);
    const proposals = await db.all(`SELECT s.id AS submission_id,s.company,s.payload,e.name AS lead,s.created_by AS employee_id
      FROM shoot_submissions s JOIN employees e ON e.id=s.created_by
      WHERE status='pending' AND strftime('%Y-%m',json_extract(s.payload,'$.startAt'),'+330 minutes')=? LIMIT 1501`, month);
    const notes = await db.all(`SELECT *, 'register' AS status FROM studio_shoot_register WHERE shoot_id IS NULL AND date_on>=? AND date_on<? LIMIT 1501`, startDay, endDay);
    if ([bookings,proposals,notes].some((rows) => rows.length > 1500)) throw new RequestError('This register exceeds the monthly export limit.', 413);
    const rows = [...bookings.map((row) => ({ ...row, date_on: studioDay(row.start_at), time: localTime.format(row.start_at),
      delivery: row.delivery_due ? localDateTime.format(row.delivery_due) : '' })),
    ...proposals.flatMap(({ payload, ...row }) => {
      const data = JSON.parse(payload);
      const timestamp = Date.parse(data.startAt);
      if (!Number.isFinite(timestamp)) return [];
      return [{ ...row, date_on: studioDay(timestamp), time: localTime.format(timestamp), start_at: timestamp, shoot: data.title,
        category: data.shootType, location: data.location, services: data.description, deliverables: data.deliverables,
        required: data.requirements, client_reference: data.clientName, notes: data.shootNotes, status: 'pending' }];
    }), ...notes];
    const search = String(query.search || '').trim().toLowerCase().slice(0, 130);
    return { month, rows: rows.filter((row) => (!query.company || row.company === query.company) &&
      (!query.status || row.status === query.status) && (!query.client || row.client_id === idValue(query.client)) &&
      (!query.employee || row.employee_id === idValue(query.employee) || (row.member_ids ?? '').split(',').includes(String(idValue(query.employee)))) &&
      (!search || [row.shoot,row.client_reference,row.services,row.location,row.lead,row.crew].some((value) => value?.toLowerCase().includes(search))))
      .sort((a,b) => a.date_on.localeCompare(b.date_on) || (a.start_at ?? 0) - (b.start_at ?? 0) || a.shoot.localeCompare(b.shoot)) };
  }
  return { save, list };
}
