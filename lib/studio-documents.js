import PDFDocument from 'pdfkit';
import { strToU8, zipSync } from 'fflate';
import { readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { companyLabel } from '../public/companies.js';
import { shootRegisterDetails, shootRegisterFields } from './studio-register.js';
import { outgoingCash } from './studio-billing.js';

const rupees = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fileLimit = 2 * 1024 * 1024;
const exportLimit = 12 * 1024 * 1024;

export async function documentArtwork(directory, company) {
  if (!directory || !['concept','rio'].includes(company)) return null;
  const file = join(directory, company + '-letterhead.jpg');
  try {
    const metadata = await stat(file);
    if (!metadata.isFile() || metadata.size > fileLimit) throw new Error('Invalid local letterhead asset.');
    const bytes = await readFile(file);
    if (bytes.length > fileLimit || bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('Invalid local letterhead artwork.');
    return bytes;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

const smallNumbers = ['zero','one','two','three','four','five','six','seven','eight','nine','ten','eleven','twelve','thirteen',
  'fourteen','fifteen','sixteen','seventeen','eighteen','nineteen'];
const tens = ['', '', 'twenty','thirty','forty','fifty','sixty','seventy','eighty','ninety'];
function words(n) {
  if (n < 20) return smallNumbers[n];
  if (n < 100) return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + words(n % 10) : '');
  for (const [size, label] of [[10_000_000, 'crore'], [100_000, 'lakh'], [1000, 'thousand'], [100, 'hundred']]) {
    if (n >= size) return words(Math.floor(n / size)) + ' ' + label + (n % size ? ' ' + words(n % size) : '');
  }
}

export const amountInWords = (paise) => 'Rupees ' + words(Math.floor(paise / 100)) + (paise % 100 ? ' and ' + words(paise % 100) + ' paise' : '') + ' only';

async function localFont(document, filename, fallbacks) {
  for (const path of [filename, ...fallbacks].filter(Boolean)) {
    try {
      const metadata = await stat(path);
      if (!metadata.isFile() || metadata.size > fileLimit) continue;
      document.font(await readFile(path));
      return true;
    } catch (error) {
      if (filename && path === filename) throw error;
    }
  }
  return false;
}

export async function studioPdf(model, options = {}) {
  const artwork = await documentArtwork(options.directory, model.company);
  const pdf = new PDFDocument({ size: 'A4', autoFirstPage: false, margin: 0, compress: true, info: { Title: model.title } });
  const chunks = [];
  let bytes = 0;
  const output = new Promise((done, failure) => {
    pdf.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes <= exportLimit) chunks.push(chunk);
    });
    pdf.once('end', () => bytes > exportLimit ? failure(Object.assign(new Error('Choose a shorter document or reporting period.'), { status: 413 })) :
      done(Buffer.concat(chunks)));
    pdf.once('error', failure);
  });
  const hasFont = await localFont(pdf, options.font, ['/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', 'C:/Windows/Fonts/arial.ttf']);
  if (!hasFont) pdf.font('Helvetica');
  const artworkImage = artwork ? pdf.openImage(artwork) : null;
  const supportsRupee = hasFont && pdf._font?.font?.hasGlyphForCodePoint(0x20b9);
  const render = (value) => String(value ?? '').replaceAll('₹', supportsRupee ? '₹' : 'INR ');
  const amount = (value) => '₹' + rupees.format(value / 100);
  const x = 42;
  const width = 511;
  const bottom = 735;
  let y;
  let pageNumber = 0;
  function newPage() {
    if (++pageNumber > 150) throw Object.assign(new Error('Choose a shorter document or reporting period.'), { status: 413 });
    pdf.addPage();
    if (artworkImage) pdf.image(artworkImage, 0, 0, { width: pdf.page.width, height: pdf.page.height });
    else pdf.fillColor('#252525').fontSize(13).text('' + (model.company ? companyLabel(model.company) : 'Studio workspace'), x, 48, { width });
    pdf.fillColor('#444444').fontSize(8).text('Page ' + pageNumber, x, 745, { width, align: 'right', lineBreak: false });
    y = artwork ? 126 : 86;
  }
  function line(value, { size = 10, after = 5, xPos = x, span = width } = {}) {
    pdf.fontSize(size).fillColor('#161616');
    let remaining = render(value);
    while (remaining.length) {
      let pageText = remaining;
      const fits = (content) => pdf.heightOfString(content, { width: span, lineGap: 2 }) <= bottom - y;
      if (bottom - y < size * 1.8) { newPage(); pdf.fontSize(size).fillColor('#161616'); }
      if (!fits(pageText)) {
        let low = 1;
        let high = remaining.length;
        while (low < high) {
          const mid = Math.floor((low + high + 1) / 2);
          if (fits(remaining.slice(0, mid))) low = mid;
          else high = mid - 1;
        }
        const space = Math.max(remaining.lastIndexOf(' ', low), remaining.lastIndexOf('\n', low));
        pageText = remaining.slice(0, space > low / 2 ? space : low);
      }
      const height = pdf.heightOfString(pageText, { width: span, lineGap: 2 });
      pdf.text(pageText, xPos, y, { width: span, lineGap: 2 });
      y += height + after;
      remaining = remaining.slice(pageText.length).trimStart();
      if (remaining) { newPage(); pdf.fontSize(size).fillColor('#161616'); }
    }
  }
  function table(headers, rows) {
    const sizes = headers.map((header, index) => index === 0 && headers.length < 7 ? 1.5 : 1);
    const unit = width / sizes.reduce((a,b) => a+b, 0);
    const cells = (row, heading) => {
      pdf.fontSize(heading ? 8 : 9);
      return Math.max(...sizes.map((size, index) => pdf.heightOfString(render(row[index]), { width: unit * size - 12 }))) + 12;
    };
    const draw = (row, height, heading) => {
      pdf.rect(x, y, width, height).fill(heading ? '#f3f0df' : '#ffffff');
      pdf.moveTo(x, y + height).lineTo(x + width, y + height).lineWidth(0.5).stroke('#dedbd3');
      let left = x;
      for (const [index, size] of sizes.entries()) {
        pdf.fillColor('#222222').fontSize(heading ? 8 : 9).text(render(row[index]), left + 6, y + 6, { width: unit * size - 12, height: height - 8 });
        left += unit * size;
      }
      y += height;
    };
    const headerHeight = cells(headers, true);
    if (y + headerHeight + 28 > bottom) newPage();
    draw(headers, headerHeight, true);
    for (const row of rows) {
      const height = cells(row, false);
      if (height > bottom - 126 - headerHeight) {
        if (y + 50 > bottom) { newPage(); draw(headers, headerHeight, true); }
        row.forEach((value, index) => { if (value != null && String(value).trim()) line(headers[index] + ' · ' + value, { size: 9 }); });
        if (y + headerHeight + 30 > bottom) newPage();
        draw(headers, headerHeight, true);
      } else {
        if (y + height > bottom) { newPage(); draw(headers, headerHeight, true); }
        draw(row, height, false);
      }
    }
    y += 14;
  }
  try {
    newPage();
    line(model.title, { size: 23, after: 10 });
    if (model.subtitle) line(model.subtitle, { after: 16 });
    for (const section of model.sections) {
      if (section.title) {
        if (y > bottom - 85) newPage();
        line(section.title, { size: 13, after: 7 });
      }
      if (section.lines) for (const text of section.lines) line(text);
      if (section.rows) table(section.headers, section.rows.map((row) => row.map((value) => value && typeof value === 'object' ? amount(value.money) : value)));
      if (section.lines) y += 9;
    }
    pdf.end();
    return await output;
  } catch (error) {
    pdf.end();
    await output.catch(() => {});
    throw error;
  }
}

