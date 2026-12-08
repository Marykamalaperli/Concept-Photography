import { belongsToCompany, operatingCompanies } from '../public/companies.js';
import { checkEditRevision } from './edit-revision.js';
import { roleAllows } from './scoped-access.js';
import { recordBusinessAudit } from './studio-notices.js';

export function financeCompanyAccess(actor, company) {
  return actor.is_admin || (actor.permissions?.includes('manage-finance') && belongsToCompany(actor.company, company));
}

export function createWorkspaceLedger(db, { RequestError, idValue, text, optional, paise, ledgerDate, getTask, advanced = false }) {
  const active = advanced ? ' AND voided_at IS NULL' : '';
  async function authorize(store, actor, company) {
    if (!actor.is_admin && (!await roleAllows(store, actor, 'manage-finance') ||
        !belongsToCompany((await store.get('SELECT company FROM employees WHERE id = ?', actor.id))?.company, company))) {
      throw new RequestError('This ledger entry is outside your finance access.', 403);
    }
  }

  function lockedCorrection(body, actor, current) {
    checkEditRevision(body, current, RequestError);
    if (!current?.locked_at) return null;
    if (!actor.is_admin) throw new RequestError('Only an administrator can correct a reconciled entry.', 403);
    if (!body.correctionReason) throw new RequestError('Enter a correction reason for the reconciled entry.', 409);
    return text(body.correctionReason, 'correction reason', 350);
  }

  const companyScope = (actor, column) => actor.is_admin ? { sql: '1', args: [] } : actor.company === 'both'
    ? { sql: `${column} IN ('concept', 'rio')`, args: [] } : { sql: `${column} = ?`, args: [actor.company] };

  async function list(actor) {
    if (!actor.is_admin && (!actor.permissions?.includes('manage-finance') || !actor.company)) {
      throw new RequestError('You do not have finance access.', 403);
    }
    const work = companyScope(actor, 't.company');
    const expense = companyScope(actor, 'company');
    const project = companyScope(actor, 'p.company');
    const [tasks, payments, expenses, projects] = await Promise.all([
      db.all(`SELECT t.id, t.title, t.category, t.company, t.start_at, t.income_paise, t.payment_due_on, t.edit_revision,
          t.project_id, t.shoot_status, c.name AS client_name
        FROM tasks t LEFT JOIN clients c ON c.id = t.client_id WHERE t.category = 'Photo shoot' AND ${work.sql} ORDER BY t.start_at`, ...work.args),
      db.all(`SELECT payments.*, t.company FROM payments JOIN tasks t ON t.id = payments.task_id
        WHERE ${work.sql}${active} ORDER BY paid_on DESC, payments.id DESC`, ...work.args),
      db.all(`SELECT * FROM expenses WHERE ${expense.sql}${active} ORDER BY spent_on DESC, id DESC`, ...expense.args),
      db.all(`SELECT p.id, p.name, p.company FROM projects p WHERE ${project.sql} ORDER BY p.name`, ...project.args),
    ]);
    return { tasks, payments, expenses, projects };
  }

  function requireFinance(actor) {
    if (!actor.is_admin && (!actor.permissions?.includes('manage-finance') || !actor.company)) {
      throw new RequestError('You do not have finance access.', 403);
    }
  }

  function payment(body, actor, now) {
    requireFinance(actor);
    const amount = paise(body.amount);
    const date = ledgerDate(body.date, now);
    const note = optional(body.note, 'payment note', 300);
    return db.transaction(async (store) => {
      const current = body.id ? await store.get('SELECT * FROM payments WHERE id = ?', idValue(body.id)) : null;
      if (body.id && !current) throw new RequestError('Payment not found.', 404);
      if (current?.voided_at) throw new RequestError('Restore this payment before editing.', 409);
      if (current) await authorize(store, actor, (await getTask(current.task_id, store)).company);
      const reason = lockedCorrection(body, actor, current);
      const task = await getTask(body.taskId || current?.task_id, store);
      await authorize(store, actor, task.company);
      if (advanced && (!current || Object.hasOwn(body, 'company')) && (!operatingCompanies.includes(body.company) || body.company !== task.company)) {
        throw new RequestError('Explicitly select the company assigned to the shoot.');
      }
      if (task.category !== 'Photo shoot') throw new RequestError('Choose a shoot to record payment.');
      if ((!current || current.task_id !== task.id) && task.shoot_status === 'cancelled') {
        throw new RequestError('Rebook the shoot before adding another receipt.', 409);
      }
      const { total } = await store.get('SELECT COALESCE(SUM(amount_paise),0) AS total FROM payments WHERE task_id = ? AND id <> ?' + active, task.id, current?.id ?? 0);
      if (amount > task.income_paise - total) throw new RequestError('Payment exceeds the outstanding balance.');
      const category = optional(body.category, 'payment category', 100) || current?.category || 'Shoot payment';
      const value = (key, column, label) => Object.hasOwn(body, key) ? optional(body[key], label, 140) : current?.[column] ?? null;
      const method = value('method', 'method', 'payment method');
      const transaction = value('transactionRef', 'transaction_ref', 'transaction reference');
      const invoice = value('invoiceRef', 'invoice_ref', 'invoice reference');
      if (advanced && transaction && await store.get('SELECT 1 FROM studio_cash_entries WHERE reference=? COLLATE NOCASE AND voided_at IS NULL', transaction)) {
        throw new RequestError('This payment reference is already active.', 409);
      }
      const duplicate = transaction ? await store.get('SELECT 1 FROM payments WHERE transaction_ref = ? COLLATE NOCASE AND id <> ?', transaction, current?.id ?? 0) :
        !current && await store.get(`SELECT 1 FROM payments WHERE task_id = ? AND amount_paise = ? AND paid_on = ? AND category = ?
          AND note IS ? AND method IS ? AND transaction_ref IS NULL AND invoice_ref IS ?`, task.id, amount, date, category, note, method, invoice);
      if (duplicate) throw new RequestError('A matching receipt already exists. Use a distinct transaction reference for a separate receipt.', 409);
      const values = [task.id, amount, date, note, category, method, transaction, invoice];
      const updated = current ? await store.get(`UPDATE payments SET task_id=?, amount_paise=?, paid_on=?, note=?, category=?, method=?,
        transaction_ref=?, invoice_ref=?, edit_revision=edit_revision+1 WHERE id=? RETURNING *`, ...values, current.id) :
        await store.get(`INSERT INTO payments (task_id, amount_paise, paid_on, note, category, method, transaction_ref, invoice_ref)
          VALUES (?,?,?,?,?,?,?,?) RETURNING *`, ...values);
      await recordBusinessAudit(store, actor.id, 'payment', updated.id, reason ? 'reconciled payment corrected' : current ? 'payment updated' : 'payment added',
        now, { company: task.company, before: current, after: updated, reason });
      return updated;
    });
  }

  function expense(body, actor, now) {
    requireFinance(actor);
    const values = [text(body.name, 'expense name'), text(body.category, 'expense category'), paise(body.amount),
      ledgerDate(body.date, now), optional(body.note, 'expense notes', 300)];
    return db.transaction(async (store) => {
      const current = body.id ? await store.get('SELECT * FROM expenses WHERE id = ?', idValue(body.id)) : null;
      if (body.id && !current) throw new RequestError('Expense not found.', 404);
      if (current?.voided_at) throw new RequestError('Restore this expense before editing.', 409);
      if (current) await authorize(store, actor, current.company);
      const reason = lockedCorrection(body, actor, current);
      const relation = (key, column) => {
        if (!Object.hasOwn(body, key)) return current?.[column] ?? null;
        if (!body[key]) return null;
        const id = idValue(body[key]);
        if (!id) throw new RequestError('Choose a valid shoot or project.');
        return id;
      };
      const shootId = relation('shootId', 'shoot_id');
      const shoot = shootId ? await getTask(shootId, store) : null;
      if (shoot && shoot.category !== 'Photo shoot') throw new RequestError('Choose a valid expense shoot.');
      const projectId = relation('projectId', 'project_id') ?? shoot?.project_id ?? null;
      const project = projectId ? await store.get('SELECT id, company FROM projects WHERE id = ?', projectId) : null;
      if (projectId && !project || shoot && project && shoot.project_id !== projectId) throw new RequestError('Choose the project linked to this shoot.');
      const company = (Object.hasOwn(body, 'company') ? body.company || null : current?.company) ?? shoot?.company ?? project?.company ?? null;
      if (advanced && (!current || Object.hasOwn(body, 'company')) && !operatingCompanies.includes(body.company)) {
        throw new RequestError('Select Company.');
      }
      if (company && !operatingCompanies.includes(company)) throw new RequestError('Choose a valid expense company.');
      if (shoot?.company && shoot.company !== company || project?.company && project.company !== company) throw new RequestError('Use the company assigned to the linked shoot or project.');
      await authorize(store, actor, company);
      if (shoot) await authorize(store, actor, shoot.company);
      if (project) await authorize(store, actor, project.company);
      const extra = ['vendor','method','description'].map((key) => Object.hasOwn(body, key) ? optional(body[key], key, key === 'description' ? 1200 : 140) : current?.[key] ?? null);
      const entry = current ? await store.get(`UPDATE expenses SET name=?, category=?, amount_paise=?, spent_on=?, note=?,
        company=?, project_id=?, shoot_id=?, vendor=?, method=?, description=?, edit_revision=edit_revision+1 WHERE id=? RETURNING *`,
        ...values, company, projectId, shootId, ...extra, current.id) : await store.get(`INSERT INTO expenses
        (name,category,amount_paise,spent_on,note,company,project_id,shoot_id,vendor,method,description) VALUES (?,?,?,?,?,?,?,?,?,?,?) RETURNING *`,
        ...values, company, projectId, shootId, ...extra);
      await recordBusinessAudit(store, actor.id, 'expense', entry.id, reason ? 'reconciled expense corrected' : current ? 'expense updated' : 'expense added',
        now, { company, before: current, after: entry, reason });
      return entry;
    });
  }

  function reconcile(body, actor, now) {
    if (!actor.is_admin) throw new RequestError('Only an administrator can reconcile ledger entries.', 403);
    const table = body.kind === 'payment' ? 'payments' : body.kind === 'expense' ? 'expenses' : null;
    if (!table) throw new RequestError('Choose a valid ledger entry.');
    return db.transaction(async (store) => {
      const current = await store.get(`SELECT * FROM ${table} WHERE id = ?`, idValue(body.id));
      if (!current) throw new RequestError('Ledger entry not found.', 404);
      if (current.voided_at) throw new RequestError('Restore this entry before reconciling it.', 409);
      if (current.locked_at) return current;
      checkEditRevision(body, current, RequestError);
      const updated = await store.get(`UPDATE ${table} SET locked_at = ?, edit_revision = edit_revision + 1 WHERE id = ? RETURNING *`, now, current.id);
      const company = body.kind === 'expense' ? current.company : (await getTask(current.task_id, store)).company;
      await recordBusinessAudit(store, actor.id, body.kind, current.id, 'entry reconciled', now, { company, before: current, after: updated });
      return updated;
    });
  }

  function shootValue(body, actor, now) {
    requireFinance(actor);
    const amount = paise(body.amount, true);
    return db.transaction(async (store) => {
      const shoot = await getTask(body.taskId, store);
      await authorize(store, actor, shoot.company);
      checkEditRevision(body, shoot, RequestError);
      if (advanced && (!operatingCompanies.includes(body.company) || body.company !== shoot.company)) {
        throw new RequestError('Explicitly select the company assigned to the shoot.');
      }
      if (shoot.category !== 'Photo shoot') throw new RequestError('Shoot not found.', 404);
      const { total } = await store.get('SELECT COALESCE(SUM(amount_paise), 0) AS total FROM payments WHERE task_id = ?' + active, shoot.id);
      if (amount < total) throw new RequestError('Shoot income cannot be lower than payments already received.');
      if (shoot.income_paise !== amount && await store.get('SELECT 1 FROM revenue_allocations WHERE shoot_id = ?', shoot.id)) {
        throw new RequestError('Clear the employee allocations before changing this shoot’s value.', 409);
      }
      const locked = await store.get('SELECT 1 FROM payments WHERE task_id = ? AND locked_at IS NOT NULL' + active, shoot.id);
      const reason = locked ? lockedCorrection(body, actor, { ...shoot, locked_at: now }) : optional(body.correctionReason, 'reason', 350);
      const row = await store.get('UPDATE tasks SET income_paise = ?, edit_revision = edit_revision + 1 WHERE id = ? RETURNING id, income_paise, edit_revision', amount, shoot.id);
      await recordBusinessAudit(store, actor.id, 'shoot income', shoot.id, 'shoot income updated', now,
        { company: shoot.company, before: shoot.income_paise, after: amount, reason });
      return row;
    });
  }

  async function voidEntry(body, actor, now) {
    if (!actor.is_admin) throw new RequestError('Only administrators can reverse or restore legacy transactions.', 403);
    const table = body.kind === 'payment' ? 'payments' : body.kind === 'expense' ? 'expenses' : null;
    if (!table || !['void','restore'].includes(body.action)) throw new RequestError('Choose a valid ledger action.');
    const reason = text(body.reason, 'audit reason', 500);
    return db.transaction(async (store) => {
      const row = await store.get(`SELECT * FROM ${table} WHERE id=?`, idValue(body.id));
      if (!row) throw new RequestError('Ledger entry not found.', 404);
      checkEditRevision(body, row, RequestError);
      const restore = body.action === 'restore';
      if (restore !== Boolean(row.voided_at)) throw new RequestError('This transaction has already changed.', 409);
      if (restore && body.kind === 'payment') {
        const task = await getTask(row.task_id, store);
        const { total } = await store.get('SELECT COALESCE(SUM(amount_paise),0) AS total FROM payments WHERE task_id=? AND voided_at IS NULL', task.id);
        if (task.shoot_status === 'cancelled' || row.amount_paise + total > task.income_paise) throw new RequestError('Reconcile the shoot balance before restoring this receipt.', 409);
        if (row.transaction_ref && await store.get('SELECT 1 FROM studio_cash_entries WHERE reference=? COLLATE NOCASE AND voided_at IS NULL', row.transaction_ref)) {
          throw new RequestError('A transaction already uses this payment reference.', 409);
        }
      }
      const updated = await store.get(`UPDATE ${table} SET voided_at=?,voided_by=?,void_reason=?,edit_revision=edit_revision+1 WHERE id=? RETURNING *`,
        restore ? null : now, restore ? null : actor.id, restore ? null : reason, row.id);
      const company = body.kind === 'expense' ? row.company : (await getTask(row.task_id, store)).company;
      await recordBusinessAudit(store, actor.id, body.kind, row.id, restore ? 'reversal restored' : 'entry reversed', now,
        { company, before: row, after: updated, reason });
      return updated;
    });
  }

  return { list, payment, expense, reconcile, shootValue, voidEntry };
}
