import { belongsToCompany, companyLabel, operatingCompanies } from './companies.js';

const labels = {
  'studio-finance': 'Company finance', quotations: 'Quotations', invoices: 'Invoices', 'shoot-register': 'Monthly Shoot Register',
  'studio-equipment': 'Equipment', 'studio-shifts': 'Employee Shifts', 'personal-tasks': 'My Tasks',
};
const routes = {
  'studio-finance': 'finance', quotations: 'finance', invoices: 'finance', 'shoot-register': 'register',
  'studio-equipment': 'equipment', 'studio-shifts': 'shifts',
};
const cashTypes = { income: 'Other income', advance: 'Advance payment', balance: 'Balance payment', receipt: 'Invoice receipt',
  refund: 'Refund', expense: 'Expense', 'adjustment-in': 'Incoming adjustment', 'adjustment-out': 'Outgoing adjustment' };
const registerColumns = [
  ['date_on','Date'],['shoot','Shoot'],['services','Services'],['deliverables','Deliverables'],['work_progress','Work progress'],
  ['promotion','Promotion'],['required','Required'],['copy','Copy'],['client_reference','Client / project'],
];
const profileFields = {
  legalName: 'Legal business name', address: 'Billing address', phone: 'Phone', email: 'Email', website: 'Website',
  gstin: 'GSTIN', pan: 'PAN', bankName: 'Bank name', accountNumber: 'Account number', ifsc: 'IFSC',
  beneficiary: 'Beneficiary', signatory: 'Authorized signatory', numberPrefix: 'Number prefix', firstQuote: 'Starting quotation sequence',
  firstInvoice: 'Starting invoice sequence',
};
const clientFields = { name: 'Business name', contact: 'Contact person', address: 'Billing address', phone: 'Phone',
  email: 'Email', website: 'Website', gstin: 'GSTIN', placeOfSupply: 'Place of supply' };
const dateOnly = (timestamp) => new Date(timestamp).toISOString().slice(0, 10);

