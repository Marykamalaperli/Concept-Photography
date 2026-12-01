# Requirements and verification matrix

**Met** means the feature is implemented at the development stage and has the evidence indicated. **Partial** means some acceptance criteria still need work. **Pending** means the module is missing. **Deferred** means production work is scheduled after acceptance. The coverage below uses synthetic data. Real staff accounts, office GPS accuracy, Windows server operations and the production site require later acceptance.

## File and test references

| Reference | Files |
| --- | --- |
| App, Access, HR, Plan, Sheet | `public/app.js`, `public/access-view.js`, `public/hr-views.js`, `public/operations-views.js`, `public/worksheet-views.js` |
| Finance, Styles, Offline | `public/finance-report.js`, `public/styles.css`, `public/access.css`, `public/offline.html`, `public/push-worker.js` |
| Server, API, Accounts, HR service | `server.js`, `lib/workspace-api.js`, `lib/accounts.js`, `lib/hr.js` |
| Ops, Notices, Hours, Work hours | `lib/operations.js`, `lib/studio-notices.js`, `lib/attendance-workflows.js`, `lib/work-hours.js` |
| Policy, Gaps, Calendar, Push | `lib/attendance-policy.js`, `lib/attendance-gaps.js`, `lib/calendar.js`, `lib/mobile-push.js` |
| Store | `store.js` migrations 1–9, `lib/operations-schema.js` (10), `lib/hours-schema.js` (11), `lib/geofence-schema.js` (12), local files (13), footage (14), revenue (15), projects and payment categories (16), role permissions (17), offline departure reports (18), unscheduled tasks (19), work-update push (20), offline encryption keys (21), scoped access (22), active photos (23), audit search (24), dated policies (25), offline work (26), and retention settings (27) |
| Import, Backups, Repo, CI, Audit | `scripts/migration/`, `scripts/database-backup.js`, Windows scripts in `scripts/`, `.github/workflows/checks.yml`, `docs/ZERO_COST_AUDIT.md` |
| WF, Office, Op, Hours | `test/workforce.test.js`, `test/office.test.js`, `test/operations.test.js`, `test/work-hours.test.js` |
| Browser, Launcher audit | Chromium interaction and overflow checks using a temporary SQLite database, and `scripts/audit-pages.js` for the public static launcher |
| Projects, File views, Footage, Revenue | `public/projects-views.js`, attachment controls in `public/app.js`, `public/footage-views.js`, `public/revenue-views.js` |
| Project service, Files, Storage, Allocations | `lib/projects.js`, `lib/project-access.js`, `lib/local-files.js`, `lib/footage.js`, `lib/revenue.js` |
| Reviews, Delegation, Offline sync, Performance | `public/review-views.js`, `lib/delegation.js`, `lib/offline-attendance.js`, `public/offline-queue.js`, `lib/performance.js` |
| Files test | `test/local-files.test.js` |
| Scoped, Photos, Audit history | `lib/scoped-access.js`, `lib/profile-photos.js`, `lib/audit-history.js`, `public/scoped-views.js`, `public/audit-views.js` |
| Business settings, Retention, Offline work | `lib/business-settings.js`, `lib/retention.js`, `lib/offline-work.js`, `public/offline-queue.js` |
| Demo, App audit, App timings, Acceptance | `scripts/demo.js`, authenticated Chromium and axe-core results, local benchmark, `docs/PRODUCTION_ACCEPTANCE.md`, `docs/FINAL_DEVELOPMENT_REPORT.md` |

## API references

| Reference | Endpoints |
| --- | --- |
| Session, State, Health | `/api/login`, `/api/session`, `/api/logout`, `/api/state`, `/healthz` |
| Employees, Profile | `/api/employees`, `/api/employees/access`, `/api/access-audit`, `/api/profile`, `/api/profile/password`, `/api/profile/notes` |
| Attendance, Office, HR | `/api/attendance`, `/api/attendance/period`, `/api/attendance/review-shift`, `/api/office`, `/api/hr/*` |
| Tasks, Ops, Reports | `/api/tasks`, `/api/task-action`, `/api/work-requests`, `/api/request-decisions`, `/api/operations/*`, `/api/worksheet`, `/api/worksheet/remark` |
| Calendar, Push | `/api/calendar`, `/calendar/<token>.ics`, `/api/push/*` including per-device `/api/push/updates`, `/api/reminders/read` |
| Clients, Payments, Expenses | `/api/clients`, `/api/payments`, `/api/payment-due`, `/api/expenses` |
| Reviews API | `/api/reviews`, `/api/roles`, `/api/roles/assign`, `/api/attendance/offline-departure`, `/api/attendance/offline-key` |
| Scope API, Audit API | `/api/scopes`, `/api/scoped-work`, `/api/roles`, `/api/audit/search` |
| Photo API, Policy API, Offline work API | `/api/profile/photo`, `/api/avatars/<employee-id>/<file-id>`, `/api/hr/settings`, `/api/settings/history`, `/api/offline/synchronize`, `/api/offline/recover`, `/api/task-draft` |
| Project API, File API, Storage API, Revenue API | `/api/projects`, `/api/projects/detail`, `/api/projects/resource`, `/api/files`, `/api/files/<id>`, `/api/footage/*`, `/api/revenue/*` |

## Original master brief

