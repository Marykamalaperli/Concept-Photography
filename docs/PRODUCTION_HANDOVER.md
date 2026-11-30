# Concept Photography production handover

Start with a controlled Windows rehearsal of **v1.0.0-rc.1** at `595603b1a656d8ffd5262d26b2269bdd581d118a`. The rehearsal uses an isolated SQLite database and synthetic accounts. The production cutover is a separate, owner-approved operation. [Verified tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.1) · [Exact verification run](https://github.com/Marykamalaperli/Concept-Photography/actions/runs/46147705079)

For the newer UX candidate, use the pinned `v1.0.0-rc.2` release and its rehearsal checklist. The instructions below document the original approved handover sequence. [RC.2 release notes](RELEASE_NOTES.md) · [RC.2 office acceptance](PRODUCTION_ACCEPTANCE.md)

## Read in this order

| When | Document | Use |
| --- | --- | --- |
| Before touching live systems | [Windows office rehearsal instructions](WINDOWS_OFFICE_REHEARSAL.md) | Install the pinned release, configure startup and trusted HTTPS, and test using separate rehearsal paths. |
| During physical rehearsal | [Production acceptance checklist](PRODUCTION_ACCEPTANCE.md) | Record Windows restart, LAN and external access, Android and iPhone GPS, reminders, backup and recovery. |
| When reviewing the candidate | [Final verification report](FINAL_VERIFICATION_REPORT.md), [release notes](RELEASE_NOTES.md), [branch tracker](BRANCH_TRACKER.md), [security audit](SECURITY_AUDIT.md) | Confirm the tested commit, verification limits and outstanding office checks. |
| Before requesting a cutover window | [Database migration guide](MIGRATION.md), [backup and recovery](OPERATIONS.md#backup-and-recovery) | Rehearse a protected export, restore, and count and paise reconciliation. |
| After approval and before opening traffic | [Production cutover sequence](PRODUCTION_CUTOVER.md), [GitHub workflow transition](GITHUB_DEPLOYMENT_TRANSITION.md) | Retire the legacy deployment triggers, freeze writes, import the final snapshot, merge and publish under explicit gates. |
| Before the first production write | [Rollback procedure](PRODUCTION_ROLLBACK.md) | Rehearse restoring the old site and returning service to the correct data source. Keep both datasets if the office server has accepted writes. |

## Who performs the work

| Role | Owner or operator action |
| --- | --- |
| Studio owner | Approves real-data access, physical acceptance, the exact production merge commit, the change window, public reopening, and any later Supabase retirement. Assigns one incident lead and one finance sign-off owner. |
| Windows and network operator | Performs installation, account and ACL setup, scheduled-task and reboot checks, DNS and TLS, LAN and external testing, and backup restore on the office machine. |
| Hosted database operator and finance reviewer | Enforce the write freeze, verify the source backup, handle exports in private storage, reconcile counts and amounts, and approve the result before user access. |
| GitHub repository operator | Disables and drains the legacy workflows during the approved window, then performs the reviewed production merge and manual Pages publication. |
| Codex, on a later explicit request | Can review redacted check results, check refs and Actions statuses, review approved workflow or rollback plans, explain errors, and investigate reproducible rehearsal defects. Live service changes, private record handling and owner sign-off stay with the authorized operators. |

The documentation branch records this handover. Keep the pinned release for rehearsal. Track fixes only when office acceptance reveals a reproducible defect. [Documentation branch](https://github.com/Marykamalaperli/Concept-Photography/tree/docs/production-cutover-handover)
