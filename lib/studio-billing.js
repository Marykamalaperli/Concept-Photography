import { belongsToCompany, operatingCompanies } from '../public/companies.js';
import { checkEditRevision } from './edit-revision.js';
import { roleAllows } from './scoped-access.js';
import { validDay } from './hr-policy.js';
import { recordBusinessAudit } from './studio-notices.js';

export const cashKinds = ['income', 'advance', 'balance', 'receipt', 'refund', 'expense', 'adjustment-in', 'adjustment-out'];
export const outgoingCash = new Set(['expense', 'refund', 'adjustment-out']);
const receiving = new Set(['advance', 'balance', 'receipt']);
const profileFields = ['legalName', 'address', 'phone', 'email', 'website', 'gstin', 'pan', 'bankName', 'accountNumber', 'ifsc', 'beneficiary', 'signatory', 'numberPrefix'];
const clientFields = ['name', 'contact', 'address', 'phone', 'email', 'website', 'gstin', 'placeOfSupply'];
const documentFields = ['subject', 'plan', 'services', 'deliverables', 'terms', 'paymentSchedule', 'notes'];
const MAX = 999_999_999_999;

function scaled(value, precision, max, label) {
  const match = /^(\d{1,12})(?:\.(\d{1,3}))?$/.exec(String(value ?? '0').trim());
  if (!match || (match[2]?.length ?? 0) > precision) throw new TypeError('Enter a valid ' + label + '.');
  const amount = Number(match[1]) * 10 ** precision + Number((match[2] ?? '').padEnd(precision, '0'));
  if (!Number.isSafeInteger(amount) || amount > max) throw new TypeError('Enter a valid ' + label + '.');
  return amount;
}

const round = (amount, multiplier, divisor) => Number((BigInt(amount) * BigInt(multiplier) + BigInt(divisor / 2)) / BigInt(divisor));

export function calculateBilling(data) {
  if (!Array.isArray(data.lines) || !data.lines.length || data.lines.length > 100) throw new TypeError('Enter 1 to 100 service rows.');
  const lines = data.lines.map((line) => {
    const quantity = scaled(line.quantity, 3, 1_000_000, 'quantity');
    const unit = scaled(line.unit, 2, MAX, 'unit price');
    const total = round(unit, quantity, 1000);
    const discount = scaled(line.discount, 2, total, 'line discount');
    if (quantity < 1 || total > MAX) throw new TypeError('Enter a valid service row quantity and price.');
    return { unit, quantity, discount, total: total - discount };
  });
  const charges = scaled(data.charges, 2, MAX, 'additional charge');
  const subtotal = lines.reduce((sum, line) => sum + line.total, charges);
  if (!subtotal || subtotal > MAX) throw new TypeError('Enter a valid taxable subtotal.');
  if (!['none', 'split', 'igst'].includes(data.taxMode)) throw new TypeError('Choose GST treatment.');
  const taxRate = scaled(data.taxRate, 2, 10_000, 'GST rate');
  const tdsRate = scaled(data.tdsRate, 2, 10_000, 'TDS rate');
  if (!['gross', 'subtotal'].includes(data.tdsBasis)) throw new TypeError('Choose the TDS calculation basis.');
  if (data.taxMode === 'none' && taxRate) throw new TypeError('Enter 0 GST for the no GST option.');
  const central = data.taxMode === 'split' ? round(subtotal, taxRate, 20_000) : 0;
  const state = central;
  const integrated = data.taxMode === 'igst' ? round(subtotal, taxRate, 10_000) : 0;
  const tax = central + state + integrated;
  const rounding = data.rounding ? (String(data.rounding).startsWith('-') ? -1 : 1) *
    scaled(String(data.rounding).replace(/^-/, ''), 2, 100, 'rounding adjustment') : 0;
  const total = subtotal + tax + rounding;
  const withholding = round(data.tdsBasis === 'gross' ? total : subtotal, tdsRate, 10_000);
  if (total < 1 || total < withholding) throw new TypeError('The net amount cannot be negative.');
  return { lines, charges, subtotal, tax, central, state, integrated, withholding, rounding, total, net: total - withholding };
}