const money = (value) => ({ money: value });
const displayMoney = (value) => '₹' + rupees.format(value / 100);
const nonempty = (values) => values.filter(Boolean).join('\n');

export function billingPdfModel(row) {
  const { billing, client, input, calculated: total } = JSON.parse(row.details);
  const quote = row.kind === 'quote';
  const received = row.receipts.reduce((sum, receipt) => sum + receipt.amount_paise, 0);
  const sections = [
    { headers: ['Client', 'Issuing company'], rows: [[
      nonempty([client.name, client.contact, client.address, client.phone, client.email, client.website, client.gstin && 'GSTIN ' + client.gstin, client.placeOfSupply && 'Place of supply ' + client.placeOfSupply]),
      nonempty([billing.legalName, billing.address, billing.phone, billing.email, billing.website, billing.gstin && 'GSTIN ' + billing.gstin]),
    ]] },
    { title: input.subject ? 'Subject · ' + input.subject : '', lines: input.plan ? [input.plan] : [] },
    { headers: ['Service / product','HSN / SAC','Quantity','Unit price','Discount','Taxable amount'],
      rows: total.lines.map((line,index) => [input.lines[index].description,input.lines[index].code,line.quantity / 1000,money(line.unit),money(line.discount),money(line.total)]) },
    { headers: ['Calculation', 'Amount'], rows: [
      ['Additional charges',money(total.charges)],['Taxable value',money(total.subtotal)],['CGST',money(total.central)],['SGST',money(total.state)],
      ['IGST',money(total.integrated)],['Rounding',money(total.rounding)],['Total ' + (quote ? 'quoted' : 'invoiced'),money(total.total)],
      ...quote && !total.withholding ? [] : [['TDS (' + input.tdsBasis + ')',money(total.withholding)],['Net payable before receipts',money(total.net)]],
      ...quote ? [] : [['Receipts recorded',money(received)],['Outstanding',money(Math.max(0,total.net - received))]],
    ] },
    { lines: [amountInWords(total.total)] },
  ];
  for (const [title, key] of [['Services included','services'],['Deliverables','deliverables'],['Terms and conditions','terms'],['Payment schedule','paymentSchedule'],['Notes','notes']]) {
    if (input[key]) sections.push({ title, lines: [input[key]] });
  }
  if (!quote && row.receipts.length) sections.push({ title: 'Receipts', headers: ['Date','Reference','Amount'],
    rows: row.receipts.map((receipt) => [receipt.date_on,receipt.reference,money(receipt.amount_paise)]) });
  if (!quote && billing.bankName) sections.push({ title: 'Payment details', lines: [nonempty([billing.beneficiary,billing.bankName,
    billing.accountNumber && 'Account ' + billing.accountNumber,billing.ifsc && 'IFSC ' + billing.ifsc])] });
  if (billing.signatory) sections.push({ lines: ['Authorized signatory · ' + billing.signatory] });
  return { company: row.company, title: quote ? 'Quotation' : 'Invoice',
    subtitle: [row.number,row.date_on,row.due_on && (quote ? 'Valid until ' : 'Due ') + row.due_on,'Revision ' + row.edit_revision,row.status].filter(Boolean).join(' • '), sections };
}

