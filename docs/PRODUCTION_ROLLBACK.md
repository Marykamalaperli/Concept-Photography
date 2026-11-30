# Production rollback and recovery

The incident lead owns the decision to hold, restore office service, or switch back. Record the incident time in IST, both service states, the deployed SHA and URLs, backup references, the owner’s approval and finance sign-off. Keep legacy Pages and Supabase deployment workflows disabled throughout any rollback. [Cutover sequence](PRODUCTION_CUTOVER.md) · [GitHub transition](GITHUB_DEPLOYMENT_TRANSITION.md)

## First identify the authoritative data source

Treat accepted attendance, work logs, tasks, approvals, uploads, client changes, payments, expenses, and offline syncs as production writes. Ask employees to preserve pending offline updates and leave them queued while the incident is reviewed. Avoid wiping browser storage or asking staff to submit the same work a second time. If you cannot prove the office system accepted zero new production writes, use the post-write procedure.

### Before the office system accepts production writes

1. Hold public access to the new workspace and keep its files and any verification records. Confirm from logs, business tables and pending work that the legacy frozen copy remains the authoritative source.
2. Correct the office issue while the freeze is in place, or get the owner’s approval to return to the verified legacy entry point. Verify the legacy database, auth and internal services, restore the known-good public path if it changed, and confirm users reach the legacy environment before reopening writes there.
3. Re-enable only the approved legacy runtime jobs, including reminder dispatch when appropriate, after confirming which origin is authoritative. Keep the deployment workflows disabled. Notify staff and reconcile any pending offline reports with the incident lead.
4. If production activity resumes in the legacy system, the abandoned office import becomes an older copy. Start a later cutover from a fresh approved freeze, backup and export.

### After the office system accepts any production writes

1. Pause business writes and automated dispatch on both sides. Restrict access for investigation and capture a verified office SQLite backup paired with private attachments. Preserve the final frozen legacy backup, the current hosted copy, and audit or incident evidence. Keep original databases and pending offline reports available.
2. Identify the differences since the freeze across both systems, including record IDs, timestamps, financial transactions, files and pending staff updates. Use a separate reconciliation copy. Resolve duplicates, missing records, conflicts and account enrollment explicitly with the operator and finance reviewer.
3. Prefer restoring office service around the latest verified office state if that preserves the post-cutover records. If returning to legacy is required, prepare a reviewed reconciliation or transfer plan. The application’s import is one-way into SQLite. An office-to-Supabase reverse transfer requires its own tested mapping and approval.
4. Open only the selected authoritative system after accounting for every post-cutover record and obtaining owner and finance approval. Retain the other copy and reconciliation evidence. If any new record remains unaccounted for, continue the freeze or move to an owner-approved, controlled recovery process.

## Recover by failure type

| Failure | Immediate response | Verify before reopening |
| --- | --- | --- |
| Windows server failure | Pause traffic, check Task Scheduler state, service account access, disk and workspace logs. Restart one approved instance. If SQLite or files are damaged, restore their verified pair to a new path and keep the original files. | Health, sign-in, expected records and private files, latest transaction reconciliation, and automatic restart. If the backup predates production writes, recover those writes through the post-write procedure. |
| HTTPS or proxy failure | Keep browsers on the trusted hostname. Review DNS, certificate expiry and trust chain, proxy startup, origin and port. Restore the last approved proxy and certificate configuration. | Trusted HTTPS and sign-in on the LAN and approved external phones. Plain HTTP and browser-warning bypasses compromise the credential and GPS checks. |
| External connectivity failure | Quit the reopening gate if remote access is required. Check mobile-data access, DNS and the approved firewall, VPN or ISP path. Preserve the authoritative data service. | A physical remote test passes through the approved route. The Node service stays on loopback behind the approved HTTPS ingress. |
| Migration fails integrity, foreign keys, scope or counts | Keep the frozen source and preserve the failed import for review. Correct the export or documented mapping in an isolated environment and import into a new destination. | Integrity, record counts, files and samples match the authorized source. Repeat dry run, backup and sign-off as applicable. |
| GitHub Pages publication fails or links to the wrong office URL | Check the intended Actions run, `main` SHA, variable and active Pages deployment. Keep writes frozen if the cutover is still in progress. Apply the launcher recovery steps below. | Fresh and returning browser sessions reach the approved entry point, trusted HTTPS and the correct authoritative data source. |
| Authentication fails | Check `PUBLIC_ORIGIN`, cookie or TLS conditions and the imported or local account state. Use the documented local administrator command and controlled employee enrollment. Keep account reset handling private. | Authorized admin and employee sign-ins work, and a limited employee cannot reach unauthorized records. Chrome and Safari both pass the HTTPS sign-in check. |
| Financial totals disagree | Hold access for posting payments or expenses. Preserve both copies and compare the same frozen snapshot, paise values and posted transaction IDs, including partial receipts, cancellations and date boundaries. | Finance signs off expected totals and explains any approved exclusions. After writes, reconcile every new transaction and its links before selecting the authoritative system. |
| Failed cutover or multiple failures | Appoint the incident lead. Freeze both systems whenever write authority is uncertain and follow the applicable timing procedure above. | The owner and operator approve one data source, one public route, recovery evidence and the reopening decision. |

### GitHub Pages publication failure

If the current Pages site still presents the verified legacy entry point, preserve it while investigating. A failed Actions job alone does not identify what Pages is serving. Check the actual public URL, destination and last successful deployment.

If the published launcher is unusable but the office data service remains healthy and authoritative, use the rehearsal-approved direct **office HTTPS URL** for continuity while fixing the launcher. Where a legacy return is approved, use the rehearsed legacy route or restore the known-good legacy static bundle through a separately approved **Pages-only** restoration. Confirm the served site and verified target before circulating it. Preserve the correct authoritative datastore throughout.

Prepare the legacy fallback before the cutover. A prior build artifact may be outside retention. If needed, reconstruct the exact approved legacy static bundle locally using the verified old source SHA and its original build settings, including its original `WORKSPACE_URL` state and `USE_SUPABASE=1`. Validate it in isolation. Rehearse a Pages-only restoration path with an approved bundle or a separately reachable legacy entry point. The new manual launcher workflow builds the current office launcher and cannot regenerate the prior hosted app. A production rollback that requires a code or settings change must be separately authorized.

A launcher rollback does not reverse database writes. Keep hosted migration and legacy deployment workflows off. A healthy legacy sign-in is evidence of connectivity. After the office has accepted writes, it is safe to reopen the legacy system only after the post-write reconciliation and approvals above. [Published workflow configuration](GITHUB_DEPLOYMENT_TRANSITION.md) · [Database and attachments recovery](OPERATIONS.md#backup-and-recovery)
