import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { unzipSync, strFromU8 } from 'fflate';
import test from 'node:test';
import { createApi } from '../lib/workspace-api.js';
import { calculateBilling } from '../lib/studio-billing.js';
import { amountInWords, studioPdf } from '../lib/studio-documents.js';
import { clockPermitted } from '../lib/studio-shifts.js';
import { installAdvancedStudio } from '../lib/advanced-studio-schema.js';
import { hashPassword } from '../lib/accounts.js';
import { openStore } from '../store.js';
import { sqliteAdapter } from '../sqlite-adapter.js';

const day = '2026-12-08';
const instant = (clock, on = day) => Date.parse(on + 'T' + clock + '+05:30');
const permissions = (status) => ({ status });
const password = 'Example only test passphrase';

async function fixture(t, clock = '07:50:00') {
  const db = openStore(new DatabaseSync(':memory:'));
  t.after(() => db.close());
  installAdvancedStudio(db);
  const hash = await hashPassword(password);
  const createEmployee = db.prepare(`INSERT INTO employees(id,name,role,email,color,is_admin,password_hash,company,permission_role)
    VALUES (?,?,?,?,'sage',?,?,?,?)`);
  for (const [id, name, company, role, admin] of [[1,'Owner','both','Administrator',1],
    [2,'Crew','concept','Social Media Management - Concept',0], [3,'Rio','rio','Rio Ad Agency Manager',0]]) {
    createEmployee.run(id,name,role,name.toLowerCase() + '@example.invalid',admin,hash,company,role);
  }
  db.prepare("INSERT INTO office(id,name,latitude,longitude,maps_url) VALUES (1,'Studio',17.38,78.48,'')").run();
  const now = t.mock.method(Date,'now',() => instant(clock));
  const api = createApi(sqliteAdapter(db),{ studioOptions: {} });
  async function login(name) {
    let cookie;
    const address = '192.0.2.' + ({ owner: 1, crew: 2, rio: 3 })[name];
    async function call(path, body) {
      let bytes;
      let headers;
      const url = '/api/' + path;
      const result = await api({ url, method: body === undefined ? 'GET' : 'POST', socket: { remoteAddress:address },
        headers: { cookie,'content-type':'application/json' },
        async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)); },
      }, { setHeader(_name,value) { cookie = value.split(';')[0]; }, writeHead(_status,value) { headers = value; },
        end(value) { bytes = value; } },url.split('?')[0]);
      return bytes ? {bytes,headers} : result;
    }
    await call('login',{email:name+'@example.invalid',password});
    return call;
  }
  return { db, login, manager:await login('owner'), crew:await login('crew'), rio:await login('rio'),
    setTime: (time,on) => now.mock.mockImplementation(() => instant(time,on)) };
}

const service = { description:'Synthetic service',unit:'35000.00',quantity:'1',discount:'0' };
const taxes = { taxMode:'split',taxRate:'18',tdsRate:'2',tdsBasis:'gross',lines:[service] };
const profile = (company) => ({ company, legalName:'Example ' + company, numberPrefix:company === 'concept' ? 'CON' : 'RIO',
  firstQuote:46,firstInvoice:57,bankName:'Example Bank',accountNumber:'00000000' });
const document = (company, kind, extra = {}) => ({ ...taxes,company,kind,dateOn:day,dueOn:'2026-12-31',
  client:{name:'Synthetic client',address:'Example address'},subject:'Example production',confirmTax:true,requestKey:randomUUID(),...extra });