| Requirement | Status | Frontend | Backend | SQLite migration | API | Verification | Remaining limits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1. YOUR ROLE AND PRIMARY OBJECTIVE | Met | App, HR, Plan, Sheet | API, Policy, Hours, Ops | 1–27 | State, HR, Ops, Reports | WF, Op, Hours, Browser | Development uses the reviewed branch and the independent runtime. Office acceptance follows the development review. |
| 2. Complete Development First, Configure the Server Later | Met | — | Repo | — | — | Git review | Development branch only. Production configuration follows review and acceptance. |
| 3. Analyse the Existing Repository Thoroughly | Met | App, HR | API, Repo | 1–27 | State | WF, Office | The previous baseline and continuation are recorded in DEVELOPMENT_PROGRESS.md. |
| 4. GitHub Development Workflow | Partial | — | CI | — | — | Git, CI | Branch pushes and CI are available. GitHub denied the draft PR API. Use the compare link and prepared PR description. |
| 5. Mandatory Zero-Cost Development Architecture | Met | App, Access | Server, Audit | 1–27 | State, Session | WF, Office | Core use has zero mandatory services or subscriptions. Office hardware and connectivity remain external operating costs. |
| 6. Completely Remove Supabase Runtime Dependencies | Met | Access | Server, API, Import | 1–27 | Session, State | WF, Office | A legacy Supabase exporter is retained solely for the eventual migration. |
| 7. Preserve and Migrate Existing Production Data | Partial | — | Import, Backups | 1–27 | — | Office | Synthetic import and paise reconciliation verified. Real migration, count reconciliation and go-live verification are deferred. |
| 8. Independent Node.js Backend and SQLite Database | Met | App | Server, API, Store | 1–27 | Session, State | WF, Office, Op | Node.js 24 and SQLite serve the independent workspace. Linux and Windows use the same test suite. |
| 9. GitHub Pages and Production Hosting | Partial | Access | CI, Server | — | Health | Launcher audit | Pages can publish the launcher after cutover. Office HTTPS and final hostname are deferred. |
| 10. Individual Employee Accounts | Met | Access, App | Accounts, API | 1,7,9 | Session, Employees, Profile | WF, Office | Credentials are assigned by the admin through the workspace. Local CLI creates the initial administrator. |
| 11. Admin Employee Management | Met | App, File views, Reviews | Accounts, API, Files, Delegation | 1,7,9,13,17 | Employees, Profile, File API, Reviews API | WF, Op, Files test | Enrollment, lifecycle, delegated access and private photo preview, activation, replacement and removal are implemented. |
| 12. GPS-Based Clock-In and Clock-Out | Met | App, HR | Policy, API, HR service | 2,8,12 | Attendance, Office, HR | WF, Op, Browser | Up to ten office pins, optional Maps links, direct coordinates, and configured radii and accuracy. Browser coordinates remain subject to device limitations. |
| 13. Automatic Location-Based Attendance | Met | App | Policy, API, Gaps | 2,8,12 | Attendance | WF, Office, Browser | Two to four configured, spaced GPS fixes confirm transitions. Automatic return uses the last eligible pin. Verify behavior on office phones. |
| 14. Browser and Background GPS Limitations | Met | App | Gaps, Policy | 8,12 | Attendance, State | Office, WF, Browser | Permission loss, offline operation and verification gaps remain distinct from a verified departure. Device behavior still needs office acceptance tests. |
| 15. Eight-Hour Working Requirement | Met | App, HR, Sheet | Work hours, Hours | 8,11 | Attendance, Reports, HR | Hours, Op, Browser | Eight hours by default. Breaks, travel, holidays, leave and corrections affect totals. No payroll deduction is calculated. |
| 16. End-of-Day Clock-Out Validation | Met | App, Sheet | Hours, API, Notices | 11,12 | Attendance, Reports | Op, Browser | Explicit shift closure records a real timestamp with available GPS, pauses monitoring, and queues shortfalls and missing plans for review. |
| 17. Advanced Shoot Scheduling | Met | App, HR, Projects, Footage | API, Calendar, Ops, Storage | 2–7,10,14,16 | Tasks, Calendar, Project API, Storage API | WF, Op, Browser | Crew, status, multi-pin locations, payment balances, conflict review, editing handoff and post-shoot verification work. |
| 18. Shoot Location Authentication | Met | App | Policy, API | 2,6,12 | Attendance, Tasks | WF, Op | Shoot assignment, timing, radius and accuracy are checked server-side. An employer cannot infer location during an interruption. |
| 19. Individual Daily Work Schedules | Met | Plan | Ops, Notices | 10 | Ops, State | Op, Browser | Draft, approval, cancelled superseded assignments, revision history, calendar day/week/month and backend locks are implemented. |
| 20. Complete Task Lifecycle | Met | App, HR, Plan, File views | API, Ops, Files | 1,4,10,13,19 | Tasks, Ops, File API | Op, WF, Files test, Browser | Scheduled and ad-hoc tasks require acknowledgement before timing and review before completion. New tasks can require evidence by policy. |
| 21. Individual Task Time Tracking | Met | App, HR, Sheet | API, Ops, Hours | 1,10,11 | Tasks, Reports | WF, Op, Browser | Actual sessions survive from start through pause, resume, review and approved changes. Completion duration in reports is scoped to that employee. |
| 22. Unassigned Employee Detection | Met | App, Plan | Notices | 10 | State | Op | Admin triage identifies active employees without scheduled or flexible work. Weekly holidays and approved full-day leave are excluded. |
| 23. Twenty-Minute Task Completion Reminder | Met | App, Plan | Notices, Ops | 10 | State, Ops | Op | Twenty minutes is the default and can be changed in business settings. Upcoming and overdue alerts respect assignment and schedule status. |
| 24. Mandatory Next-Day Schedule Submission | Met | Plan, App | Notices, Hours, Ops | 10,11 | Ops, Attendance | Op, Browser | Missing next workday plans appear after the configured IST cutoff and at explicit shift closure. The application records departures through the review workflow. |
| 25. Emergency Shoots and Priority Tasks | Met | App, Plan | Ops, API | 10 | Tasks, Ops | Op | Overlapping non-shoot tasks are paused and held for rescheduling, preserving history. Other shoots remain subject to conflict review. Official travel links to assigned shoots. |
| 26. Centralized Approval System | Met | App, HR, Plan, Sheet, Footage, Reviews | API, HR service, Ops, Hours, Storage, Delegation | 4,10,11,14,17 | Tasks, HR, Ops, Reports, Storage API, Reviews API | Op, WF, Browser | Daily plan, task, shift, leave and footage decisions share a review queue. Existing approval of open shoot requests remains in Approvals. |
| 27. Individual Employee Digital Worksheets | Met | Sheet | Hours, Work hours | 11,12 | Reports | Hours, Op, Browser | Daily, weekly and monthly reports apply the policy effective for their date. Final shift reviews preserve their recorded policy version. GPS coverage remains visible. |
| 28. Lunch and Break Management | Met | Sheet, HR, App | Hours, Notices, Work hours | 11 | Attendance, HR, Reports | Hours, Op, Browser | Configured lunch and warnings, actual lunch/personal timers, and assigned shoot travel. No automatic break deductions or forced end. |
| 29. Independent Notification System | Met | App, Plan, Footage | Notices, Push, Ops, Gaps, Storage | 3,7,10–12,14,20 | State, Push, Attendance, Storage API | Office, Op, WF | Database-backed notices cover scheduling, tasks, breaks, footage and attendance. Browser delivery is per-device opt-in with retry, expiry and deduplication for supported events. |
| 30. Centralized Client Management | Met | App, Projects, File views | API, Project service, Files | 3,13,16 | Clients, Tasks, State, Project API, File API | WF, Op, Files test | Role and record grants govern client edits, projects and attachments. Client search is paginated. Explicit project reporting is limited to the granted project. |
| 31. Footage and Data Storage Management — Sai | Met | App, Footage, File views | API, Storage, Files | 13,14 | Tasks, Storage API, File API | Op, Files test, Browser | Each new shoot completion queues one check. The administrator can select historical completed shoots for idempotent verification. |
| 32. Independent Local File Storage | Met | App, File views, Projects | Files, Backups, API | 13,16 | File API, Project API | Files test, Browser | Valid PNG/JPEG/PDF signatures, size limits and signed-in access. Removed files leave active backups immediately and expire from storage after retention. Receipt PDFs can serve as invoice records. No content malware scanner or drive-level erasure guarantee. |
| 33. Individual Employee Revenue Contribution | Met | App, Revenue | Allocations, API | 15 | Revenue API | Op, Browser | Amounts or percentages of booked completed shoot value. Relevant closed shoot/editing sessions drive contribution per hour. Receipts and payroll are separate. |
| 34. Company Income Management | Met | App, Finance, Projects | API, Project service | 3,7,16 | Payments, Project API, State, Tasks | WF, Office, Op | Categorized shoot receipts and yearly/monthly totals. Project/client receipt summaries, outstanding/overdue balances, and precise paise accounting. |
| 35. Company Expenditure Management | Met | App, Finance, File views | API, Files | 3,13 | Expenses, State, File API | WF, Office, Files test | Categorized expenses, receipt uploads, date filters and bank-style ledger history. All calculations use recorded data. |
| 36. Graphical Financial Analytics | Met | App, Finance | API | 3,16 | State | WF, Browser | Receipt growth compares matching elapsed dates, in addition to receipt, expense and profit/loss charts, monthly and yearly filters, CSV and browser PDF. |
| 37. Employee Performance Analytics | Met | Sheet, HR, Revenue | Work hours, Hours, Allocations, Performance | 4,11,15 | Reports, Revenue API | Hours, Op, Browser | Daily, weekly and monthly performance by employee. Eligible task comparisons skip approved leave, travel, GPS interruption and pending or revised schedules. Worksheet rows provide individual drill-down. |
| 38. Personalized Employee Dashboard | Met | App, HR, Sheet, Plan | API, Ops, Hours | 1–27 | State, Reports | Op, WF, Browser | Live time clock, GPS and breaks, work priorities, plan status, approvals, shoots, worksheet performance, own revenue, assigned footage, notifications and notepad are connected. |
| 39. Centralized Admin Dashboard | Met | App, HR, Plan, Sheet, Projects, Footage | API, Ops, Hours, Project service, Storage | 1–27 | State, Ops, Reports, Project API, Storage API | Op, WF, Browser | Overview shows on-duty staff, breaks, shoots, travel, work and attendance exceptions, overdue plans and tasks, footage, monthly cash figures and outstanding payments. |
| 40. Mandatory Design Philosophy | Met | App, Access, Plan, Sheet, Styles | Server | — | — | Browser | Existing studio logo, imagery and local type are retained. Layouts prioritize work and reviews. Real content is welcome once production acceptance starts. |
| 41. Strictly Avoid AI-Generated Design Patterns | Met | App, HR, Access, Styles | Server | — | — | Browser | Synthetic records run only in an isolated rehearsal. The operational layouts use actual records and direct actions without decorative dashboard content. |
| 42. Typography and Design System | Met | Styles, Access | Server, Audit | — | — | Launcher audit, Browser | Original logo colors, locally installed NOHEMI, and local icons. The launcher and authenticated views have distinct accessibility checks. [Font license and installation](FONT_LICENSES.md) |
| 43. Layout and Interface Design | Met | App, HR, Plan, Sheet, Styles | — | — | — | Browser | Agenda, calendar, work board, records and financial tables use layouts suited to their data. The responsive sweep and keyboard review cover the main routes. |
| 44. Mobile-First Operational Experience | Met | App, HR, Sheet, Styles | Policy, Hours | 12 | Attendance, Reports | Browser | Seven-width development checks passed. Production acceptance covers actual Android and iOS behaviors, lock-screen GPS and office connectivity. |
| 45. Visual Quality Assurance | Partial | App, Access, Plan, Sheet, Projects, Footage, Reviews | CI | — | — | Browser, Launcher audit | Chromium route checks, screenshots, contrast and automated semantics ran. Assistive-technology testing and actual employee phones remain open. |
| 46. Centralized Administrative Settings | Met | App, HR, Footage, Reviews | HR service, API, Storage, Files, Delegation | 4,8,11–14,17 | HR, Office, Storage API, Reviews API | Op, WF | Settings expose work and GPS policy, location, holidays, storage, notification controls, evidence requirements and operational retention. Mandatory review workflows remain enforced. |
| 47. Production-Grade Security | Partial | Access, App, File views, Reviews | Accounts, API, Server, Files, Delegation | 7,9–27 | Session, State, Reports, File API, Reviews API | WF, Office, Op, Files test | Internal security checks include session and direct API denial, record grants, conditional responses, attachment checks, encrypted queues and backup validation. External security assessment and deployment review remain open. |
| 48. Progressive Web Application | Met | Access, App, Offline | Push, Server, Gaps, Offline sync | 7,8,18 | Push, Reviews API | Office, Op, Browser | Generic offline screen, encrypted departure and employee form queues, deduplicated transport, conflict recovery and device sign-out tested. Verified GPS actions, final approvals and binary uploads require a connection. |
| 49. Automated Backup and Recovery | Met | — | Backups, Repo, Files | 1–27 | — | Office, Files test | Online SQLite snapshots include checksum-verified active attachment bytes. The Windows scheduled backup and office recovery rehearsal are deferred. |
| 50. Preserve and Improve Existing Features | Met | App, HR, Access | API, Import | 1–27 | State, Tasks, HR | WF, Office, Op | Regression-tested core features preserved. Automatic GPS now verifies a second sample as requested. |
| 51. Automated Testing | Met | — | CI, Test suite | 1–27 | Session, State, Ops, Reports, File API, Revenue API, Reviews API | WF, Office, Op, Hours, Files test, Browser | Node regression suite, browser automation and launcher audits run against synthetic records. Office phone and assistive-technology acceptance remain separate. |
| 52. Performance Optimization | Met | Access, App, Styles | Server, CI | — | Session, State | Launcher audit, Browser | Authenticated benchmark measures both role dashboards, state, worksheets, large directories, tasks, reports and calendars. Compression, conditional refreshes and client pagination reduce transfer and rendering. |
| 53. Implement in Structured Phases | Met | App, Plan, Sheet, Projects, Footage | Repo, CI | 1–27 | — | Git review | Development and GitHub verification use the existing feature branch. The Windows rehearsal, migration and release follow sign-off. |
| 54. Mandatory Installation and Deployment Files | Met | — | Repo, Backups, Import | 1–27 | Health | Office, Files test, CI | Windows scripts support startup, update, migration and SQLite plus attachment backup and recovery. Actual office execution is deferred. |
| 55. Beginner-Friendly Windows Installation Process | Met | — | Repo | — | Health | CI | Windows scripts, dedicated-service guidance, no-overwrite recovery and network preflight are available. Run the checklist on the actual office PC before release. |
| 56. Simple Future Updates Through GitHub | Met | — | Repo, CI | — | Health | CI | Tracked branch, tests, reviewed Windows update instructions and safe separation from live deployment. |
| 57. Production Cutover and Supabase Retirement | Deferred | — | Import, Repo | 1–27 | — | Office | Actual production cutover and retirement require user approval after completed app review. |
| 58. Mandatory Dependency and Cost Audit | Met | — | Audit, CI | — | — | npm audit baseline | No library dependency added for any of the continuation modules. Optional Web Push and internet requirements are documented. |
| 59. Mandatory Final Deliverables | Met | Plan, App, Sheet, Projects, Footage | Repo, CI | 1–27 | — | Git review | Final development report, review text, screenshots, requirement matrix and office acceptance checklist are available. Physical acceptance remains separate. |
| 60. Non-Negotiable Development Rules | Met | App | Repo, CI, Audit | 1–27 | — | Git review | Work proceeds on the existing branch with independent backend and synthetic data. No main merge, office setup or production data changes in development. |

