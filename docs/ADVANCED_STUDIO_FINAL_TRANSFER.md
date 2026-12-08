# Final schema 31 production data transfer

The workflow below is for the authorized Oracle operator. The preparation and maintenance windows require owner approval. The implementation and its tests use isolated snapshots. Keep the original baseline, saved rehearsal, earlier approved merged snapshot, pinned checkout and recovery archives private and intact.

## 1. Verify the inputs and take a fresh copy

Use the deployment account and the existing service account, private data directory and backup configuration from the [Oracle transfer runbook](ORACLE_REHEARSAL_DATA_TRANSFER.md). Verify Node.js 24 and the exact schema 31 utility commit on the feature branch. Install dependencies with `npm ci --omit=dev` in the separately prepared candidate checkout. Verify the earlier checkout remains at `caf2fbd35bdeab800b0f30bb97b317574952625b`. Keep the actual service settings and encryption credentials in the existing recovery store.

Run the commands as the authorized service account or through the established `as_app` wrapper. Set `WORK` to a new private working directory outside Git and `CANDIDATE` to the verified schema 31 checkout. Set `LIVE_DB`, `LIVE_FILES`, `PINNED`, `BASE_29`, `SAVED_30`, `ADVANCED_BASE`, `ADVANCED_SAVED` and `ADVANCED_SAVED_FILES` from the owner’s deployment record. `ADVANCED_BASE` is the normalized schema 31 baseline. `ADVANCED_SAVED` is the later owner-approved schema 31 snapshot. Its complete attachment store may be supplied separately.

```bash
set -euo pipefail
umask 077
OLD_PLAN=6864dba92ca7137e90a382930ff3f916d8da269ce6fe7a9961a6fef85de9e526
ART_SHA=0fe0424c9471f7f3311f94f8a161e5a67a1f24cd3a56ecea401d07b5431a8227
BACKUP="$CANDIDATE/scripts/database-backup.js"
MERGE="$CANDIDATE/scripts/migration/merge-advanced-rehearsal.js"
RECOVERY="$CANDIDATE/scripts/migration/advanced-recovery-manifest.js"
test "$(git -C "$PINNED" rev-parse HEAD)" = caf2fbd35bdeab800b0f30bb97b317574952625b
mkdir -m 700 "$WORK/snapshot"
SNAPSHOT=$(FILE_STORAGE_DIRECTORY="$LIVE_FILES" node "$BACKUP" backup "$LIVE_DB" "$WORK/snapshot")
node "$BACKUP" verify "$SNAPSHOT"
```

The regular backup verifies active attachments. For the transfer and supplementary archive, include the relevant retained files still in the protected store and validate their database checksums. For a frozen snapshot, copy the complete companion store to the new protected snapshot directory under the existing retention policy. The original live database or original attachments must never be passed directly to the merge utility. Leave SQLite WAL, SHM and journal files to SQLite.

## 2. Preserve the original eight changes

Use the reported snapshot schema to choose the route.

- **Schema 29.** Run the pinned dry run with the exact original baseline and saved rehearsal snapshots. Confirm its plan is `OLD_PLAN` and verify the eight records, financial reconciliation and attachment checks before the pinned apply. Use the resulting new schema 30 database as `STAGE_INPUT`.
- **Schema 30 or 31.** Use the fresh snapshot as `STAGE_INPUT`. The next command requires the original eight semantic import events and their plan. Stop on a missing, changed, duplicated or partially applied transfer and reconcile it through the original process. An already applied schema 31 transfer stops the advanced plan.

```bash
# Run this block only when the new source is schema 29.
node "$PINNED/scripts/migration/merge-rehearsal.js" \
  --baseline "$BASE_29" --rehearsal "$SAVED_30" --production "$SNAPSHOT" \
  --dry-run > "$WORK/pinned-review.json"
node -e 'const r=require(process.argv[1]); if(r.plan!==process.argv[2] || r.records.length!==8 || r.financialPaise.auditRecords!==8 || !r.verification.integrity || !r.verification.foreignKeys) process.exitCode=1' \
  "$WORK/pinned-review.json" "$OLD_PLAN"
node "$PINNED/scripts/migration/merge-rehearsal.js" \
  --baseline "$BASE_29" --rehearsal "$SAVED_30" --production "$SNAPSHOT" \
  --expect-plan "$OLD_PLAN" --output-dir "$WORK/stage-30"
STAGE_INPUT="$WORK/stage-30/workspace.sqlite"
node "$BACKUP" verify "$STAGE_INPUT"
```

Set `STAGE_INPUT` to `SNAPSHOT` for schema 30 or 31. Run the new staging command against the selected copy.

