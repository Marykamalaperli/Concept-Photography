import { belongsToCompany } from '../public/companies.js';
import { checkEditRevision } from './edit-revision.js';
import { notify, notifyAdmins, recordBusinessAudit } from './studio-notices.js';

export const checkoutDeclaration = 'I hereby acknowledge that I have checked the equipment listed above and accept responsibility for its proper handling, safekeeping and return. I will promptly report any missing, damaged or malfunctioning equipment.';
export const returnDeclaration = 'I confirm that I have checked all equipment entrusted to me for this shoot and have accurately reported any missing or damaged items.';
const conditions = ['ready', 'maintenance', 'retired'];
const returnStates = ['returned', 'damaged', 'missing', 'mismatch', 'separate', 'retained'];
const inspections = ['verified', 'partial', 'missing', 'damaged', 'maintenance', 'investigation'];

export function createStudioEquipment(db, { RequestError, idValue, text, optional }) {
  function admin(actor) {
    if (!actor.is_admin) throw new RequestError('Only administrators can manage equipment inventory or verify returns.', 403);
  }

  function quantity(input, { min = 1, max = 10000 } = {}) {
    const value = input === '' || input === undefined ? NaN : Number(input);
    if (!Number.isInteger(value) || value < min || value > max) throw new RequestError('Enter a valid equipment quantity.');
    return value;
  }

  function stock(store, id) {
    return store.get(`SELECT e.*,e.stock-(SELECT COALESCE(SUM(c.quantity),0) FROM studio_equipment_checkouts c
      WHERE c.equipment_id=e.id AND COALESCE(c.inspection_status,'')<>'verified') AS available FROM studio_equipment e WHERE e.id=?`, id);
  }

  async function save(body, actor, now) {
    admin(actor);
    const count = quantity(body.stock);
    if (!conditions.includes(body.condition) || !['concept','rio','both'].includes(body.company)) throw new RequestError('Choose a company and an inventory condition.');
    const values = [text(body.code, 'asset ID', 60), text(body.name, 'equipment name', 120), count, body.condition,
      optional(body.notes, 'equipment notes', 700) ?? '', body.company, text(body.category, 'equipment category', 90),
      optional(body.serial, 'serial number', 60)];
    return db.transaction(async (store) => {
      const current = body.id ? await stock(store, idValue(body.id)) : null;
      if (body.id && !current) throw new RequestError('Equipment not found.', 404);
      checkEditRevision(body, current, RequestError);
      if (current && count < current.stock - current.available) throw new RequestError('The stock count cannot be lower than the equipment in custody.', 409);
      if (await store.get('SELECT 1 FROM studio_equipment WHERE asset_code=? COLLATE NOCASE AND id<>?', values[0], current?.id ?? 0)) {
        throw new RequestError('This asset ID is already in use.', 409);
      }
      const row = current ? await store.get(`UPDATE studio_equipment SET asset_code=?,name=?,stock=?,condition=?,notes=?,company=?,category=?,
        serial=?,edit_revision=edit_revision+1 WHERE id=? RETURNING *`, ...values, current.id) : await store.get(`INSERT INTO studio_equipment
        (asset_code,name,stock,condition,notes,company,category,serial) VALUES (?,?,?,?,?,?,?,?) RETURNING *`, ...values);
      await recordBusinessAudit(store, actor.id, 'equipment', row.id, current ? 'updated' : 'created', now, { before: current, after: row });
      return row;
    });
  }

  function checkout(body, actor, now) {
    if (body.confirm !== true) throw new RequestError('Confirm the equipment responsibility declaration.');
    if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 100) throw new RequestError('Choose 1 to 100 items.');
    const ids = body.items.map((item) => idValue(item.equipmentId));
    if (ids.includes(null) || new Set(ids).size !== ids.length) throw new RequestError('Choose each asset only once.');
    return db.transaction(async (store) => {
      const task = await store.get(`SELECT id,employee_id,company,title FROM tasks WHERE id=? AND employee_id=? AND category='Photo shoot'
        AND shoot_status='booked' AND completed_at IS NULL AND is_open=0`, idValue(body.taskId), actor.id);
      if (!task) throw new RequestError('Only the assigned shoot lead can check out equipment for this booking.', 403);
      const rows = [];
      for (const [index, input] of body.items.entries()) {
        const asset = await stock(store, ids[index]);
        const count = quantity(input.quantity);
        if (!asset || asset.condition !== 'ready' || count > asset.available || task.company && !belongsToCompany(asset.company, task.company)) {
          throw new RequestError('This equipment is unavailable for the selected shoot or quantity.', 409);
        }
        const previous = await store.get(`SELECT COALESCE(MAX(version),0) AS version FROM studio_equipment_checkouts WHERE task_id=? AND equipment_id=?`,
          task.id, asset.id);
        if (Number(input.previousVersion || 0) !== previous.version) throw new RequestError('Refresh the checkout and explicitly confirm this amendment.', 409);
        const details = Object.fromEntries(['accessories','damage','notes'].map((key) => [key, optional(input[key], key, 600)]));
        rows.push(await store.get(`INSERT INTO studio_equipment_checkouts(task_id,lead_id,equipment_id,quantity,version,declaration,checkout_condition,
          checked_out_at,accepted_at,checkout_details) VALUES (?,?,?,?,?,?,?,?,?,?) RETURNING *`,
        task.id, actor.id, asset.id, count, previous.version + 1, checkoutDeclaration,
        text(input.condition, 'checkout condition', 400), now, now, JSON.stringify(details)));
      }
      await notify(store, actor.id, 'equipment:' + rows[0].id, 'Equipment checklist recorded', task.title, now, task.id);
      await recordBusinessAudit(store, actor.id, 'equipment checkout', task.id, 'checkout submitted', now, { checklist: rows.map((row) => row.id) });
      return rows;
    });
  }

  function submitReturn(body, actor, now) {
    if (body.confirm !== true) throw new RequestError('Confirm that you have checked the equipment.');
    return db.transaction(async (store) => {
      const item = await store.get('SELECT * FROM studio_equipment_checkouts WHERE id=? AND lead_id=?', idValue(body.id), actor.id);
      if (!item) throw new RequestError('Equipment checkout not found.', 404);
      if (item.submitted_at) throw new RequestError('This return was already submitted.', 409);
      checkEditRevision(body, item, RequestError);
      if (!returnStates.includes(body.status)) throw new RequestError('Choose an equipment return status.');
      const count = quantity(body.quantity, { min: 0, max: item.quantity });
      if (body.status === 'returned' && count !== item.quantity || body.status === 'missing' && count !== 0) {
        throw new RequestError('The return quantity must match the selected condition.');
      }
      const notes = body.status === 'returned' ? optional(body.notes, 'return notes', 800) : text(body.notes, 'return explanation', 800);
      const row = await store.get(`UPDATE studio_equipment_checkouts SET return_status=?,return_notes=?,return_details=?,return_declaration=?,
        returned_quantity=?,submitted_at=?,edit_revision=edit_revision+1 WHERE id=? RETURNING *`,
      body.status, notes, JSON.stringify({ condition: text(body.condition, 'condition after the shoot', 400) }), returnDeclaration, count, now, item.id);
      await notifyAdmins(store, 'equipment-return:' + item.id, 'Equipment needs physical verification', actor.name, now);
      await recordBusinessAudit(store, actor.id, 'equipment checkout', item.id, 'return declared', now, { after: row });
      return row;
    });
  }

  function inspect(body, actor, now) {
    admin(actor);
    if (!inspections.includes(body.status)) throw new RequestError('Choose a physical verification outcome.');
    return db.transaction(async (store) => {
      const item = await store.get('SELECT * FROM studio_equipment_checkouts WHERE id=?', idValue(body.id));
      if (!item?.submitted_at || item.inspection_status === 'verified') throw new RequestError('Select an unverified submitted return.', 409);
      checkEditRevision(body, item, RequestError);
      const notes = body.status === 'verified' ? optional(body.notes, 'inspection notes', 800) : text(body.notes, 'inspection findings', 800);
      const row = await store.get(`UPDATE studio_equipment_checkouts SET inspection_status=?,inspection_notes=?,inspected_at=?,inspected_by=?,
        edit_revision=edit_revision+1 WHERE id=? RETURNING *`, body.status, notes, now, actor.id, item.id);
      if (body.status === 'maintenance') await store.run("UPDATE studio_equipment SET condition='maintenance', edit_revision=edit_revision+1 WHERE id=?", item.equipment_id);
      await recordBusinessAudit(store, actor.id, 'equipment checkout', item.id, 'physical verification', now, { before: item, after: row });
      return row;
    });
  }

  async function guardDeparture(store, body, actor, now) {
    const pending = await store.all(`SELECT id FROM studio_equipment_checkouts WHERE lead_id=? AND submitted_at IS NULL`, actor.id);
    if (!pending.length) return;
    if (body.emergency !== true) throw new RequestError('Please verify the equipment taken for your shoot before completing your clock-out.', 409);
    await notifyAdmins(store, 'equipment-emergency:' + actor.id + ':' + pending[0].id, 'Equipment declaration outstanding after departure', actor.name, now);
    await recordBusinessAudit(store, actor.id, 'equipment checkout', pending[0].id, 'emergency departure with outstanding equipment', now,
      { checkoutIds: pending.map(({ id }) => id), reason: optional(body.departureReason, 'departure reason', 500) });
  }

  async function list(actor) {
    const inventory = await db.all(`SELECT e.*,e.stock-(SELECT COALESCE(SUM(c.quantity),0) FROM studio_equipment_checkouts c
      WHERE c.equipment_id=e.id AND COALESCE(c.inspection_status,'')<>'verified') AS available FROM studio_equipment e
      WHERE ? OR (condition='ready' AND (company='both' OR company=? OR ?='both')) ORDER BY name`,
    Number(actor.is_admin), actor.company ?? '', actor.company ?? '');
    const checkouts = await db.all(`SELECT c.*, e.name AS equipment_name,e.asset_code,t.title AS shoot_name,t.company,staff.name AS lead_name
      FROM studio_equipment_checkouts c JOIN studio_equipment e ON e.id=c.equipment_id JOIN tasks t ON t.id=c.task_id JOIN employees staff
      ON staff.id=c.lead_id WHERE ? OR c.lead_id=? ORDER BY c.submitted_at IS NOT NULL,c.checked_out_at DESC LIMIT 500`, Number(actor.is_admin), actor.id);
    const shoots = await db.all(`SELECT id,title FROM tasks WHERE employee_id=? AND category='Photo shoot' AND shoot_status='booked'
      AND completed_at IS NULL AND is_open=0 ORDER BY start_at LIMIT 200`, actor.id);
    return { inventory, checkouts, shoots };
  }

  return { save, checkout, submitReturn, inspect, list, guardDeparture };
}
