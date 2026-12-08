import { financeCompanyAccess } from './workspace-ledger.js';
import { checkEditRevision } from './edit-revision.js';
import { activeProfilePhoto } from './profile-photos.js';
import { canManage, reviewScopeBindings, reviewTaskScopeSql, roleAllows } from './scoped-access.js';
import { can } from './delegation.js';
import { projectAccessSql } from './project-access.js';
import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { mkdir, open, rm } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { accountSetupRequired, authenticatedEmployee } from './accounts.js';
import { recordBusinessAudit } from './studio-notices.js';

const MiB = 1024 * 1024;
const maxFileBytes = 10 * MiB;
const day = 86_400_000;
const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' };
const purposes = {
  task: 'tasks', client: 'clients', expense: 'expenses', profile: 'employees',
};
export const isFileIdentifier = (id) => typeof id === 'string' && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
export const fileStoragePath = (database, directory) => resolve(directory || join(dirname(database), basename(database) + '.files'));
export const attachmentPath = (directory, id) => {
  if (!isFileIdentifier(id)) throw new Error('Invalid attachment identifier.');
  return join(directory, id);
};

class FileError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function mediaFor(content) {
  if (content.length >= 24 && content.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) && content.toString('ascii', 12, 16) === 'IHDR') {
    return ['image/png', '.png'];
  }
  if (content.length >= 4 && content.subarray(0, 3).equals(Buffer.from([255, 216, 255])) && content.at(-2) === 255 && content.at(-1) === 217) {
    return ['image/jpeg', '.jpg'];
  }
  if (content.length >= 10 && /^%PDF-[12]\.\d/.test(content.toString('ascii', 0, 8)) && content.subarray(-1024).includes(Buffer.from('%%EOF'))) {
    return ['application/pdf', '.pdf'];
  }
  throw new FileError('Choose a valid PNG, JPEG or PDF file.', 415);
}

function filename(input, extension) {
  const name = input.normalize('NFKC').replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, ' ').trim();
  const stem = (name.replace(/\.[^.]+$/, '').trim().slice(0, 100) || 'Attachment');
  return stem + extension;
}

