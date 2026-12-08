# Workforce management enhancements

Review branch `feature/workspace-management-enhancements`. Its base is the approved transparent-branding commit `0f73b36f03f6f61c71292f6844f42df9c219a39c`. The Oracle production baseline is `36fdbd3c613d42ea45b103f7ef7e3211779692a3`.

## Companies and access roles

Digital Marketing Executive is available alongside Social Media Management - Concept, Rio Ad Agency Manager and the other existing roles. Administrators can set the access role independently of designation, department and company. Employee directory search and filters include company and role. The company review filter lists older profiles whose assignment requires confirmation. The migration leaves those assignments empty. Both Companies uses one employee identity, one set of permissions, and one time record per actual shift.

Company membership controls whose submissions can be reviewed under the new shoot grant, which crew are eligible for company-linked work, and which ledger records are visible under the new finance grant. The existing client and project permission grants still govern direct access to those records. Assigning a company or giving an employee a manager designation does not grant either new permission.

| Action | Administrator | Ordinary employee | Delegated role |
| --- | --- | --- | --- |
| Create accounts, change company or role, configure permissions | Yes | Own sign-in and profile settings | Same employee self-service |
| Submit a shoot, view or revise it while pending | Yes | Own submission for an assigned company | Same |
| Review and revise a pending submission | All companies | No | `review-shoots` and matching company. Own proposals require another reviewer |
| Approve or decline proposed shoot | All companies | No | `review-shoots` and matching company. Booking conflicts and inaccessible existing clients go to an administrator |
| Edit confirmed shoots and assignments | Yes, subject to recorded-work protections | Request a change for eligible tasks | `schedule-shoots` or `assign-tasks` with explicit project scope. Crew reassignment also needs `assign-crew` |
| View and edit receipts, expenses and shoot income | Yes | No | `manage-finance` for assigned companies. Unclassified financial records are administrator-only |
| Reconcile and correct locked ledger entries | Administrator with a reason for corrections | No | View locked entries in scope |
| Upload, rename or remove private files | Existing record policy | Own profile or permitted task files | Explicit client/project attachment scope or finance permission for scoped expenses. Reconciled receipts cannot be removed |
| Approve attendance and leave | Yes | Edit own pending requests | Existing review permission. Cannot review own requests |
| See confidential analytics or audit history | Yes | No | No |

## Editing inventory

| Module | Existing workflow | What changed or remains restricted |
| --- | --- | --- |
| Employee directory and profiles | Account and profile editing, credential reset and access audit | Company and role filters, company review and audited changes. Account edits check the revision. Credential resets and archive/restore use the account controls |
| Clients | Add and edit with admin or explicit client scope | Version check on edits. Existing phone uniqueness and client scoping apply |
| Projects and assignments | Project editor, scoped staff assignment, attachments and resource creation | Company and project filtering, scoped edits, editable resource title/type/link, company-aware assignee selection, project expense and cash-profit totals |
| Shoot submissions | Open-work request and separate booking workflows | Versioned proposals with creator and timestamps. Reviewers can revise, book or decline pending proposals. Approval creates one normal booking in the same transaction |
| Shoot schedule and calendar | Bookings, times, GPS sites, crew, statuses, editing handoff | Edit Shoot action, company, shoot type, priority and detailed brief. Linked editing can include several editors. Recorded sessions protect reassignment and changed GPS sites. Completed bookings keep their completion history |
| Tasks and editing | Schedule or reschedule work, edit eligible task, approve completion | Schedule version checks, company-scoped assignees and lead controls for shared editing. Approved plans and recorded work continue through revisions or change requests |
| Daily plans and work schedules | Editable draft, submit, approve, revise | Existing approval and draft-version controls. Approved plans use revision requests |
| Work logs | Create manual entry, review timer-derived entries | Edit manual entries in place under existing account visibility. Timer history stays tied to the original session |
| Worksheets and employee insights | Calculated values, separate confidential notes and shift review feedback | Calculated rows are read-only. Existing note and remark corrections remain available to administrators |
| Expenses and receipts | Add and edit expense, attach receipts | Company, method, vendor, description, project and shoot links, versioned edits and before/after audit. Receipt controls use the same company permission |
| Shoot income and payments | Shoot quote and payment editors, due dates and monthly reports | Independent quote editing, receipt references, payment method, advance or balance categories, reconciliation and reasoned corrections. Company and project filters update all relevant totals |
| Attendance corrections | Submit, approve, decline or cancel | Owners can edit pending requests. Stale reviewer decisions are rejected. Recorded GPS evidence and approved attendance remain historical |
| Leave and holidays | Submit leave, approve, edit holiday | Edit pending leave and audit the change. Holidays use versioned edits. Corrections to approved leave use the HR process |
| Payroll | Publish and edit one payslip per employee and period | Company-filtered payslips and audited adjustments with a reason. Historic slips can be reviewed for company. Gross, deductions and net remain consistent |
| Footage and storage | Edit prefilled assigned/returned verification, approve or return, set default storage manager | Approved evidence remains protected. Returns use the existing verification workflow |
| Private files | Upload, authorized download, removal under record policy | Rename metadata in place with optimistic checks. Attachment bytes, media type, ID and links are preserved |
| Notices and announcements | Administrator create/edit/remove announcement | Versioned edits and audit history. Generated reminders and notices remain read-only except read status |
| Office locations | Edit GPS pins and address | Versioned update to the existing location form |
| Departments | Profile field and directory filter | Editable via employee profile. The workspace uses a text field rather than a department catalog |
| HR policies, work rules and company settings | Effective-dated work rules, office configuration, company identity and role permissions | Existing editors and audit history. Role-permission forms compare the previous grant set before saving |
| Audit and system events | Administrator search and history | Append-only. Recovery, approval, accounting and user actions are visible to administrators |

