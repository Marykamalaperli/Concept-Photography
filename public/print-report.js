import { companyLabel } from './companies.js';
const reportTime = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
});
const amountHeadings = new Set(['amount', 'total', 'expected', 'received', 'pending', 'outstanding', 'gross pay',
  'net pay', 'deductions', 'allocated value']);
const actionHeadings = new Set(['', 'action', 'actions', 'time change']);

export async function printReport({ title, period, subject, content, source, company = 'concept' }) {
  document.querySelector('#print-document')?.remove();
  const report = document.createElement('article');
  report.id = 'print-document';
  report.innerHTML = `<header class="print-header"><img src="./brand-mark.png" width="44" height="44" alt="">
    <div><p class="print-brand"></p><h1></h1><p class="print-scope"></p></div>
    <p class="print-generated"></p></header><div class="print-content"></div>`;
  report.querySelector('.print-brand').textContent = company ? companyLabel(company) : 'Studio workspace';
  const mark = report.querySelector('.print-header img');
  if (company !== 'concept') mark.remove();
  report.querySelector('h1').textContent = title;
  report.querySelector('.print-scope').textContent = [period, subject].filter(Boolean).join(' · ');
  report.querySelector('.print-generated').textContent = 'Prepared ' + reportTime.format() + ' IST';
  const body = report.querySelector('.print-content');
  if (source) body.append(...[...source.childNodes].map((child) => child.cloneNode(true)));
  else body.innerHTML = content ?? '';
  body.querySelectorAll('.page-head,.report-filters,.finance-toolbar,.hr-toolbar,.operation-toolbar,' +
    '.finance-actions,.card-actions,form,[data-print-exclude]').forEach((node) => node.remove());
  for (const table of body.querySelectorAll('table')) {
    const headers = [...(table.tHead?.rows[0]?.cells ?? [])];
    for (let index = headers.length - 1; index >= 0; index--) {
      const heading = headers[index].textContent.trim().toLowerCase();
      if (actionHeadings.has(heading)) {
        for (const row of table.rows) row.cells[index]?.remove();
      } else if (amountHeadings.has(heading)) {
        for (const row of table.rows) row.cells[index]?.classList.add('print-amount');
      }
    }
    if (headers.length >= 17 && headers[0].textContent === 'Date') splitDailyHours(table);
  }
  body.querySelectorAll('[id]').forEach((node) => node.removeAttribute('id'));
  document.body.append(report);
  if (company === 'concept' || company === 'rio') {
    const artwork = new Image();
    artwork.className = 'print-artwork';
    artwork.alt = '';
    artwork.src = '/api/studio/letterhead?company=' + company;
    try {
      await artwork.decode();
      report.classList.add('has-letterhead');
      report.prepend(artwork);
    } catch {
      // A missing optional Rio asset uses the neutral print layout.
    }
  }
  if (document.fonts) {
    await Promise.allSettled([
      document.fonts.load('400 12px Nohemi', 'Concept Photography'),
      document.fonts.load('750 19px Nohemi', 'Concept Photography'),
      mark.isConnected ? mark.decode() : Promise.resolve(),
    ]);
    await document.fonts.ready;
  }
  if (!report.isConnected) return;
  window.addEventListener('afterprint', () => report.remove(), { once: true });
  window.print();
}

function splitDailyHours(table) {
  const details = table.cloneNode(true);
  for (const row of details.rows) {
    for (const cell of [...row.cells].slice(1, 7)) cell.remove();
  }
  for (const row of table.rows) {
    for (const cell of [...row.cells].slice(7)) cell.remove();
  }
  const label = document.createElement('h3');
  label.textContent = 'Daily hours breakdown';
  table.after(label, details);
}