function respond(res, status, body) {
  res.writeHead(status, { ...privateHeaders, 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

function verifyMutation(req, siteOrigin) {
  const origin = req.headers.origin;
  if (origin) {
    try {
      const url = new URL(origin);
      if (siteOrigin ? url.origin === siteOrigin : url.host === req.headers.host && ['http:', 'https:'].includes(url.protocol)) return;
    } catch {
      // Reject invalid or foreign browser origins.
    }
    throw new FileError('Submit this request from the workspace.', 403);
  }
  if (req.headers['sec-fetch-site'] && req.headers['sec-fetch-site'] !== 'same-origin') {
    throw new FileError('Submit this request from the workspace.', 403);
  }
}

// Keep studio evidence in the established private file store and its backup manifest.
const evidenceKinds = {
  'cash-evidence': { storage: 'expense', table: 'studio_cash_entries' },
  'equipment-evidence': { storage: 'task', table: 'studio_equipment_checkouts' },
  'attendance-evidence': { storage: 'client', table: 'studio_clock_attempts' },
};
const evidenceKindFor = (item) => item.record_id < 0 && Object.keys(evidenceKinds)
  .find((key) => evidenceKinds[key].storage === item.kind);

async function allowEvidence(store, actor, kind, record, mode) {
  if (!Number.isSafeInteger(record) || record < 1 || record > 2147483647) throw new FileError('File record not found.', 404);
  const { storage, table } = evidenceKinds[kind];
  const item = await store.get(`SELECT * FROM ${table} WHERE id=?`, record);
  const allowed = item && (actor.is_admin || (kind === 'cash-evidence'
    ? financeCompanyAccess(actor, item.company) && await roleAllows(store, actor, 'manage-finance')
    : (kind === 'equipment-evidence' ? item.lead_id : item.employee_id) === actor.id));
  if (!allowed) throw new FileError('File record not found.', 404);
  const finalized = kind === 'cash-evidence' ? item.reconciled_at || item.voided_at :
    kind === 'equipment-evidence' ? item.inspected_at : await store.get(`SELECT 1 FROM studio_exception_links l JOIN hr_requests r
      ON l.request_id=r.id WHERE l.attempt_id=? AND r.status='approved'`, record);
  if (mode !== 'read' && finalized) throw new FileError('Finalized evidence is retained with its record.', 409);
  return { kind: storage, record: -record, project: null };
}

async function allow(store, actor, kind, record, mode) {
  if (!Number.isSafeInteger(record) || record <= 0) throw new FileError('File record not found.', 404);
  if (kind === 'project') {
    if (!await canManage(store, actor, 'manage-attachments', 'project', record)) throw new FileError('File record not found.', 404);
    const project = await store.get('SELECT client_id FROM projects WHERE id = ?', record);
    return { kind: 'client', record: project.client_id, project: record };
  }
  if (!Object.hasOwn(purposes, kind) ||
      (kind === 'client' && !await canManage(store, actor, 'manage-attachments', 'client', record))) throw new FileError('File record not found.', 404);
  if (kind === 'profile' && !actor.is_admin && actor.id !== record) throw new FileError('File record not found.', 404);
  if (kind === 'task' && !actor.is_admin && !await store.get('SELECT 1 FROM task_assignments WHERE task_id = ? AND employee_id = ?', record, actor.id)) {
    throw new FileError('File record not found.', 404);
  }
  const item = await store.get('SELECT * FROM ' + purposes[kind] + ' WHERE id = ?', record);
  if (!item || (kind === 'profile' && item.archived)) throw new FileError('File record not found.', 404);
  if (kind === 'expense' && (!financeCompanyAccess(actor, item.company) || !await roleAllows(store, actor, 'manage-finance'))) {
    throw new FileError('File record not found.', 404);
  }
  if (kind === 'expense' && item.locked_at && mode === 'remove') throw new FileError('Reconciled receipts stay in the audit record.', 409);
  if (mode === 'upload' && kind === 'task' && (item.is_open || item.completed_at || item.shoot_status !== 'booked')) {
    throw new FileError('Attachments can only be added to active tasks.', 409);
  }
  return { kind, record, project: null };
}

function nameForHeaders(name) {
  return 'attachment; filename="attachment' + name.match(/\.[a-z]+$/)?.[0] + '"; filename*=UTF-8\'\'' +
    encodeURIComponent(name).replace(/['()*]/g, (character) => '%' + character.charCodeAt(0).toString(16).toUpperCase());
}

export function createLocalFiles(db, { directory, siteOrigin, retentionDays = 30, studioFiles = false }) {
  if (!Number.isInteger(retentionDays) || retentionDays < 7 || retentionDays > 3650) {
    throw new Error('FILE_RETENTION_DAYS must be between 7 and 3650 days.');
  }

  let activeUploads = 0;
  const access = (store, actor, kind, record, mode) => studioFiles && Object.hasOwn(evidenceKinds, kind) ?
    allowEvidence(store, actor, kind, record, mode) : allow(store, actor, kind, record, mode);
  const accessStored = (store, actor, item, mode) => {
    const evidence = studioFiles && evidenceKindFor(item);
    return evidence ? access(store, actor, evidence, -item.record_id, mode) :
      allow(store, actor, item.project_id ? 'project' : item.kind, item.project_id ?? item.record_id, mode);
  };

  async function upload(req, actor, kind, record, now) {
    await access(db, actor, kind, record, 'upload');
    if (req.headers['content-type'] !== 'application/octet-stream') throw new FileError('Use a binary file upload.', 415);
    const maximum = kind === 'profile' ? 3 * MiB : maxFileBytes;
    if (!/^\d+$/.test(req.headers['content-length'] ?? '')) throw new FileError('A file size is required.', 411);
    const declared = Number(req.headers['content-length']);
    if (declared < 1 || declared > maximum) throw new FileError('The uploaded file is too large or empty.', 413);
    let originalName;
    try { originalName = decodeURIComponent(req.headers['x-file-name'] ?? 'Attachment'); }
    catch { throw new FileError('Choose a file with a valid name.', 400); }
    if (originalName.length > 250) throw new FileError('Use a file name shorter than 250 characters.', 400);
    const chunks = [];
    let bytes = 0;
    for await (const chunk of req) {
      bytes += chunk.length;
      if (bytes > maximum) throw new FileError('The uploaded file is too large.', 413);
      chunks.push(chunk);
    }
    if (bytes !== declared) throw new FileError('The file upload was incomplete.', 400);
    const payload = Buffer.concat(chunks, bytes);
    const [media, extension] = mediaFor(payload);
    if (['profile','equipment-evidence'].includes(kind) && media === 'application/pdf') {
      throw new FileError('Choose a PNG or JPEG photo.', 415);
    }
    const displayName = filename(originalName, extension);
    const digest = createHash('sha256').update(payload).digest('hex');
    const id = randomUUID();
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const path = attachmentPath(directory, id);
    const handle = await open(path, 'wx', 0o600);
    try {
      try {
        await handle.writeFile(payload);
        await handle.sync();
      } finally {
        await handle.close();
      }
      return await db.transaction(async (store) => {
        const current = await store.get('SELECT id FROM employees WHERE id = ? AND archived = 0 AND deactivated = 0', actor.id);
        if (!current) throw new FileError('Sign in to manage attachments.', 401);
        const target = await access(store, actor, kind, record, 'upload');
        const existing = await store.get(`SELECT COUNT(*) AS count FROM private_files WHERE kind = ? AND record_id = ?
          AND project_id IS ? AND removed_at IS NULL`, target.kind, target.record, target.project);
        if (existing.count >= 20) throw new FileError('Remove an old attachment before adding another. Each record supports 20 files.', 409);
        const file = await store.get(`
          INSERT INTO private_files(id,kind,record_id,uploaded_by,name,media_type,byte_length,sha256,created_at,project_id)
          VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING id, name, media_type, byte_length, created_at
        `, id, target.kind, target.record, actor.id, displayName, media, bytes, digest, now, target.project);
        await recordBusinessAudit(store, actor.id, 'attachment', record, 'file uploaded', now, { id, kind, name: displayName, bytes });
        return file;
      });
    } catch (error) {
      await rm(path, { force: true });
      throw error;
    }
  }

  async function fileFor(actor, id) {
    const item = isFileIdentifier(id) && await db.get('SELECT * FROM private_files WHERE id = ? AND removed_at IS NULL', id);
    if (!item) throw new FileError('Attachment not found.', 404);
    if (item.record_id < 0) {
      await accessStored(db, actor, item, 'read');
      return item;
    }
    if (item.kind === 'client' && !actor.is_admin) {
      if (await canManage(db, actor, 'manage-attachments', item.project_id ? 'project' : 'client', item.project_id ?? item.record_id)) return item;
      const linked = await db.get(`
        SELECT 1 FROM project_resources r JOIN projects p ON p.id = r.project_id
        WHERE r.file_id = ? AND r.removed_at IS NULL AND ${projectAccessSql}
      `, item.id, actor.id);
      if (!linked) throw new FileError('Attachment not found.', 404);
    } else {
      const taskReview = item.kind === 'task' && !actor.is_admin && can(actor, 'review-tasks') && await db.get(`
        SELECT 1 FROM tasks t WHERE t.id = ? AND t.completion_file_id = ? AND t.work_state = 'review'
          AND NOT EXISTS (SELECT 1 FROM footage_checks WHERE task_id = t.id) AND ${reviewTaskScopeSql('t')}
      `, item.record_id, item.id, ...reviewScopeBindings(actor));
      const footageReview = item.kind === 'task' && !actor.is_admin && can(actor, 'review-footage') && await db.get(`
        SELECT 1 FROM footage_checks f JOIN tasks t ON t.id = f.shoot_id
          WHERE f.task_id = ? AND f.screenshot_id = ? AND f.status IN ('submitted','incident') AND ${reviewTaskScopeSql('t')}
      `, item.record_id, item.id, ...reviewScopeBindings(actor));
      if (!taskReview && !footageReview) await allow(db, actor, item.kind, item.record_id, 'read');
    }
    return item;
  }

  async function remove(id, actor, now) {
    return db.transaction(async (store) => {
      const item = isFileIdentifier(id) && await store.get('SELECT * FROM private_files WHERE id = ? AND removed_at IS NULL', id);
      if (!item) throw new FileError('Attachment not found.', 404);
      await accessStored(store, actor, item, 'remove');
      if (!actor.is_admin && item.kind === 'task' && item.uploaded_by !== actor.id) throw new FileError('Only the uploader or an administrator can remove this attachment.', 403);
      if (await store.get('SELECT 1 FROM tasks WHERE completion_file_id = ?', id)) {
        throw new FileError('This attachment is retained with a reviewed completion.', 409);
      }
      if (await store.get('SELECT 1 FROM project_resources WHERE file_id = ? AND removed_at IS NULL', id)) {
        throw new FileError('Remove the linked project resources before removing this attachment.', 409);
      }
      if (item.kind === 'profile') await store.run('UPDATE employees SET active_photo_id = NULL WHERE id = ? AND active_photo_id = ?', item.record_id, id);
      await store.run('UPDATE private_files SET removed_at = ?, removed_by = ? WHERE id = ?', now, actor.id, id);
      await recordBusinessAudit(store, actor.id, 'attachment', Math.abs(item.record_id), 'file removed', now,
        { id, kind: evidenceKindFor(item) || item.kind, name: item.name });
      return { ok: true };
    });
  }

  async function rename(req, actor, id, now) {
    if (!(req.headers['content-type'] || '').startsWith('application/json')) throw new FileError('Send attachment details as JSON.', 415);
    const chunks = [];
    let size = 0;
    for await (const part of req) {
      size += part.length;
      if (size > 2048) throw new FileError('Attachment details are too large.', 413);
      chunks.push(part);
    }
    let body;
    try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new FileError('Send a valid attachment name.', 400); }
    if (!body || typeof body.name !== 'string' || !body.name.trim() || body.name.length > 100) throw new FileError('Use up to 100 characters for the attachment name.', 400);
    return db.transaction(async (store) => {
      const current = await store.get('SELECT * FROM private_files WHERE id = ? AND removed_at IS NULL', id);
      if (!current) throw new FileError('Attachment not found.', 404);
      await accessStored(store, actor, current, current.record_id < 0 ? 'rename' : 'read');
      if (current.kind === 'task' && !actor.is_admin && current.uploaded_by !== actor.id) throw new FileError('Only the uploader or an administrator can rename this attachment.', 403);
      checkEditRevision(body, current, FileError);
      const name = filename(body.name, current.name.match(/\.[a-z]+$/)?.[0] ?? '');
      const after = await store.get('UPDATE private_files SET name=?, edit_revision=edit_revision+1 WHERE id=? RETURNING id, name, edit_revision', name, id);
      const company = current.kind === 'expense' ? (await store.get('SELECT company FROM expenses WHERE id = ?', current.record_id))?.company :
        current.kind === 'task' ? (await store.get('SELECT company FROM tasks WHERE id = ?', current.record_id))?.company : null;
      await recordBusinessAudit(store, actor.id, 'attachment', Math.abs(current.record_id), 'file renamed', now,
        { id, kind: evidenceKindFor(current) || current.kind, company, before: current.name, after: name });
      return after;
    });
  }

  async function serve(req, res, url) {
    const now = Date.now();
    const actor = await authenticatedEmployee(db, req, now);
    if (!actor) throw new FileError('Sign in to access attachments.', 401);
    const { pathname: path, searchParams: query } = url;
    if (accountSetupRequired(actor)) {
      const ownProfileList = path === '/api/files' && query.get('kind') === 'profile' && Number(query.get('record')) === actor.id;
      const requestedFile = path.match(/^\/api\/files\/([a-f0-9-]{36})$/)?.[1];
      const ownProfileFile = requestedFile && await db.get(
        "SELECT 1 FROM private_files WHERE id = ? AND kind = 'profile' AND record_id = ? AND removed_at IS NULL", requestedFile, actor.id);
      if (actor.password_change_required || (!ownProfileList && !ownProfileFile)) {
        throw new FileError('Complete account setup before opening attachments.', 428);
      }
    }
    if (['POST', 'PATCH', 'DELETE'].includes(req.method)) verifyMutation(req, siteOrigin);
    if (path === '/api/files') {
      const kind = query.get('kind');
      const record = Number(query.get('record'));
      if (req.method === 'GET') {
        const target = await access(db, actor, kind, record, 'read');
        respond(res, 200, await db.all(`
          SELECT id, name, media_type, byte_length, created_at, uploaded_by, edit_revision FROM private_files
          WHERE kind = ? AND record_id = ? AND project_id IS ? AND removed_at IS NULL ORDER BY created_at DESC
        `, target.kind, target.record, target.project));
        return;
      }
      if (req.method === 'POST') {
        if (activeUploads >= 4) throw new FileError('Other uploads are finishing. Try in a moment.', 429);
        activeUploads++;
        try {
          respond(res, 201, await upload(req, actor, kind, record, now));
        } finally {
          activeUploads--;
        }
        return;
      }
    }
    const id = path.slice('/api/files/'.length);
    if (isFileIdentifier(id) && req.method === 'PATCH') {
      respond(res, 200, await rename(req, actor, id, now));
      return;
    }
    if (isFileIdentifier(id) && req.method === 'DELETE') {
      respond(res, 200, await remove(id, actor, now));
      return;
    }
    const avatar = path.match(/^\/api\/avatars\/(\d{1,10})\/([a-f0-9-]{36})$/);
    if ((avatar || isFileIdentifier(id)) && ['GET', 'HEAD'].includes(req.method)) {
      const item = avatar ? await activeProfilePhoto(db, actor, Number(avatar[1]), avatar[2]) : await fileFor(actor, id);
      if (!item) throw new FileError('Profile photo not found.', 404);
      const inline = Boolean(avatar || (query.get('preview') === '1' && (item.kind === 'profile' || evidenceKindFor(item) === 'equipment-evidence'))) &&
        ['image/png', 'image/jpeg'].includes(item.media_type);
      const file = await open(attachmentPath(directory, item.id), constants.O_RDONLY | (constants.O_NOFOLLOW || 0));
      try {
        const info = await file.stat();
        if (!info.isFile() || info.size !== item.byte_length) throw new FileError('The stored attachment requires administrator review.', 409);
        res.writeHead(200, { ...privateHeaders, 'Content-Type': inline ? item.media_type : 'application/octet-stream',
          'Content-Disposition': inline ? 'inline' : nameForHeaders(item.name), 'Content-Length': info.size });
        if (req.method === 'HEAD') res.end();
        else await pipeline(file.createReadStream({ autoClose: false }), res);
      } finally {
        await file.close();
      }
      return;
    }
    throw new FileError('Attachment route not found.', 404);
  }

  async function prune(now = Date.now()) {
    const policy = await db.get('SELECT removed_file_days FROM hr_settings WHERE id = 1');
    const files = await db.all('SELECT id FROM private_files WHERE removed_at < ? AND purged_at IS NULL LIMIT 100',
      now - (policy?.removed_file_days ?? retentionDays) * day);
    for (const file of files) {
      await rm(attachmentPath(directory, file.id), { force: true });
      await db.run('UPDATE private_files SET purged_at = ? WHERE id = ? AND purged_at IS NULL', now, file.id);
    }
  }

  return { serve, prune };
}