export function createAdvancedViews(ui) {
  const { e, heading, button, form, modal, state, manager, actor, request, render, today, day, money, time, localInput } = ui;
  const filters = Object.create(null);
  const snapshots = Object.create(null);
  let generation = 0;
  let readyPage = '';
  const reset = () => {
    generation++;
    readyPage = '';
    for (const key of Object.keys(filters)) delete filters[key];
    for (const key of Object.keys(snapshots)) delete snapshots[key];
  };
  const get = (key) => snapshots[key]?.value;
  const table = (headers, rows, label = 'Results') => rows.length ? `<div class="table-scroll studio-scroll" tabindex="0" role="region" aria-label="${e(label)}">
    <table><thead><tr>${headers.map((header) => `<th scope="col">${e(header)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map((row) => '<tr>' + row.map((value) => '<td>' + value + '</td>').join('') + '</tr>').join('')}</tbody></table></div>` :
    '<p class="field-note">No records match this view.</p>';
  const panel = (title, content) => `<section class="panel studio-panel"><div class="panel-head"><h2>${e(title)}</h2></div>${content}</section>`;
  const group = (title, body) => `<fieldset class="full studio-fields"><legend>${e(title)}</legend><div class="form-grid">${body}</div></fieldset>`;
  const htmlAttr = (attrs) => Object.entries(attrs).map(([key, value]) => value === true ? key : value === false || value == null ? '' : key + '="' + e(value) + '"').join(' ');
  const field = (name, label, value, opts = {}) => {
    const { full = false, type = 'text', ...attrs } = opts;
    return `<label${full ? ' class="full"' : ''}>${e(label)}${type === 'textarea' ?
      `<textarea name="${name}" ${htmlAttr(attrs)}>${e(value)}</textarea>` :
      `<input name="${name}" type="${type}" value="${e(value)}" ${htmlAttr(attrs)}>`}</label>`;
  };
  const hidden = (name, value) => `<input name="${name}" type="hidden" value="${e(value)}">`;
  const version = (row) => row ? hidden('id',row.id) + hidden('editRevision',row.edit_revision) : hidden('editRevision','');
  const option = (key, label, value) => `<option value="${e(key)}"${String(key) === String(value) ? ' selected' : ''}>${e(label)}</option>`;
  const select = (name, label, choices, value, required = false) => `<label>${e(label)}<select name="${name}"${required ? ' required' : ''}>
    ${choices.map(([key, caption]) => option(key,caption,value)).join('')}</select></label>`;
  const companies = (value = '', label = 'Select Company', allowAll = false) => select('company', label, [
    [allowAll ? 'all' : '', allowAll ? 'Consolidated companies' : 'Choose a company'],
    ...operatingCompanies.filter((key) => manager() || belongsToCompany(actor()?.company, key)).map((key) => [key,companyLabel(key)]),
  ], value, !allowAll);
  const check = (name, label, required = false) => `<label class="full check-row"><input name="${name}" type="checkbox"${required ? ' required' : ''}> ${e(label)}</label>`;
  const submit = (label) => `<button class="btn secondary" type="submit">${e(label)}</button>`;
  const action = (label, name, id, icon = 'pencil', variant = 'secondary', value) => {
    // The shared action utility accepts one value. Keep secondary payload in a separate data attribute.
    return button(label, 'studio-' + name, icon, variant, id).replace('<button ', '<button data-studio-value="' + e(value ?? '') + '" ');
  };
  const evidence = (kind, id, readOnly = false) => button(kind === 'equipment-evidence' ? 'Photos' : 'Attachments','record-evidence','paperclip','secondary',id)
    .replace('<button ', `<button data-kind="${kind}" data-read-only="${readOnly}" `);
  const download = (label, fragment, query = {}) => `<a class="btn secondary" href="/api/studio/${fragment}${queryString(query)}">${e(label)}</a>`;
  const requestKey = () => hidden('requestKey', crypto.randomUUID());
  const lookup = (key, id) => state()[key]?.find((row) => row.id === Number(id));
  const timeText = (minutes) => [Math.floor(minutes / 60), minutes % 60].map((n) => String(n).padStart(2,'0')).join(':');
  const timestamp = (value) => value ? e(day(value) + ' · ' + time(value)) : '—';
  const displayState = (value) => e(String(value ?? '').replaceAll('-', ' ').replace(/^./, (first) => first.toUpperCase()));
  const scopeOptions = (items, render = (row) => row.name) => (items ?? []).map((row) => [row.id, render(row)]);
  const queryString = (query) => {
    const encoded = new URLSearchParams(Object.entries(query).filter(([, value]) => value !== '' && value != null)).toString();
    return encoded ? '?' + encoded : '';
  };

  async function load(page, force = false) {
    const route = routes[page];
    if (!route) return;
    readyPage = page;
    if (!force && snapshots[page]) return;
    const query = filters[page] ?? (filters[page] = page === 'studio-finance' ? monthWindow(today().slice(0,7)) :
      page === 'shoot-register' ? { month: today().slice(0,7) } : {});
    const ticket = ++generation;
    snapshots[page] = {};
    try {
      const value = await request('studio/' + route + queryString(query));
      if (ticket === generation) snapshots[page] = { value };
    } catch (error) {
      if (ticket === generation) snapshots[page] = { error: error.message };
    }
    if (readyPage === page && ticket === generation && location.hash === '#' + page) render();
  }

  function monthWindow(month) {
    const from = month + '-01';
    const end = new Date(from + 'T12:00:00Z');
    end.setUTCMonth(end.getUTCMonth() + 1, 0);
    return { from, to: dateOnly(end), preset: 'month', company: 'all' };
  }

  function rangeFor(preset, current) {
    const date = today();
    const y = Number(date.slice(0,4));
    const m = Number(date.slice(5,7));
    if (preset === 'all') return { from: '', to: '' };
    if (preset === 'day') return { from: date, to: date };
    if (preset === 'month') return monthWindow(date.slice(0,7));
    if (preset === 'year') return { from: y + '-01-01', to: y + '-12-31' };
    if (preset === 'financial') {
      const startYear = y - Number(m < 4);
      return { from: startYear + '-04-01', to: startYear + 1 + '-03-31' };
    }
    if (preset === 'week') {
      const monday = new Date(date + 'T12:00:00Z');
      monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay()+6) % 7));
      const from = dateOnly(monday);
      monday.setUTCDate(monday.getUTCDate() + 6);
      return { from, to: dateOnly(monday) };
    }
    if (preset === 'quarter') {
      const start = Math.floor((m - 1) / 3) * 3;
      return { from: dateOnly(new Date(Date.UTC(y,start,1))), to: dateOnly(new Date(Date.UTC(y,start+3,0))) };
    }
    return { from: current.from, to: current.to };
  }

  function controlled(formNode) {
    const filter = formNode.dataset.studioFilter;
    if (!filter) return false;
    filters[filter] = Object.fromEntries(new FormData(formNode));
    load(filter, true).then(() => document.querySelector('[data-view="' + filter + '"] h1')?.focus());
    render();
    return true;
  }

  function selectPreset(input) {
    if (input.name === 'termsTemplate' && input.value) {
      const item = get('quotations')?.templates.find((row) => row.id === Number(input.value));
      const editor = input.form.elements.terms;
      const company = input.form.elements.company;
      if (item?.company === company.value) {
        if (!editor.value || confirm('Replace the current document terms with this template?')) editor.value = item.terms;
      } else {
        input.setCustomValidity('Choose a template for the issuing company.');
        input.reportValidity();
        input.setCustomValidity('');
        input.value = '';
      }
      return;
    }
    if (input.name !== 'preset' || input.form?.dataset.studioFilter !== 'studio-finance') return;
    const { from, to } = input.form.elements;
    const range = rangeFor(input.value, { from: from.value, to: to.value });
    from.value = range.from;
    to.value = range.to;
  }

  function financeView(data) {
    const query = filters['studio-finance'];
    const totals = data.totals[query.company || 'all'];
    const active = data.entries.filter((row) => row.company && !row.voided_at).sort((a,b) => b.date_on.localeCompare(a.date_on));
    const summary = [['Cash received','received'],['Cash spent','spent'],['Cash profit','net'],['Quoted','quoted'],['Invoiced','invoiced'],
      ['Invoice receivables','outstanding'],['Invoiced GST','tax'],['Expected TDS','withheld']];
    const kinds = [...new Set(active.map((row) => row.category))].sort();
    const methods = [...new Set(active.map((row) => row.method).filter(Boolean))].sort();
    const rows = (items, reversed = false, label = 'Finance transactions') => table(['Date','Company','Record','Amount','Method','Actions'], items.map((row) => [
      e(row.date_on), e(companyLabel(row.company)), e(row.name) + '<small>' + e(row.category) + '</small>', money(row.amount_paise), e(row.method || '—'),
      `<div class="studio-actions">${!reversed && (row.source === 'cash' ? action('Edit', 'cash',row.id) :
        row.source === 'payment' && !row.company ?
          button('Classify linked shoot','edit-task','pencil','secondary',row.task_id) :
          button(row.source === 'payment' ? 'Edit payment' : 'Edit expense', 'edit-' + row.source, 'pencil', 'secondary', row.id))}
      ${row.source === 'cash' ? evidence('cash-evidence',row.id,Boolean(row.voided_at || row.reconciled_at)) : ''}
      ${manager() ? action(reversed ? 'Restore' : 'Reverse', 'cash-state', row.id, reversed ? 'undo' : 'archive', 'secondary', row.source + ':' + (reversed ? 'restore' : 'void')) : ''}
      ${manager() && !reversed && !row.reconciled_at && row.source === 'cash' ? action('Reconcile','cash-state',row.id,'check','secondary','cash:reconcile') : ''}</div>`,
    ]), reversed ? 'Reversed finance transactions' : label);
    return `<section class="panel studio-panel">
      <form data-studio-filter="studio-finance" class="studio-filters" aria-label="Finance report filters">
        ${companies(query.company || 'all','Company',true)}
        ${select('preset','Period',[['day','Today'],['week','This week'],['month','This month'],['quarter','This quarter'],
          ['financial','This financial year'],['year','This calendar year'],['custom','Custom dates'],['all','All time']],query.preset)}
        ${field('from','From',query.from,{ type:'date' })}${field('to','To',query.to,{ type:'date' })}
        ${select('client','Client', [['','All clients'],...scopeOptions(state().clients)],query.client)}
        ${select('project','Project',[['','All projects'],...scopeOptions(state().projects)],query.project)}
        ${select('shoot','Shoot',[['','All shoots'],...scopeOptions(state().tasks.filter((task) => task.category === 'Photo shoot'),(row) => row.title)],query.shoot)}
        ${select('category','Category',[['','All categories'],...[...new Set([...kinds,query.category].filter(Boolean))].map((name) => [name,name])],query.category)}
        ${select('method','Payment method',[['','All methods'],...[...new Set([...methods,query.method].filter(Boolean))].map((name) => [name,name])],query.method)}
        ${select('payment','Invoice payment',[['','All balances'],['outstanding','Outstanding'],['paid','Paid']],query.payment)}
        ${submit('Apply filters')}</form>
      <div class="studio-actions">${['pdf','xlsx','csv'].map((format) => download(format.toUpperCase(), 'finance.' + format, query)).join('')}</div>
      </section>
      <div class="studio-measures">${summary.map(([label,key]) => `<div class="panel"><span>${label}</span><strong>${money(totals[key])}</strong></div>`).join('')}</div>
      ${query.company === 'all' ? panel('Company totals',table(['Company','Cash received','Cash spent','Cash profit','Receivables'],
        operatingCompanies.filter((key) => data.totals[key]).map((key) => [companyLabel(key),...['received','spent','net','outstanding'].map((column) => money(data.totals[key][column]))]))) : ''}
      ${panel('Cash transactions',rows(active))}
      ${manager() ? panel('Company classification review',rows(data.entries.filter((row) => !row.company && !row.voided_at),false,'Unclassified finance transactions')) : ''}
      ${manager() ? panel('Deleted and cancelled records',rows(data.entries.filter((row) => row.voided_at),true)) : ''}`;
  }

  function cashModal(id, invoice) {
    const row = get('studio-finance')?.entries.find((entry) => entry.source === 'cash' && entry.id === Number(id));
    const links = row ?? invoice;
    modal(row ? 'Edit cash transaction' : 'Record cash transaction', invoice ? e(invoice.number) : '', form('studio/finance', `
      ${companies(links?.company)}${version(row)}${row ? '' : requestKey()}
      ${select('kind','Transaction type',Object.entries(cashTypes),invoice ? 'receipt' : row?.kind)}
      ${field('name','Transaction name',row?.name ?? (invoice && 'Receipt for ' + invoice.number),{ full:true,required:true,maxlength:200 })}
      ${field('category','Category',row?.category ?? (invoice && 'Client receipt'),{ required:true,maxlength:100 })}
      ${field('amount','Amount in rupees',row ? row.amount_paise/100 : '',{ required:true,type:'number',min:'0.01',step:'0.01' })}
      ${field('dateOn','Transaction date',row?.date_on ?? today(),{ required:true,type:'date' })}
      ${field('method','Payment method',row?.method,{maxlength:100})}${field('reference','Transaction reference',row?.reference,{maxlength:140})}
      ${invoice || row?.invoice_id ? hidden('invoiceId',invoice?.id ?? row.invoice_id) : ''}
      ${select('clientId','Client',[['','No client'],...scopeOptions(state().clients)],links?.client_id)}
      ${select('projectId','Project',[['','No project'],...scopeOptions(state().projects)],links?.project_id)}
      ${select('taskId','Shoot',[['','No shoot'],...scopeOptions(state().tasks.filter((task) => task.category === 'Photo shoot'),(task) => task.title)],links?.task_id)}
      ${field('notes','Notes',row?.notes,{type:'textarea',full:true,maxlength:1000})}
      ${row?.reconciled_at ? field('reason','Correction reason','',{full:true,required:true,maxlength:500}) : ''}
    `, 'Save transaction'));
  }

  function documentsView(data, kind) {
    const docs = data.documents.filter((row) => row.kind === kind);
    const name = kind === 'quote' ? 'Quotation' : 'Invoice';
    return `${manager() && kind === 'quote' ? panel('Reusable quotation terms',
      `<div class="studio-actions">${action('New terms template','template','','plus')}</div>` +
      table(['Company','Template','Actions'],data.templates.map((item) => [e(companyLabel(item.company)),e(item.name),
        action('Edit terms','template',item.id)]),'Quotation terms templates')) : ''}
      ${manager() ? panel('Billing profiles', `<div class="studio-actions">${operatingCompanies.map((company) =>
      action('Edit ' + companyLabel(company), 'profile', company)).join('')}</div>`) : ''}
      ${panel(labels[kind === 'quote' ? 'quotations' : 'invoices'],table(['Number','Company / client','Date / due','Gross','Status','Actions'],docs.map((row) => [
        e(row.number),e(companyLabel(row.company)) + '<small>' + e(row.client_name) + '</small>',e(row.date_on) + '<small>' + e(row.due_on) + '</small>',
        money(row.total_paise),displayState(row.converted ? 'converted' : row.kind === 'quote' && row.status === 'issued' && row.due_on && row.due_on < today() ? 'expired' : row.status),
        `<div class="studio-actions">${action('Open ' + name.toLowerCase(),'document',row.id,'file-text')}</div>`,
      ]),name + ' history'))}`;
  }

  function profileModal(company) {
    const profile = (get('invoices') ?? get('quotations'))?.profiles.find((row) => row.company === company);
    const data = profile ? JSON.parse(profile.details) : {};
    modal('Billing profile', e(companyLabel(company)), form('studio/billing-profile',
      hidden('company',company) + hidden('editRevision',profile?.edit_revision ?? '') +
      Object.entries(profileFields).map(([key,label]) => field(key,label,data[key],{ full:key === 'address',
        type:key === 'address' ? 'textarea' : key.startsWith('first') ? 'number' : 'text', required:['legalName','numberPrefix'].includes(key) })).join(''), 'Save billing profile'));
  }

  function termsModal(id) {
    const row = get('quotations')?.templates.find((item) => item.id === Number(id));
    const examples = 'Set the GST treatment and advance or balance terms. Specify work-order approval, editing and delivery, additional videos and services, travel or hospitality, influencer exclusions, media retention, confidentiality and promotional permissions.';
    modal(row ? 'Edit quotation terms' : 'New quotation terms',e(examples),form('studio/billing-template', `
      ${version(row)}${companies(row?.company)}${field('name','Template name',row?.name,{maxlength:140,required:true})}
      ${field('terms','Reusable contract terms',row?.terms,{type:'textarea',full:true,required:true,maxlength:5000})}`,'Save terms template'));
  }

  function lineFields(line = {}) {
    return `<fieldset class="studio-service-row"><legend>Service or product</legend><div class="form-grid">
      ${field('lineDescription','Description',line.description,{full:true,required:true,maxlength:550})}
      ${field('lineCode','HSN / SAC',line.code,{maxlength:35})}
      ${field('lineQuantity','Quantity',line.quantity ?? '1',{type:'number',step:'0.001',min:'0.001',required:true})}
      ${field('lineUnit','Unit price (₹)',line.unit ?? '',{type:'number',step:'0.01',min:0,required:true})}
      ${field('lineDiscount','Discount (₹)',line.discount ?? '0',{type:'number',step:'0.01',min:0})}</div>
      ${action('Remove service row','remove-line','','x')}</fieldset>`;
  }

  function documentModal(kind, row, mode = 'save') {
    const details = row ? JSON.parse(row.details) : {};
    const input = details.input ?? {};
    const source = mode !== 'save';
    modal((source ? (mode === 'convert' ? 'Convert to invoice' : 'Duplicate as draft') : row ? 'Edit ' + row.number : kind === 'quote' ? 'Create quotation' : 'Create invoice'), '', form('studio/document', `
      ${companies(row?.company)}${version(source ? null : row)}${hidden('kind',kind)}${hidden('action',mode)}
      ${source ? hidden('sourceId',row.id) : ''}${requestKey()}
      ${field('number','Document number (optional)',source ? '' : row?.number,{maxlength:40})}
      ${field('dateOn','Document date',source ? today() : row?.date_on ?? today(),{type:'date',required:true})}
      ${field('dueOn',kind === 'quote' ? 'Valid until' : 'Payment due',source ? '' : row?.due_on,{type:'date'})}
      ${source ? '' : group('Client and linked work',
        select('clientId','Saved client',[['','Enter client details'],...scopeOptions(state().clients)],row?.client_id) +
        select('projectId','Project',[['','No project'],...scopeOptions(state().projects)],row?.project_id) +
        select('taskId','Shoot',[['','No shoot'],...scopeOptions(state().tasks.filter((item) => item.category === 'Photo shoot'),(item) => item.title)],row?.task_id) +
        Object.entries(clientFields).map(([key,label]) => field('client_' + key,label,details.client?.[key],{type:key === 'address' ? 'textarea':'text',full:key === 'address'})).join(''))}
      ${field('subject','Subject',input.subject,{full:true,maxlength:350})}
      ${field('plan','Work description or shoot plan',input.plan,{full:true,type:'textarea',maxlength:5000})}
      <div class="full studio-line-list" data-studio-lines>${(input.lines ?? [{}]).map(lineFields).join('')}</div>
      <div class="full studio-actions">${action('Add service row','add-line','','plus')}<output data-studio-estimate aria-live="polite"></output></div>
      ${group('Taxes and totals', select('taxMode','GST treatment',[['none','No GST'],['split','CGST and SGST'],['igst','IGST']],input.taxMode ?? 'none') +
        field('taxRate','Total GST rate (%)',input.taxRate ?? '0',{type:'number',min:0,max:100,step:'0.01',required:true}) +
        field('tdsRate','TDS rate (%)',input.tdsRate ?? '0',{type:'number',min:0,max:100,step:'0.01',required:true}) +
        select('tdsBasis','TDS basis',[['subtotal','Taxable subtotal'],['gross','Gross including GST']],input.tdsBasis ?? 'subtotal') +
        field('charges','Additional charges (₹)',input.charges ?? '0',{type:'number',min:0,step:'0.01'}) +
        field('rounding','Rounding adjustment (₹)',input.rounding ?? '0',{type:'number',min:-1,max:1,step:'0.01'}) +
        check('confirmTax','I confirm the GST and TDS treatment of this document.',true))}
      ${kind === 'quote' && !source ? select('termsTemplate','Reusable terms',[['','Choose a template'],
        ...(get('quotations')?.templates ?? []).map((item) => [item.id,companyLabel(item.company) + ' · ' + item.name])],'') : ''}
      ${Object.entries({services:'Services included',deliverables:'Deliverables',terms:'Terms and conditions',paymentSchedule:'Payment schedule',notes:'Notes'})
        .map(([key,label]) => field(key,label,input[key],{type:'textarea',full:true,maxlength:['paymentSchedule'].includes(key) ? 350 : 5000})).join('')}
      ${row && !source && row.status !== 'draft' ? field('reason','Reason for the revision','',{full:true,required:true,maxlength:500}) : ''}
    `, source ? 'Create draft' : 'Save document'));
    updateEstimate(document.querySelector('#dialog form'));
  }

  async function openDocument(id) {
    const row = await request('studio/document?id=' + encodeURIComponent(id));
    const amend = row.status === 'draft' || manager() && row.status !== 'void';
    modal(e(row.number), e(companyLabel(row.company)) + ' · ' + displayState(row.status), `
      <div class="studio-actions">
      ${download('Preview PDF','document.pdf',{id})}${download('Download PDF','document.pdf',{id,download:1})}
      ${amend ? action('Edit document','document-edit',id) : ''}
      ${action('Duplicate','document-duplicate',id,'copy')}
      ${row.status === 'draft' ? action('Issue','document-state',id,'check','secondary','issue') : ''}
      ${row.kind === 'quote' && row.status === 'issued' ? action('Accept','document-state',id,'check','secondary','accept') +
        action('Reject','document-state',id,'x','secondary','reject') : ''}
      ${row.kind === 'quote' && ['issued','accepted'].includes(row.status) ? action('Convert to invoice','document-convert',id,'receipt') : ''}
      ${row.kind === 'invoice' && row.status === 'issued' ? action('Record payment','invoice-payment',id,'plus') : ''}
      ${amend ? action('Cancel document','document-state',id,'archive','secondary','void') : ''}
      </div>${row.kind === 'invoice' ? '<h3>Payment history</h3>' + table(['Date','Reference','Amount'],row.receipts.map((item) => [e(item.date_on),e(item.reference),money(item.amount_paise)])) : ''}`);
  }

  function updateEstimate(formNode) {
    const output = formNode?.querySelector('[data-studio-estimate]');
    if (!output) return;
    const subtotal = [...formNode.querySelectorAll('.studio-service-row')].reduce((sum,row) =>
      sum + Math.round(Number(row.querySelector('[name=lineUnit]').value) * 100 * Number(row.querySelector('[name=lineQuantity]').value)) -
      Math.round(Number(row.querySelector('[name=lineDiscount]').value) * 100),Math.round(Number(formNode.elements.charges.value) * 100));
    const rate = Number(formNode.elements.taxRate.value) / 100;
    const mode = formNode.elements.taxMode.value;
    const tax = mode === 'none' ? 0 : mode === 'split' ? 2 * Math.round(subtotal * rate / 2) : Math.round(subtotal * rate);
    const total = subtotal + tax + Math.round(Number(formNode.elements.rounding.value) * 100);
    const tds = Math.round((formNode.elements.tdsBasis.value === 'gross' ? total : subtotal) * Number(formNode.elements.tdsRate.value) / 100);
    output.textContent = 'Gross ' + money(total) + ' · Net before receipts ' + money(total - tds);
  }

  function registerView(data) {
    const query = filters['shoot-register'];
    const list = query.layout === 'list';
    const calendar = query.layout === 'calendar';
    const monthStart = new Date(data.month + '-01T12:00:00Z');
    const daysCount = new Date(Date.UTC(monthStart.getUTCFullYear(),monthStart.getUTCMonth()+1,0)).getUTCDate();
    const edit = (row) => row.status === 'pending' ? '<a href="#shoot-submissions">Review proposal</a>' :
      (!row.company && row.task_id ? button('Edit booking','edit-task','pencil','secondary',row.task_id) :
        action('Edit register','register-edit',row.id || 'shoot-' + row.task_id));
    return `<section class="panel studio-panel">
      <form class="studio-filters" data-studio-filter="shoot-register" aria-label="Shoot register filters">
      ${field('month','Month',data.month,{type:'month',required:true})}
      ${select('company','Company',[['','All companies'],...operatingCompanies.map((key) => [key,companyLabel(key)])],query.company)}
      ${select('layout','View',[['table','Spreadsheet'],['calendar','Calendar'],['list','List']],query.layout)}
      ${select('client','Client',[['','All clients'],...scopeOptions(state().clients)],query.client)}
      ${select('employee','Employee',[['','All employees'],...scopeOptions(state().employees)],query.employee)}
      ${select('status','Status',[['','All statuses'],...['booked','done','postponed','cancelled','pending','register'].map((key) => [key,displayState(key)])],query.status)}
      ${field('search','Search',query.search,{maxlength:130})}${submit('Apply filters')}</form>
      <div class="studio-actions">${action('Previous month','month',-1,'chevron-left')}${action('Next month','month',1,'chevron-right')}
        ${['pdf','xlsx','csv'].map((format) => download(format.toUpperCase(),'register.' + format,query)).join('')}</div></section>
      ${panel('Register · ' + data.month, calendar ? `<div class="table-scroll studio-scroll" tabindex="0" role="region" aria-label="Monthly shoot calendar">
        <div class="studio-calendar">${['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name) => '<strong>' + name + '</strong>').join('')}
        ${'<span aria-hidden="true"></span>'.repeat(monthStart.getUTCDay())}
        ${Array.from({length:daysCount},(_,index) => {
          const iso = data.month + '-' + String(index + 1).padStart(2, '0');
          return `<div><strong>${index + 1}</strong>${data.rows.filter((row) => row.date_on === iso).map((row) =>
            `<p>${e(row.shoot)}<small>${displayState(row.status)}</small>${edit(row)}</p>`).join('')}</div>`;
        }).join('')}</div></div>` :
        list ? table(['Date','Shoot','Client / project','Company','Time','Location / crew','Status','Actions'],data.rows.map((row) => [
          e(row.date_on),e(row.shoot),e(row.client_reference),e(companyLabel(row.company)),e(row.time),e(row.location) + '<small>' + e([row.lead,row.crew].filter(Boolean).join(', ')) + '</small>',
          displayState(row.status),edit(row)]), 'Monthly shoots list') :
        table([...registerColumns.map(([,label]) => label),'Company','Time','Location','Lead / crew','Editing / delivery','Status','Actions'],data.rows.map((row) => [
          ...registerColumns.map(([key]) => e(row[key])),e(companyLabel(row.company)),e(row.time),e(row.location),e(row.lead) + '<small>' + e(row.crew) + '</small>',
          e(row.editing) + '<small>' + e(row.delivery) + '</small>',displayState(row.status),edit(row)]), 'Spreadsheet-style shoot register'))}`;
  }

  function registerModal(id) {
    const row = get('shoot-register')?.rows.find((entry) => id && (String(entry.id) === id || 'shoot-' + entry.task_id === id));
    modal(row ? 'Edit register entry' : 'New register entry', row?.task_id ? e(row.shoot) : '', form('studio/register', `
      ${version(row?.id ? row : null)}${row?.id ? '' : requestKey()}
      ${row?.task_id ? hidden('taskId',row.task_id) : companies(row?.company) +
        field('date_on','Date',row?.date_on ?? today(),{type:'date',required:true}) + field('shoot','Shoot name',row?.shoot,{required:true,full:true,maxlength:200})}
      ${registerColumns.slice(2).map(([key,label]) => field(key,label,row?.[key],{type:'textarea',maxlength:1300})).join('')}
    `, 'Save register entry'));
  }

  function shiftsView(data) {
    const shift = data.own;
    const progress = data.summary;
    const mins = (ms) => Math.floor(ms / 60000) + ' min';
    return `
      ${panel('My shift', shift ? `<p><strong>${e(shift.name)}</strong> · ${timeText(shift.start_minute)}–${timeText(shift.end_minute)} IST</p>
      <p>Clock-in window ${timeText(shift.start_minute-shift.early_minutes)}–${timeText(shift.start_minute+shift.late_minutes)} IST.
        Scheduled break ${shift.break_minutes} min · Gross target ${shift.gross_minutes} min · Net target ${shift.net_minutes} min.</p>
      ${progress ? `<dl class="balance-list"><div><dt>Actual clock-in</dt><dd>${timestamp(progress.in)}</dd></div>
      <div><dt>Actual clock-out</dt><dd>${timestamp(progress.out)}</dd></div><div><dt>Gross attendance</dt><dd>${mins(progress.gross)}</dd></div>
      <div><dt>Recorded breaks</dt><dd>${mins(progress.breakDuration)}</dd></div><div><dt>Net working time</dt><dd>${mins(progress.actual)}</dd></div>
      <div><dt>Remaining</dt><dd>${mins(progress.remaining)}</dd></div><div><dt>Overtime after grace</dt><dd>${mins(progress.overtime)}</dd></div></dl>` : ''}` :
      '<p>The studio’s standard attendance policy applies today.</p>')}
      ${panel('Clock-in attempts',table(['Date','Attempted at','Shift','Request'],data.attempts.map((row) => [
        e(row.work_date),timestamp(row.attempted_at),e(row.shift_name), `<div class="studio-actions">${row.status ? displayState(row.status) :
          action('Raise attendance request','exception',row.id,'plus')}${evidence('attendance-evidence',row.id,row.status === 'approved')}</div>`]),'Clock-in attempts'))}
      ${manager() ? panel('Shift schedule',table(['Employee','Shift','From','Through','Timing','Priority','Actions'],
        data.assignments.map((row) => [e(row.employee_name),e(row.name),e(row.effective_from),e(row.effective_to || 'Ongoing'),
          timeText(row.start_minute) + '–' + timeText(row.end_minute) + ' IST', e(['Standard','Temporary','Shoot day'][row.priority]),
          action('Assign a change','assign-shift',row.employee_id,'calendar-days')]),'Employee shift assignments')) +
        panel('Pending attendance requests',table(['Employee','Date','Actual attempt','Requested in','Reason','Actions'],data.pending.map((row) => [
          e(row.employee_name),e(row.day_from),timestamp(row.attempted_at),timestamp(row.clock_in),e(row.reason),
          `<div class="studio-actions">${action('Review','exception-review',row.id,'check')}${evidence('attendance-evidence',row.attempt_id)}</div>`]),'Attendance request queue')) +
        panel('Departures with a shortfall',table(['Employee','Departure','Shortfall','Reason'],
          data.departures.map((row) => [e(row.employee_name),timestamp(row.clock_out),row.shortfall_minutes + ' min',e(row.reason)]),'Shift shortfalls')) +
        panel('Attendance report',`<form class="studio-filters" action="/api/studio/attendance.pdf" method="get">
          ${select('employee','Employee',scopeOptions(data.employees),actor().id,true)}
          ${field('date','Report date',today(),{type:'date',required:true,max:today()})}
          ${select('period','Period',[['day','Day'],['week','Week'],['month','Month']],'week')}
          ${submit('Open PDF')}</form>`) : ''}`;
  }

  function assignShift(id) {
    const employees = get('studio-shifts')?.employees ?? state().employees.filter((row) => !row.deactivated);
    modal('Assign employee shift','Times are in IST. New assignments take effect from the selected date.',form('studio/shifts', `
      ${version(null)}${select('employeeId','Employee',[['','Choose employee'],...scopeOptions(employees)],id,true)}
      ${select('template','Shift template',[['A','A · 08:00–17:00'],['B','B · 10:00–19:00'],['C','C · 10:00–18:30'],['custom','Custom']],'B',true)}
      ${field('from','Effective from',today(),{type:'date',min:today(),required:true})}
      ${field('to','Effective through','',{type:'date',min:today()})}
      ${select('priority','Assignment type',[[0,'Standard'],[1,'Temporary override'],[2,'Shoot-day override']],0)}
      ${group('Applicable weekdays',['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((name,index) =>
        `<label class="check-row"><input type="checkbox" name="weekday" value="${index}" checked> ${name}</label>`).join(''))}
      ${group('Custom template', field('name','Shift name','',{maxlength:100}) +
        field('startTime','Start','08:00',{type:'time'}) + field('endTime','End','17:00',{type:'time'}) +
        field('break','Scheduled break in minutes',60,{type:'number',min:0}) + field('net','Net target in minutes',480,{type:'number',min:1}) +
        field('early','Minutes allowed before start',5,{type:'number',min:0}) + field('late','Minutes allowed after start',10,{type:'number',min:0}))}
      ${check('confirmAlternate','For Shift C, I approve 8 hours 30 minutes gross, a 30-minute break and 8 hours net.')}
    `, 'Assign shift'));
  }

  function exception(id, warning) {
    modal('Raise attendance request',warning ? e(warning) : 'A reviewer will compare the requested times with the recorded attempt.',form('studio/shifts/exception', `
      ${hidden('attemptId',id)}${version(null)}
      ${field('clockIn','Requested check-in (IST)','',{type:'time',required:true})}
      ${field('clockOut','Requested check-out (IST)','',{type:'time'})}
      ${field('reason','Reason and explanation','',{type:'textarea',full:true,maxlength:800,required:true})}
    `, 'Send attendance request'));
  }

  function equipmentView(data) {
    const stock = data.inventory;
    const entries = data.checkouts;
    const needsReturn = entries.filter((row) => row.lead_id === actor().id && !row.submitted_at);
    const waiting = entries.filter((row) => row.submitted_at && row.inspection_status !== 'verified');
    const checkoutRows = (rows, label) => table(['Shoot / lead','Equipment','Quantity','Condition / findings','Employee return','Physical result','Actions'],
      rows.map((row) => [e(row.shoot_name) + '<small>' + e(row.lead_name) + '</small>',e(row.equipment_name) + '<small>' + e(row.asset_code) + '</small>',
        e(row.quantity),e(row.checkout_condition) + '<small>' + e(row.inspection_notes || row.return_notes) + '</small>',
        displayState(row.return_status || 'awaiting declaration'),displayState(row.inspection_status || 'awaiting verification'),
        `<div class="studio-actions">${row.lead_id === actor().id && !row.submitted_at ? action('Declare return','return',row.id,'clipboard-check') :
          manager() && row.submitted_at && row.inspection_status !== 'verified' ? action('Inspect return','inspect',row.id,'clipboard-check') : ''}
          ${evidence('equipment-evidence',row.id,Boolean(row.inspected_at))}</div>`]),label);
    return `
      ${needsReturn.length ? panel('Returns to declare',checkoutRows(needsReturn,'Returns to declare')) : ''}
      ${manager() ? panel('Equipment Return Verification',checkoutRows(waiting,'Verification queue') +
        `<div class="studio-actions">${download('Concept PDF','equipment.pdf',{company:'concept'})}${download('Rio PDF','equipment.pdf',{company:'rio'})}
          ${download('All equipment PDF','equipment.pdf')}</div>`) : ''}
      ${panel('Inventory',table(['Asset ID','Equipment','Company','Status','Stock','Available','Actions'],stock.map((item) => [
        e(item.asset_code),e(item.name) + '<small>' + e(item.category) + '</small>',e(companyLabel(item.company)),displayState(item.condition),item.stock,item.available,
        manager() ? action('Edit equipment','equipment',item.id) : '—']),'Equipment inventory'))}
      ${panel('Equipment custody history',checkoutRows(entries,'Equipment custody history'))}`;
  }

  function equipmentModal(id) {
    const item = get('studio-equipment')?.inventory.find((row) => row.id === Number(id));
    modal(item ? 'Edit equipment' : 'Add equipment','',form('studio/equipment', `
      ${version(item)}${field('code','Asset ID',item?.asset_code,{maxlength:60,required:true})}
      ${field('name','Equipment name',item?.name,{maxlength:120,required:true})}
      ${field('category','Category',item?.category,{maxlength:90,required:true})}${field('serial','Serial number',item?.serial,{maxlength:60})}
      ${select('company','Company',[['','Choose a company'],...['concept','rio','both'].map((key) => [key,companyLabel(key)])],item?.company,true)}
      ${select('condition','Stock condition',[['ready','Ready'],['maintenance','Maintenance'],['retired','Retired']],item?.condition ?? 'ready')}
      ${field('stock','Quantity',item?.stock ?? '1',{type:'number',min:1,max:10000,required:true})}
      ${field('notes','Condition notes or defects',item?.notes,{type:'textarea',full:true,maxlength:700})}
    `, 'Save equipment'));
  }

  function checkoutModal(id) {
    const data = get('studio-equipment');
    modal('Equipment Checkout Checklist','Only the assigned shoot lead can accept custody.',form('studio/equipment/checkout', `
      ${version(null)}${select('taskId','Assigned shoot',[['','Choose a shoot'],...scopeOptions(data.shoots,(row) => row.title)],id,true)}
      <div class="full studio-line-list" data-checkout-lines>${checkoutLine(data)}</div>
      <div class="full">${action('Add equipment row','checkout-line','','plus')}</div>
      ${check('confirm','I hereby acknowledge that I have checked the equipment listed above and accept responsibility for its proper handling, safekeeping and return. I will promptly report any missing, damaged or malfunctioning equipment.',true)}
    `,'Submit Equipment Checklist'));
  }

  function checkoutLine(data) {
    return `<fieldset class="studio-checkout-row"><legend>Item in custody</legend><div class="form-grid">
      ${select('equipmentId','Equipment',[['','Choose an item'],...scopeOptions(data.inventory.filter((item) => item.available > 0 && item.condition === 'ready'),
        (item) => item.asset_code + ' · ' + item.name + ' (' + item.available + ')')],'',true)}
      ${field('quantity','Quantity',1,{type:'number',min:1,required:true})}
      ${field('condition','Condition before checkout','',{maxlength:400,required:true,full:true})}
      ${field('accessories','Accessories included','',{maxlength:600})}${field('damage','Existing damage','',{maxlength:600})}
      ${field('notes','Notes','',{maxlength:600})}${field('previousVersion','Previous version for an amendment',0,{type:'number',min:0})}
      </div>${action('Remove equipment row','remove-line','','x')}</fieldset>`;
  }

  function returnModal(id, inspect = false) {
    const row = get('studio-equipment')?.checkouts.find((item) => item.id === Number(id));
    if (!row) return;
    const options = inspect ? [['verified','Verified and returned'],['partial','Partially returned'],['missing','Missing'],['damaged','Damaged'],['maintenance','Requires maintenance'],['investigation','Under investigation']] :
      [['returned','Available and in good condition'],['damaged','Available but damaged'],['missing','Missing'],['mismatch','Quantity mismatch'],['separate','Returned separately'],['retained','Pending return']];
    modal(inspect ? 'Verify physical return' : 'Declare equipment return',e(row.equipment_name + ' · ' + row.shoot_name),form('studio/equipment/' + (inspect ? 'inspect' : 'return'), `
      ${version(row)}${select('status','Outcome',[['','Choose an outcome'],...options],'',true)}
      ${inspect ? '' : field('quantity','Quantity accounted for',row.quantity,{type:'number',required:true,min:0,max:row.quantity}) +
        field('condition','Condition after the shoot','',{full:true,required:true,maxlength:400})}
      ${field('notes',inspect ? 'Inspection findings' : 'Damage, missing items or comments','',{type:'textarea',full:true,maxlength:800})}
      ${inspect ? '' : check('confirm','I confirm that I have checked all equipment entrusted to me for this shoot and have accurately reported any missing or damaged items.',true)}
    `,inspect ? 'Save verification' : 'Submit item return'));
  }

  function ownTasks() {
    return state().tasks.filter((task) => task.employee_id === actor().id && task.created_by === actor().id &&
      task.category !== 'Photo shoot' && !task.parent_shoot_id && !task.daily_plan_id && !task.evidence_required &&
      !task.is_open && !task.project_id && task.work_state === 'ready');
  }

  function personalTasksPage() {
    const tasks = ownTasks();
    return heading('My Tasks','Manage your own work and deadlines.',action('Add task','personal','','plus','primary')) +
      panel('Personal tasks',table(['Task','Company','Date / deadline','Priority','Status','Actions'],tasks.map((row) => [
        e(row.title) + '<small>' + e(row.description) + '</small>',e(companyLabel(row.company)),
        e(day(row.start_at) + (row.personal_date_only ? '' : ' · ' + time(row.start_at))) + '<small>' + e(row.personal_deadline || '') + '</small>',
        row.priority ? 'High' : 'Normal',row.completed_at ? 'Completed' : 'Open',
        `<div class="studio-actions">${button('Attachments','task-files','paperclip','secondary',row.id)}
          ${!row.completed_at ? action('Edit task','personal',row.id) + action('Mark task completed','complete',row.id,'check') +
          action('Archive task','archive',row.id,'archive') : ''}</div>`,
      ]),'Personal tasks'));
  }

  function personalModal(id) {
    const row = id ? lookup('tasks',id) : null;
    const editingOther = row && row.employee_id !== actor().id;
    modal(row ? 'Edit personal task' : 'Add personal task','',form('tasks', `
      ${version(row)}${hidden('personal','true')}${row && manager() ? hidden('employeeId',row.employee_id) : ''}
      ${row ? '' : requestKey()}${companies(row?.company)}
      ${field('title','Task title',row?.title,{full:true,required:true,maxlength:100})}
      ${row ? hidden('category',row.category) : select('category','Category',[['Editing','Editing'],['Planning','Planning'],['Studio','Studio'],['Other','Other']],'Other')}
      ${select('priority','Priority',[['normal','Normal'],['high','High']],row?.priority ? 'high' : 'normal')}
      ${field('startDate','Scheduled date',row ? day(row.start_at) : today(),{type:'date',required:true})}
      ${field('startTime','Start time (IST)',row && !row.personal_date_only ? localInput(row.start_at).split('T')[1] : '',{type:'time'})}
      ${field('endTime','End time (IST)',row && !row.personal_date_only ? localInput(row.start_at + 60000 * row.estimate).split('T')[1] : '',{type:'time'})}
      ${field('estimate','Estimated minutes',row?.estimate ?? 60,{type:'number',required:true,min:1,max:1440})}
      ${field('deadline','Deadline',row?.personal_deadline,{type:'date'})}
      ${field('location','Location',row?.location,{maxlength:100})}
      ${field('description','Description',row?.description,{type:'textarea',maxLength:1600,full:true})}
      ${field('notes','Notes',row?.shoot_notes,{type:'textarea',maxLength:1600,full:true})}
      ${editingOther ? '<p class="full field-note">Changes apply to the assigned employee’s calendar.</p>' : ''}
    `,'Save personal task'));
  }

  function simpleReason(title, subtitle, route, fields, label, required = true) {
    modal(title,subtitle,form(route,Object.entries(fields).map(([key,value]) => hidden(key,value)).join('') +
      field('reason','Reason','',{type:'textarea',full:true,maxlength:500,required}),label));
  }

  async function handle(buttonNode) {
    const name = buttonNode.dataset.action.slice(7);
    const id = buttonNode.dataset.id;
    const value = buttonNode.dataset.studioValue;
    if (name === 'retry') return load(id,true);
    if (name === 'cash') return cashModal(id);
    if (name === 'cash-state') {
      const [source, actionName] = value.split(':');
      const row = get('studio-finance')?.entries.find((entry) => entry.source === source && entry.id === Number(id));
      if (!row) return;
      const label = {void:'Reverse',restore:'Restore',reconcile:'Reconcile'}[actionName];
      return simpleReason(label + ' transaction', e([row.name,companyLabel(row.company),money(row.amount_paise)].join(' · ')) +
        (actionName === 'void' ? '. The amount will be removed from active cash totals.' : actionName === 'restore' ? '. The amount will return to active cash totals.' : ''),
      source === 'cash' ? 'studio/finance' : 'ledger/void', { id, editRevision:row.edit_revision, kind:source, company:row.company, action:actionName },label);
    }
    if (name === 'template') return termsModal(id);
    if (name === 'profile') return profileModal(id);
    if (name === 'document-new') return documentModal(id);
    if (name === 'document') return openDocument(id);
    if (['document-edit','document-convert','document-duplicate','document-state','invoice-payment'].includes(name)) {
      const row = await request('studio/document?id=' + encodeURIComponent(id));
      if (name === 'invoice-payment') return cashModal(null,row);
      if (name === 'document-state') return simpleReason(displayState(value) + ' document',e(row.number + ' · ' + money(row.total_paise)),
        'studio/document',{id,editRevision:row.edit_revision,company:row.company,action:value},'Confirm',value === 'void');
      return documentModal(name === 'document-convert' ? 'invoice' : row.kind,row,name.slice(9) === 'edit' ? 'save' : name.slice(9));
    }
    if (name === 'add-line' || name === 'checkout-line') {
      const formNode = buttonNode.form;
      const listNode = formNode.querySelector(name === 'add-line' ? '[data-studio-lines]' : '[data-checkout-lines]');
      if (listNode.children.length >= 100) return;
      listNode.insertAdjacentHTML('beforeend',name === 'add-line' ? lineFields() : checkoutLine(get('studio-equipment')));
      listNode.lastElementChild.querySelector('input,select').focus();
      return;
    }
    if (name === 'remove-line') {
      const row = buttonNode.closest('fieldset');
      const container = row.parentElement;
      if (container.children.length < 2) return;
      const adjacent = row.nextElementSibling ?? row.previousElementSibling;
      const formNode = buttonNode.form;
      row.remove();
      adjacent.querySelector('input,select').focus();
      return updateEstimate(formNode);
    }
    if (name === 'month') {
      const query = filters['shoot-register'];
      const date = new Date(query.month + '-01T12:00:00Z');
      date.setUTCMonth(date.getUTCMonth() + Number(id));
      query.month = dateOnly(date).slice(0,7);
      return load('shoot-register',true);
    }
    if (name === 'register-edit') return registerModal(id);
    if (name === 'assign-shift') return assignShift(id);
    if (name === 'exception') return exception(id);
    if (name === 'exception-review') {
      const row = get('studio-shifts')?.pending.find((item) => item.id === Number(id));
      if (!row) return;
      return modal('Review attendance request',e(row.employee_name) + ' · ' + e(row.day_from),form('hr/review', `
        ${version(row)}${select('status','Decision',[['approved','Approve'],['declined','Decline']],'approved')}
        <p class="full">Attempt ${timestamp(row.attempted_at)} · Requested ${timestamp(row.clock_in)}</p>
        ${field('correctedClockIn','Corrected check-in (IST)','',{type:'time'})}
        ${field('correctedClockOut','Corrected check-out (IST)','',{type:'time'})}
        ${field('note','Decision note','',{type:'textarea',full:true,maxlength:400})}
      `, 'Save decision'));
    }
    if (name === 'equipment') return equipmentModal(id);
    if (name === 'checkout') {
      if (!get('studio-equipment')) snapshots['studio-equipment'] = { value: await request('studio/equipment') };
      return checkoutModal(id);
    }
    if (name === 'return' || name === 'inspect') return returnModal(id,name === 'inspect');
    if (name === 'personal') return personalModal(id);
    if (name === 'complete' || name === 'archive') {
      const row = lookup('tasks',id);
      if (!row) return;
      if (name === 'archive') return simpleReason('Archive personal task',e(row.title),'studio/task/archive',
        {id,editRevision:row.edit_revision},'Archive task');
      return modal('Complete personal task',e(row.title),form('task-action',hidden('taskId',id) + hidden('action','complete-personal'),'Mark complete'));
    }
  }

  function page(name) {
    if (name === 'personal-tasks') return personalTasksPage();
    const current = snapshots[name];
    const title = labels[name];
    const create = {
      'studio-finance': ['Record transaction','cash',''],
      quotations:['Create quotation','document-new','quote'], invoices:['Create invoice','document-new','invoice'],
      'shoot-register':['Add register entry','register-edit',''], 'studio-equipment': manager() ? ['Add equipment','equipment',''] : null,
      'studio-shifts': manager() ? ['Assign shift','assign-shift',''] : null,
    }[name];
    const createButton = create ? action(...create,'plus','primary') : '';
    const checkoutButton = name === 'studio-equipment' ? action('Equipment checkout','checkout','','clipboard-check') : '';
    const head = heading(title,'', `<div class="studio-actions">${createButton}${checkoutButton}</div>`);
    if (!current?.value) {
      return head + `<section class="panel studio-panel"><p role="status">${current?.error ? e(current.error) : 'Loading ' + e(title.toLowerCase()) + '…'}</p>
        ${current?.error ? action('Retry','retry',name,'refresh-cw') : ''}</section>`;
    }
    return head + ({ 'studio-finance':financeView, quotations:(data) => documentsView(data,'quote'), invoices:(data) => documentsView(data,'invoice'),
      'shoot-register':registerView, 'studio-equipment':equipmentView, 'studio-shifts':shiftsView })[name](current.value);
  }

  function serialize(kind, fields, data) {
    if (kind === 'studio/document') {
      data.confirmTax = fields.has('confirmTax');
      data.client = Object.fromEntries(Object.keys(clientFields).map((key) => [''+key,data['client_'+key]]));
      const columns = ['lineDescription','lineCode','lineQuantity','lineUnit','lineDiscount'].map((key) => fields.getAll(key));
      data.lines = columns[0].map((description,index) => ({description,code:columns[1][index],quantity:columns[2][index],unit:columns[3][index],discount:columns[4][index]}));
      const remove = [...Object.keys(clientFields).map((key) => 'client_' + key),'lineDescription','lineCode','lineQuantity','lineUnit','lineDiscount'];
      remove.forEach((key) => delete data[key]);
    }
    if (kind === 'studio/equipment/checkout') {
      const names = ['equipmentId','quantity','condition','accessories','damage','notes','previousVersion'];
      const columns = names.map((key) => fields.getAll(key));
      data.items = columns[0].map((_,index) => Object.fromEntries(names.map((key,column) => [key,columns[column][index]])));
    }
    if (kind.startsWith('studio/equipment/')) data.confirm = fields.has('confirm');
    if (kind === 'studio/shifts') {
      const minutes = (value) => value ? Number(value.slice(0,2)) * 60 + Number(value.slice(3)) : '';
      data.start = minutes(data.startTime);
      data.end = minutes(data.endTime);
      data.confirmAlternate = fields.has('confirmAlternate');
      data.weekdays = fields.getAll('weekday').reduce((mask,bit) => mask | 1 << Number(bit),0);
    }
  }

  const departure = (id) => modal('End shift','Record your actual departure time.',form('attendance', `
    ${hidden('shiftId',id)}${hidden('action','end-shift')}
    <p class="full">If you have time remaining, enter a reason. If your equipment checks are unfinished, declare the items in <a href="#studio-equipment" data-studio-equipment-link>Equipment</a>.</p>
    ${field('departureReason','Early departure or equipment exception reason','',{type:'textarea',maxLength:500,full:true})}
    ${check('emergency','Record an emergency departure with any outstanding equipment flagged for review.')}
  `,'End shift'));

  const invalidate = async (name) => {
    for (const key of Object.keys(snapshots)) delete snapshots[key];
    await load(name,true);
  };
  return { page, load, reset, handle, controlled, selectPreset, updateEstimate, exception, departure, serialize, invalidate };
}
