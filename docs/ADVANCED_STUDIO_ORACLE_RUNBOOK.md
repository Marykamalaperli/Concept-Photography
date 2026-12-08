# Schema 31 Oracle rehearsal, cutover and rollback

Begin with [Advanced studio management](ADVANCED_STUDIO_MANAGEMENT.md), the approved [production rehearsal transfer](ORACLE_REHEARSAL_DATA_TRANSFER.md) and the existing [cloud infrastructure runbook](CLOUD_DEPLOYMENT.md). Use the [final transfer runbook](ADVANCED_STUDIO_FINAL_TRANSFER.md) when applying owner-approved schema 31 rehearsal changes. Production remains subject to separate owner acceptance.

## Rehearse on copies

1. Use a fresh, private workspace copy with Node.js 24. Verify its provenance, check `PRAGMA user_version` with `node scripts/database-backup.js verify FILE`, and validate all attachment checksums. Keep the original copy and the separate encrypted recovery archive available for verification. Check out the exact candidate and install locked dependencies with `npm ci`.
2. If the live source is still on schema 29, use the release pinned at `caf2fbd35bdeab800b0f30bb97b317574952625b` for both the dry run and the actual three-way transfer into a **new** directory. Use the existing verified snapshots and operator-reviewed plan. On real data the approved plan is `6864dba92ca7137e90a382930ff3f916d8da269ce6fe7a9961a6fef85de9e526`. Follow the pinned runbook before any migration to schema 31. Confirm the new client, expense and shoot, the two updated shoots, three crew assignments and eight import audit events. Keep the verified schema 30 output, including its attachment directory.
3. If the current source already uses schema 30 and contains the approved transfer events, make a verified copy and proceed to the schema 31 migration. A fresh dry run on the three original protected files is for rehearsal only. Record the matching financial totals, attachment manifest, account and session counts, and approved import event details before and after the upgrade.
4. Make a separate activation copy of the reviewed schema 30 database and attachment directory. From the **candidate** checkout, migrate that copy. Supply both arguments as absolute paths owned by the workspace service account. The initializer also makes and verifies its own pre-migration SQLite snapshot.
   
   ```sh
   node scripts/database-backup.js verify "$SCHEMA_30_COPY"
   node --input-type=module - "$SCHEMA_30_COPY" "$PRIVATE_MIGRATION_BACKUPS" <<'NODE'
   import { openWorkspaceDatabase } from './lib/workspace-database.js';
   const db = openWorkspaceDatabase(process.argv[2], process.argv[3], { allowRehearsal: true });
   try {
     const { user_version } = db.prepare('PRAGMA user_version').get();
     if (user_version !== 31 || db.prepare('PRAGMA foreign_key_check').get()) {
       throw new Error('Schema 31 verification failed.');
     }
     console.log('Schema 31 installed on the isolated copy.');
   } finally {
     db.close();
   }
   NODE
   node scripts/database-backup.js verify "$SCHEMA_30_COPY"
   ```
   
   The filename can remain the same. Its current schema is now 31. Keep the actual schema 30 recovery copy elsewhere. Validate the eight audit records and affected rows through the existing owner review checklist. Compare receipts, spend, historical worksheet totals, memberships, authorizations, attachments and sessions before and after startup.
5. Use the existing loopback-only rehearsal procedure and SSH tunnel. Install the local letterhead and licensed font, and configure both billing profiles on the rehearsal copy. Test an administrator, ordinary employee and each delegated company scope. Exercise a proposal and approval, clock-in boundaries, early and emergency departures, physical equipment return, billing and receipt reversal, and all PDF and XLSX exports. Use synthetic writes with any copy of production kept inaccessible to ordinary traffic.
6. Restore an encrypted archive to another empty location using its approved recovery key and tool. Verify schema, file integrity, attachment hashes, permissions and a representative opening balance. Separately verify restoration of the authorized letterhead and fonts from their private recovery location.

## Production activation after owner approval

1. Obtain owner approval for the verified commit, completed acceptance evidence, confirmed shift policies and reconciled finance. Confirm the available rollback snapshots, service units, attachment path and database path using the existing runbook and deployment records.
2. During the approved maintenance window, quiesce application writes and any background writers. Leave existing systemd units, Caddy settings, DNS, Object Storage lifecycle, encrypted backup timer and monitoring in place. Make the final backup and independently verify its database, complete attachment source and encrypted recovery archive.
3. Reobserve the live source schema. If 29, rerun the pinned dry run against the final frozen snapshot and require the exact approved plan before applying the transfer. Stop on any collision, change to the plan or failed reconciliation. If 30, confirm the approved transfer events and skip the transfer. Prepare the schema 31 activation copy with the same isolated upgrade used in rehearsal.
4. Confirm the exact commit, active Node.js version, service user permissions, candidate filesystem paths and private document assets. Switch the approved checkout and database pointer with the existing deployment procedure while writes remain frozen. Start only the existing application unit. Keep the prior checkout, SQLite file and attachment tree intact.
5. Check the HTTPS health endpoint, sign-in, current sessions, company-scoped access, reconciliation, private attachments, PDFs, device GPS, and attendance notification delivery. Verify the next encrypted backup and monitoring using their existing procedures. Resume employee access only after owner acceptance. Record the first schema 31 write and preserve its audit trail.

## Data-preserving rollback

Keep the failed capture, all associated attachment bytes, artwork manifest, deployment logs and exact commits for diagnosis. Stop writes before changing any database or checkout.

- **Before schema 31 production writes**. Verify the write freeze and compare the final production snapshot and audit events. Restore the reviewed pre-switch SQLite and companion files into a separate location. Activate the matching prior checkout and validate health, sign-in, receipts and existing attachments. Resume writes after owner approval.
- **After schema 31 production writes, or if write status is uncertain**. Preserve a fresh verified and independently recoverable schema 31 backup before attempting recovery. Prefer a repair on schema 31 so records, attachments and financial corrections remain available. Keep the incoming queue closed until reconciled. A schema 30 binary cannot process the new tables. If the old service is urgently required, isolate it on its verified compatible copy and preserve schema 31 as the authoritative record for all writes made since activation. Reopening writes on any alternative copy requires a separate reviewed reconciliation plan with explicit handling for new document numbers, receipts, voids, attendance reviews, equipment custody and attachments.
- **Migration verification or data discrepancy**. Stop before switching and quarantine the failed copy. Compare snapshot counts, the eight events, paise totals and file checksums. Rerun only from an original or verified frozen input. Preserve any newly discovered record changes.
- **HTTPS, connectivity, sessions, backup or monitoring failure**. Keep or reapply the write freeze, collect read-only service and proxy diagnostics, and use the existing recovery procedure. Resume after an end-to-end employee and administrator verification. If rolling back an already active database, follow the schema 31 preservation path above.

The owner authorizes any access to actual production snapshots, maintenance window, feature rollout and end-user communications. Codex can assist with isolated dry runs, reconciliation reports, reviewing the exact release, and interpreting user-provided rehearsal evidence.