test('billing uses integer paise, percentage basis, discounts, and selectable multipage PDF text', async () => {
  const amounts = calculateBilling(taxes);
  assert.deepEqual([amounts.subtotal,amounts.central,amounts.state,amounts.total,amounts.withholding,amounts.net],
    [3500000,315000,315000,4130000,82600,4047400]);
  const fractional = calculateBilling({ ...taxes,taxMode:'igst',tdsBasis:'subtotal',lines:[{ unit:'100.99',quantity:'2.125',discount:'1.12' }],
    charges:'1.01',rounding:'-0.01' });
  assert.deepEqual([fractional.subtotal,fractional.integrated,fractional.withholding,fractional.total],[21449,3861,429,25309]);
  assert.throws(() => calculateBilling({ ...taxes,lines:[{ ...service,discount:'35000.01' }] }),/line discount/);
  assert.equal(amountInWords(4047400),'Rupees forty thousand four hundred seventy four only');
  const pdf = await studioPdf({ title:'Synthetic long PDF',company:'rio',sections:[{headers:['Service','Details'],
    rows:Array.from({length:95},(_,index) => ['Service '+index,'Example detail with text that can be selected. '.repeat(6)]) }] });
  assert.ok(pdf.subarray(0,4).equals(Buffer.from('%PDF')));
  assert.ok((pdf.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length > 3);
});

test('scoped finance separates issued billing and real cash, versions corrections and reversals, and converts only once', async (t) => {
  const { manager, crew, rio, db } = await fixture(t, '15:00:00');
  await assert.rejects(crew('studio/finance'),permissions(403));
  await assert.rejects(crew('studio/billing-profile',profile('concept')),permissions(403));
  await manager('roles',{role:'Rio Ad Agency Manager',permissions:['manage-finance']});
  await manager('studio/billing-profile',profile('concept'));
  await manager('studio/billing-profile',profile('rio'));
  const quoteBody = document('concept','quote');
  const quote = await manager('studio/document',quoteBody);
  assert.equal(quote.number,'CON12202646Q');
  assert.equal((await manager('studio/document',quoteBody)).id,quote.id);
  await assert.rejects(rio('studio/document?id='+quote.id),permissions(403));
  assert.equal((await rio('studio/finance')).profiles.length,0);
  await assert.rejects(rio('studio/finance?company=concept'),permissions(403));
  assert.equal((await manager('studio/finance')).totals.concept.received,0);
  const issued = await manager('studio/document',{company:'concept',id:quote.id,editRevision:0,action:'issue'});
  assert.equal(issued.status,'issued');
  const conversion = document('concept','invoice',{action:'convert',sourceId:quote.id});
  const invoice = await manager('studio/document',conversion);
  assert.equal(invoice.number,'CON12202657');
  assert.equal((await manager('studio/document',{...conversion,requestKey:randomUUID()})).id,invoice.id);
  await manager('studio/document',{company:'concept',id:invoice.id,editRevision:0,action:'issue'});
  const statement = await manager('studio/finance?company=concept');
  assert.equal(statement.totals.concept.invoiced,4130000);
  assert.equal(statement.totals.concept.outstanding,4047400);
  const cash = {company:'concept',kind:'receipt',name:'Bank receipt',category:'Shoot income',amount:'1000',dateOn:day,method:'Bank',
    reference:'EXAMPLE-1',invoiceId:invoice.id,requestKey:randomUUID()};
  await assert.rejects(manager('studio/finance',{...cash,company:''}),permissions(400));
  const receipt = await manager('studio/finance',cash);
  assert.equal((await manager('studio/finance',cash)).id,receipt.id);
  await assert.rejects(manager('studio/finance',{...cash,requestKey:randomUUID()}),permissions(409));
  await assert.rejects(manager('studio/document',{company:'concept',id:invoice.id,editRevision:1,action:'void',reason:'Duplicate'}),permissions(409));
  const rioIncome = await rio('studio/finance',{company:'rio',kind:'income',name:'Digital marketing',category:'Digital marketing',amount:'250',dateOn:day});
  assert.equal(rioIncome.company,'rio');
  const totals = (await manager('studio/finance')).totals;
  assert.deepEqual([totals.all.received,totals.concept.received,totals.rio.received,totals.concept.outstanding],[125000,100000,25000,3947400]);
  const reconcile = await manager('studio/finance',{id:receipt.id,company:'concept',action:'reconcile',reason:'Bank statement checked',editRevision:0});
  await assert.rejects(manager('studio/finance',{...cash,id:receipt.id,editRevision:reconcile.edit_revision,amount:'2000'}),permissions(409));
  const reversal = await manager('studio/finance',{id:receipt.id,company:'concept',action:'void',reason:'Reversal traced',editRevision:reconcile.edit_revision});
  assert.equal((await manager('studio/finance')).totals.concept.received,0);
  assert.equal((await manager('studio/finance')).entries.find((row) => row.source === 'cash' && row.id === receipt.id).void_reason,'Reversal traced');
  await manager('studio/finance',{id:receipt.id,company:'concept',action:'restore',reason:'Restored after review',editRevision:reversal.edit_revision});
  assert.equal((await manager('studio/document?id='+invoice.id)).receipts.length,1);
  assert.equal(db.prepare('SELECT COUNT(*) FROM studio_billing_revisions WHERE document_id=?').get(invoice.id)['COUNT(*)'],2);
  const pdf = await manager('studio/document.pdf?id='+invoice.id);
  assert.equal(pdf.headers['Content-Type'],'application/pdf');
  assert.equal(pdf.headers['Cache-Control'],'private, no-store');
  const csv = await manager('studio/finance.csv?company=concept');
  assert.match(csv.bytes,/EXAMPLE-1/);
  assert.doesNotMatch(csv.bytes,/Digital marketing/);
});

test('assigned windows enforce server time, retain attempts separately and honor reasons and recorded hours', async (t) => {
  const { manager, crew, rio, db, setTime } = await fixture(t);
  await assert.rejects(manager('studio/shifts',{employeeId:2,template:'C',from:day}),permissions(400));
  const assigned = await manager('studio/shifts',{employeeId:2,template:'A',from:day});
  assert.equal(assigned.net_minutes,480);
  for (const [clock, expected] of [['07:54:59',false],['07:55:00',true],['08:10:59',true],['08:11:00',false]]) {
    assert.equal(clockPermitted(assigned,instant(clock)),expected);
  }
  const late = {start_minute:600,early_minutes:5,late_minutes:10};
  for (const [clock,expected] of [['09:54:59',false],['09:55:00',true],['10:10:59',true],['10:11:00',false]]) {
    assert.equal(clockPermitted(late,instant(clock)),expected);
  }
  const geo = () => ({ latitude:17.38,longitude:78.48,accuracy:10,capturedAt:Date.now() });
  await assert.rejects(crew('attendance',{action:'in',location:{...geo(),capturedAt:instant('08:00:00')}}),/outside your assigned clock-in window/);
  const [attempt] = (await crew('studio/shifts')).attempts;
  assert.equal(attempt.attempted_at,instant('07:50:00'));
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM attendance').get().n,0);
  await assert.rejects(rio('studio/shifts/exception',{attemptId:attempt.id,clockIn:'07:45',reason:'Wrong employee'}),permissions(404));
  const request = await crew('studio/shifts/exception',{attemptId:attempt.id,clockIn:'07:45',reason:'Early office access'});
  assert.equal((await manager('studio/shifts')).pending[0].id,request.id);
  await manager('hr/review',{id:request.id,editRevision:0,status:'declined'});
  setTime('07:55:00');
  const attendance = await crew('attendance',{action:'in',location:geo()});
  assert.equal(attendance.clock_in,instant('07:55:00'));
  await assert.rejects(manager('studio/shifts',{employeeId:2,template:'B',from:day}),permissions(409));
  const next = await manager('studio/shifts',{employeeId:2,template:'C',from:'2026-12-09',confirmAlternate:true});
  assert.deepEqual([next.gross_minutes,next.break_minutes,next.net_minutes],[510,30,480]);
  setTime('12:00:00');
  const lunch = await crew('attendance/period',{action:'start',kind:'lunch'});
  setTime('12:30:00');
  await crew('attendance/period',{action:'end',id:lunch.id});
  setTime('15:00:00');
  await assert.rejects(crew('attendance',{action:'end-shift',shiftId:attendance.id}),/working minutes remain/);
  await crew('attendance',{action:'end-shift',shiftId:attendance.id,departureReason:'Family appointment'});
  const recorded = (await crew('studio/shifts')).summary;
  assert.deepEqual([recorded.gross,recorded.breakDuration,recorded.actual,recorded.remaining].map((ms) => ms / 60000),[425,30,395,85]);
  assert.equal(db.prepare('SELECT clock_out FROM attendance WHERE id=?').get(attendance.id).clock_out,instant('15:00:00'));
  assert.equal((await manager('studio/shifts')).departures[0].reason,'Family appointment');
  assert.equal((await manager('studio/attendance.pdf?employee=2&date='+day+'&period=day')).headers['Content-Type'],'application/pdf');
  const pending = await crew('studio/shifts/exception',{attemptId:attempt.id,clockIn:'07:45',reason:'Follow-up with evidence'});
  const corrected = await manager('hr/review',{id:pending.id,editRevision:0,status:'approved',correctedClockIn:'07:47',note:'Checked the office access log'});
  assert.equal(corrected.clock_in,instant('07:47:00'));
  assert.equal((await crew('studio/shifts')).attempts[0].attempted_at,instant('07:50:00'));
  const audit = db.prepare("SELECT details FROM business_audit WHERE subject='attendance correction' AND record_id=? AND action='approved'").get(pending.id);
  assert.equal(JSON.parse(audit.details).requestedIn,instant('07:45:00'));
});

test('owned tasks and linked shoot register enforce access and export the verified spreadsheet columns', async (t) => {
  const { manager, crew, rio } = await fixture(t, '12:00:00');
  const body = {title:'Color grade tests',company:'concept',category:'Editing',personal:true,personalDate:day,deadline:'2026-12-10',
    estimate:30,description:'A personal note',requestKey:randomUUID()};
  const task = await crew('tasks',body);
  assert.equal(task.personal_date_only,1);
  assert.equal((await crew('tasks',body)).id,task.id);
  await assert.rejects(rio('tasks',{...body,company:'rio',id:task.id}),permissions(403));
  const edit = await crew('tasks',{...body,id:task.id,editRevision:task.edit_revision,title:'Check grading'});
  await crew('task-action',{taskId:edit.id,action:'complete-personal'});
  await assert.rejects(crew('studio/task/archive',{id:edit.id,editRevision:edit.edit_revision + 1,reason:'Archive'}),permissions(409));
  await assert.rejects(rio('studio/register'),permissions(403));
  const row = await manager('studio/register',{company:'concept',date_on:day,shoot:'Monthly catalog',services:'Photography',
    deliverables:'Stills',work_progress:'Editing',promotion:'Seasonal',required:'Logo',copy:'Approved',client_reference:'EXAMPLE 1',requestKey:randomUUID()});
  const response = await manager('studio/register?month=2026-12&search=catalog');
  assert.equal(response.rows[0].id,row.id);
  const sheet = strFromU8(unzipSync((await manager('studio/register.xlsx?month=2026-12')).bytes)['xl/worksheets/sheet1.xml']);
  assert.match(sheet,/>DATE<.*>SHOOT<.*>SERVICES<.*>DELIVERABLES<.*>WORK PROGRESS<.*>PROMOTION<.*>REQUIRED<.*>COPY<.*>Client \/ project reference</);
  assert.match(sheet,/Monthly catalog/);
});

test('equipment remains in custody until an administrator confirms physical return', async (t) => {
  const { manager, crew, rio, db, setTime, login } = await fixture(t,'15:00:00');
  const asset = await manager('studio/equipment',{company:'both',stock:1,code:'CAM-001',name:'Test camera',category:'Cameras',condition:'ready'});
  db.prepare(`INSERT INTO tasks(id, title,employee_id,start_at,estimate,location,category,company)
    VALUES (11,'Concept shoot',2,?,120,'Studio','Photo shoot','concept'),(12,'Rio shoot',3,?,120,'Studio','Photo shoot','rio')`)
    .run(instant('15:30:00'),instant('15:30:00'));
  const item = {equipmentId:asset.id,quantity:1,condition:'Good'};
  await assert.rejects(crew('studio/equipment/checkout',{taskId:11,items:[item]}),permissions(400));
  await assert.rejects(rio('studio/equipment/checkout',{taskId:11,items:[item],confirm:true}),permissions(403));
  const [checkout] = await crew('studio/equipment/checkout',{taskId:11,items:[item],confirm:true});
  await assert.rejects(rio('studio/equipment/checkout',{taskId:12,items:[item],confirm:true}),permissions(409));
  const attendance = await crew('attendance',{action:'in',location:{latitude:17.38,longitude:78.48,accuracy:10,capturedAt:Date.now()}});
  setTime('16:00:00');
  await assert.rejects(crew('attendance',{action:'end-shift',shiftId:attendance.id}),/verify the equipment/);
  await crew('attendance',{action:'end-shift',shiftId:attendance.id,emergency:true,departureReason:'Urgent departure'});
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM operation_notices WHERE title LIKE 'Equipment declaration outstanding%'").get().n,1);
  const submission = await crew('studio/equipment/return',{id:checkout.id,editRevision:0,status:'damaged',quantity:1,condition:'Dented',
    notes:'Bumped during transport',confirm:true});
  assert.equal((await manager('studio/equipment')).inventory[0].available,0);
  await assert.rejects(crew('studio/equipment/inspect',{id:checkout.id,editRevision:submission.edit_revision,status:'verified'}),permissions(403));
  setTime('08:00:00','2026-12-09');
  const owner = await login('owner');
  const inspection = await owner('studio/equipment/inspect',{id:checkout.id,editRevision:submission.edit_revision,status:'maintenance',notes:'Inspect lens mount'});
  assert.equal((await owner('studio/equipment')).inventory[0].condition,'maintenance');
  assert.equal((await owner('studio/equipment')).inventory[0].available,0);
  await owner('studio/equipment/inspect',{id:checkout.id,editRevision:inspection.edit_revision,status:'verified',notes:'Repaired and returned'});
  assert.equal((await owner('studio/equipment')).inventory[0].available,1);
});