## Continuation brief

| Requirement | Status | Frontend | Backend | SQLite migration | API | Verification | Remaining limits |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1. Continue From Existing Progress | Met | App | Repo, Server | 1–27 | — | Git, WF | Work extends 37ca25e on the same branch using Node.js 24 and SQLite. |
| 2. Complete Attendance and Working-Hours Management | Met | App, HR, Sheet | Hours, Work hours, Policy, Gaps | 8,11,12 | Attendance, Office, Reports | WF, Office, Op, Hours, Browser | Multiple pins, configurable accuracy and radii, two-fix confirmation and shift review. GPS coverage still depends on browsers. |
| 3. Complete Daily Scheduling and Task Management | Met | App, HR, Plan, File views | Ops, API, Files | 10,13,19 | Tasks, Ops, State, File API | Op, WF, Files test, Browser | Daily plans and unscheduled work preserve assignments and revisions. All non-shoot tasks follow acknowledgement, timer, evidence and review rules. |
| 4. Complete Emergency Shoot Management | Met | App, Plan | Ops, API, Hours | 10–12 | Tasks, Ops, Attendance | Op, WF | Emergency hold, reschedule and multi-location travel implemented. No overlapping task deletion. |
| 5. Complete Intelligent Reminder System | Met | App, Plan, Footage | Notices, Ops, Push, Storage | 10,11,14,20 | Push, State, Storage API | Op, WF, Office | In-app notices remain independent. An additional device opt-in sends actionable task, approval, break, footage and exception alerts through optional browser Web Push. Tests use a simulated push provider. |
| 6. Implement Mandatory Next-Day Scheduling | Met | Plan, App | Ops, Hours, Notices | 10,11 | Ops, Attendance | Op, Browser | The next qualifying working date uses leave and holidays. Alerts and review use a configurable local deadline. |
| 7. Complete Individual Employee Worksheets | Met | Sheet | Work hours, Hours | 11 | Reports | Op, Hours, Browser | Daily, weekly and monthly reports use the historical policy effective for each date. CSV opens in spreadsheets and the print view supports PDF. |
| 8. Complete Client and Project Resource Management | Met | App, Projects, File views | Project service, API, Files | 3,13,16 | Clients, Tasks, State, Project API, File API | WF, Op, Files test | Explicit client and project grants authorize delegated operations and local files. A separate report permission limits commercially sensitive values to approved project scopes. |
| 9. Implement Sai's Footage Storage Workflow | Met | Footage, File views | Storage, Files, API | 13,14 | Storage API, File API | Op, Browser | A configured storage manager gets one task per new completed shoot. Historical shoots can be selected explicitly and once. Storage evidence and approval remain mandatory. |
| 10. Implement Secure Local File Management | Met | App, File views, Projects | Files, Backups | 13,16 | File API, Project API | Files test, Browser | Scope checks, type/size limits, UUID storage, cleanup and checksum-verified backup/restore. Supported evidence formats are PNG, JPEG and PDF. |
| 11. Complete Employee Revenue Contribution | Met | App, Revenue | Allocations, API | 15 | Revenue API | Op, Browser | Daily, weekly, monthly and all-time reports use completed shoot dates and relevant work sessions. Amounts or percentages use paise. No change to company revenue totals. |
| 12. Complete Company Financial Management | Met | App, Finance, Projects, File views | API, Project service, Files | 3,7,13,15,16 | Payments, Expenses, State, Project API, File API | WF, Office, Op, Files test | Paise totals, categories, client and project breakdowns, outstanding amounts, income and expenses, growth, profit/loss, CSV for Excel and browser PDF use actual records. |
| 13. Complete Employee Performance Analytics | Met | HR, Sheet, Revenue | Hours, Work hours, Allocations, Performance | 4,11,15 | Reports, Revenue API | Hours, Op, Browser | Admin selects an employee and reporting period. Attendance, breaks, timing, completed tasks, participation, leave, overtime and revenue reflect database records. Comparisons exclude GPS, travel, leave and pending or revised schedules. |
| 14. Complete Administrative Roles, Permissions and Audit Logs | Met | App, Plan, Footage, Reviews | Accounts, Ops, API, HR service, Hours, Files, Storage, Delegation | 7,9–27 | Session, Ops, Reports, File API, Storage API, Revenue API, Reviews API | Op, WF, Files test | Role permissions and client/project grants support delegated operations and review. Account and business activity appear in administrator audit search. |
| 15. Complete the Entire Premium UI/UX Transformation | Met | Access, App, Plan, Sheet, Projects, Footage, Reviews, Styles | Server | — | — | Browser, Launcher audit | Studio branding and data-led admin and employee layouts were reviewed in Chromium. Actual device and assistive-technology inspections remain acceptance work. |
| 16. Complete Offline Functionality | Met | Offline, App | Server, Gaps, Offline sync | 8,18,21 | Attendance, Reviews API | Browser, Office, Op | Account-bound queues include departure, notes, drafts, logs and HR requests. Stale edits stay available for authorized recovery. Live GPS, binary uploads and approvals require reconnection. |
| 17. Maintain the Zero-Subscription Architecture | Met | App, Access | Server, Audit | 1–27 | — | WF, Browser | No managed backend, third-party auth, externally hosted fonts or mandatory external notification delivery. |
| 18. Expand Existing Tests and Verification | Met | — | CI, Test suite | 1–27 | — | WF, Office, Op, Hours, Files test, Browser | Regression and browser tests cover permissions, policy history, encrypted work, profile photos, retention and backup. Real devices remain office work. |
| 19. Preserve Existing Deployment Preparation | Met | — | Repo, Backups, Import | 1–27 | Health | Office, Files test, CI | Existing legacy data imports with new modules starting empty. Private file backups and Windows documentation updated. Production rehearsal and import remain deferred. |
| 20. Continue Development Until All Requirements Are Addressed | Met | Plan, App, Sheet, Projects, Footage, Revenue, Reviews | Repo, Ops, Hours, Project service, Files, Storage, Allocations, Delegation, Offline sync, Performance | 10–27 | Ops, Reports, Project API, File API, Storage API, Revenue API, Reviews API | Op, Hours, Files test, Browser | Final-phase evidence and remaining acceptance work appear in the final-phase table and development report. |
| 21. Final GitHub Review | Partial | — | Repo, CI | — | — | Git review | The tested branch and comparison are available. Draft PR submission depends on GitHub API access. |

