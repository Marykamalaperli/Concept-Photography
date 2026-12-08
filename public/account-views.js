import { appearanceField, passwordField } from './access-view.js';
import { belongsToCompany, companyLabel, companyNames } from './companies.js';
import { staffRoles } from './staff-roles.js';

const employment = { employed: 'Employed', 'on-leave': 'On leave', departed: 'Departed' };
const account = { active: 'Active', suspended: 'Suspended', deactivated: 'Deactivated', archived: 'Archived', 'credentials-needed': 'Credentials needed' };
const statusTone = { active: 'sage', suspended: 'sand', deactivated: 'neutral', archived: 'neutral', 'credentials-needed': 'sand' };
const weekDays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export function generateTemporaryPassword() {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!#%@-_=+';
  const limit = 256 - 256 % alphabet.length;
  let password = '';
  while (password.length < 24) {
    for (const byte of crypto.getRandomValues(new Uint8Array(24))) {
      if (byte < limit && password.length < 24) password += alphabet[byte % alphabet.length];
    }
  }
  return password;
}

export function createAccountViews({ e, heading, empty, tag, avatar, table, action, link, openDialog, form, day, time, today, state, actor }) {
  let filters;
  const resetFilters = () => filters = { query: '', company: '', role: '', department: '', employment: '', status: '', location: '', sort: 'name' };
  resetFilters();

  const staff = () => state().employees.filter((person) => !person.is_admin);
  const option = (value, label = value, selected = '') => `<option value="${e(value)}"${value === selected ? ' selected' : ''}>${e(label)}</option>`;
  const collection = (key, selected) => [...new Set([...staff().map((person) => person[key]), selected].filter(Boolean))]
    .sort((first, second) => first.localeCompare(second)).map((value) => option(value, value, selected)).join('');
  const choices = (entries, selected) => Object.entries(entries).map(([value, label]) => option(value, label, selected)).join('');
  const badge = (person) => tag(account[person.account_status] ?? 'Active', statusTone[person.account_status] ?? 'sage');
  const stamp = (value) => value ? e(day(value) + ' · ' + time(value)) : 'Never signed in';
  const pair = (label, value) => `<div><dt>${label}</dt><dd>${e(value || '—')}</dd></div>`;
  const button = (label, name, icon, id) => action(label, name, icon, 'secondary', id);
  const photo = (person) => button('Profile photo', 'profile-files', 'image', person.id);
  const strength = '<p class="field-note full">Use 12 or more characters. A unique passphrase or a password from your password manager works well.</p>';

  function resultList() {
    const search = filters.query.trim().toLowerCase();
    const shown = staff().filter((person) =>
      (!search || [person.name, person.email, person.employee_code, person.role, person.permission_role, companyLabel(person.company),
        ...Object.entries(companyNames).filter(([id]) => belongsToCompany(person.company, id)).map(([, name]) => name)]
        .some((value) => value?.toLowerCase().includes(search))) &&
      (!filters.company || (filters.company === 'review' ? !person.company : filters.company === 'both'
        ? person.company === 'both' : belongsToCompany(person.company, filters.company))) &&
      (!filters.role || person.permission_role === filters.role) &&
      (!filters.department || person.department === filters.department) &&
      (!filters.employment || person.employment_status === filters.employment) &&
      (!filters.status || person.account_status === filters.status) &&
      (!filters.location || person.assigned_location === filters.location));
    shown.sort((left, right) => {
      if (filters.sort === 'joining') {
        const dates = (right.employment_start || '').localeCompare(left.employment_start || '');
        if (dates) return dates;
      }
      return left.name.localeCompare(right.name);
    });
    if (!shown.length) return empty('No employees match these filters.');
    const register = table('Employee directory', ['Employee', 'Access', 'Company / Organisation', 'Department and location', 'Joined', 'Last sign-in', 'Profile'], shown.map((person) => [
      `<div class="inline">${avatar(person)}<div><strong>${e(person.name)}</strong><small>${e(person.employee_code)} · ${e(person.role)}</small><small>${e(person.email)}</small></div></div>`,
      `${badge(person)}<small>${e(person.permission_role)} · ${e(employment[person.employment_status])}</small>`,
      e(companyLabel(person.company)),
      `${e(person.department || '—')}<small>${e(person.assigned_location)}</small>`, e(person.employment_start || '—'), stamp(person.last_sign_in_at),
      button('View profile', 'employee-profile', 'user-round', person.id),
    ]));
    return `<div class="employee-table">${register}</div><ul class="employee-cards">${shown.map((person) =>
      `<li><div class="inline">${avatar(person)}<div><strong>${e(person.name)}</strong><small>${e(person.employee_code)} · ${e(person.role)}</small><small>${e(person.email)}</small></div></div>
        <div>${badge(person)}<small>${e([companyLabel(person.company), person.permission_role, person.department, person.assigned_location, employment[person.employment_status]].filter(Boolean).join(' · '))}</small>
        <small>${person.employment_start ? 'Joined ' + e(person.employment_start) + ' · ' : ''}${stamp(person.last_sign_in_at)}</small></div>
        ${button('View profile', 'employee-profile', 'user-round', person.id)}</li>`).join('')}</ul>`;
  }

  function directory() {
    const employees = staff();
    const active = employees.filter((person) => person.account_status === 'active').length;
    const toReview = employees.filter((person) => !person.company).length;
    const archived = employees.filter((person) => person.account_status === 'archived').length;
    return `${heading('Employees', 'Manage employee profiles, credentials and access.', `<div class="card-actions">
      ${button('Role permissions', 'role-permissions', 'shield')}${button('Access history', 'access-audit', 'list')}
      ${action('Add employee', 'new-employee', 'user-plus')}</div>`)}
      ${employees.length ? `<div class="employee-directory panel">
        <dl class="employee-counts"><div><dt>Active</dt><dd>${active}</dd></div><div><dt>Inactive</dt><dd>${employees.length - active - archived}</dd></div>
          <div><dt>Archived</dt><dd>${archived}</dd></div><div><dt>Company review needed</dt><dd>${toReview}</dd></div></dl>
        <div class="employee-filters">
          <label class="employee-search">Search employees<input type="search" data-directory="query" value="${e(filters.query)}" placeholder="Name, email, employee ID, role or company"></label>
          <label>Company / Organisation<select data-directory="company">${option('', 'All companies')}${choices(companyNames, filters.company)}${option('review', 'Review needed', filters.company)}</select></label>
          <label>Access role<select data-directory="role">${option('', 'All roles')}${staffRoles.map((role) => option(role, role, filters.role)).join('')}</select></label>
          <label>Department<select data-directory="department">${option('', 'All departments')}${collection('department', filters.department)}</select></label>
          <label>Employment<select data-directory="employment">${option('', 'Any employment status')}${choices(employment, filters.employment)}</select></label>
          <label>Account status<select data-directory="status">${option('', 'Any account status')}${choices(account, filters.status)}</select></label>
          <label>Assigned location<select data-directory="location">${option('', 'All locations')}${collection('assigned_location', filters.location)}</select></label>
          <label>Sort by<select data-directory="sort">${option('name', 'Name', filters.sort)}${option('joining', 'Joining date', filters.sort)}</select></label>
        </div>
        <div data-directory-results>${resultList()}</div>
      </div>` : `<section class="panel">${empty('No employees added yet. Add your first employee to begin managing your workforce.')}</section>`}`;
  }

  function filter(field) {
    const result = document.querySelector('[data-directory-results]');
    if (!result) return;
    filters[field.dataset.directory] = field.value;
    result.innerHTML = resultList();
  }

  function temporaryFields(id, allowOptOut = false) {
    return `${passwordField({ id, label: 'Initial password', newPassword: true })}
      <div class="card-actions full">
        <button type="button" class="btn secondary" data-action="generate-employee-password" data-value="${id}">Generate password</button>
        <button type="button" class="btn secondary" data-action="copy-employee-password" data-value="${id}">Copy password</button>
      </div>${strength}
      ${allowOptOut ? '<label class="employee-check full"><input type="checkbox" name="requirePasswordChange" checked> Require a password change at first sign-in</label>' :
        '<p class="field-note full">The employee will replace this password at their next sign-in.</p>'}`;
  }

  function edit(person) {
    const needsCredential = !person?.has_login;
    const supervisors = state().employees.filter((candidate) => candidate.id !== person?.id && (!candidate.deactivated || candidate.id === person?.supervisor_id));
    const role = person?.permission_role ?? 'General Employee';
    openDialog(person ? 'Edit employee' : 'Add employee',
      person ? 'Manage identity and employment details. Password resets are in Account actions.' :
        'Set up sign-in now. You can complete the remaining profile details later.',
      form('employees', `
        ${person ? `<input type="hidden" name="id" value="${person.id}"><input type="hidden" name="editRevision" value="${person.edit_revision}">` : ''}
        <label class="full">Full name<input name="name" autocomplete="off" required maxlength="100" value="${e(person?.name)}"></label>
        <label class="full">Login email<input name="email" type="email" autocomplete="off" required maxlength="254" value="${e(person?.email)}"></label>
        <label class="full">Access role<select name="accessRole">${staffRoles.map((key) => option(key, key === 'General Employee' ? 'Employee' : key, role)).join('')}</select></label>
        <label class="full">Company / Organisation<select name="company"${person?.company === null ? '' : ' required'}>${option('', person?.company === null ? 'Keep company under review' : 'Choose company')}${choices(companyNames, person?.company)}</select></label>
        ${needsCredential ? temporaryFields('employee-password', !person) : ''}
        <details class="account-section full"><summary>Personal details</summary><div class="form-grid">
          <label>Employee ID<input name="employeeCode" maxlength="24" value="${e(person?.employee_code)}" placeholder="Generate automatically"></label>
          <label>Mobile number<input name="phone" type="tel" maxlength="30" value="${e(person?.phone)}"></label>
          <label class="full">Address<textarea name="postalAddress" rows="2" maxlength="300">${e(person?.postal_address)}</textarea></label>
          <label class="full">Emergency contact<input name="emergencyContact" maxlength="160" value="${e(person?.emergency_contact)}"></label>
        </div></details>
        <details class="account-section full"><summary>Employment</summary><div class="form-grid">
          <label>Designation<input name="role" maxlength="100" value="${e(person?.role)}"></label>
          <label>Department<input name="department" maxlength="100" value="${e(person?.department)}"></label>
          <label>Joining date<input name="employmentStart" type="date" value="${e(person?.employment_start)}"></label>
          <label>Employment type<select name="employmentType">${option('', 'Select type')}
            ${['Full-time','Part-time','Contract','Intern','Other'].map((value) => option(value,value,person?.employment_type)).join('')}</select></label>
          <label>Employment status<select name="employmentStatus">${choices(employment, person?.employment_status ?? 'employed')}</select></label>
          <label>Supervisor<select name="supervisorId">${option('', 'Unassigned')}${supervisors.map((value) => option(String(value.id), value.name, String(person?.supervisor_id))).join('')}</select></label>
          <label class="full">Assigned work location<input name="assignedLocation" maxlength="120" value="${e(person?.assigned_location)}"></label>
        </div></details>
        ${state().advancedStudio ? `<details class="full account-section"><summary>Individual shift</summary><div class="form-grid">
          <label>Shift template<select name="shiftTemplate"><option value="">${person ? 'Keep existing assignments' : 'Studio standard policy'}</option>
            <option value="A">A · 08:00–17:00</option><option value="B">B · 10:00–19:00</option><option value="C">C · 10:00–18:30</option></select></label>
          <label>Effective from<input name="shiftFrom" type="date" value="${today()}" min="${today()}"></label>
          <label class="full check-row"><input name="confirmAlternate" type="checkbox"> For Shift C, I confirm 8 hours 30 minutes gross with a 30-minute break and 8 hours net.</label>
        </div></details>` : ''}`, person ? 'Save employee' : 'Create employee account'));
  }

  function handover(person, password) {
    openDialog('Credential handover', 'Copy these details now and share them privately with the employee.',
      `<dl class="account-data" data-credential-handover data-name="${e(person.name)}" data-code="${e(person.employee_code)}" data-email="${e(person.email)}">${pair('Employee', person.name)}${pair('Employee ID', person.employee_code)}
        ${pair('Login email', person.email)}${pair('Workspace URL', location.origin)}${pair('Account status', account[person.account_status])}</dl>
      ${passwordField({ id: 'handover-password', label: 'Initial password', newPassword: true, required: false })}
      <div class="dialog-actions"><button type="button" class="btn secondary" data-action="copy-employee-password" data-value="handover-password">Copy password</button>
        <button type="button" class="btn secondary" data-action="copy-employee-credentials">Copy sign-in details</button>
        <button type="button" class="btn primary" data-action="close">Done</button></div>`);
    const field = document.querySelector('#handover-password');
    field.value = password;
    field.readOnly = true;
    field.autocomplete = 'off';
  }

  const shiftButton = (person) => state().advancedStudio && person && !person.deactivated ?
    button('Assign shift', 'studio-assign-shift', 'clock-3', person.id) : '';
  function profile(person) {
    const frozen = person.account_status === 'archived';
    const supervisor = state().employees.find((staff) => staff.id === person.supervisor_id)?.name;
    const calendar = state().calendarFeeds?.find((entry) => entry.employee_id === person.id);
    const jobs = state().tasks.filter((task) => task.employee_id === person.id || task.crew?.some((member) => member.employee_id === person.id));
    openDialog('Employee profile', '', `
      <div class="profile-summary">${avatar(person)}<div><strong>${e(person.name)}</strong><p>${e(person.employee_code)} · ${e(person.role)}</p></div>${badge(person)}</div>
      <div class="card-actions employee-profile-actions">${frozen ? '' : button('Edit employee', 'edit-employee', 'pencil', person.id)}
        ${button('Account actions', 'employee-actions', 'shield', person.id)}${!frozen ? photo(person) + shiftButton(person) : ''}</div>
      <details class="account-section" open><summary>Overview</summary><dl class="account-data">${pair('Login email', person.email)}
        ${state().calendarFeeds ? pair('Calendar', calendar?.last_read_at ? 'Synced' : calendar ? 'Link created' : 'No link') : ''}
        ${pair('Employment status', employment[person.employment_status])}${pair('Last sign-in', person.last_sign_in_at ? day(person.last_sign_in_at) + ' · ' + time(person.last_sign_in_at) : 'Never signed in')}</dl></details>
      <details class="account-section"><summary>Personal details</summary><dl class="account-data">${pair('Mobile number', person.phone)}${pair('Address', person.postal_address)}
        ${pair('Emergency contact', person.emergency_contact)}</dl></details>
      <details class="account-section"><summary>Employment</summary><dl class="account-data">${pair('Company / Organisation', companyLabel(person.company))}${pair('Department', person.department)}${pair('Type', person.employment_type)}
        ${pair('Joining date', person.employment_start)}${pair('Supervisor', supervisor)}${pair('Assigned location', person.assigned_location)}</dl>
        <div class="card-actions">${link('payroll', 'Open payslips')}</div></details>
      <details class="account-section"><summary>Credentials and access</summary>
        <dl class="account-data">${pair('Access role', person.permission_role)}${pair('Credential state', person.password_change_required ? 'Password change required' : person.has_login ? 'Password set' : 'Credentials needed')}</dl>
        <div class="card-actions">${button('Account actions', 'employee-actions', 'shield', person.id)}${!frozen ? button('Client and project access', 'scope-access', 'folder-lock', person.id) : ''}</div></details>
      <details class="account-section"><summary>Work policies</summary>
        <p>The company’s working hours, weekly holiday and location verification policy apply.</p>
        <div class="card-actions">${link('settings','Open work policies')}${link('leave','Open leave and holidays')}</div></details>
      <details class="account-section"><summary>Assigned work</summary><p>${jobs.filter((task) => !task.completed_at).length} open assignments</p>
        <div class="card-actions">${button('View employee schedule', 'employee-schedule', 'calendar-days', person.id)}</div></details>
      <details class="account-section"><summary>Attendance</summary><div class="card-actions">${button('View employee attendance', 'employee-attendance', 'clock-3', person.id)}${shiftButton(person)}</div></details>
      <details class="account-section"><summary>Employee Insights and confidential notes</summary>
        <div class="card-actions">${button('Open Employee Insights', 'insight-person', 'chart-no-axes-combined', person.id)}</div></details>
      <details class="account-section"><summary>Audit history</summary><div class="card-actions">${button('View employee account history', 'employee-audit', 'list', person.id)}</div></details>`);
  }

  function accountActions(person) {
    const archived = person.account_status === 'archived';
    openDialog('Account actions', e(person.name),
      `<div class="account-actions-list">
        ${archived ? button('Restore employee', 'confirm-employee-status', 'archive-restore', person.id) : `
          ${button('Edit profile, email or role', 'edit-employee', 'pencil', person.id)}
          ${button('Reset password', 'reset-employee-password', 'key-round', person.id)}
          ${button('Revoke active sessions', 'revoke-employee-sessions', 'log-out', person.id)}
          ${person.deactivated ? button('Activate account', 'activate-employee', 'user-check', person.id) : ''}
          ${person.account_status !== 'suspended' ? button('Suspend account', 'suspend-employee', 'pause', person.id) : ''}
          ${person.account_status !== 'deactivated' ? button('Deactivate account', 'deactivate-employee', 'user-round-x', person.id) : ''}
          ${button('Archive employee', 'archive-employee', 'archive', person.id)}`}
      </div>`);
  }

  function statusForm(person, actionName) {
    const variants = {
      'activate-employee': ['Activate account', 'active', 'The employee will be able to sign in.'],
      'suspend-employee': ['Suspend account', 'suspended', 'This stops active sessions and running timers. You can activate the account again.'],
      'deactivate-employee': ['Deactivate account', 'deactivated', 'This stops sign-in and ends running attendance and task timers. Historical records stay available.'],
      'archive-employee': ['Archive employee', 'archived', 'This closes access and retains attendance, payroll, assignments and other records.'],
      'confirm-employee-status': ['Restore employee', 'deactivated', 'The profile is restored with sign-in disabled. Activate the account separately when the employee is ready.'],
    };
    const [title, status, description] = variants[actionName];
    openDialog(title, e(person.name), form('employees/access', `
      <input type="hidden" name="id" value="${person.id}"><input type="hidden" name="status" value="${status}">
      ${actionName === 'confirm-employee-status' ? '<input type="hidden" name="restore" value="true">' : ''}
      <p class="full">${description}</p>`, title));
  }

  function reset(person) {
    openDialog('Reset employee password', e(person.name), form('employees/reset-password', `
      <input type="hidden" name="id" value="${person.id}">${temporaryFields('reset-password')}
      <p class="field-note full">This revokes existing sessions and private calendar and push registrations.</p>`, 'Reset password'));
  }

  function revoke(person) {
    openDialog('Revoke active sessions', e(person.name), form('employees/revoke-sessions', `
      <input type="hidden" name="id" value="${person.id}">
      <p class="full">The employee will sign in again with their current password.</p>`, 'Revoke sessions'));
  }

  function passwordFields(prefix) {
    return `${passwordField({ id: prefix + '-current', name: 'currentPassword', label: 'Current password' })}
      ${passwordField({ id: prefix + '-new', label: 'New password', newPassword: true })}
      ${passwordField({ id: prefix + '-confirm', name: 'confirmPassword', label: 'Confirm new password', newPassword: true })}
      ${strength}`;
  }

  function companyFields(companyName) {
    return `<label class="full">Company name<input name="companyName" value="${e(companyName)}" maxlength="100" required></label>
      <label class="employee-check full"><input type="checkbox" name="timezoneConfirmed" required> Confirm India Standard Time (Asia/Kolkata)</label>`;
  }

  function initialSetup(person, info, failed) {
    const passwordSetup = person.password_change_required;
    const title = passwordSetup ? 'Replace your temporary password' : 'Confirm your profile';
    const setup = passwordSetup ? form('profile/password', passwordFields('first-password'), 'Save new password', false) :
      failed ? `<p role="status">The setup details could not load.</p>${button('Retry', 'retry-account-setup', 'refresh-cw')}` :
      !info ? '<p role="status">Loading your profile and work rules…</p>' : form('account/setup', `
        ${person.is_admin ? `<label>Administrator name<input name="name" value="${e(person.name)}" maxlength="100" required></label>
          <label>Login email<input name="email" type="email" value="${e(person.email)}" maxlength="254" required></label>
          ${companyFields(info.company.name)}` : `<dl class="account-data full">${pair('Employee', person.name)}${pair('Login email', person.email)}
            ${pair('Designation', person.role)}${pair('Company / Organisation', companyLabel(person.company))}</dl>`}
        <div class="full account-rules"><h2>Work and location rules</h2>
          <p>Office hours are ${e(info.rules.work_start)}–${e(info.rules.work_end)} IST. Weekly day off is ${e(weekDays[info.rules.week_off])}.</p>
          <p>Location verifies attendance when you check in or out and may be checked during an authorized shift for automatic clock-out and return. End your shift to stop monitoring. Location tracking can pause when the browser is suspended.</p>
          <p>Allow browser location when prompted at work. You can request an attendance correction if your device misses a record.</p></div>
        <label class="employee-check full"><input type="checkbox" name="confirmPolicies" required> I have checked my profile and read the work and location rules.</label>`, 'Continue to workspace', false);
    return `<section class="account-setup panel" aria-labelledby="account-step-title">
      <header class="account-setup-heading"><img src="./brand-mark.png" width="36" height="36" alt=""><span>Concept Photography</span></header>
      <h1 id="account-step-title">${title}</h1>
      <p>${passwordSetup ? 'Set a new password to secure access to your company workspace.' : 'Check your details before opening the workspace.'}</p>
      ${setup}
      <div class="account-setup-footer">${!passwordSetup && info ? photo(person) : ''}
        ${appearanceField(document.documentElement.dataset.themePreference)}${button('Sign out', 'sign-out', 'log-out')}</div>
    </section>`;
  }

  function identity() {
    const person = actor();
    openDialog('Administrator profile', 'Confirm your password to save changes to your sign-in identity.', form('profile/identity', `
      <label class="full">Full name<input name="name" value="${e(person.name)}" maxlength="100" required></label>
      <label class="full">Login email<input name="email" type="email" value="${e(person.email)}" maxlength="254" required></label>
      ${passwordField({ id: 'identity-password', name: 'currentPassword', label: 'Current password' })}`, 'Save profile'));
  }

  function company() {
    openDialog('Company profile', '', form('company/setup', companyFields(state().company?.company_name || 'Concept Photography'), 'Save company profile'));
  }

  function checklist() {
    openDialog('Office setup checklist', 'Set up the essentials for your company. You can reopen this checklist in Settings.', `
      <ol class="setup-checklist">
        <li>Review the administrator account and update your photo or password. ${button('My profile', 'profile', 'user-round')}</li>
        <li>Confirm company information and timezone. ${button('Company profile', 'company-profile', 'building-2')}</li>
        <li>Set office locations and GPS boundaries. ${button('Office locations', 'office-location', 'map-pin')}</li>
        <li>Configure working hours and weekly holidays. ${button('Work policy', 'hr-settings', 'calendar-days')} ${link('leave', 'Leave and holidays')}</li>
        <li>Add employees, clients and your first project. ${link('team', 'Employees')} ${link('clients', 'Clients')} ${link('projects', 'Projects')}</li>
        <li>Create the first assignment. ${link('task-board', 'Task board')} ${link('shoot-calendar', 'Shoot calendar')}</li>
        <li>Set device notifications. ${link('notifications', 'Notifications')}</li>
        <li>Configure the backup drive and verify a restore from an office backup. ${button('Backup and recovery', 'office-backup', 'hard-drive')}</li>
      </ol>
      ${form('company/setup', '<input type="hidden" name="checklistDismissed" value="true">', 'Dismiss dashboard reminder', false)}`);
  }

  return { directory, filter, resetFilters, edit, handover, profile, accountActions, statusForm, reset, revoke, passwordFields, initialSetup, identity, company, checklist };
}
