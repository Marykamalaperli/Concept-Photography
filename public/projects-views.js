import { belongsToCompany, companyLabel, operatingCompanies } from './companies.js';
import { printReport } from './print-report.js';

export function createProjectViews(ui) {
  const { state, manager, e, actionButton, heading, entryForm, openDialog, empty, table, day, time, money, applyAction } = ui;
  let search = '';
  let category = '';
  let company = '';
  const kinds = { document: 'Document', reference: 'Reference', delivery: 'Delivery' };

  function page() {
    const all = state().projects;
    const categories = [...new Set(all.map((row) => row.category))].sort();
    const matches = all.filter((row) => (!category || row.category === category) && (!company || (row.company || 'review') === company) &&
      [row.name, row.client_name, row.category, companyLabel(row.company)].some((text) => text.toLowerCase().includes(search.toLowerCase())));
    return `${heading('Projects', manager() ? 'Organize client bookings, project resources and delivery links.' : 'Find resources and delivery links for your assigned projects.',
      manager() ? actionButton('Add project', 'project-new', 'plus') : '')}
      <section class="panel"><div class="operation-toolbar">
        <label>Search projects<input type="search" id="project-search" value="${e(search)}" placeholder="Name or client"></label>
        <label>Company<select id="project-company"><option value="">All companies</option>${[...operatingCompanies, 'review'].map((value) =>
          `<option value="${value}"${company === value ? ' selected' : ''}>${companyLabel(value)}</option>`).join('')}</select></label>
        <label>Category<select id="project-category"><option value="">All categories</option>
          ${categories.map((item) => `<option value="${e(item)}"${item === category ? ' selected' : ''}>${e(item)}</option>`).join('')}
        </select></label>
      </div>
      ${matches.length ? table('Projects', ['Project', 'Category', 'Company', 'Client', 'Actions'], matches.map((row) =>
        [e(row.name), e(row.category), e(companyLabel(row.company)), e(row.client_name), actionButton('View project', 'project-detail', 'arrow-right', 'secondary', row.id)])) :
        empty(all.length ? 'No projects match your filters.' : 'No projects added yet. Create a project to organize upcoming work.')}</section>`;
  }

  function form(project, clients = state().clients) {
    openDialog(project ? 'Edit project' : 'Add project', '', entryForm('projects', `
      ${project ? `<input type="hidden" name="id" value="${project.id}"><input type="hidden" name="editRevision" value="${project.edit_revision}">` : `<label class="full">Client<select name="clientId" required>
        <option value="">Choose a client</option>${clients.map((row) => `<option value="${row.id}">${e(row.name)}</option>`).join('')}
      </select></label>`}
      <label class="full">Project name<input name="name" maxlength="100" required value="${e(project?.name)}"></label>
      <label>Company / Organisation<select name="company"><option value="">Company review needed</option>${operatingCompanies.filter((key) =>
        manager() || belongsToCompany(state().actor?.company, key) || project?.company === key).map((key) =>
        `<option value="${key}"${project?.company === key ? ' selected' : ''}>${companyLabel(key)}</option>`).join('')}</select></label>
      <label>Project category<input name="category" maxlength="100" required value="${e(project?.category)}"></label>
      <label class="full">Description<textarea name="description" maxlength="1600" rows="4">${e(project?.description)}</textarea></label>`, 'Save project'));
  }

  function resourceForm({ project, files }, resource) {
    openDialog(resource ? 'Edit resource' : 'Add resource', e(project.name), entryForm('projects/resource', `
      <input type="hidden" name="projectId" value="${project.id}">
      ${resource ? `<input type="hidden" name="id" value="${resource.id}"><input type="hidden" name="editRevision" value="${resource.edit_revision}">` : ''}
      <label class="full">Title<input name="title" maxlength="100" required value="${e(resource?.title)}"></label>
      <label class="full">Type<select name="kind">${Object.entries(kinds).map(([key,label]) => `<option value="${key}"${resource?.kind === key ? ' selected' : ''}>${label}</option>`).join('')}</select></label>
      <label class="full">HTTPS link<input type="url" name="url" maxlength="2048" value="${e(resource?.url)}"></label>
      <label class="full">Or choose an uploaded client file<select name="fileId"><option value="">No attachment</option>
        ${resource?.file_id && !files.some((file) => file.id === resource.file_id) ? `<option value="${e(resource.file_id)}" selected>${e(resource.file_name)}</option>` : ''}
        ${files.map((file) => `<option value="${e(file.id)}"${resource?.file_id === file.id ? ' selected' : ''}>${e(file.name)}</option>`).join('')}
      </select></label>`, 'Save resource'));
  }

  function detail({ project, shoots, participants, resources, days, payments, booked, received, outstanding, expenses, spent, access }) {
    const people = (id, type) => participants.filter((row) => row.shoot_id === id && row.category === type).map((row) => e(row.name)).join(', ') || '—';
    openDialog(e(project.name), e(project.client_name) + ' · ' + e(project.category) + ' · ' + e(companyLabel(project.company)), `<div class="operation-stack">
      ${project.description ? `<p class="project-description">${e(project.description)}</p>` : ''}
      <div class="card-actions">
      ${access.editable ? actionButton('Edit project', 'project-edit', 'pencil', 'secondary', project.id) : ''}
      ${access.resourcesEditable ? actionButton('Add resource', 'project-resource', 'plus', 'secondary', project.id) : ''}
      ${actionButton('Print project or save PDF', 'print-project', 'printer', 'secondary')}
      ${access.attachments ? actionButton('Project files', 'project-files', 'paperclip', 'secondary', project.id) : ''}</div>
      <div><h3>Resources</h3>${resources.length ? resources.map((row) => `<article class="notice-row">
        <div><a class="text-link" rel="noopener noreferrer" ${row.url ? 'target="_blank"' : ''} href="${e(row.url || '/api/files/' + row.file_id)}">${e(row.title)}</a>
          <p>${kinds[row.kind]}${row.file_name ? ' · ' + e(row.file_name) : ''}</p></div>
        ${access.resourcesEditable ? `<div class="card-actions"><button type="button" class="btn secondary" data-action="project-resource-edit" data-id="${row.id}" data-value="${project.id}">Edit resource</button>
          <button type="button" class="btn secondary" data-action="project-resource-remove" data-id="${row.id}" data-value="${project.id}" data-revision="${row.edit_revision}">Remove resource</button></div>` : ''}
      </article>`).join('') : empty('No project resources shared.')}</div>
      <div><h3>Bookings · ${days} shoot ${days === 1 ? 'day' : 'days'}</h3>
        ${shoots.length ? table('Project shoots', ['Shoot', 'Schedule (IST)', 'Location', 'Crew', 'Editors', 'Status'], shoots.map((row) =>
          [e(row.title), day(row.start_at) + ' · ' + time(row.start_at), e(row.location), people(row.id, 'Photo shoot'), people(row.id, 'Editing'),
            `${e(row.completed_at ? 'Done' : row.shoot_status)}${manager() ? actionButton('Edit shoot', 'edit-task', 'pencil', 'secondary', row.id) : ''}`])) : empty('Link a shoot to this project when scheduling it.')}</div>
      ${payments ? `<div><h3>Project payments</h3>
        <dl class="worksheet-totals"><div><dt>Booked</dt><dd>${money(booked)}</dd></div>
          <div><dt>Received</dt><dd>${money(received)}</dd></div><div><dt>Outstanding</dt><dd>${money(outstanding)}</dd></div><div><dt>Expenses</dt><dd>${money(spent)}</dd></div>
          <div><dt>Cash profit</dt><dd>${money(received - spent)}</dd></div></dl>
        ${payments.length ? table('Project payment history', ['Date', 'Shoot', 'Received', 'Note'], payments.map((row) =>
          [e(row.paid_on), e(shoots.find((shoot) => shoot.id === row.task_id)?.title), money(row.amount_paise), e(row.note || '—')])) : empty('No payments recorded.')}${expenses?.length ? table('Project expenses', ['Date', 'Expense', 'Amount'], expenses.map((row) =>
          [e(row.spent_on), e(row.name), money(row.amount_paise)])) : ''}</div>` : ''}
    </div>`);
  }

  const load = async (id) => ui.request('projects/detail', { id });
  return {
    page, form,
    actions: {
      'print-project': () => printReport({
        title: 'Project summary',
        period: 'All bookings for this project',
        subject: document.querySelector('#dialog-title').textContent,
        source: document.querySelector('#dialog .operation-stack'),
      }),
      'project-new': () => form(),
      'project-detail': (button, _value, id) => ui.mutate(button, async () => detail(await load(id))),
      'project-edit': (button, _value, id) => ui.mutate(button, async () => form((await load(id)).project)),
      'project-resource': (button, _value, id) => ui.mutate(button, async () => resourceForm(await load(id))),
      'project-resource-edit': (button, value, id) => ui.mutate(button, async () => {
        const data = await load(value);
        const resource = data.resources.find((row) => row.id === id);
        if (resource) resourceForm(data, resource);
      }),
      'project-resource-remove': (button, value, id) => applyAction(button, 'projects/resource', { id, projectId: value, editRevision: button.dataset.revision, remove: true }, 'Resource removed.', true),
    },
    filters: {
      'project-search': (value) => { search = value.trim(); },
      'project-company': (value) => { company = value; },
      'project-category': (value) => { category = value; },
    },
    reset() { search = ''; category = ''; company = ''; },
  };
}