```bash
node "$MERGE" --stage-production --production "$STAGE_INPUT" \
  --previous-plan "$OLD_PLAN" --output-dir "$WORK/stage-31"
node "$BACKUP" verify "$WORK/stage-31/workspace.sqlite"
```

The stage command uses SQLite's backup interface, validates the earlier imports, and writes an independent database and companion files. It checks the original business keys, action, plan and before/after audit content across the three later inputs. Recovery audit row IDs and timestamps may differ. Keep the verified schema 30 copy as part of the recovery chain.

## 3. Obtain approval for the schema 31 manifest

```bash
inputs=(
  --baseline "$ADVANCED_BASE" --rehearsal "$ADVANCED_SAVED"
  --rehearsal-files "$ADVANCED_SAVED_FILES"
  --production "$WORK/stage-31/workspace.sqlite" --previous-plan "$OLD_PLAN"
)
node "$MERGE" "${inputs[@]}" --dry-run --report-dir "$WORK/review-31"
```

The CLI prints only the hashes and report path. Open `$WORK/review-31/advanced-transfer-review.json` in a private session. It contains exact row IDs and before/after business values, employee names and effective grants, separately reported metadata-only rows, full shift assignments and detected overlaps, the verified original transfer identity, the finance reconciliation in integer paise and expected new import audit count.

Confirm the report accounts for the seven employee rows observed in rehearsal, distinguishing rows with genuine company or role changes from sign-in and revision changes. Check both expenses, including which was reclassified or reversed. Check every proposed shift, the eight identifiers, active employee and administrator references, and the resulting date and weekday precedence. For the named Shift C, confirm the stored 510 gross minutes, 30 break minutes and 480 net minutes. The application requires confirmation at entry but has no separate durable acknowledgement field, so record the owner's confirmation and intended policy in the private approval record.

For each affected employee, explicitly approve the old and new role and each effective grant or company scope added or removed. An affected role definition changed in production is a conflict. For overlaps, confirm the intended precedence, effective days and assignment IDs. The tool rejects any overlap that would change the shift calculation on a day with recorded production attendance, work periods, approved time changes, or shift reviews. For days without recorded work, review effective dates that have already passed before applying. Ask the owner to resolve a conflict with a new reviewed plan. Preserve the approved snapshots.

Record `plan`, `accessPlan` and `overlapPlan` separately after reviewing the private report. The latter two require independent acknowledgement when present. Keep this approval separate from public GitHub and the later deployment approval.

```bash
approval=(--expect-plan "$REVIEWED_PLAN")
if [ -n "$REVIEWED_ACCESS" ]; then approval+=(--approve-access "$REVIEWED_ACCESS"); fi
if [ -n "$REVIEWED_OVERLAPS" ]; then approval+=(--approve-overlaps "$REVIEWED_OVERLAPS"); fi
node "$MERGE" "${inputs[@]}" "${approval[@]}" --output-dir "$WORK/merged-31"
node "$BACKUP" verify "$WORK/merged-31/workspace.sqlite"
```

The apply reruns all comparisons, role checks and attachment verification. The allowed changes and access/overlap review determine the approval hashes. New production activity can change the totals in a fresh report while the business change plan stays the same. Reconcile the latest report against that run's frozen input. Production sessions, sign-in timestamps, attendance, payments and other unrelated rows are preserved. The app reads current company and role permissions from the employee record for each authenticated request. Prior rehearsal audit entries are preserved in their recovery archive. The candidate records a separate import audit event for each transferred business row.

## 4. Rehearse the merged website and recover the private assets

Keep the reviewed merged database immutable. Restore it to a separate directory, use the existing loopback-only SSH tunnel procedure, and point `DATABASE_PATH`, `FILE_STORAGE_DIRECTORY` and `DOCUMENT_ASSET_DIRECTORY` at the rehearsal copies. Keep the rehearsal process on a different local port from production. Review role permissions with the affected employees and administrator, check every shift and existing attendance history, and compare the expense record, active and reversed amounts, company cash totals, sessions, attachment downloads and generated PDFs. Record post-merge website verification privately.

Build a supplementary archive alongside the current encrypted backup regime. The archive must contain a clean schema 31 `workspace.sqlite`, its `workspace.sqlite.files/` companion directory when attachments exist, `concept-letterhead.docx`, the installed `document-assets/concept-letterhead.jpg`, authorized assets under `fonts/`, and the required private configuration under `private-config/`. Place the approved original JPEG and any optional Rio artwork in the actual production private document-assets directory only during the approved rollout. Compare the Concept JPEG checksum with `ART_SHA` first. Keep configuration and keys in approved private storage. Use the existing repository font installer and licensing rules.