export function createStudioBilling(db, { RequestError, text, optional, paise, idValue }) {
  function companyChoice(company) {
    if (!operatingCompanies.includes(company)) throw new RequestError('Select Company.');
    return company;
  }

  async function authorize(store, actor, company) {
    companyChoice(company);
    if (!actor.is_admin && (!await roleAllows(store, actor, 'manage-finance') ||
      !belongsToCompany((await store.get('SELECT company FROM employees WHERE id = ?', actor.id))?.company, company))) {
      throw new RequestError('This company is outside your finance access.', 403);
    }
    return company;
  }

  function date(value, label) {
    if (!validDay(value)) throw new RequestError('Enter a valid ' + label + '.');
    return value;
  }

  function fields(input, keys) {
    return Object.fromEntries(keys.map((key) => [key, optional(input?.[key], key, ['address', 'plan', 'services', 'deliverables', 'terms', 'notes'].includes(key) ? 5000 : 350) ?? '']));
  }

  async function profile(body, actor, now) {
    if (!actor.is_admin) throw new RequestError('Only administrators can change billing profiles.', 403);
    const company = companyChoice(body.company);
    const details = fields(body, profileFields);
    details.legalName = text(body.legalName, 'legal name', 200);
    if (!/^[A-Z0-9]{1,12}$/.test(details.numberPrefix)) throw new RequestError('Use 1 to 12 capital letters or digits for the number prefix.');
    details.firstQuote = Number(body.firstQuote || 1);
    details.firstInvoice = Number(body.firstInvoice || 1);
    for (const number of [details.firstQuote, details.firstInvoice]) {
      if (!Number.isInteger(number) || number < 1 || number > 999999) throw new RequestError('Enter a valid first document sequence number.');
    }
    return db.transaction(async (store) => {
      const current = await store.get('SELECT * FROM studio_billing_profiles WHERE company = ?', company);
      checkEditRevision(body, current, RequestError);
      const row = await store.get(`INSERT INTO studio_billing_profiles(company,details) VALUES (?,?)
        ON CONFLICT(company) DO UPDATE SET details=excluded.details, edit_revision=studio_billing_profiles.edit_revision+1 RETURNING *`, company, JSON.stringify(details));
      // Record the change without duplicating account numbers in the general audit archive.
      await recordBusinessAudit(store, actor.id, 'billing profile', company === 'concept' ? 1 : 2, 'billing profile updated', now, { company });
      return row;
    });
  }

  async function template(body, actor, now) {
    if (!actor.is_admin) throw new RequestError('Only administrators can maintain billing terms.', 403);
    const company = companyChoice(body.company);
    const name = text(body.name, 'template title', 140);
    const terms = text(body.terms, 'reusable terms', 5000);
    return db.transaction(async (store) => {
      const current = body.id ? await store.get('SELECT * FROM studio_billing_templates WHERE id=? AND company=?', idValue(body.id),company) : null;
      if (body.id && !current) throw new RequestError('Template not found.', 404);
      checkEditRevision(body,current,RequestError);
      if (await store.get('SELECT 1 FROM studio_billing_templates WHERE company=? AND name=? AND id<>?',company,name,current?.id ?? 0)) {
        throw new RequestError('This company already has a template with this title.',409);
      }
      const row = current ? await store.get(`UPDATE studio_billing_templates SET name=?,terms=?,changed_by=?,changed_at=?,edit_revision=edit_revision+1
        WHERE id=? RETURNING *`,name,terms,actor.id,now,current.id) : await store.get(`INSERT INTO studio_billing_templates(company,name,terms,changed_by,changed_at)
        VALUES (?,?,?,?,?) RETURNING *`,company,name,terms,actor.id,now);
      await recordBusinessAudit(store,actor.id,'billing template',row.id,'template saved',now,{company});
      return row;
    });
  }

  async function relation(store, body, company) {
    const links = Object.fromEntries(['clientId', 'taskId', 'projectId'].map((key) => {
      const value = body[key];
      const id = idValue(value);
      if (value && !id) throw new RequestError('Choose a valid linked record.');
      return [key, id || null];
    }));
    const { clientId, taskId, projectId } = links;
    const task = taskId ? await store.get("SELECT id,company,client_id,project_id FROM tasks WHERE id = ? AND category = 'Photo shoot'", taskId) : null;
    const project = projectId ? await store.get('SELECT id,company,client_id FROM projects WHERE id = ?', projectId) : null;
    if (taskId && task?.company !== company || projectId && project?.company !== company) {
      throw new RequestError('Use the company assigned to the linked shoot or project.');
    }
    if (clientId && !await store.get('SELECT 1 FROM clients WHERE id = ?', clientId)) throw new RequestError('Client not found.', 404);
    if (task?.project_id && projectId && task.project_id !== projectId ||
      clientId && [task?.client_id, project?.client_id].some((id) => id && id !== clientId)) {
      throw new RequestError('The client, shoot and project must match.');
    }
    const resolvedProject = project ?? (task?.project_id ? await store.get('SELECT id,company,client_id FROM projects WHERE id = ?', task.project_id) : null);
    if (resolvedProject && resolvedProject.company !== company) throw new RequestError('Use the company assigned to the linked project.');
    return { clientId: clientId ?? task?.client_id ?? resolvedProject?.client_id ?? null, taskId, projectId: resolvedProject?.id ?? null };
  }

  async function numberFor(store, company, kind, on, billing) {
    const [year, month] = on.split('-');
    const period = String(Number(year) - Number(Number(month) < 4));
    while (true) {
      const { sequence } = await store.get(`INSERT INTO studio_billing_sequences(company,kind,period,sequence) VALUES (?,?,?,?)
        ON CONFLICT(company,kind,period) DO UPDATE SET sequence = sequence + 1 RETURNING sequence`,
      company, kind, period, kind === 'quote' ? billing.firstQuote : billing.firstInvoice);
      const number = billing.numberPrefix + month + year + sequence + (kind === 'quote' ? 'Q' : '');
      if (!await store.get('SELECT 1 FROM studio_billing_documents WHERE company=? AND number=? COLLATE NOCASE', company, number)) return number;
    }
  }

  async function document(body, actor, now) {
    const company = companyChoice(body.company);
    return db.transaction(async (store) => {
      await authorize(store, actor, company);
      const key = !body.id && optional(body.requestKey, 'request ID', 100);
      const replay = key && await store.get(`SELECT d.* FROM studio_billing_requests r JOIN studio_billing_documents d ON d.id=r.document_id
        WHERE r.actor_id=? AND r.request_key=?`,actor.id,key);
      if (replay) {
        if (replay.company !== company) throw new RequestError('Open a fresh document form.',409);
        return replay;
      }
      const current = body.id ? await store.get('SELECT * FROM studio_billing_documents WHERE id = ?', idValue(body.id)) : null;
      if (body.id && !current) throw new RequestError('Document not found.', 404);
      if (current) await authorize(store, actor, current.company);
      if (current && current.company !== company) throw new RequestError('Use a new document to change the issuing company.');
      checkEditRevision(body, current, RequestError);
      const action = body.action || 'save';
      const from = body.sourceId ? await store.get('SELECT * FROM studio_billing_documents WHERE id=?', idValue(body.sourceId)) : null;
      if (body.sourceId && (!from || from.company !== company)) throw new RequestError('Source document not found.', 404);
      const kind = action === 'convert' ? 'invoice' : current?.kind ?? from?.kind ?? body.kind;
      if (!['invoice', 'quote'].includes(kind)) throw new RequestError('Choose a document type.');
      if (action === 'convert' && (current || from?.kind !== 'quote' || !['issued', 'accepted'].includes(from.status))) {
        throw new RequestError('Choose a sent or accepted quotation to convert.', 409);
      }
      if (action === 'convert') {
        const existing = await store.get('SELECT * FROM studio_billing_documents WHERE quote_id = ?', from.id);
        if (existing) return existing;
      }
      if (action === 'duplicate' && (!from || current)) throw new RequestError('Choose a document to duplicate.');
      if (!['save','duplicate','convert','issue','accept','reject','void'].includes(action)) throw new RequestError('Choose a valid document action.');
      if (current?.status === 'void') throw new RequestError('This document has been cancelled.', 409);
      const updateStatus = ['issue','accept','reject','void'].includes(action);
      const reason = optional(body.reason, 'change reason', 500);
      let row;
      if (updateStatus) {
        if (!current || action === 'issue' && current.status !== 'draft' ||
          ['accept', 'reject'].includes(action) && (kind !== 'quote' || current.status !== 'issued') ||
          action === 'void' && (!reason || current.status !== 'draft' && !actor.is_admin)) {
          throw new RequestError('This action is unavailable or requires an administrator and a cancellation reason.', 409);
        }
        if (action === 'void' && kind === 'invoice' && await store.get(`SELECT 1 FROM studio_cash_entries WHERE invoice_id=? AND voided_at IS NULL
          UNION ALL SELECT 1 FROM payments WHERE billing_invoice_id=? AND voided_at IS NULL`, current.id, current.id)) {
          throw new RequestError('Reverse the linked receipts before voiding this invoice.', 409);
        }
        if (action === 'void' && kind === 'quote' && await store.get("SELECT 1 FROM studio_billing_documents WHERE quote_id=? AND status<>'void'", current.id)) {
          throw new RequestError('Cancel the linked invoice before cancelling its quotation.', 409);
        }
        row = await store.get(`UPDATE studio_billing_documents SET status=?, edit_revision=edit_revision+1, changed_at=?,changed_by=? WHERE id=? RETURNING *`,
          { issue: 'issued', accept: 'accepted', reject: 'rejected', void: 'void' }[action], now, actor.id, current.id);
      } else {
        if (current && current.status !== 'draft' && (!actor.is_admin || !reason)) {
          throw new RequestError('An administrator and a reason are required to revise an issued document.', 409);
        }
        if (current?.status !== undefined && current.status !== 'draft' && await store.get(`SELECT 1 FROM studio_cash_entries WHERE invoice_id=? AND voided_at IS NULL
          UNION ALL SELECT 1 FROM payments WHERE billing_invoice_id=? AND voided_at IS NULL`, current.id, current.id)) {
          throw new RequestError('Reverse linked receipts before financial revision of this invoice.', 409);
        }
        const dateOn = date(body.dateOn, 'document date');
        const dueOn = body.dueOn ? date(body.dueOn, 'validity or payment due date') : null;
        if (dueOn && dueOn < dateOn) throw new RequestError('The due date must be on or after the document date.');
        const settings = await store.get('SELECT details FROM studio_billing_profiles WHERE company = ?', company);
        if (!settings) throw new RequestError('Configure the billing profile for this company first.', 409);
        const billing = current ? JSON.parse(current.details).billing : JSON.parse(settings.details);
        const original = from ? JSON.parse(from.details) : null;
        const source = original ? { ...original.input, ...body, client: original.client } : body;
        const links = await relation(store, original ? { clientId: from.client_id, taskId: from.task_id, projectId: from.project_id } : body, company);
        const client = fields(source.client, clientFields);
        if (!client.name && links.clientId) client.name = (await store.get('SELECT name FROM clients WHERE id=?', links.clientId)).name;
        client.name = text(client.name, 'client or business name', 200);
        if (body.confirmTax !== true) throw new RequestError('Confirm the tax treatment for this document.');
        const input = { ...fields(source, documentFields), taxMode: source.taxMode, taxRate: source.taxRate ?? '0',
          tdsRate: source.tdsRate ?? '0', tdsBasis: source.tdsBasis, charges: source.charges ?? '0', rounding: source.rounding ?? '0', lines: source.lines };
        let calculated;
        try { calculated = calculateBilling(input); } catch (error) { if (error instanceof TypeError) throw new RequestError(error.message); throw error; }
        input.lines = input.lines.map((line) => ({
          description: text(line.description, 'service description', 550), code: optional(line.code, 'HSN or SAC', 35),
          unit: String(line.unit ?? '0'), quantity: String(line.quantity), discount: String(line.discount ?? '0'),
        }));
        const display = JSON.stringify({ billing, client, input, calculated });
        const requestedNumber = optional(body.number, 'document number', 40)?.toUpperCase();
        const number = requestedNumber || current?.number || await numberFor(store, company, kind, dateOn, billing);
        if (!/^[A-Z0-9/-]+$/.test(number)) throw new RequestError('Use letters, digits, slashes or hyphens in document numbers.');
        if (current?.status !== undefined && current.status !== 'draft' && number !== current.number) throw new RequestError('Keep the number of an issued document.');
        if (await store.get('SELECT 1 FROM studio_billing_documents WHERE company=? AND number=? COLLATE NOCASE AND id<>?', company, number, current?.id ?? 0)) {
          throw new RequestError('This document number is already in use.', 409);
        }
        const values = [number, dateOn, dueOn, links.clientId, links.taskId, links.projectId, display, calculated.subtotal,
          calculated.tax, calculated.withholding, calculated.total, now, actor.id];
        row = current ? await store.get(`UPDATE studio_billing_documents SET number=?,date_on=?,due_on=?,client_id=?,task_id=?,project_id=?,
          details=?,subtotal_paise=?,tax_paise=?,withholding_paise=?,total_paise=?,changed_at=?,changed_by=?,edit_revision=edit_revision+1
          WHERE id=? RETURNING *`, ...values, current.id) : await store.get(`INSERT INTO studio_billing_documents
          (number,date_on,due_on,client_id,task_id,project_id,details,subtotal_paise,tax_paise,withholding_paise,total_paise,changed_at,changed_by,company,kind,status,quote_id)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'draft',?) RETURNING *`, ...values, company, kind, action === 'convert' ? from.id : null);
      }
      if (key) await store.run('INSERT INTO studio_billing_requests(actor_id,request_key,document_id) VALUES (?,?,?)',actor.id,key,row.id);
      await store.run('INSERT INTO studio_billing_revisions(document_id,revision,snapshot,reason,changed_by,changed_at) VALUES (?,?,?,?,?,?)',
        row.id, row.edit_revision, JSON.stringify(row), reason ?? action, actor.id, now);
      await recordBusinessAudit(store, actor.id, 'billing document', row.id, action, now, { company, reason });
      return row;
    });
  }

  async function cash(body, actor, now) {
    const company = companyChoice(body.company);
    return db.transaction(async (store) => {
      await authorize(store, actor, company);
      const current = body.id ? await store.get('SELECT * FROM studio_cash_entries WHERE id=?', idValue(body.id)) : null;
      if (body.id && !current) throw new RequestError('Transaction not found.', 404);
      if (current) await authorize(store, actor, current.company);
      checkEditRevision(body, current, RequestError);
      const action = body.action || 'save';
      const reason = optional(body.reason, 'change reason', 500);
      if (current?.reconciled_at && (!actor.is_admin || !reason)) throw new RequestError('An administrator and a correction reason are required for a reconciled transaction.', 409);
      let row;
      if (['void', 'restore', 'reconcile'].includes(action)) {
        if (!current || !actor.is_admin || !reason) throw new RequestError('An administrator and a reason are required.', 403);
        if (action === 'restore' && !current.voided_at || action !== 'restore' && current.voided_at) throw new RequestError('This transaction has already changed.', 409);
        if (action === 'restore') {
          await validateInvoice(store, current.invoice_id, current.company, current.kind, current.amount_paise, current.id);
          await checkReference(store, current.company, current.reference, current.id);
        }
        row = action === 'reconcile' ? await store.get(`UPDATE studio_cash_entries SET reconciled_at=?,edit_revision=edit_revision+1,
          changed_at=?,changed_by=? WHERE id=? RETURNING *`, now, now, actor.id, current.id) :
          await store.get(`UPDATE studio_cash_entries SET voided_at=?,voided_by=?,void_reason=?,edit_revision=edit_revision+1,
            changed_at=?,changed_by=? WHERE id=? RETURNING *`, action === 'void' ? now : null, action === 'void' ? actor.id : null,
          action === 'void' ? reason : null, now, actor.id, current.id);
      } else {
        if (action !== 'save' || current?.voided_at) throw new RequestError('Restore this transaction before editing.', 409);
        const kind = body.kind;
        if (!cashKinds.includes(kind)) throw new RequestError('Choose a valid transaction type.');
        const key = !current ? optional(body.requestKey, 'request ID', 100) : null;
        const previous = key ? await store.get('SELECT * FROM studio_cash_entries WHERE request_actor_id=? AND request_key=?', actor.id, key) : null;
        if (previous) {
          await authorize(store, actor, previous.company);
          return previous;
        }
        const amount = paise(body.amount);
        const invoiceId = idValue(body.invoiceId) || null;
        if (body.invoiceId && !invoiceId) throw new RequestError('Choose a valid invoice.');
        const invoice = await validateInvoice(store, invoiceId, company, kind, amount, current?.id);
        const links = await relation(store, body, company);
        if (invoice && [[links.clientId, invoice.client_id], [links.taskId, invoice.task_id], [links.projectId, invoice.project_id]]
          .some(([chosen, existing]) => chosen && existing && chosen !== existing)) throw new RequestError('The invoice and linked records must match.');
        const reference = optional(body.reference, 'transaction reference', 140);
        if ((invoiceId || links.taskId && !outgoingCash.has(kind)) && !reference) throw new RequestError('Enter a unique reference for a linked receipt.');
        await checkReference(store, company, reference, current?.id);
        const values = [company, kind, text(body.name, 'transaction name', 200), text(body.category, 'category', 100), amount,
          date(body.dateOn, 'transaction date'), optional(body.method, 'payment method', 100), reference,
          optional(body.notes, 'notes', 1000), links.clientId ?? invoice?.client_id ?? null, links.taskId ?? invoice?.task_id ?? null,
          links.projectId ?? invoice?.project_id ?? null, invoiceId, now, actor.id];
        row = current ? await store.get(`UPDATE studio_cash_entries SET company=?,kind=?,name=?,category=?,amount_paise=?,date_on=?,method=?,
          reference=?,notes=?,client_id=?,task_id=?,project_id=?,invoice_id=?,changed_at=?,changed_by=?,edit_revision=edit_revision+1
          WHERE id=? RETURNING *`, ...values, current.id) : await store.get(`INSERT INTO studio_cash_entries
          (company,kind,name,category,amount_paise,date_on,method,reference,notes,client_id,task_id,project_id,invoice_id,changed_at,changed_by,request_key,request_actor_id)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING *`, ...values, key, actor.id);
      }
      await recordBusinessAudit(store, actor.id, 'cash transaction', row.id, action, now, { company, reason, before: current, after: row });
      return row;
    });
  }

  async function validateInvoice(store, id, company, kind, amount, currentId = 0) {
    if (!id) {
      if (kind === 'receipt') throw new RequestError('Choose an invoice for a client receipt.');
      return null;
    }
    const invoice = await store.get("SELECT * FROM studio_billing_documents WHERE id=? AND kind='invoice' AND status='issued' AND company=?", id, company);
    if (!invoice || !receiving.has(kind)) throw new RequestError('Choose an issued invoice of the same company for this receipt.');
    const { paid } = await store.get(`SELECT (SELECT COALESCE(SUM(amount_paise),0) FROM studio_cash_entries WHERE invoice_id=? AND id<>? AND voided_at IS NULL) +
      (SELECT COALESCE(SUM(amount_paise),0) FROM payments WHERE billing_invoice_id=? AND voided_at IS NULL) AS paid`, id, currentId, id);
    if (paid + amount > invoice.total_paise - invoice.withholding_paise) throw new RequestError('The receipt exceeds the invoice balance.');
    return invoice;
  }

  async function checkReference(store, company, reference, id = 0) {
    if (reference && await store.get(`SELECT 1 FROM studio_cash_entries WHERE company=? AND reference=? COLLATE NOCASE AND id<>? AND voided_at IS NULL
      UNION ALL SELECT 1 FROM payments WHERE transaction_ref=? COLLATE NOCASE AND voided_at IS NULL`, company, reference, id, reference)) {
      throw new RequestError('This payment reference is already active.', 409);
    }
  }

  async function getDocument(actor, id) {
    const row = await db.get('SELECT * FROM studio_billing_documents WHERE id=?', idValue(id));
    if (!row) throw new RequestError('Document not found.', 404);
    await authorize(db, actor, row.company);
    const receipts = row.kind === 'invoice' ? await db.all(`SELECT amount_paise,date_on,reference FROM studio_cash_entries WHERE invoice_id=? AND voided_at IS NULL
      UNION ALL SELECT amount_paise,paid_on,transaction_ref FROM payments WHERE billing_invoice_id=? AND voided_at IS NULL ORDER BY 2 DESC`, row.id,row.id) : [];
    return { ...row, receipts };
  }

  async function list(actor, query = {}) {
    const company = query.company || 'all';
    const scope = company === 'all' ? (actor.is_admin || actor.company === 'both' ? operatingCompanies :
      operatingCompanies.filter((value) => value === actor.company)) : [companyChoice(company)];
    if (!scope.length) throw new RequestError('You do not have finance access.', 403);
    for (const value of scope) await authorize(db, actor, value);
    const placeholders = scope.map(() => '?').join(',');
    const dates = [query.from ? date(query.from, 'start date') : '0001-01-01', query.to ? date(query.to, 'end date') : '9999-12-31'];
    if (dates[0] > dates[1]) throw new RequestError('The start date must be before the end date.');
    const documents = await db.all(`SELECT d.id,d.company,d.kind,d.number,d.date_on,d.due_on,d.status,d.client_id,d.task_id,d.project_id,
      d.total_paise,d.tax_paise,d.withholding_paise,d.edit_revision,json_extract(d.details,'$.client.name') AS client_name,
      (SELECT COALESCE(SUM(c.amount_paise),0) FROM studio_cash_entries c WHERE c.invoice_id=d.id AND c.voided_at IS NULL) +
      (SELECT COALESCE(SUM(p.amount_paise),0) FROM payments p WHERE p.billing_invoice_id=d.id AND p.voided_at IS NULL) AS paid,
      EXISTS(SELECT 1 FROM studio_billing_documents i WHERE i.quote_id=d.id AND i.status<>'void') AS converted
      FROM studio_billing_documents d WHERE company IN (${placeholders}) AND date_on BETWEEN ? AND ? ORDER BY date_on DESC,id DESC LIMIT 2001`, ...scope, ...dates);
    const entries = await db.all(`SELECT c.*,COALESCE(n.name,'') AS client_name FROM studio_cash_entries c LEFT JOIN clients n ON n.id=c.client_id
      WHERE c.company IN (${placeholders}) AND c.date_on BETWEEN ? AND ? ORDER BY date_on DESC,id DESC LIMIT 2001`, ...scope, ...dates);
    const legacy = await db.all(`SELECT p.id,p.edit_revision,p.voided_at,p.voided_by,p.void_reason,p.locked_at AS reconciled_at,t.company,p.amount_paise,p.paid_on AS date_on,p.method,
      p.transaction_ref AS reference,p.category,p.note AS notes,t.id AS task_id,t.project_id,t.client_id,c.name AS client_name,'income' AS kind,t.title AS name,'payment' AS source
      FROM payments p JOIN tasks t ON t.id=p.task_id LEFT JOIN clients c ON c.id=t.client_id
      WHERE (t.company IN (${placeholders}) OR (? AND t.company IS NULL)) AND p.paid_on BETWEEN ? AND ?
      UNION ALL SELECT e.id,e.edit_revision,e.voided_at,e.voided_by,e.void_reason,e.locked_at,e.company,e.amount_paise,e.spent_on,e.method,NULL,e.category,e.note,
        e.shoot_id,e.project_id,t.client_id,c.name,'expense',e.name,'expense'
      FROM expenses e LEFT JOIN tasks t ON t.id=e.shoot_id LEFT JOIN clients c ON c.id=t.client_id
      WHERE (e.company IN (${placeholders}) OR (? AND e.company IS NULL)) AND e.spent_on BETWEEN ? AND ? ORDER BY 9 DESC,1 DESC LIMIT 2001`,
    ...scope, Number(actor.is_admin && company === 'all'), ...dates, ...scope, Number(actor.is_admin && company === 'all'), ...dates);
    if ([documents, entries, legacy].some((rows) => rows.length > 2000)) throw new RequestError('Choose a shorter reporting period to include every record.', 413);
    let filteredEntries = [...entries.map((row) => ({ ...row, source: 'cash' })), ...legacy];
    let filteredDocuments = documents;
    for (const [key, name] of [['client', 'client_id'], ['shoot', 'task_id'], ['project', 'project_id']]) {
      if (!query[key]) continue;
      const id = idValue(query[key]);
      filteredEntries = filteredEntries.filter((row) => row[name] === id);
      filteredDocuments = filteredDocuments.filter((row) => row[name] === id);
    }
    if (query.method) filteredEntries = filteredEntries.filter((row) => row.method === query.method);
    if (query.category) filteredEntries = filteredEntries.filter((row) => row.category === query.category);
    if (query.payment === 'outstanding') filteredDocuments = filteredDocuments.filter((row) => row.kind === 'invoice' && row.paid < row.total_paise - row.withholding_paise);
    if (query.payment === 'paid') filteredDocuments = filteredDocuments.filter((row) => row.kind === 'invoice' && row.paid >= row.total_paise - row.withholding_paise);
    if (!actor.is_admin) {
      filteredEntries = filteredEntries.filter((row) => !row.voided_at);
      filteredDocuments = filteredDocuments.filter((row) => row.status !== 'void');
    }
    const totalsFor = (filter) => {
      const rows = filteredEntries.filter((row) => row.company && !row.voided_at && filter(row));
      const docs = filteredDocuments.filter(filter);
      const invoices = docs.filter((row) => row.kind === 'invoice' && row.status === 'issued');
      const sum = (items, mapper) => items.reduce((total, row) => total + mapper(row), 0);
      const received = sum(rows.filter((row) => !outgoingCash.has(row.kind)), (row) => row.amount_paise);
      const spent = sum(rows.filter((row) => outgoingCash.has(row.kind)), (row) => row.amount_paise);
      return { received, spent, net: received - spent,
        quoted: sum(docs.filter((row) => row.kind === 'quote' && ['issued','accepted'].includes(row.status)), (row) => row.total_paise),
        invoiced: sum(invoices, (row) => row.total_paise), tax: sum(invoices, (row) => row.tax_paise),
        withheld: sum(invoices, (row) => row.withholding_paise),
        outstanding: sum(invoices, (row) => Math.max(0, row.total_paise - row.withholding_paise - row.paid)),
      };
    };
    const templates = await db.all(`SELECT id,company,name,terms,edit_revision FROM studio_billing_templates WHERE company IN (${placeholders}) ORDER BY name`,...scope);
    const profiles = actor.is_admin ? await db.all('SELECT * FROM studio_billing_profiles ORDER BY company') : [];
    const totals = Object.fromEntries([['all', totalsFor(() => true)], ...scope.map((value) => [value, totalsFor((row) => row.company === value)])]);
    return { entries: filteredEntries, documents: filteredDocuments, profiles, templates, totals };
  }
  return { profile, template, document, cash, list, getDocument, authorize };
}
