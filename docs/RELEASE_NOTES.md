# Concept Photography v1.0.0-rc.2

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