## Final development, security, design and acceptance brief

| Requirement | Status | Sources | SQLite migration | API | Evidence and remaining limits |
| --- | --- | --- | --- | --- | --- |
| 1. Review the master, continuation, migrations, tests and deployment | Met | Store, Repo, Development progress | 1–27 | — | Reviewed 105 requirements and continued from `56c6c40`. |
| 2. Delegated client and project administration | Met | Scoped, Project service, API, Files, Delegation | 22 | Scope API, Clients, Project API, Tasks, File API, Reviews API | Op and Files test verify grants, revocation, project reports and unrelated-record denial. Company finance, salaries and other accounts remain private. |
| 3. Business audit and audit search | Met | Audit history, Accounts, Notices, API, Backups, Retention | 10,24,27 | Audit API, access audit | Op, WF, Office and Files test cover role, photo, recovery and business events. Successful mutations record applicable changes. Failed sign-ins are marked denied. Backup and restore events are written to the verified copies. |
| 4. Employee profile photo management | Met | Photos, Files, App | 23 | Photo API, File API | Browser and Files test verify file preview, active display, authorization, removal and restore. Purged or missing images fall back to initials. |
| 5. Business settings | Met | Business settings, HR, Retention, Files, Backups | 25,27 | Policy API, HR, Office, Push, Storage API | Op and Office verify dated rules and retention. Device preferences remain per device. Applying retention removes precise historical details after the selected period and keeps required operational totals. |
| 6. Employee dashboard integration | Met | App, HR, Plan, Sheet, Footage, Revenue | 11,14,15,25 | State, Reports, Revenue API | Chromium and Op exercise work and profile actions. Contribution is private and limited to the selected employee. |
| 7. Administrative dashboard integration | Met | App, API, HR, Notices, Operations | 10,11,25 | State | Synthetic view shows duty states, exceptions, pending and overdue work, monthly cash and open balances. Staff see only their approved account data. |
| 8. Historical attendance and worksheet accuracy | Met | Business settings, Work hours, Hours, Policy, Gaps | 8,11,12,18,25 | Policy API, Reports, Attendance | Hours and Op verify time intervals, corrections, break and travel accounting, dated settings and verification gaps. Office tests cover real overnight and GPS readings. |
| 9. Consistent task lifecycle | Met | API, Ops, Plan, Files | 10,13,19,25,26 | Tasks, Ops, File API, Offline work API | Op and Files test cover acknowledgement, timers, recurrence, revisions, required evidence and reviewed completion. Shoot attendance and footage have dedicated workflows. |
| 10. Safe offline work | Met | Offline work, Offline sync, HR service, Ops, App | 18,21,26 | Offline work API, `/api/attendance/offline-key`, `/api/attendance/offline-departure` | Op and Chromium cover encryption, duplicate replay, stale revisions, recovery and account switching. Queue retention depends on local browser storage. Live verification, final reviews and uploads require a connection. |
| 11. Footage and local file security | Met | Storage, Files, Backups, Retention | 13,14,22,27 | Storage API including `/api/footage/historical`, File API | Op, Files test and Browser verify distinct assignments, historical selections, required screenshot, private downloads, removal, expiry and checksum restoration. Actual drive contents are verified by the assigned employee. |
| 12. Finance reporting and accuracy | Met | Finance, Allocations, Project service | 3,7,13,15,16 | Payments, Expenses, Revenue API, Project API, State | WF, Office, Op and Browser verify totals in paise, partial receipts, aging, categories, growth and per-project allocations. CSV and print-to-PDF are available. |
| 13. Studio design and workflow refinement | Met | App, Access, Styles, HR, Plan, Sheet | — | — | Chromium screenshots cover the existing logo, local typography, task priorities, reporting layout and calendar views. Production records remain outside the rehearsal. |
| 14. Inspect all principal routes | Met | App audit, Styles | — | — | Base admin and employee routes tested at all seven requested widths. Captures include sign-in, role dashboard, calendar, attendance, tasks, settings, audit history and profile. |
| 15. Authenticated accessibility | Partial | App, Styles, HR, Plan, App audit | — | — | Axe ran on both roles and the photo dialog. Keyboard dialog trapping, Escape, route focus and narrower layout were exercised. Screen reader and actual phone touch testing remain open. |
| 16. Authenticated performance | Met | Server, App, Retention, App timings | 27 | State, Reports | Large synthetic browser checks show response and route load times in the development report. Conditional refresh, gzip, client pagination and indexed task sessions reduce work. Office network latency awaits measurement. |
| 17. Internal security review | Partial | Accounts, Scoped, Files, Audit history, Server, Offline work, Backups | 7,9,13,17–27 | Session, Scope API, File API, Offline work API | Node negative tests and dependency audit passed. Deploy-time TLS and OS permissions require office inspection. Independent penetration testing is outside this evidence. |
| 18. Supabase-free runtime | Met | Server, Store, Import, Demo, Audit | 1–27 | Session, State, Health | The synthetic workspace ran without hosted credentials and Chromium observed only its loopback origin. Optional maps, calendar and mobile push dependencies are documented. |
| 19. Expanded automated regression suite | Met | WF, Office, Op, Hours, Files test, CI | 1–27 | As above | The final report links Linux and Windows evidence. Synthetic checks include offline replay, scope revocation, historical policy and retention. |
| 20. Isolated demo | Met | Demo, README | 1–27 | Health, Session, State | A temporary loopback rehearsal uses random credentials and synthetic financial and staff records. Stop the process to remove its files. |
| 21. Windows deployment preparation | Met | Repo, Backups, Acceptance, INSTALLATION | — | Health | PowerShell scripts, preflight checklist, restart, rollback and backup instructions are available. Scheduled-task execution on the office PC awaits rehearsal. |
| 22. Production acceptance checklist | Met | Acceptance, INSTALLATION, MIGRATION, OPERATIONS | — | Health | Checklist covers accounts, mobile, GPS, local and remote access, restore, financial reconciliation, production routing and rollback. Real acceptance is deferred. |
| 23. Updated requirements matrix | Met | This document and final development report | 1–27 | As above | All three briefs are tracked. Partial and deferred items name their limitations and stage. |
| 24. GitHub review and final report | Partial | Repo, CI, PULL_REQUEST, final development report | — | — | Development pushes and comparison are available. GitHub API access blocked draft PR creation. Office deployment and migration continue after review. |

