# Release candidate security verification

The internal review used synthetic accounts, private test files and temporary SQLite databases. It covers the Node.js workspace and its saved data across the feature and integration branches. [Release notes](RELEASE_NOTES.md) · [Branch verification](BRANCH_TRACKER.md)

| Area | Control and verification |
| --- | --- |
| Accounts and sessions | Scrypt credentials, cookie restrictions, persistent login throttling, and server-side revocation. Regression tests verify inactive accounts, role changes, session scope and sign-out. |
| Role and record access | Delegated permission and explicit record access both apply. Tests reject unrelated client, project, task and worksheet access and verify grant revocation within a live session. |
| GPS privacy | Employee and worksheet API responses return a location-recorded indicator. Exact device fixes are available on administrator Attendance until retention clears them. A regression verifies unauthorized access rejection, retained clock totals and the database record. |
| Files and backups | Private file endpoints apply record authorization and validate file size and type. Backup and restore verify SQLite integrity, foreign keys and attachment checksums. The rehearsal compares a restored copy with its source. |
| Offline work | Queued updates are encrypted, bound to the account and versioned. Tests cover wrong-account access, duplicate sync, stale writes and conflicts. |
| CI and release | Feature and development pushes use read-only verification permissions. Linux runs the dependency audit and Windows checks scripts and isolated operational workflows. Production publication requires separate approval. |

Office acceptance verifies physical storage ACLs, the limited service account, trusted HTTPS and remote access, real phones, notification enrollment and an authorized restore. Independent penetration testing falls outside the scope of this internal review. [Office acceptance](PRODUCTION_ACCEPTANCE.md) · [Recovery and retention](OPERATIONS.md)

## Confidential employee insights

Detailed worksheets, revenue contribution reports, weekly reports and CSV, trend data, generation settings, internal shift reviews and management notes require administrator authorization on every API request. Delegated reviewers can still act on ordinary requests within existing permissions. The employee state omits closed-session GPS fixes, automatic-boundary history, shift analytics and performance summaries. For an active check-in or eligible auto-return, the browser receives the configured work-site pin and the information needed to verify the current session.

Management notes live in a dedicated SQLite table. The audit log holds an employee or note reference, action, author and time. Note bodies and follow-up text are excluded from the audit payload, ordinary reports, notices and offline jobs. New shift review messages use a separate optional employee-visible feedback field. The schema upgrade removes internal text that older versions copied into shift-review notifications.

The office server sends report data with `Cache-Control: no-store`. The service worker cache contains the public fallback and its static files. Weekly exports enforce a live administrator session. The browser generates PDF from the authorized report view and excludes confidential notes and internal shift-review text. Keep administrator devices and generated exports within the studio’s access policy.

Employee location uses browser permission and the configured work-session geofence. Manual checkout, ending a shift, or cancelling automatic return stops the location watch. The browser may pause verification during backgrounding or when a phone locks. Attendance corrections and configurable precise-fix retention remain available.

[Office privacy checks](PRODUCTION_ACCEPTANCE.md)


## RC.4 account lifecycle

- Production initialization uses an interactive, local password prompt. Recovery takes the existing administrator email and explicit confirmation and revokes stored sessions and integrations. The application and database protect the primary administrator from removal or deactivation.
- A restricted first-use session cannot reach operational APIs, exports, private reports, other accounts or attachments. After password replacement, profile confirmation can use only its own profile photos before operational access is granted. Password replacement rotates the restricted session.
- The employee directory's personal information is included only in administrator responses. The employee state uses the existing limited selection. Employee accounts cannot enroll themselves or change their role through direct API calls. The existing request-origin checks and HttpOnly, SameSite cookies apply to account mutations.
- The handover view uses the transient input only. Passwords and hashes are excluded from action responses, audit details and browser storage. Temporary passwords use the browser's secure random generator.
- Suspending, deactivating or archiving revokes access and preserves operational records. Restoring an archived profile leaves access disabled until explicit activation. Local backups and the historical audit trail remain available.

[Account procedures](ACCOUNT_MANAGEMENT.md) · [Office checks](PRODUCTION_ACCEPTANCE.md)
