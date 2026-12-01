# Concept Photography v1.0.0-rc.4

Use this candidate for controlled office rehearsal. [Candidate tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.4)

- Fresh workspaces start with empty business tables and the locally provisioned primary Super Administrator. First sign-in requires a new password and profile confirmation. Authorized local recovery targets the existing administrator by email.
- The employee directory provides search, filters, profile sections and auditable account actions. Invitations support generated temporary passwords and a one-time credential handover. Suspension, deactivation and archiving retain historical records.
- Schema 29 adds account metadata, onboarding flags, case-insensitive employee identifiers and installation provenance. Startup verifies a SQLite snapshot before migrating existing data. The temporary rehearsal uses an exclusively created file on loopback.
- Signature black and yellow, locally installed NOHEMI, scoped permissions and administrator-only analytics carry forward. [Account management](ACCOUNT_MANAGEMENT.md) · [Windows rollout](WINDOWS_ACCOUNT_ROLLOUT.md)

## v1.0.0-rc.3

Use this candidate for controlled office rehearsal. [Candidate tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.3) · [Office acceptance](PRODUCTION_ACCEPTANCE.md)

- **Signature branding** uses the original logo black and yellow in Light, Dark and System appearances. Install the supplied variable NOHEMI archive locally for the self-hosted sign-in, workspace, offline screen and A4 reports. The public launcher uses system fonts within the license limits. [Font installation and verification](FONT_LICENSES.md)
- **Employee Insights** gives administrators an employee directory link, daily, weekly and monthly filters, time and task comparisons, shoot participation, revenue allocations, corrections, work history and prepared trends.
- **The employee workspace** puts the current shift, assigned work, shoot locations, plans, requests, footage, notifications and own payslips first. Attendance shows personal first and last clock times and allows correction requests.
- **Weekly reports** are prepared by the office server in Asia/Kolkata. Administrators can open archived summaries, compare employees, export CSV and print branded A4 PDFs. The server also prepares historical monthly rollups.
- **Confidential notes** support observations, evaluations, follow-up and review dates. Access and changes are audited. Worksheet remarks and feedback explicitly shared with an employee use separate fields.
- **Schema 28** separates management data and removes internal shift-review text from previously generated notices. The office rehearsal should verify backups, device permissions, privacy disclosures and review access using synthetic accounts first.

[Security and role boundaries](SECURITY_AUDIT.md#confidential-employee-insights) · [Operations](OPERATIONS.md#confidential-employee-insights)

## v1.0.0-rc.2

This release candidate is for controlled Windows office acceptance. Record the full SHA from the published tag when starting the rehearsal. [Candidate tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.2) · [Integration Actions](https://github.com/Marykamalaperli/Concept-Photography/actions?query=branch%3Aself-hosted-workspace-migration)

- Choose Light, Dark or System default on the sign-in page or in My profile. The appearance applies to the workspace, device settings and the offline fallback.
- Employees can skip, resume or revisit the optional setup guide. Help explains attendance and GPS, profiles, daily plans, assignments, breaks, reminders, installation and offline work.
- Help includes installation instructions for Android and iPhone. Supported browsers can prompt from the workspace. An available update waits for an explicit reload while the workspace is open.
- Print branded A4 reports for worksheets, working hours, attendance, revenue contribution, payslips, income and expenses, shoot schedules, project summaries and footage verification. Finance includes receipts by client and project. Use **Print or save PDF** and choose **Save as PDF** in the browser dialog. Finance and worksheets also export Excel-compatible CSV.
- Filter notifications by category or unread status and follow links from notices to related tasks and sections. Keyboard focus stays inside the mobile navigation drawer until it closes.
- The office rehearsal includes physical Android and iPhone installation, VoiceOver or TalkBack, real GPS, Web Push, trusted HTTPS, Windows startup and operational recovery. [Acceptance checklist](PRODUCTION_ACCEPTANCE.md) · [Verification evidence](UX_RELEASE_VERIFICATION.md)

Broader workspace personalization and unified search were deferred. This candidate prioritizes daily employee workflows using the existing navigation, page-level search and role-specific filters.

## v1.0.0-rc.1

This candidate is for controlled Windows office acceptance. The Git tag identifies the integrated commit to rehearse. [GitHub candidate tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.1)

### Changes since the Studio Ledger baseline

- Attendance calculations now limit open breaks and travel to dates they overlap. Worksheet filter edits survive a workspace refresh.
- The Windows wizard can start a temporary rehearsal or prepare separate local database and backup paths. The existing configuration is protected on repeat setup.
- Precise device fixes are restricted to administrator Attendance. Employee views and worksheets retain the recorded site, time and verification status.
- Controlled shutdown waits for accepted requests and maintenance before closing SQLite. Windows updates verify the approved commit and attempt to restore the previous checkout and dependencies if installation fails.
- The synthetic migration command reconciles imported and restored records, credential handling, attendance and financial totals in paise.
- Feature branches, pull requests and integration pushes run the Ubuntu and Windows verification jobs. The existing GitHub Pages publish step remains a manual release action after approved cutover.

### Verification and office acceptance

Locally, `npm run verify:release` runs the Node tests, dependency audit, launcher build and synthetic migration rehearsal. The candidate also needs passing Actions jobs on both platforms, a browser workflow check and an accessibility sweep for the exact integrated commit. [Branch tracker](BRANCH_TRACKER.md) · [Security audit](SECURITY_AUDIT.md)

Use the pinned candidate for office checks. Record the Windows task and restart results, trusted HTTPS, staff device access, all assigned GPS pins, reminders, authorized migration totals and backup recovery. The studio owner’s separate approval controls production changes. [Windows quick start](../START_HERE.md) · [Office acceptance](PRODUCTION_ACCEPTANCE.md) · [Migration and recovery](MIGRATION.md)