## Frontend design transformation

All frontend verification uses a temporary SQLite rehearsal. The redesign starts at `ada6b2f` on the existing development branch. [Design system and evidence notes](FRONTEND_DESIGN_SYSTEM.md)

| Requirement | Status | Sources and evidence |
| --- | --- | --- |
| 1. Premium frontend enhancement | Met | Studio ledger design applied to the existing admin, employee and reviewer portals. |
| 2. Discover and apply skills | Met | Cloud desktop and runtime skill guidance used for repository checks and visual QA. Design skill availability is recorded in the design system. |
| 3. Review the real rehearsal app | Met | Before captures from the seed used by `npm run demo`, including admin, employee and delegated records. |
| 4. Distinctive creative direction | Met | Three directions considered. Selected studio ledger principles are documented. |
| 5. Design system | Met | Shared local tokens in `public/access.css` and component rules in `public/styles.css`. |
| 6. Restraint and purpose | Met | Rule-based summaries, restrained color and role-specific data hierarchy. Existing photography retained on access screens. |
| 7. Sign-in and launcher | Met | Shared access view, responsive photograph, visible password control, simplified form and separate launcher Lighthouse audit. |
| 8. Admin dashboard | Met | Today's bookings, actions to review, attendance, availability and monthly cash position in `public/app.js`. |
| 9. Employee dashboard | Met | Live clock, target progress, priorities, planning, approved records, travel and compact touch controls. |
| 10. Existing modules | Met | Role route sweep covers directories, report and agenda views, permissions, delivery, attendance and operations. |
| 11. Information architecture | Met | Grouped authorization-aware navigation, breadcrumbs, mobile dock and keyboard drawer. |
| 12. Data visualization | Met | Cash flow, contribution and worksheets use a labelled scale and exact-value tables. Finance totals and overdue accounts remain tabular. |
| 13. Scheduling UX | Met | Date-grouped schedule, weekly and monthly work plans, visible flexible work, crowded-day drill-down and narrow-screen agenda. |
| 14. Mobile-first | Met | Primary clock actions, safe areas, bottom shortcuts, wide table regions and responsive forms checked from 320 px. |
| 15. Theme evaluation | Met | Documented a light workspace with dark navigation for this phase. A separate dark theme is left for a full parity pass. |
| 16. Interaction feedback | Met | Focus, pressed controls, busy forms, status, validation, offline recovery and GPS messages. |
| 17. Render and iterate | Met | Before, intermediate and after captures. The second pass refined break controls, current cash and notification order. |
| 18. Responsive checks and screenshots | Met | Inspector and Playwright checks at seven widths with organized synthetic evidence. |
| 19. Accessibility and performance | Partial | Node, Chromium, axe and Lighthouse evidence covers development. Real assistive-technology and office network verification remain acceptance work. |
| 20. Preserve backend | Met | Frontend, PWA shell and synthetic demo changes only. Existing Node tests verify unchanged business rules. |
| 21. Zero subscription | Met | Existing local fonts, icon assets and photography. No new runtime dependency. |
| 22. Document applicable design guidance | Met | `docs/FRONTEND_DESIGN_SYSTEM.md` records decisions, tools, responsive rules, design evidence and limitations. |
| 23. Design review package | Met | Before-and-after captures, measured verification, updated development report and review text. |
| 24. Branch and deployment | Met | Reviewed development branch only. Office acceptance and production release continue in later phases. |