## SQLite and financial verification

Schema 30 adds nullable company and shoot metadata, revision counters, ledger references and reconciliation timestamps, and a separate proposal table. Existing IDs, accounts, sessions, transactions and attachment relationships keep their original values. Records that cannot be attributed start in company review. Pay periods remain unique per employee. Company payroll filters use each payslip’s stored allocation, including shared and unclassified slips. Attendance filters show employees using their current membership. A shared employee can appear in either company's filtered view. The consolidated workspace retains a single clock record.

The accounting tests use integer paise. A corrected receipt of ₹500.75 and expense of ₹80.25 produce cash profit of ₹420.50. A shoot value of ₹1,200.00 leaves ₹699.25 due. Payment ledgers derive their client and company from the associated shoot, and look for duplicates before posting. Pending balances come from the remaining quote less actual receipts. Expense edits recalculate project and company totals. Locked records keep the original and revised amounts and the administrator’s correction reason in the audit record.

The workspace checks integrity and foreign keys on the pre-migration snapshot and validates the database before committing schema 30. The migration preserves private-file references. A deploy rehearsal must use a complete database and matching private-file backup. The SQLite startup snapshot covers database rows. Use the office backup workflow for the companion private files and encrypted remote copy.

## Oracle rollout after owner approval

1. Run the candidate in a separate staging checkout against a restored backup. Check both appearance modes and real devices, then review the company review queue, project scopes, balances, payslips and representative existing attachments. Use the same Node.js 24 runtime and local licensed font.
2. Agree on an IST maintenance window, freeze workspace writes and preserve the working release SHA and the existing external service and secret configuration. Run the established encrypted backup service. Verify remote object identity, retention and a restricted decrypt/restore containing the database and matching files before starting the candidate.
3. Switch only the application checkout to the approved SHA using the existing service account and startup procedure. Configure the startup snapshot path outside the checkout with adequate space. Start the application and review the migration snapshot, health endpoint, logs and schema 30. Check HTTPS and Caddy without changing their configuration.
4. Verify representative employees, roles, sessions, payroll amounts, attendance, private attachments, and reconciled ledger totals. Confirm the next encrypted backup and monitoring signal. Resume writes when the owner accepts the checks.

## Rollback

The schema 29 application rejects a schema 30 database. Preserve a complete copy of the actual current database and matching files before choosing recovery. A code-only switch to the old application cannot start against schema 30.

If the rollout stopped before any new writes, restore the complete pre-release backup to a new verified location and start the prior release there. Keep the failed candidate copy for investigation. If new writes occurred, prefer a schema 30 fix that retains all records. If the prior application is needed, stop writes and create a verified, encrypted post-cutover recovery copy. Prepare a separate schema 29 compatibility copy from that verified backup.

```sh
node scripts/database-backup.js verify /approved/rehearsal/post-cutover.sqlite
node scripts/migration/workspace-29-projection.js /approved/rehearsal/post-cutover.sqlite /approved/rehearsal/compatibility.sqlite
node scripts/database-backup.js verify /approved/rehearsal/compatibility.sqlite
```

The copy keeps legacy-visible IDs, accounts, sessions, payments, expenses, bookings and attachments, including records added after cutover. Schema 30-only fields and proposals remain in the protected full backup. The previous application cannot display those fields or review proposals. Treat company assignments, pending proposals and reconciliation protections as unavailable in the old interface. Keep finance and rollout-specific writes paused until the schema 30 service is restored, or use a separately approved reconciliation plan. Record any writes on the compatibility copy and reconcile them with the protected schema 30 dataset before returning to the candidate. Never overwrite the only copy of either dataset.

[Existing cloud deployment baseline](CLOUD_DEPLOYMENT.md) · [Backup tooling](OPERATIONS.md)
