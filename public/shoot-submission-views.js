import { belongsToCompany, companyLabel, operatingCompanies } from './companies.js';

export function createShootSubmissionViews({ e, heading, action, openDialog, entryForm, mapFields, dateTime, request, state, actor }) {
  const eligibleCompanies = () => operatingCompanies.filter((company) => actor().is_admin || belongsToCompany(actor().company, company));
  const actionButton = (label, name, icon, id) => action(label, name, icon, 'secondary', id);
  const editButton = (item) => item.status === 'pending' && item.created_by === actor().id
    ? actionButton('Edit submission', 'shoot-submission-edit', 'pencil', item.id) : '';
  const review = (item) => item.status === 'pending' && (actor().is_admin ||
    item.created_by !== actor().id && actor().permissions.includes('review-shoots') && belongsToCompany(actor().company, item.company));

  function summary() {
    const eligible = eligibleCompanies().length > 0;
    return `<section class="panel shoot-submission-summary"><div class="panel-head"><div><h2>Shoot submissions</h2>
      <p>${eligible ? 'Propose a shoot for review before it appears on the schedule.' : 'Ask an administrator to review your company assignment to submit shoots.'}</p></div>
      <div class="card-actions">${eligible ? action('Add shoot', 'shoot-submission-add', 'plus') : ''}
      <a class="btn secondary" href="#shoot-submissions">View submissions</a></div></div></section>`;
  }

  function page() {
    const items = state().shootSubmissions;
    return `${heading('Shoot submissions', 'Review shoot requests before they are added to the schedule.',
      eligibleCompanies().length ? action('Add shoot', 'shoot-submission-add', 'plus') : '')}
      <div class="stack">${items.length ? items.map((item) => `<section class="panel shoot-submission-summary">
        <div class="panel-head"><div><h2>${e(item.title)}</h2><p>${e(companyLabel(item.company))} · ${e(item.submitter)} · ${e(item.status[0].toUpperCase() + item.status.slice(1))}</p></div>
          <div class="card-actions">${actionButton('View submission', 'shoot-submission-view', 'camera', item.id)}${editButton(item)}
          ${review(item) ? actionButton('Review submission', 'shoot-submission-review', 'clipboard-check', item.id) : ''}</div></div></section>`).join('') :
        '<p class="panel empty">No shoot submissions yet.</p>'}</div>`;
  }

  function summaryDetails(item) {
    return `<dl class="account-data"><div><dt>Company</dt><dd>${e(companyLabel(item.company))}</dd></div>
      <div><dt>Client</dt><dd>${e(item.clientName)} · ${e(item.clientPhone)}</dd></div>
      <div><dt>Start and end (IST)</dt><dd>${e(dateTime(Date.parse(item.startAt)).replace('T', ' '))} – ${e(dateTime(Date.parse(item.endAt)).replace('T', ' '))}</dd></div>
      <div><dt>Location</dt><dd>${e(item.location)}</dd></div><div><dt>Shoot type</dt><dd>${e(item.shootType)}</dd></div>
      <div><dt>Priority</dt><dd>${item.priority === 'high' ? 'High' : 'Normal'}</dd></div>
      ${[['Description',item.description],['Requirements',item.requirements],['Deliverables',item.deliverables],['Notes',item.shootNotes],['Decision note',item.decision_note]]
        .filter(([, value]) => value).map(([label, value]) => `<div><dt>${label}</dt><dd>${e(value)}</dd></div>`).join('')}</dl>`;
  }

  function view(item) {
    if (item) openDialog(e(item.title), 'Shoot submission', summaryDetails(item) + `<div class="card-actions">${editButton(item)}
      ${review(item) ? actionButton('Review submission', 'shoot-submission-review', 'clipboard-check', item.id) : ''}</div>`);
  }

  async function edit(item, reviewing = false) {
    const available = reviewing && item ? [item.company] : eligibleCompanies();
    if (!available.length) return;
    const people = await request('shoot-submissions/crew');
    const company = item?.company ?? available[0];
    const lead = item?.employeeId ?? actor().id;
    const legal = (person) => belongsToCompany(person.company, company);
    const companyOptions = available.map((key) => `<option value="${key}"${key === company ? ' selected' : ''}>${companyLabel(key)}</option>`).join('');
    const dateValue = (value) => value ? e(dateTime(Date.parse(value))) : '';
    const option = (person) => `<option data-membership="${e(person.company)}" value="${person.id}"${lead === person.id ? ' selected' : ''}${legal(person) ? '' : ' disabled hidden'}>${e(person.name)}</option>`;
    openDialog(item ? 'Edit shoot submission' : 'Add shoot', 'The shoot will be booked after approval.', entryForm(reviewing ? 'shoot-submissions/revise' : 'shoot-submissions', `
      ${item ? `<input type="hidden" name="id" value="${item.id}"><input type="hidden" name="editRevision" value="${item.edit_revision}">` :
        `<input type="hidden" name="requestKey" value="${crypto.randomUUID()}">`}
      <label class="full">Company / Organisation<select name="company" data-assignment-company required>${companyOptions}</select></label>
      <label>Shoot type<input name="shootType" maxlength="100" required value="${e(item?.shootType)}"></label>
      <label class="full">Shoot title<input name="title" maxlength="100" required value="${e(item?.title)}"></label>
      <label>Client name<input name="clientName" maxlength="100" required value="${e(item?.clientName)}"></label>
      <label>Client mobile<input type="tel" name="clientPhone" maxlength="30" required value="${e(item?.clientPhone)}"></label>
      <fieldset class="full shoot-time-fields"><legend>Shoot time</legend><div class="form-grid">
        <label>Start (IST)<input type="datetime-local" name="shootFrom" value="${dateValue(item?.startAt)}" required></label>
        <label>End (IST)<input type="datetime-local" name="shootTo" value="${dateValue(item?.endAt)}" required></label>
      </div></fieldset>
      <label>Location name<input name="location" maxlength="100" required value="${e(item?.location)}"></label>
      <label>Priority<select name="priority"><option value="normal">Normal</option><option value="high"${item?.priority === 'high' ? ' selected' : ''}>High</option></select></label>
      ${mapFields({ maps_url: item?.mapsUrl, latitude: item?.latitude, longitude: item?.longitude })}
      <label class="full">Proposed shoot lead<select name="employeeId" required><option value="">Choose a lead</option>${people.map(option).join('')}</select></label>
      <fieldset class="full crew-fields"><legend>Proposed crew</legend><div class="hr-crew-options">${people.map((person) => {
        const hide = !legal(person) || person.id === lead;
        return `<label${hide ? ' hidden' : ''}><input type="checkbox" name="crew" data-membership="${e(person.company)}" value="${person.id}"${hide ? ' disabled' : ''}${item?.crew.includes(person.id) ? ' checked' : ''}>${e(person.name)}</label>`;
      }).join('')}</div></fieldset>
      ${[['description','Description'],['requirements','Special requirements'],['deliverables','Deliverables'],['shootNotes','Additional notes']]
        .map(([key, label]) => `<label class="full">${label}<textarea name="${key}" maxlength="1600" rows="2">${e(item?.[key])}</textarea></label>`).join('')}`,
    item ? 'Save changes' : 'Submit shoot'));
  }

  function decide(item) {
    if (!item || !review(item)) return;
    openDialog('Review shoot submission', e(item.title), summaryDetails(item) + `<div class="card-actions">${actionButton('Edit proposed shoot', 'shoot-submission-revise', 'pencil', item.id)}</div>` + entryForm('shoot-submissions/review', `
      <input type="hidden" name="id" value="${item.id}"><input type="hidden" name="editRevision" value="${item.edit_revision}">
      <label>Decision<select name="status"><option value="approved">Approve and book</option><option value="declined">Decline</option></select></label>
      <label class="full">Review note<textarea name="reason" maxlength="350" rows="2"></textarea></label>
      <section class="full schedule-conflicts" data-conflicts tabindex="-1" aria-label="Scheduling conflicts" hidden></section>`, 'Save decision'));
  }

  return { summary, page, edit, view, decide };
}