## Feature-branch release sequence

| Requirement | Status | Evidence |
| --- | --- | --- |
| Separate feature and integration branches | Met | Six named branches build from the last verified integration. Feature and merge SHAs and Actions are tracked. [Branch tracker](BRANCH_TRACKER.md) |
| Review and production safety | Met | Development merges use required checks. Repository-level rules are checked before an authorized fallback merge. Main publication requires the separate office cutover approval. |
| Windows setup and operations | Met for development | Isolated PowerShell checks verify setup, repeat configuration and simulated failed-update recovery. Actual Task Scheduler, Windows ACLs and HTTPS are acceptance checks. [Windows setup](INSTALLATION.md) |
| Employee privacy and permission tests | Met for development | GPS disclosure is minimized and scoped access and quick revocation are covered. [Security audit](SECURITY_AUDIT.md) |
| Synthetic migration and restore | Met | `npm run migration:rehearse` checks financial, credential, relationship and attendance reconciliation in a new SQLite file and restored copy. [Migration guide](MIGRATION.md) |
| Exact rehearsal candidate | Published tag records the verified commit | `v1.0.0-rc.1` identifies the reviewed integration. [Release notes](RELEASE_NOTES.md) |
| Office and production acceptance | Pending | Real office networking, staff devices, historical migration, recovery and owner sign-off remain on the acceptance checklist. [Office acceptance](PRODUCTION_ACCEPTANCE.md) |

