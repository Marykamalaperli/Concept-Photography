import { createHash } from 'node:crypto';
import { belongsToCompany, operatingCompanies } from '../public/companies.js';
import { checkEditRevision } from './edit-revision.js';
import { roleAllows } from './scoped-access.js';
import { notify, notifyAdmins, recordBusinessAudit } from './studio-notices.js';

export function createShootSubmissions(db, { RequestError, idValue, text, optional, phone, siteFrom, checkScheduleConflicts, saveTask }) {
  const allowed = (actor, company) => actor.is_admin || belongsToCompany(actor.company, company);
  const present = ({ payload, fingerprint, request_key, ...record }) => ({ ...record, ...JSON.parse(payload) });
  const preview = (actor) => db.all(`
    SELECT id, name, company FROM employees WHERE archived = 0 AND deactivated = 0
      AND password_hash IS NOT NULL AND company IS NOT NULL
      AND (? = 1 OR company IN (?, 'both') OR ? = 'both') ORDER BY name, id
  `, actor.is_admin, actor.company, actor.company);

  async function list(actor) {
    const reviews = actor.is_admin || actor.permissions.includes('review-shoots');
    const records = await db.all(`
      SELECT s.*, e.name AS submitter FROM shoot_submissions s JOIN employees e ON e.id = s.created_by
      WHERE s.created_by = ? OR ? OR (? AND (s.status = 'pending' OR s.decided_by = ?) AND (s.company = ? OR ? = 'both'))
      ORDER BY s.status != 'pending', s.updated_at DESC, s.id DESC LIMIT 200
    `, actor.id, actor.is_admin, Number(reviews), actor.id, actor.company, actor.company);
    return records.map(present);
  }

  async function save(body, actor, now, reviewing = false) {
    const company = body.company;
    if (!operatingCompanies.includes(company) || !allowed(actor, company)) {
      throw new RequestError('Select a company assigned to your account. Ask an administrator to review your assignment if needed.', 403);
    }
    const start = Date.parse(body.startAt);
    const end = Date.parse(body.endAt);
    const minutes = (end - start) / 60_000;
    if (!(end > now && Number.isInteger(minutes) && minutes > 0 && minutes <= 1440)) {
      throw new RequestError('Choose a valid future shoot time with a duration of up to 24 hours.');
    }
    if (!Array.isArray(body.crew ?? []) || (body.crew?.length ?? 0) > 50 || body.crew?.some((id) => !idValue(id))) {
      throw new RequestError('Choose up to 50 eligible crew members.');
    }
    const employeeId = body.employeeId ? idValue(body.employeeId) : actor.id;
    if (!employeeId) throw new RequestError('Choose a shoot lead.');
    const crew = [...new Set((body.crew ?? []).map(idValue))].filter((id) => id !== employeeId).sort((a, b) => a - b);
    const requestKey = body.requestKey;
    if (!body.id && (!requestKey || typeof requestKey !== 'string' || !/^[\w-]{16,80}$/.test(requestKey))) {
      throw new RequestError('Reopen the form to get a new submission reference.');
    }
    const site = await siteFrom(body);
    const payload = {
      title: text(body.title, 'shoot title'), category: 'Photo shoot', company,
      clientName: text(body.clientName, 'client name'), clientPhone: phone(body.clientPhone),
      shootType: text(body.shootType, 'shoot type'), startAt: new Date(start).toISOString(), endAt: new Date(end).toISOString(),
      location: text(body.location, 'shoot location'), mapsUrl: site.maps_url, latitude: site.latitude, longitude: site.longitude,
      employeeId, crew, priority: body.priority === 'high' ? 'high' : 'normal',
      description: optional(body.description, 'shoot description', 1600), requirements: optional(body.requirements, 'special requirements', 1600),
      deliverables: optional(body.deliverables, 'deliverables', 1600), shootNotes: optional(body.shootNotes, 'shoot notes', 1600),
    };
    const serialized = JSON.stringify(payload);
    const fingerprint = createHash('sha256').update(serialized).digest('hex');
    return db.transaction(async (store) => {
      const currentActor = await store.get('SELECT id, company, is_admin FROM employees WHERE id = ? AND archived = 0 AND deactivated = 0', actor.id);
      if (!currentActor || !allowed(currentActor, company)) throw new RequestError('Your company access changed. Reopen the workspace and try again.', 403);
      if (reviewing && !await roleAllows(store, actor, 'review-shoots')) throw new RequestError('You do not have shoot review permission.', 403);
      const current = body.id ? await store.get(`SELECT * FROM shoot_submissions WHERE id = ? ${reviewing ? '' : 'AND created_by = ?'}`,
        idValue(body.id), ...(reviewing ? [] : [actor.id])) : null;
      if (reviewing && (!current || !allowed(currentActor, current.company))) throw new RequestError('Shoot submission not found.', 404);
      if (reviewing && !actor.is_admin && current.created_by === actor.id) throw new RequestError('Use your own submission editor.', 403);
      if (reviewing && company !== current.company) throw new RequestError('Keep the submitted company when reviewing a proposal.');
      if (body.id && !current) throw new RequestError('Shoot submission not found.', 404);
      if (current && current.status !== 'pending') throw new RequestError('This shoot has already been reviewed.', 409);
      checkEditRevision(body, current, RequestError);
      if (!current) {
        const replay = await store.get('SELECT * FROM shoot_submissions WHERE created_by = ? AND request_key = ?', actor.id, requestKey);
        if (replay) {
          if (replay.fingerprint !== fingerprint) throw new RequestError('This reference was used for a different submission.', 409);
          return present(replay);
        }
      }
      const submitter = current?.created_by ?? actor.id;
      const duplicate = await store.get(`SELECT * FROM shoot_submissions WHERE created_by = ? AND fingerprint = ?
        AND status = 'pending' AND id <> ?`, submitter, fingerprint, current?.id ?? 0);
      if (duplicate) throw new RequestError('You already submitted this shoot. Open your existing submission to make changes.', 409);
      for (const id of [employeeId, ...crew]) {
        const candidate = await store.get('SELECT company, is_admin FROM employees WHERE id = ? AND archived = 0 AND deactivated = 0 AND password_hash IS NOT NULL', id);
        if (!candidate || !(actor.is_admin && candidate.is_admin) && !belongsToCompany(candidate.company, company)) {
          throw new RequestError('Choose active team members assigned to the shoot company.');
        }
      }
      let warning;
      try {
        await checkScheduleConflicts(store, { employeeIds: [employeeId, ...crew], startAt: start, endAt: end, redact: true });
      } catch (error) {
        if (!(error instanceof RequestError) || error.status !== 409) throw error;
        warning = 'A selected team member may be unavailable. The reviewer will check the schedule before booking.';
      }
      const row = current ? await store.get(`UPDATE shoot_submissions SET company = ?, payload = ?, fingerprint = ?, updated_at = ?,
        edit_revision = edit_revision + 1 WHERE id = ? RETURNING *`, company, serialized, fingerprint, now, current.id) :
        await store.get(`INSERT INTO shoot_submissions (created_by, company, payload, fingerprint, request_key, created_at, updated_at)
          VALUES (?,?,?,?,?,?,?) RETURNING *`, actor.id, company, serialized, fingerprint, requestKey, now, now);
      await recordBusinessAudit(store, actor.id, 'shoot submission', row.id, reviewing ? 'reviewer updated proposal' : current ? 'submission updated' : 'shoot submitted', now,
        { company, before: current ? JSON.parse(current.payload) : null, after: payload });
      const key = `shoot-review:${row.id}:${row.edit_revision}`;
      const message = current ? 'Shoot submission updated' : 'Shoot submitted for review';
      await notifyAdmins(store, key, message, payload.title, now);
      if (reviewing) await notify(store, submitter, key, 'Reviewer updated your shoot submission', payload.title, now);
      const reviewers = await store.all(`SELECT e.id FROM employees e JOIN role_permissions r ON r.role = e.permission_role
        WHERE e.is_admin = 0 AND e.archived = 0 AND e.deactivated = 0 AND e.id <> ?
          AND e.company IN (?, 'both') AND r.permission = 'review-shoots'`, actor.id, company);
      for (const reviewer of reviewers) await notify(store, reviewer.id, key, message, payload.title, now);
      return { ...present(row), warning };
    });
  }

  function decide(body, actor, now) {
    if (!['approved', 'declined'].includes(body.status)) throw new RequestError('Choose approve or decline.');
    return db.transaction(async (store) => {
      if (!await roleAllows(store, actor, 'review-shoots')) throw new RequestError('You do not have shoot review permission.', 403);
      const record = await store.get('SELECT * FROM shoot_submissions WHERE id = ?', idValue(body.id));
      const reviewer = await store.get('SELECT company, is_admin FROM employees WHERE id = ? AND archived = 0 AND deactivated = 0', actor.id);
      if (!record || !reviewer || !allowed(reviewer, record.company)) throw new RequestError('Shoot submission not found.', 404);
      if (record.status !== 'pending') throw new RequestError('This shoot has already been reviewed.', 409);
      if (record.created_by === actor.id && !actor.is_admin) throw new RequestError('Another reviewer must review your submission.', 403);
      checkEditRevision(body, record, RequestError);
      const reason = body.status === 'declined' ? text(body.reason, 'reason for declining', 350) : optional(body.reason, 'review note', 350);
      const payload = JSON.parse(record.payload);
      if (body.status === 'approved' && Date.parse(payload.endAt) <= now) throw new RequestError('Ask the employee to reschedule the submission before approval.', 409);
      const task = body.status === 'approved' ? await saveTask({ ...payload, acknowledgedConflicts: body.acknowledgedConflicts }, actor, now,
        { transactionStore: store, submission: record }) : null;
      const decided = await store.get(`UPDATE shoot_submissions SET status = ?, decided_by = ?, decided_at = ?, decision_note = ?, task_id = ?,
        updated_at = ?, edit_revision = edit_revision + 1 WHERE id = ? RETURNING *`, body.status, actor.id, now, reason, task?.id ?? null, now, record.id);
      await recordBusinessAudit(store, actor.id, 'shoot submission', record.id, body.status, now, { company: record.company, taskId: task?.id, reason });
      await notify(store, record.created_by, `shoot-decision:${record.id}`, `Shoot submission ${body.status}`, payload.title, now, task?.id ?? null);
      return present(decided);
    });
  }

  return { preview, list, save, decide };
}
