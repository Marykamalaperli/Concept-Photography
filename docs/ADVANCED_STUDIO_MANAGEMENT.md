# Advanced studio management

This candidate extends `caf2fbd35bdeab800b0f30bb97b317574952625b` on `feature/advanced-studio-management`. The workspace starts on Node.js 24 and SQLite schema 31. [Prior workspace release](WORKSPACE_MANAGEMENT_ENHANCEMENTS.md)

| Area | Workflow |
| --- | --- |
| Company finance | Use Company finance for Concept Photography, Rio Ad Agency or a combined view. The report separates actual receipts, outgoing cash, quoted value, issued invoices, invoice GST, expected TDS and receivables. Filter by period, client, project, shoot, category, method or invoice payment status, then export PDF, XLSX or CSV. Legacy shoot balances stay available under Finances. |
| Finance corrections | New transactions require an explicit company. Linked records must agree. Review unclassified expenses and shoot receipts in the administrator classification queue. A finance user can edit an open entry within their company. Correction of reconciled entries requires an administrator, a reason and a current revision. Reverse or restore entries from Company finance. Audit history retains the source values and the change. |
| Quotations and invoices | Configure each company’s billing profile before issuing documents. Use quotations, reusable terms, numbered invoices, approval statuses, revision history, quote conversion, scoped PDF previews and partial receipts. Invoice amounts and expected TDS stay outside cash receipts. Issued invoices with active receipts require a reviewed receipt reversal before an invoice void. |
| Individual shifts | Use Employee Shifts to assign a fixed or custom shift, choose active weekdays, or add a dated temporary or shoot-day override. Add Employee and Edit Employee also offer a fixed template assignment. Changes use the effective start date and historical attendance stays on the policy that applied on the worked day. |
| Clock-in and exceptions | The server uses IST and verifies GPS through the existing attendance policy. An employee can raise a request from a blocked attempt. The original attempted timestamp stays separate from the reviewed correction. A shortfall can be logged with a reason. Emergency and offline departures record the actual reported time and get reviewed. |
| Employee work | Use My Tasks for personal tasks with a date, optional times, priority, description, notes and deadline. Existing private task attachments remain available. Personal completion and archive are restricted to eligible tasks. Schedule Shoot submits a proposal for review and shows the pending booking on the submitter’s calendar. |
| Monthly Shoot Register | Switch between spreadsheet, list and calendar. Linked registers follow the scheduled booking’s date, time, company and crew. Edit workflow notes in the register and reschedule from the booking. Export the filtered month to XLSX, CSV or PDF. |
| Equipment | Add inventory by asset ID, serial, category, company, condition and stock. The shoot lead confirms custody and submits a versioned checkout. Every item needs a return outcome and quantity. The administrator physically verifies the return. Until verified, that quantity stays held. A normal clock-out with an undeclared item is blocked. An emergency departure preserves the attendance record and alerts the administrator. |
| Documents | Install the private Concept artwork and optionally the approved Rio artwork. New PDFs have A4 dimensions, searchable text, safe body margins and repeated artwork. Rio uses its own neutral header until its artwork is installed. Branded browser print is also used by the existing report pages where a single company is selected. |

## Shift and financial policies

| Template | Schedule in IST | Normal clock-in in IST | Gross | Break | Net |
| --- | --- | --- | --- | --- | --- |
| A | 08:00–17:00 | 07:55–08:10, both minutes inclusive | 540 min | 60 min | 480 min |
| B | 10:00–19:00 | 09:55–10:10, both minutes inclusive | 540 min | 60 min | 480 min |
| C | 10:00–18:30 | 09:55–10:10, both minutes inclusive | 510 min | 30 min | 480 min |

Shift C requires administrator confirmation. An approved correction affects reported working time without erasing the original attempt. Net working time uses actual recorded breaks. Payroll and equipment losses remain separate administrator decisions. Review both companies’ permissions and obtain accountant approval for GST rates, TDS bases, starting sequences and cancellation policy during rehearsal.

The Indian tax regression uses a synthetic taxable value of ₹35,000.00, CGST and SGST of ₹3,150.00 each, gross of ₹41,300.00, TDS of ₹826.00 and net of ₹40,474.00 before receipts. Select a tax basis for each document. A quotation can create one linked invoice. A reversal retains the issued document or receipt and the audit record.

## Shoot register source

The supplied `SHOOTS LIST.xlsx` was inspected locally. The November and December sheets share the same first eight headers, in order. They are `DATE`, `SHOOT`, `SERVICES`, `DELIVERABLES`, `WORK PROGRESS`, `PROMOTION`, `REQUIRED` and `COPY`. Column I has no header and contains client or project references. The new register calls it **Client / project reference** in exports. The workbook merged date cells for some shoots. The workspace repeats each date for filtering and export. Company and scheduling fields follow the source columns. The workbook’s business rows were kept in the original attachment. The register works without a Google Sheet connection.

## Install private artwork

Run this on an approved rehearsal or production checkout with the workspace service account. The installer takes the supplied DOCX’s embedded full-page JPEG directly. Install an approved full-page JPEG for Rio when ready.

```sh
npm run install:letterhead -- concept "/path/to/Concept Photography Letterhead (2).docx" "/private/document-assets"
npm run install:letterhead -- rio "/path/to/approved-rio-letterhead.jpg" "/private/document-assets"
```

Use `DOCUMENT_ASSET_DIRECTORY` if the directory differs from `document-assets` beside the configured database. Store the original artwork and the installed JPEGs in the existing approved recovery store with restricted access. The normal database-and-attachments backup covers SQLite and the attachment store. Preserve document artwork, authorized fonts and configuration using the existing private file recovery process.

Use the licensed local NOHEMI archive for the workspace. `DOCUMENT_FONT_FILE` can select an approved local TTF for generated PDF text. Without it the PDF renderer tries an installed Unicode font and uses an INR prefix where the font lacks the rupee glyph. [Font installation](FONT_LICENSES.md)

## Owner decisions and remaining coverage

- Confirm the Shift C policy, tax bases and company-specific billing identities before operating the features. The artwork and billing profiles are private installation data.
- Custom shift templates currently use same-day office hours. Existing shoot scheduling supports cross-midnight bookings separately.
- Personal tasks can carry ordinary private task attachments. A manager must make restricted client or project assignments. The new cash ledger, attendance attempts and equipment checklist items do not yet have their own evidence upload controls. Existing expense and shoot attachments are available in their respective areas.
- Invoice cancellation supports controlled voiding and receipt reversal. A separate statutory credit-note document type and a digital or stamped-signature asset workflow require further work and accountant approval. Brand-neutral combined reports and legacy print views use the shared print engine.
- Confirm GPS behavior, employee devices, notification delivery, bank reconciliation and the actual Oracle recovery path in controlled office acceptance. Synthetic tests exercise both upgrade paths and protect the supplied transfer plan.

[Oracle rehearsal and rollback](ADVANCED_STUDIO_ORACLE_RUNBOOK.md)
