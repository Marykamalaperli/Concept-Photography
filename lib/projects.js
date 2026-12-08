import { belongsToCompany, operatingCompanies } from '../public/companies.js';
import { checkEditRevision } from './edit-revision.js';
import { canManage, hasProjectAccess, inScope, projectScopeSql } from './scoped-access.js';
import { projectAccessSql } from './project-access.js';
import { dayLength, studioDay } from './hr-policy.js';
import { isFileIdentifier } from './local-files.js';
import { recordBusinessAudit } from './studio-notices.js';

export function installProjectSchema(db) {
  db.exec('BEGIN IMMEDIATE');
  try {
    db.exec(`
      ALTER TABLE payments ADD COLUMN category TEXT NOT NULL DEFAULT 'Shoot payment';
      ALTER TABLE clients ADD COLUMN postal_address TEXT;
      ALTER TABLE clients ADD COLUMN category TEXT;
      CREATE TABLE projects (
        id INTEGER PRIMARY KEY, client_id INTEGER NOT NULL REFERENCES clients(id), name TEXT NOT NULL,
        category TEXT NOT NULL, description TEXT, created_at INTEGER NOT NULL
      ) STRICT;
      CREATE INDEX client_projects ON projects(client_id, name);
      ALTER TABLE tasks ADD COLUMN project_id INTEGER REFERENCES projects(id);
      CREATE INDEX task_project ON tasks(project_id, start_at);
      CREATE TABLE project_resources (
        id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL REFERENCES projects(id),
        kind TEXT NOT NULL CHECK(kind IN ('document','reference','delivery')), title TEXT NOT NULL,
        url TEXT, file_id TEXT REFERENCES private_files(id), added_at INTEGER NOT NULL, removed_at INTEGER,
        CHECK((url IS NULL) != (file_id IS NULL))
      ) STRICT;
      CREATE INDEX project_resource_list ON project_resources(project_id, removed_at);
      PRAGMA user_version = 16;
    `);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createProjects(db, { RequestError, idValue, text, optional, advanced = false }) {
  const visible = (actor) => hasProjectAccess(actor)
    ? { sql: '(' + projectAccessSql + ' OR ' + projectScopeSql + ')', args: [actor.id, actor.id, actor.id] }
    : { sql: projectAccessSql, args: [actor.id] };

  function listed(actor) {
    const scope = visible(actor);
    return db.all(`
      SELECT p.id, p.client_id, p.name, p.category, p.company, p.edit_revision, c.name AS client_name FROM projects p JOIN clients c ON c.id = p.client_id
      ${actor.is_admin ? '' : 'WHERE ' + scope.sql} ORDER BY p.name, p.id
    `, ...(actor.is_admin ? [] : scope.args));
  }

  async function readProject(store, id, actor) {
    const scope = visible(actor);
    const row = await store.get(`
      SELECT p.*, c.name AS client_name FROM projects p JOIN clients c ON c.id = p.client_id
      WHERE p.id = ? ${actor.is_admin ? '' : 'AND ' + scope.sql}
    `, idValue(id), ...(actor.is_admin ? [] : scope.args));
    if (!row) throw new RequestError('Project not found.', 404);
    return row;
  }

  async function report(body, actor) {
    const project = await readProject(db, body.id, actor);
    const [financial, editable, resourcesEditable, attachments] = await Promise.all(
      ['view-project-reports', 'edit-projects', 'manage-resources', 'manage-attachments'].map((permission) =>
        canManage(db, actor, permission, 'project', project.id)));
    const clientFiles = actor.is_admin || (attachments && Boolean(await inScope(db, actor, 'client', project.client_id)));
    const [shoots, participants, resources, payments, files, expenses] = await Promise.all([
      db.all(`
        SELECT s.id, s.title, s.start_at, s.estimate, s.location, s.completed_at, s.shoot_status
          ${financial ? ', s.income_paise, s.payment_due_on' : ''}
        FROM tasks s WHERE s.project_id = ? AND s.category = 'Photo shoot' ORDER BY s.start_at
      `, project.id),
      db.all(`
        SELECT s.id AS shoot_id, a.employee_id, e.name, t.category, a.employee_id = t.employee_id AS is_lead
        FROM tasks t JOIN task_assignments a ON a.task_id = t.id JOIN employees e ON e.id = a.employee_id
        JOIN tasks s ON s.id = COALESCE(t.parent_shoot_id, t.id) WHERE s.project_id = ?
        ORDER BY e.name
      `, project.id),
      db.all(`
        SELECT r.id, r.title, r.kind, r.url, r.file_id, r.edit_revision, f.name AS file_name FROM project_resources r
        LEFT JOIN private_files f ON f.id = r.file_id AND f.removed_at IS NULL
        WHERE r.project_id = ? AND r.removed_at IS NULL AND (r.file_id IS NULL OR f.id IS NOT NULL) ORDER BY r.id DESC
      `, project.id),
      financial ? db.all(`
        SELECT k.* FROM payments k JOIN tasks s ON s.id = k.task_id WHERE s.project_id = ? ${advanced ? 'AND k.voided_at IS NULL' : ''} ORDER BY paid_on DESC, id DESC
      `, project.id) : [],
      resourcesEditable ? db.all(`
        SELECT id, name FROM private_files WHERE kind = 'client' AND record_id = ? AND removed_at IS NULL
          AND (project_id = ? OR (project_id IS NULL AND ?)) ORDER BY created_at DESC
      `, project.client_id, project.id, Number(clientFiles)) : [],
      financial ? db.all(`SELECT e.* FROM expenses e WHERE ${advanced ? 'e.voided_at IS NULL AND' : ''} (e.project_id = ? OR (e.project_id IS NULL AND EXISTS
        (SELECT 1 FROM tasks t WHERE t.id = e.shoot_id AND t.project_id = ?))) ORDER BY e.spent_on DESC, e.id DESC`, project.id, project.id) : [],
    ]);
    const dates = new Set(shoots.filter((row) => row.shoot_status === 'booked').flatMap((row) => {
      const end = row.start_at + row.estimate * 60_000 - 1;
      const first = studioDay(row.start_at);
      const last = studioDay(end);
      return last === first ? [first] : [first, studioDay(row.start_at + dayLength)];
    }));
    const received = payments.reduce((total, row) => total + row.amount_paise, 0);
    const booked = shoots.reduce((total, row) => total + (row.shoot_status === 'cancelled' ?
      payments.filter((p) => p.task_id === row.id).reduce((subtotal, p) => subtotal + p.amount_paise, 0) : row.income_paise ?? 0), 0);
    return { project, shoots, participants, resources, files, access: { editable, resourcesEditable, attachments }, days: dates.size, ...(financial ? { payments, received, booked, outstanding: booked - received, expenses,
      spent: expenses.reduce((total, entry) => total + entry.amount_paise, 0) } : {}) };
  }

  function save(body, actor, now) {
    const name = text(body.name, 'project name');
    const category = text(body.category, 'project category');
    const description = optional(body.description, 'project notes', 1600);
    return db.transaction(async (store) => {
      const prior = body.id ? await readProject(store, body.id, actor) : null;
      const client = prior?.client_id ?? idValue(body.clientId);
      const allowed = prior ? await canManage(store, actor, 'edit-projects', 'project', prior.id) :
        await canManage(store, actor, 'create-projects', 'client', client);
      if (!allowed) throw new RequestError('This action is outside your project access.', 403);
      checkEditRevision(body, prior, RequestError);
      const company = Object.hasOwn(body, 'company') ? body.company || null : prior?.company ?? null;
      if (company && (!operatingCompanies.includes(company) || !actor.is_admin && company !== prior?.company && !belongsToCompany(actor.company, company))) {
        throw new RequestError('Choose a company assigned to your account.');
      }
      if (prior && prior.company !== company && await store.get(`SELECT 1 FROM tasks WHERE project_id = ? AND company IS NOT NULL AND company IS NOT ?
        UNION ALL SELECT 1 FROM expenses WHERE project_id = ? AND company IS NOT NULL AND company IS NOT ?`, prior.id, company, prior.id, company)) {
        throw new RequestError('Review the company on linked shoots and expenses before changing this project’s company.', 409);
      }
      if (!await store.get('SELECT 1 FROM clients WHERE id = ?', client)) throw new RequestError('Choose an existing client.');
      const row = prior
        ? await store.get('UPDATE projects SET name=?, category=?, description=?, company=?, edit_revision=edit_revision+1 WHERE id=? RETURNING *', name, category, description, company, prior.id)
        : await store.get('INSERT INTO projects(client_id,name,category,description,created_at,company) VALUES (?,?,?,?,?,?) RETURNING *', client, name, category, description, now, company);
      await recordBusinessAudit(store, actor.id, 'project', row.id, prior ? 'project updated' : 'project added', now,
        { company, before: prior, after: row });
      return row;
    });
  }

  function resource(body, actor, now) {
    return db.transaction(async (store) => {
      if (!await canManage(store, actor, 'manage-resources', 'project', idValue(body.projectId))) {
        throw new RequestError('This action is outside your project resource access.', 403);
      }
      const project = await readProject(store, body.projectId, actor);
      const prior = body.id ? await store.get('SELECT * FROM project_resources WHERE id=? AND project_id=? AND removed_at IS NULL', idValue(body.id), project.id) : null;
      if (body.id && !prior) throw new RequestError('Resource not found.', 404);
      checkEditRevision(body, prior, RequestError);
      if (body.remove === true) {
        const deleted = await store.get('UPDATE project_resources SET removed_at = ? WHERE id = ? AND project_id = ? AND removed_at IS NULL RETURNING id',
          now, idValue(body.id), project.id);
        if (!deleted) throw new RequestError('Resource not found.', 404);
        await recordBusinessAudit(store, actor.id, 'project resource', deleted.id, 'resource removed', now, { projectId: project.id, company: project.company, before: prior });
        return { ok: true };
      }
      const title = text(body.title, 'resource title');
      if (!['document','reference','delivery'].includes(body.kind)) throw new RequestError('Choose a resource type.');
      const urlInput = optional(body.url, 'resource link', 2048);
      const fileId = body.fileId || null;
      if (Boolean(urlInput) === Boolean(fileId)) throw new RequestError('Choose either a link or an uploaded document.');
      let url = null;
      if (urlInput) {
        try {
          const parsed = new URL(urlInput);
          if (parsed.protocol !== 'https:' || parsed.username || parsed.password) throw new Error();
          url = parsed.href;
        } catch {
          throw new RequestError('Enter a valid HTTPS resource link.');
        }
      }
      if (fileId && fileId !== prior?.file_id && (!isFileIdentifier(fileId) || !await store.get(`
        SELECT 1 FROM private_files WHERE id = ? AND kind = 'client' AND record_id = ? AND removed_at IS NULL
          AND (project_id = ? OR (project_id IS NULL AND ?))
      `, fileId, project.client_id, project.id, Number(actor.is_admin ||
        (await canManage(store, actor, 'manage-attachments', 'client', project.client_id)))))) throw new RequestError('Choose a file uploaded for this client.');
      const row = prior ? await store.get(`UPDATE project_resources SET kind=?, title=?, url=?, file_id=?, edit_revision=edit_revision+1
        WHERE id=? RETURNING *`, body.kind, title, url, fileId, prior.id) : await store.get(`
        INSERT INTO project_resources(project_id,kind,title,url,file_id,added_at) VALUES (?,?,?,?,?,?) RETURNING *
      `, project.id, body.kind, title, url, fileId, now);
      await recordBusinessAudit(store, actor.id, 'project resource', row.id, prior ? 'resource updated' : 'resource added', now, { projectId: project.id, company: project.company, before: prior, after: row });
      return row;
    });
  }

  return { listed, report, save, resource };
}
