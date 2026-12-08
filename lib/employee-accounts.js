import { randomBytes } from 'node:crypto';
import { accountStatusSql, employeeCodeSql } from './account-schema.js';
import { hashPassword, passwordMatches, sessionFields, validPassword } from './accounts.js';
import { staffRoles } from './staff-roles.js';
import { recordBusinessAudit } from './studio-notices.js';
import { companyNames } from '../public/companies.js';
import { checkEditRevision } from './edit-revision.js';
import { validDay } from './hr-policy.js';

export const staffDirectoryFields = `${sessionFields.join(', ')}, password_hash IS NOT NULL AS has_login,
  ${employeeCodeSql} AS employee_code, ${accountStatusSql} AS account_status, department, postal_address,
  emergency_contact, employment_type, employment_status, supervisor_id, assigned_location, last_sign_in_at, edit_revision`;

const statuses = ['active', 'suspended', 'deactivated', 'archived'];
const employmentStatuses = ['employed', 'on-leave', 'departed'];
const employmentTypes = ['Full-time', 'Part-time', 'Contract', 'Intern', 'Other'];

export function createEmployeeAccounts(db, { RequestError, adminOnly, endShift, idValue, text, optional, email, phone }) {
  async function audit(store, actor, subject, action, now) {
    await recordBusinessAudit(store, actor.id, 'employee account', subject, action, now);
  }

  async function findStaff(store, value) {
    const staff = await store.get(`SELECT ${staffDirectoryFields} FROM employees WHERE id = ? AND archived = 0`, idValue(value));
    if (!staff) throw new RequestError('Employee not found.', 404);
    if (staff.is_admin) throw new RequestError('Manage the primary administrator from My profile.', 403);
    return staff;
  }

  async function revoke(store, id, integrations = false) {
    await store.run('DELETE FROM auth_sessions WHERE employee_id = ?', id);
    if (integrations) {
      await store.run('DELETE FROM calendar_feeds WHERE employee_id = ?', id);
      await store.run('DELETE FROM push_subscriptions WHERE employee_id = ?', id);
    }
  }

  function credential(value) {
    if (!validPassword(value)) throw new RequestError('Use 12 to 128 characters without control characters.');
    return hashPassword(value);
  }

  async function uniqueEmail(store, address, id) {
    if (await store.get('SELECT 1 FROM employees WHERE email = ? AND id != ?', address, id ?? 0)) {
      throw new RequestError('That email is already in use.', 409);
    }
  }

  async function uniqueCode(store, supplied, id) {
    const used = (code) => store.get(`SELECT 1 FROM employees WHERE ${employeeCodeSql} = ? COLLATE NOCASE AND id != ?`, code, id ?? 0);
    if (supplied) {
      const code = text(supplied, 'employee ID', 24).toUpperCase();
      if (!/^[A-Z0-9][A-Z0-9_-]*$/.test(code)) throw new RequestError('Use letters, numbers, hyphens or underscores for the employee ID.');
      if (/^CP-\d{5,}$/.test(code)) {
        const existing = await store.get('SELECT id FROM employees WHERE id = ?', id ?? 0);
        if (!existing || code !== 'CP-' + String(existing.id).padStart(5, '0')) {
          throw new RequestError('Choose a custom ID outside the CP-00000 sequence.');
        }
      }
      if (await used(code)) throw new RequestError('That employee ID is already in use.', 409);
      return code;
    }
    let code;
    do {
      code = 'CP-' + randomBytes(5).toString('hex').toUpperCase();
    } while (/^CP-\d+$/.test(code) || await used(code));
    return code;
  }

  async function save(body, actor, now, assignShift) {
    const name = text(body.name, 'full name');
    const address = email(body.email);
    const updatedHash = body.password ? await credential(body.password) : null;
    return db.transaction(async (store) => {
      const existing = body.id ? await findStaff(store, body.id) : null;
      checkEditRevision(body, existing, RequestError);
      const company = body.company === undefined ? existing?.company ?? null : body.company === '' && existing?.company === null ? null : body.company;
      if (company !== null && (typeof company !== 'string' || !Object.hasOwn(companyNames, company))) throw new RequestError('Choose an employee company.');
      if (!existing && !updatedHash || existing && !existing.has_login && !updatedHash) {
        throw new RequestError('Set or generate an initial password.');
      }
      if (existing?.account_status === 'archived') throw new RequestError('Restore this employee before editing their account.', 409);
      await uniqueEmail(store, address, existing?.id);
      const code = body.employeeCode || !existing ? await uniqueCode(store, body.employeeCode, existing?.id) : existing.employee_code;
      const pick = (key, column, field, limit) => Object.hasOwn(body, key) ? optional(body[key], field, limit) : existing?.[column] ?? null;
      const designation = pick('role', 'role', 'designation', 100) || 'Employee';
      const department = pick('department', 'department', 'department', 100);
      const postal = pick('postalAddress', 'postal_address', 'address', 300);
      const emergency = pick('emergencyContact', 'emergency_contact', 'emergency contact', 160);
      const location = pick('assignedLocation', 'assigned_location', 'assigned location', 120);
      const mobile = Object.hasOwn(body, 'phone') ? (body.phone ? phone(body.phone) : null) : existing?.phone ?? null;
      const date = pick('employmentStart', 'employment_start', 'joining date', 10);
      if (date && !validDay(date)) throw new RequestError('Choose a valid joining date.');
      const type = pick('employmentType', 'employment_type', 'employment type', 30);
      if (type && !employmentTypes.includes(type)) throw new RequestError('Choose an employment type.');
      const employment = body.employmentStatus ?? existing?.employment_status ?? 'employed';
      if (!employmentStatuses.includes(employment)) throw new RequestError('Choose a valid employment status.');
      const accessRole = body.accessRole ?? existing?.permission_role ?? 'General Employee';
      if (!staffRoles.includes(accessRole)) throw new RequestError('Choose an employee access role.');
      const supervisor = Object.hasOwn(body, 'supervisorId') ? (body.supervisorId ? idValue(body.supervisorId) : null) : existing?.supervisor_id ?? null;
      if (supervisor === existing?.id || supervisor && !await store.get(`
        WITH RECURSIVE managers(id) AS (
          SELECT ? UNION SELECT supervisor_id FROM employees JOIN managers ON employees.id = managers.id WHERE supervisor_id IS NOT NULL
        ) SELECT 1 FROM employees WHERE id = ? AND archived = 0 AND deactivated = 0
          AND NOT EXISTS (SELECT 1 FROM managers WHERE id = ?)
      `, supervisor, supervisor, existing?.id ?? 0)) throw new RequestError('Choose an active supervisor outside this employee’s reporting chain.');
      if (Object.hasOwn(body, 'supervisorId') && body.supervisorId && supervisor === null) throw new RequestError('Choose an active supervisor.');
      if (Object.hasOwn(body, 'requirePasswordChange') && typeof body.requirePasswordChange !== 'boolean') {
        throw new RequestError('Choose whether a first sign-in password change is required.');
      }
      const values = [name, designation, address, mobile, date, code, department, postal, emergency, type, employment, supervisor, location, accessRole, company];
      const mustChange = Number(Boolean(existing) || body.requirePasswordChange !== false);
      if (existing) {
        const updated = await store.get(`
          UPDATE employees SET name = ?, role = ?, email = ?, phone = ?, employment_start = ?, employee_code = ?,
            department = ?, postal_address = ?, emergency_contact = ?, employment_type = ?, employment_status = ?,
            supervisor_id = ?, assigned_location = ?, permission_role = ?, company = ?, edit_revision = edit_revision + 1,
            password_change_required = CASE WHEN ? IS NULL THEN password_change_required ELSE ? END,
            password_hash = COALESCE(?, password_hash)
          WHERE id = ? RETURNING ${staffDirectoryFields}
        `, ...values, updatedHash, mustChange, updatedHash, existing.id);
        const changedEmail = address !== existing.email;
        const changedRole = accessRole !== existing.permission_role;
        if (changedEmail || changedRole || updatedHash) await revoke(store, existing.id, changedEmail || Boolean(updatedHash));
        await audit(store, actor, existing.id, 'Employee profile updated', now);
        if (changedEmail) await audit(store, actor, existing.id, 'Login email changed', now);
        if (changedRole) await audit(store, actor, existing.id, 'Access role changed', now);
        if (company !== existing.company) await recordBusinessAudit(store, actor.id, 'employee account', existing.id,
          'Company assignment updated', now, { before: existing.company, after: company });
        if (updatedHash) await audit(store, actor, existing.id, 'Password reset by administrator', now);
        if (assignShift && body.employeeShift?.template) await assignShift({ ...body.employeeShift, employeeId: updated.id },actor,now,store);
        return updated;
      }
      const { total } = await store.get('SELECT COUNT(*) AS total FROM employees');
      const colors = ['peach', 'lavender', 'sage', 'sand', 'rose'];
      const added = await store.get(`
        INSERT INTO employees (name, role, email, phone, employment_start, employee_code, department, postal_address,
          emergency_contact, employment_type, employment_status, supervisor_id, assigned_location, permission_role, company,
          color, password_hash, password_change_required, profile_setup_required)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1) RETURNING ${staffDirectoryFields}
      `, ...values, colors[total % colors.length], updatedHash, mustChange);
      await recordBusinessAudit(store, actor.id, 'employee account', added.id, 'Employee created', now, { company, role: accessRole });
      if (assignShift && body.employeeShift?.template) await assignShift({ ...body.employeeShift, employeeId: added.id },actor,now,store);
      return added;
    });
  }

  function changeAccess(body, actor, now) {
    const status = body.status ?? (typeof body.active === 'boolean' ? (body.active ? 'active' : 'deactivated') : null);
    if (!statuses.includes(status)) throw new RequestError('Choose a valid account status.');
    return db.transaction(async (store) => {
      const employee = await findStaff(store, body.id);
      if (employee.account_status === status) return employee;
      if (employee.account_status === 'archived' && (status !== 'deactivated' || body.restore !== true)) {
        throw new RequestError('Restore the archived profile with access disabled before reactivating it.', 409);
      }
      if (status === 'active' && !employee.has_login) throw new RequestError('Set a password before activating this account.', 409);
      const changed = await store.get(`
        UPDATE employees SET deactivated = ?, access_state = ?, edit_revision = edit_revision + 1 WHERE id = ? RETURNING ${staffDirectoryFields}
      `, Number(status !== 'active'), ['suspended', 'archived'].includes(status) ? status : null, employee.id);
      if (status !== 'active') {
        await revoke(store, employee.id, true);
        await endShift(store, employee.id, actor.id, now);
      }
      const action = employee.account_status === 'archived' ? 'Employee restored' :
        { active: 'Employee activated', suspended: 'Employee suspended', deactivated: 'Employee deactivated', archived: 'Employee archived' }[status];
      await audit(store, actor, employee.id, action, now);
      return changed;
    });
  }

  async function resetPassword(body, actor, now) {
    const staff = await findStaff(db, body.id);
    if (staff.account_status === 'archived') throw new RequestError('Restore this employee before resetting their password.', 409);
    const current = await db.get('SELECT password_hash FROM employees WHERE id = ?', staff.id);
    if (typeof body.password === 'string' && body.password.length <= 128 && await passwordMatches(body.password, current.password_hash)) {
      throw new RequestError('Set a temporary password different from the current password.');
    }
    const hashed = await credential(body.password);
    return db.transaction(async (store) => {
      const changed = await store.run(`
        UPDATE employees SET password_hash = ?, password_change_required = 1
        WHERE id = ? AND password_hash IS ? AND COALESCE(access_state,'') != 'archived'
      `, hashed, staff.id, current.password_hash);
      if (!changed.changes) throw new RequestError('The account changed. Reopen the profile and try again.', 409);
      await revoke(store, staff.id, true);
      await audit(store, actor, staff.id, 'Password reset by administrator', now);
      return store.get(`SELECT ${staffDirectoryFields} FROM employees WHERE id = ?`, staff.id);
    });
  }

  function revokeSessions(body, actor, now) {
    return db.transaction(async (store) => {
      const staff = await findStaff(store, body.id);
      await revoke(store, staff.id);
      await audit(store, actor, staff.id, 'Employee sessions revoked', now);
      return { ok: true };
    });
  }

  const getCompany = (store) => store.get('SELECT company_name, timezone_confirmed_at, checklist_dismissed FROM installation WHERE id = 1');

  async function settings(actor) {
    const company = await getCompany(db);
    const rules = await db.get('SELECT work_start, work_end, week_off, required_minutes FROM hr_settings WHERE id = 1');
    return { company: { name: company.company_name, ...actor.is_admin && { timezoneConfirmed: Boolean(company.timezone_confirmed_at) } },
      timezone: 'Asia/Kolkata', rules };
  }

  function saveCompany(store, body, actor, now) {
    adminOnly(actor);
    const name = text(body.companyName, 'company name', 100);
    if (body.timezoneConfirmed !== true) throw new RequestError('Confirm the company timezone.');
    return store.run('UPDATE installation SET company_name = ?, timezone_confirmed_at = ? WHERE id = 1', name, now);
  }

  function companyAction(body, actor, now) {
    adminOnly(actor);
    return db.transaction(async (store) => {
      if (typeof body.checklistDismissed === 'boolean') {
        await store.run('UPDATE installation SET checklist_dismissed = ? WHERE id = 1', Number(body.checklistDismissed));
      } else {
        await saveCompany(store, body, actor, now);
        await recordBusinessAudit(store, actor.id, 'company settings', 1, 'Company profile and timezone confirmed', now);
      }
      return getCompany(store);
    });
  }

  async function confirmProfile(body, actor, now) {
    if (body.confirmPolicies !== true) throw new RequestError('Confirm that you have read the work and location rules.');
    return db.transaction(async (store) => {
      const current = await store.get(`SELECT ${sessionFields.join(', ')} FROM employees WHERE id = ? AND archived = 0 AND deactivated = 0`, actor.id);
      if (!current || current.password_change_required || !current.profile_setup_required) {
        throw new RequestError('Finish the password change before confirming the profile.', 409);
      }
      if (actor.is_admin) {
        const name = text(body.name, 'administrator name');
        const address = email(body.email);
        await uniqueEmail(store, address, actor.id);
        await store.run('UPDATE employees SET name = ?, email = ? WHERE id = ?', name, address, actor.id);
        if (address !== current.email) await audit(store, actor, actor.id, 'Login email confirmed and changed', now);
        await saveCompany(store, body, actor, now);
        await recordBusinessAudit(store, actor.id, 'company settings', 1, 'Company profile and timezone confirmed', now);
      }
      const person = await store.get(`
        UPDATE employees SET profile_setup_required = 0, policies_confirmed_at = ? WHERE id = ? RETURNING ${sessionFields.join(', ')}
      `, now, actor.id);
      await audit(store, actor, actor.id, 'Profile and work rules confirmed', now);
      return { actor: { ...person, permissions: actor.permissions } };
    });
  }

  async function updateIdentity(body, actor, now) {
    const name = text(body.name, 'name');
    const address = email(body.email);
    const current = await db.get('SELECT email, password_hash FROM employees WHERE id = ? AND deactivated = 0', actor.id);
    if (typeof body.currentPassword !== 'string' || body.currentPassword.length > 128 ||
        !await passwordMatches(body.currentPassword, current?.password_hash)) throw new RequestError('Current password is incorrect.');
    return db.transaction(async (store) => {
      await uniqueEmail(store, address, actor.id);
      const updated = await store.get(`
        UPDATE employees SET name = ?, email = ? WHERE id = ? AND email = ? AND password_hash = ? AND deactivated = 0 RETURNING id
      `, name, address, actor.id, current.email, current.password_hash);
      if (!updated) throw new RequestError('Credentials changed. Sign in again.', 409);
      if (address !== current.email) await revoke(store, actor.id, true);
      await audit(store, actor, actor.id, address === current.email ? 'Administrator profile edited' : 'Login email changed', now);
      return { signInRequired: address !== current.email };
    });
  }

  return { save, changeAccess, resetPassword, revokeSessions, settings, confirmProfile, getCompany, companyAction, updateIdentity };
}