## Optional user experience release

| Requirement | Verification |
| --- | --- |
| Light, Dark and System default | Browser checks for selection, start-up, OS changes, reload, offline fallback and light print. |
| Role-aware employee setup and Help | Employee skip, resume, completion, account isolation and the administrator Help view. No location call is triggered by the guide. |
| Mobile PWA | Maskable icon, Apple touch icon, keyboard-accessible help, install event, waiting worker, safe reload and cached public fallback. Real installation and device settings are checked during office acceptance. |
| A4 documents | Browser-generated synthetic PDFs for daily, weekly and monthly worksheets, attendance, revenue, payroll, finance, schedules, project summaries and footage verification. Spreadsheet exports for finances and worksheets use CSV. |
| Notifications | Grouping by event category, priority, chronological timestamps, read filters, contextual actions and per-device reminder controls. |
| Keyboard and responsive design | Chromium focus, reflow, touch and reduced-motion checks, plus Axe across both appearances. Screen readers and physical touch checks belong to office acceptance. |
| Optional scope | Unified search and additional favorites, ordering and density preferences were deferred. |
| Candidate identity | [Exact release tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.2) and [verification](UX_RELEASE_VERIFICATION.md). |

## Confidential administrator analytics

| Requirement | Implementation and verification |
| --- | --- |
| Employee data minimization | Staff snapshots contain basic daily in and out times, a live assigned geofence, current verification status, active task and break controls, and operational records needed for assignments and corrections. |
| Administrator access | Employee Insights, full worksheets, allocations, detailed GPS history, shift analysis and management notes require a live administrator session. Delegated review access continues to cover ordinary leave and time corrections. |
| Calculations | The shared work-hours, attendance policy, performance and revenue services calculate daily, weekly and monthly measures. Historical comparisons keep leave, travel and GPS uncertainty separate from task evaluation. |
| Scheduled preparation | SQLite persists the reporting cursor, weekly summaries, and monthly rollups. Synthetic tests cover IST cutoffs, historical policy, restart recovery, archive scope and duplicate prevention. |
| Private observations | A separate administrative record provides category, follow-up, review dates, edit conflict detection and an audit trail. Notes and internal shift-review text are excluded from exports. |
| A4 and CSV | Admin report views export branded A4 print/PDF. The weekly CSV endpoint rechecks the account and returns private, no-store data. Existing personal payslips remain available to their owners. |
| Physical monitoring | Test check-in, auto-return opt-out and the end of location monitoring on Android and iPhone during office acceptance. |

[Candidate](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.3) · [Security audit](SECURITY_AUDIT.md#confidential-employee-insights)


## RC.4 production account management

| Area | Implementation | Verification |
| --- | --- | --- |
| Persistent initialization | Fresh schema, one-time local primary administrator provisioning, verified pre-migration snapshot and read-only origin review | Account-management lifecycle and schema-upgrade tests |
| Rehearsal isolation | Exclusive creation, installation marker and loopback-only rehearsal runtime | Existing-file refusal and marked file server policy tests |
| Account security | First-use gates, scrypt hashes, case-insensitive uniqueness, local recovery, session revocation and administrator protection | API authorization, credentials, session, CSRF and audit regression |
| Employee directory | Search, filters, employee identity, employment details, assignment links, credential actions and archiving | Chromium and account-management lifecycle tests |
| Confidentiality | Existing administrator-only analytics and scoped employee routes | Employee Insights and direct API denial tests |
| Office-only acceptance | Physical Windows restore, HTTPS, device permissions, notifications and live records | [Office checks](PRODUCTION_ACCEPTANCE.md) |