Use a new private staging directory `RECOVERY_STAGE` and a new independently recoverable destination `RECOVERY_DEST`. Assemble the recovery files from the verified snapshot and private asset sources with their intended recipients and permissions. The verifier checks both the original embedded DOCX art and the installed JPEG against the independently supplied checksum. It inventories each file and verifies database and attachment integrity.

```bash
node "$RECOVERY" --directory "$RECOVERY_STAGE" --letterhead-sha "$ART_SHA"
test ! -e "$RECOVERY_DEST/advanced-studio-31.tar.gpg"
tar -C "$RECOVERY_STAGE" -cf - . |
  gpg --symmetric --cipher-algo AES256 --output "$RECOVERY_DEST/advanced-studio-31.tar.gpg"
sha256sum "$RECOVERY_DEST/advanced-studio-31.tar.gpg"
VERIFY_DIR=$(mktemp -d "$WORK/recover.XXXXXXXX")
gpg --output "$VERIFY_DIR/verified.tar" --decrypt "$RECOVERY_DEST/advanced-studio-31.tar.gpg"
mkdir -m 700 "$VERIFY_DIR/files"
tar --no-same-owner --no-same-permissions -xf "$VERIFY_DIR/verified.tar" -C "$VERIFY_DIR/files"
node "$RECOVERY" --verify --directory "$VERIFY_DIR/files" --letterhead-sha "$ART_SHA"
```

Enter the recovery passphrase via GnuPG and keep it in the existing secret store. Verify the remote encrypted backup's availability and decrypt the supplementary archive on an independent approved recovery location. Preserve the pre-switch source-schema recovery alongside this schema 31 archive. Keep plaintext staging and restoration directories restricted to recovery operators.

## 5. Repeat on frozen production and activate after approval

1. Obtain explicit owner approval for the exact candidate commit, separate access and shift reviews, recovered archive, office acceptance, and maintenance window. Quiesce the app and any other writers as in the existing Oracle runbook. Confirm no SQLite sidecars remain after normal shutdown. Record the stopped database digest and take a new verified snapshot.
2. Use a new `WORK` directory. Repeat the appropriate schema 29, 30 or 31 route on the fresh frozen copy. Compare the final plan and any access/overlap hashes with the reviewed approval. Reconcile the cash totals against the fresh source and verify the backup, attachment bytes, original eight import events and new import audit records. Pause for another owner review if the business plan, permission grants, historical attendance checks or approved shifts differ.
3. Follow the atomic activation sequence in the prior Oracle runbook with the merged schema 31 SQLite file and the verified candidate checkout. Use the actual configured attachments and document asset paths. Before the swap, verify schema **31** and compare the merged file against the current production attachment store by checksum. Preserve the prior inode at a private sibling path. Keep Caddy, DNS, systemd units, Object Storage lifecycle and monitoring configuration in place.
4. Start the application while normal access remains closed. Verify HTTPS health, real device GPS at office and approved outdoor sites, editor and manager access, email/mobile notifications, policies and historical attendance, and the same final report totals and attachment hashes. Compare a generated PDF with the approved art. Audit the next existing encrypted backup and the supplementary recovery. Reopen writes after final owner acceptance.

## 6. Rollback without losing newer records

Before any schema 31 production write, compare the stopped database and audit evidence against the activation snapshot. Switch to the matching prior checkout and the independently restored prior database and companion files only once the write freeze is verified. Validate all affected business data and authentication before resuming.

After any schema 31 production write, or when write status is uncertain, freeze writes and take a new native schema 31 backup plus the complete attachment store and private assets. Verify and encrypt that capture before any application switch. Prefer restoring or repairing on schema 31 and preserve the new data. A schema 29 or 30 restore loses schema 31 rows if used as an unconditional replacement. Any temporary older service must remain isolated from normal writes until an owner-reviewed reconciliation preserves new receipts, reversals, quotes, attendance, shifts, equipment records, sessions and attachments. Stop on a failed migration, financial discrepancy, failed restore, connectivity problem or authentication failure. Preserve every affected source copy.

## Remaining acceptance

Document the owner decisions on Shift C and attendance exceptions, accountant approval of financial and tax treatment, statutory credit-note generation, approved signature and stamp assets, device GPS, and notification delivery. The recovery verifier validates the disk artifacts. Real Oracle service health, access, approval and activation remain separate operator steps. [Existing schema 31 handover](ADVANCED_STUDIO_ORACLE_RUNBOOK.md)