export function registerExport(register) {
  const fields = [...shootRegisterFields, ...shootRegisterDetails];
  return [fields.map(([label]) => label), ...register.rows.map((row) => fields.map(([, key]) => key === 'company' ? companyLabel(row[key]) : row[key] ?? ''))];
}

export function registerPdfModel(register, company) {
  return { company, title: 'Monthly Shoot Register', subtitle: register.month, sections: [{
    headers: ['Date / time','Shoot / client','Services / deliverables','Status / progress','Location / lead / crew'],
    rows: register.rows.map((row) => [nonempty([row.date_on,row.time]),nonempty([row.shoot,row.client_reference,companyLabel(row.company)]),
      nonempty([row.services,row.deliverables,row.required]),nonempty([row.status,row.work_progress,row.promotion,row.copy]),
      nonempty([row.location,row.lead,row.crew,row.editing,row.delivery,row.notes])]),
  }] };
}

export function financeExport(finance, company) {
  const totals = finance.totals[company || 'all'];
  const activeRows = finance.entries.filter((row) => !row.voided_at && row.company);
  const balanceRows = finance.documents.filter((row) => row.status !== 'void');
  return [['Cash received', 'Cash spent', 'Cash profit', 'Quoted', 'Invoiced', 'GST', 'TDS', 'Outstanding'],
    [totals.received,totals.spent,totals.net,totals.quoted,totals.invoiced,totals.tax,totals.withheld,totals.outstanding].map((value) => value / 100),
    [], ['Date','Company','Type','Name','Category','Method','Reference','Cash movement (INR)'],
    ...activeRows.map((row) => [row.date_on,companyLabel(row.company),row.kind,row.name,row.category,row.method,row.reference,
      (outgoingCash.has(row.kind) ? -1 : 1) * row.amount_paise / 100]), [],
    ['Number','Company','Client','Type','Status','Gross (INR)','GST (INR)','TDS (INR)','Paid (INR)'],
    ...balanceRows.map((row) => [row.number,companyLabel(row.company),row.client_name,row.kind,row.status,row.total_paise / 100,
      row.tax_paise / 100,row.withholding_paise / 100,row.paid / 100])];
}

export function financePdfModel(finance, company, subtitle) {
  const report = finance.totals[company || 'all'];
  return { company, title: 'Finance report', subtitle, sections: [
    { headers: ['Measure','Amount'], rows: [
      ['Cash received',money(report.received)],['Cash spent',money(report.spent)],['Cash profit',money(report.net)],['Quoted',money(report.quoted)],
      ['Invoiced',money(report.invoiced)],['Invoiced GST',money(report.tax)],['Expected TDS',money(report.withheld)],['Invoice receivables',money(report.outstanding)],
    ] },
    { title: 'Cash movement', headers: ['Date','Company','Name','Category','Method','Amount'],
      rows: finance.entries.filter((row) => !row.voided_at && row.company).map((row) => [row.date_on,companyLabel(row.company),row.name,row.category,row.method,
        displayMoney((outgoingCash.has(row.kind) ? -1 : 1) * row.amount_paise)]) },
  ] };
}

const xml = (value) => String(value ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[&<>"']/g,
  (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[char]);

export function spreadsheet(rows) {
  const header = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const sheet = rows.map((row,index) => `<row r="${index + 1}">${row.map((value,column) => {
    const coordinate = String.fromCharCode(65 + column) + (index + 1);
    return Number.isFinite(value) ? `<c r="${coordinate}"><v>${value}</v></c>` :
      `<c r="${coordinate}" t="inlineStr"><is><t xml:space="preserve">${xml(value)}</t></is></c>`;
  }).join('')}</row>`).join('');
  const files = {
    '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Report" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sheet + '</sheetData></worksheet>',
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, content]) => [name,strToU8(header + content)])));
}

export function studioCsv(rows) {
  return rows.map((row) => row.map((value) => {
    const safe = String(value ?? '');
    const label = typeof value === 'string' && /^[\s]*[=+@\-]/.test(safe) ? "'" + safe : safe;
    return '"' + label.replaceAll('"', '""') + '"';
  }).join(',')).join('\r\n') + '\r\n';
}
