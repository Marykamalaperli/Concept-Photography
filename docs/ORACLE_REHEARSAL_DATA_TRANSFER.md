# Oracle rehearsal data transfer and production cutover

The owner approved transferring eight business changes from the saved Oracle rehearsal. The release remains on `feature/workspace-management-enhancements`. The approved application before this transfer utility was `0530874a22e85f71436f7f574f4c3e2f6f853a66`. Use the exact verified transfer commit from the release handover and confirm its Ubuntu and Windows jobs before starting. Run this procedure on Oracle Ubuntu as the authorized owner or deployment operator. Steps 1 through 4 prepare and rehearse using copies. Step 5 requires explicit production activation approval.

| Table | Insert | Update |
| --- | ---: | ---: |
| Clients | 1 | 0 |
| Expenses | 1 | 0 |
| Tasks | 1 | 2 |
| Shoot crew | 3 | 0 |

The utility discovers IDs and amounts from the snapshots. The two existing task changes may affect only `deliverables`, `description`, `edit_revision`, `payment_due_on`, `requirements`, and `shoot_type`. Their combined changed fields must match that list. The saved rehearsal should contain zero shoot submissions. The dry run counts the excluded rehearsal audit, sessions, sign-in, and notice changes. The merge retains production authentication, original audit rows, independent notices, payments, attachment metadata, and every unrelated business record. Eight audit records record the import actor as the recovery process, with the reviewed plan identifier and before and after values. The protected rehearsal archive retains the original rehearsal actors and audit history.

## 1. Identify services and fetch the verified utility

Use the existing deployment record and confirm the values on this host. The workspace and encrypted backup systemd unit names, actual attachment directory, and operator identities are host-specific. Keep credentials and private reports in the restricted workspace or the established recovery store. Update these shell variables only after verifying them locally. Keep this terminal open through the preparation steps.

```bash
set -euo pipefail
umask 077
LIVE_DB=/var/lib/concept-workspace/data/workforce.sqlite
LIVE_APP=/opt/conceptphotography/workspace
REHEARSAL_APP=/opt/conceptphotography/workforce-enhancements-rehearsal
BASE=/var/lib/concept-workspace/workforce-rehearsal.fZ6dmHAi/workspace-2026-12-08T10-19-43.005Z-268d076f-fc46-4e4b-a4d9-1afd098ee2ab.sqlite
SAVED=/var/lib/concept-workspace/approved-rehearsal.YH47K92K/workspace-2026-12-08T11-18-27.003Z-8a4f6fde-d615-4e26-b0cc-d8306feecb1b.sqlite
VERIFIED_BASE=0530874a22e85f71436f7f574f4c3e2f6f853a66

systemctl list-units --all --type=service --type=timer | grep -Ei 'concept|workforce|backup|caddy'
read -r -p 'Existing workspace application systemd unit: ' APP_UNIT
read -r -p 'Existing encrypted backup service unit: ' ENCRYPTED_UNIT
read -r -p 'Existing encrypted backup timer unit: ' BACKUP_TIMER
read -r -p 'Confirmed production private attachment directory: ' LIVE_FILES
read -r -p 'Authorized live checkout owner: ' DEPLOY_USER
read -r -p 'Exact verified transfer commit from the handover: ' CANDIDATE
read -r -p 'Owner-supplied licensed NOHEMI archive path: ' FONT_ARCHIVE
APP_USER=$(systemctl show "$APP_UNIT" -p User --value)
test -n "$APP_USER"
test "$APP_USER" != root
test "$(systemctl show "$APP_UNIT" -p WorkingDirectory --value)" = "$LIVE_APP"
test -d "$LIVE_FILES"
test -d "$REHEARSAL_APP"
[[ "$CANDIDATE" =~ ^[a-f0-9]{40}$ ]]
systemctl is-active "$APP_UNIT" "$BACKUP_TIMER" caddy
systemctl show "$ENCRYPTED_UNIT" -p LoadState -p Result

as_app() { sudo -u "$APP_USER" -H -- "$@"; }
as_deploy() { sudo -u "$DEPLOY_USER" -H -- "$@"; }
WORK=$(as_app mktemp -d /var/lib/concept-workspace/transfer.XXXXXXXX)
CODE="$WORK/code"
as_app git clone --no-checkout https://github.com/Marykamalaperli/Concept-Photography.git "$CODE"
as_app git -C "$CODE" fetch origin refs/heads/feature/workspace-management-enhancements
as_app git -C "$CODE" merge-base --is-ancestor "$CANDIDATE" FETCH_HEAD
as_app git -C "$CODE" merge-base --is-ancestor "$VERIFIED_BASE" "$CANDIDATE"
as_app git -C "$CODE" switch --detach "$CANDIDATE"
test "$(as_app git -C "$CODE" rev-parse HEAD)" = "$CANDIDATE"
as_app node -e 'if (Number(process.versions.node.split(".")[0]) < 24) process.exit(1)'
as_app npm --prefix "$CODE" ci --omit=dev
as_app npm --prefix "$CODE" run install:font -- "$FONT_ARCHIVE"
as_app npm --prefix "$CODE" run install:font -- --check
TOOL="$CODE/scripts/migration/merge-rehearsal.js"
BACKUP="$CODE/scripts/database-backup.js"
as_app node "$BACKUP" verify "$BASE"
as_app node "$BACKUP" verify "$SAVED"
```

The paired attachment directory for each input is `<snapshot path>.files`. Use the original pairs. A snapshot with a SQLite write-ahead log, shared-memory file, or rollback journal is rejected. Keep both approved inputs fixed for the entire procedure. Source hashes in the reviewed plan bind the exact baseline and saved rehearsal bytes. Keep the `WORK` directory restricted to the service account and authorized recovery operators.

## 2. Snapshot production and approve the dry run

The backup CLI reads running production through SQLite's consistent backup interface. Use the existing actual attachment path and stop if the database and files cannot be verified together. A new snapshot is required again after the final write freeze.

```bash
snapshot_live() {
  as_app env FILE_STORAGE_DIRECTORY="$LIVE_FILES" node "$BACKUP" backup "$LIVE_DB" "$1"
}
check_plan() {
  as_app node --input-type=module - "$1" <<'JS'
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const p = JSON.parse(readFileSync(process.argv[2], 'utf8'));
const actual = {};
for (const { table, change } of p.records) actual[`${table}/${change}`] = (actual[`${table}/${change}`] || 0) + 1;
assert.deepEqual(actual, { 'clients/insert': 1, 'expenses/insert': 1, 'tasks/insert': 1, 'tasks/update': 2, 'shoot_crew/insert': 3 });
assert.equal(p.financialPaise.auditRecords, 8);
assert.equal(p.financialPaise.delta.received, 0);
assert.deepEqual(p.schemas, [29, 30, 29]);
assert.equal(p.outputSchema, 30);
assert.ok(p.verification.integrity && p.verification.foreignKeys && p.verification.unaffectedProductionRows);
assert.equal(p.verification.attachments.sources[2], p.verification.attachments.merged);
console.log(p.plan);
JS
}
PROD_REHEARSAL=$(snapshot_live "$WORK/initial-backup")
as_app node "$BACKUP" verify "$PROD_REHEARSAL"
write_private() {
  local destination=$1
  shift
  as_app bash -c 'umask 077; set -o noclobber; destination=$1; shift; "$@" > "$destination"' bash "$destination" "$@"
}
write_private "$WORK/dry-initial.json" node "$TOOL" \
  --baseline "$BASE" --rehearsal "$SAVED" --production "$PROD_REHEARSAL" --dry-run
PLAN=$(check_plan "$WORK/dry-initial.json")
as_app cat "$WORK/dry-initial.json"
```

Review the eight keys, changed fields, original snapshot hashes, and totals privately with the owner. The same plan can be applied against a new production snapshot if only independent rows changed. A relevant conflict, changed rehearsal source, unexpected delta, or failed attachment verification stops the transfer. Resolve such a discrepancy in a new reviewed plan before continuing. Dry run publishes a report only. It simulates the full transaction and verifies attachments on disposable private copies.

## 3. Create and test the merged rehearsal through SSH

```bash
write_private "$WORK/merge-initial.json" node "$TOOL" \
  --baseline "$BASE" --rehearsal "$SAVED" --production "$PROD_REHEARSAL" \
  --expect-plan "$PLAN" --output-dir "$WORK/merged-initial"
test "$(check_plan "$WORK/merge-initial.json")" = "$PLAN"
as_app node "$BACKUP" verify "$WORK/merged-initial/workspace.sqlite"
as_app node "$BACKUP" restore "$WORK/merged-initial/workspace.sqlite" "$WORK/test.sqlite"
as_app node "$BACKUP" verify "$WORK/test.sqlite"
test -z "$(ss -H -ltn 'sport = :4317')"

as_app bash -c 'cd "$1"; shift; exec "$@"' bash "$CODE" env \
  -u TRUST_PROXY_IP -u PUBLIC_ORIGIN -u TLS_KEY_PATH -u TLS_CERT_PATH -u WORKSPACE_LOG_DIRECTORY \
  HOST=127.0.0.1 PORT=4317 CONCEPT_REHEARSAL=1 SECURE_COOKIES=0 ENABLE_WEB_PUSH=0 \
  DATABASE_PATH="$WORK/test.sqlite" FILE_STORAGE_DIRECTORY="$WORK/test.sqlite.files" \
  BACKUP_DIRECTORY="$WORK/test-backups" node server.js || test "$?" -eq 130
```

Leave the foreground process running while testing from a separate terminal on the owner's computer. Use the existing authenticated SSH target and any established identity or jump-host settings.

```bash
read -r -p 'Existing Oracle SSH target (user@host): ' ORACLE_SSH_TARGET
ssh -o ExitOnForwardFailure=yes -N -L 127.0.0.1:4317:127.0.0.1:4317 "$ORACLE_SSH_TARGET"
```

Open `http://127.0.0.1:4317/` on the owner's computer. Verify the imported client, expense, three shoot records and three crew links using the private report. Check an existing admin and employee sign-in, the eight audit records, attachment downloads, and income, receipts, outstanding balances and expenses. Perform any test writes in `test.sqlite` only. End the rehearsal process and tunnel after acceptance. Final production uses a fresh merge instead of the rehearsal copy.

## 4. Protect the original rehearsal audit history

The owner can create a separate encrypted archive from the original pair and recover it to verify integrity. Use GnuPG if available on the host and a restricted, independently recoverable storage location approved by the owner. Enter the recovery passphrase through the interactive prompt and retain it in the existing secret store. The backup record should contain the verified encrypted hashes and the location, without the passphrase.

```bash
command -v gpg
read -r -p 'Approved independent encrypted recovery destination directory: ' RECOVERY_DEST
as_app test -d "$RECOVERY_DEST"
as_app test -w "$RECOVERY_DEST"
enc_home=$(as_app mktemp -d "$WORK/encrypt.XXXXXXXX")
dec_home=$(as_app mktemp -d "$WORK/decrypt.XXXXXXXX")
make_recovery() {
  local source=$1 name=$2 base archive verified
  local -a members
  base=$(basename "$source")
  archive="$WORK/$name.tar.gpg"
  verified="$WORK/$name-verification"
  members=("$base")
  if as_app test -d "$source.files"; then members+=("$base.files"); fi
  as_app tar -C "$(dirname "$source")" -cf - -- "${members[@]}" | \
    as_app gpg --homedir "$enc_home" --pinentry-mode loopback --no-symkey-cache \
      --symmetric --cipher-algo AES256 --output "$archive"
  as_app test ! -e "$RECOVERY_DEST/$(basename "$archive")"
  as_app cp --no-clobber -- "$archive" "$RECOVERY_DEST/$(basename "$archive")"
  as_app cmp -- "$archive" "$RECOVERY_DEST/$(basename "$archive")"
  as_app sha256sum -- "$RECOVERY_DEST/$(basename "$archive")"
  as_app mkdir -m 0700 "$verified"
  as_app gpg --homedir "$dec_home" --pinentry-mode loopback --no-symkey-cache \
    --decrypt "$RECOVERY_DEST/$(basename "$archive")" | as_app tar -C "$verified" -xf -
  as_app node "$BACKUP" verify "$verified/$base"
  as_app cmp -- "$source" "$verified/$base"
}
make_recovery "$BASE" approved-rehearsal-baseline
make_recovery "$SAVED" approved-rehearsal-with-original-audit
```

Also verify normal backup service health, the approved Oracle Object Storage retention, and the availability of the actual backup decryption credentials through the existing host runbook. These services, the Object Storage configuration, and HTTPS stay in use. The commands above create separately verified recovery archives. They do not change the existing encrypted backup format or its timers.

## 5. Final cutover after explicit owner approval

Record the exact approved plan hash, transfer commit, and maintenance window in IST. Use the established maintenance procedure to freeze writes and keep the owner and employees out until the initial verification is complete. Confirm the store is quiet and the old release can be restored. Keep the backup and monitoring services configured. In the same operator shell, run the following commands sequentially.

```bash
PREVIOUS=$(as_deploy git -C "$LIVE_APP" rev-parse HEAD)
test -z "$(as_deploy git -C "$LIVE_APP" status --porcelain)"
as_deploy git -C "$LIVE_APP" fetch origin refs/heads/feature/workspace-management-enhancements
as_deploy git -C "$LIVE_APP" merge-base --is-ancestor "$CANDIDATE" FETCH_HEAD
printf 'Prior release %s\nApproved release %s\nApproved plan %s\n' "$PREVIOUS" "$CANDIDATE" "$PLAN"

sudo systemctl stop "$APP_UNIT"
test "$(systemctl show "$APP_UNIT" -p ActiveState --value)" = inactive
for suffix in -wal -shm -journal; do sudo test ! -e "$LIVE_DB$suffix"; done
```

Confirm that other writers are quiesced. If the existing encrypted service supports a stopped workspace, run it with the command below. If it requires the application to run, use its documented write-frozen backup method before starting this block and omit the service start line. Review the remote object through the established procedure. Keep the timer and service definitions in place.

```bash
sudo systemctl start "$ENCRYPTED_UNIT"
test "$(systemctl show "$ENCRYPTED_UNIT" -p Result --value)" = success
sudo journalctl -u "$ENCRYPTED_UNIT" -n 30 --no-pager

FROZEN_DIGEST=$(as_app sha256sum -- "$LIVE_DB")
FINAL=$(snapshot_live "$WORK/final-backup")
as_app node "$BACKUP" verify "$FINAL"
make_recovery "$FINAL" final-production-before-workforce-cutover
write_private "$WORK/dry-final.json" node "$TOOL" \
  --baseline "$BASE" --rehearsal "$SAVED" --production "$FINAL" --dry-run
test "$(check_plan "$WORK/dry-final.json")" = "$PLAN"
write_private "$WORK/merge-final.json" node "$TOOL" \
  --baseline "$BASE" --rehearsal "$SAVED" --production "$FINAL" \
  --expect-plan "$PLAN" --output-dir "$WORK/merged-final"
test "$(check_plan "$WORK/merge-final.json")" = "$PLAN"
as_app node "$BACKUP" verify "$WORK/merged-final/workspace.sqlite"
as_app cat "$WORK/merge-final.json"
```

Stop the cutover if the recovered encrypted archive, final plan, record totals, or approved merge differ. Review the independently recovered archive and the final report before switching. When the normal remote backup service is available, verify the corresponding archived object through its existing approved retrieval and decryption commands. The service runbook supplies the host-specific object path, key configuration and decryption tool.

If the verified GnuPG archive is already staged for recovery, retain its checksum and record where it can be recovered independently. Use the existing service's configured SQLite and attachment paths. No new attachments are authorized. The live attachment directory stays in place. Verify the approved merged database against that directory before selecting it. Keep the previous database inode under a private sibling name. Transfer from the isolated output into a restricted temporary file on the live filesystem, then rename into place with the app stopped.

```bash
OLD_DB="$LIVE_DB.before-$(basename "$WORK")"
NEW_DB=$(as_app mktemp "${LIVE_DB}.candidate.XXXXXXXX")
as_app cp -- "$WORK/merged-final/workspace.sqlite" "$NEW_DB"
as_app chmod 0600 "$NEW_DB"
as_app node --input-type=module - "$BACKUP" "$NEW_DB" "$LIVE_FILES" <<'JS'
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const [, , script, database, files] = process.argv;
const { verifyDatabase, verifyAttachments } = await import(pathToFileURL(script));
assert.equal(verifyDatabase(database).schema, 30);
console.log(JSON.stringify({ verifiedLiveAttachments: await verifyAttachments(database, files) }));
JS
as_deploy git -C "$LIVE_APP" switch --detach "$CANDIDATE"
as_deploy npm --prefix "$LIVE_APP" ci --omit=dev
as_deploy npm --prefix "$LIVE_APP" run install:font -- --check
test "$(systemctl show "$APP_UNIT" -p ActiveState --value)" = inactive
for suffix in -wal -shm -journal; do sudo test ! -e "$LIVE_DB$suffix"; done
test "$(as_app sha256sum -- "$LIVE_DB")" = "$FROZEN_DIGEST"
as_app ln -- "$LIVE_DB" "$OLD_DB"
as_app mv -T -- "$NEW_DB" "$LIVE_DB"
sudo systemctl start "$APP_UNIT"
systemctl is-active "$APP_UNIT" caddy "$BACKUP_TIMER"
curl --fail --silent --show-error https://workspace.conceptphotography.co.in/healthz
sudo journalctl -u "$APP_UNIT" -n 30 --no-pager
```

Use the planned maintenance verification access to check both roles, existing sessions where applicable, all eight business changes, the eight production audit entries, untouched notices, attachment downloads, and updated finance totals. Use the isolated rehearsal for write tests. Open normal access after acceptance. Verify the next encrypted backup and monitoring signal through the existing procedures.

## 6. Rollback

If activation stopped before the first production start, verify that no writes occurred after the freeze. With the service stopped, verify the pre-cutover encrypted recovery set, then set `ROLLBACK_SOURCE="$FINAL"`. Use the activation commands below for the verified schema 29 recovery set. The pre-cutover `$OLD_DB` remains available for investigation.

Once the new service has started, assume writes may have occurred. Freeze writes and take a new verified and independently encrypted schema 30 recovery backup, even if the application appears unhealthy. Prefer a schema 30 application repair that preserves every record. If the legacy application must start, build and verify a separate schema 29 compatibility copy from that new backup.

```bash
sudo systemctl stop "$APP_UNIT"
test "$(systemctl show "$APP_UNIT" -p ActiveState --value)" = inactive
POST_CUTOVER=$(snapshot_live "$WORK/post-cutover-backup")
as_app node "$BACKUP" verify "$POST_CUTOVER"
make_recovery "$POST_CUTOVER" post-cutover-before-rollback
as_app node "$CODE/scripts/migration/workspace-29-projection.js" \
  "$POST_CUTOVER" "$WORK/rollback-schema29.sqlite"
as_app node "$BACKUP" verify "$WORK/rollback-schema29.sqlite"
ROLLBACK_SOURCE="$WORK/rollback-schema29.sqlite"
```

Test the chosen schema 29 copy and its companion files with the SSH-tunnel procedure on `$PREVIOUS` before selecting it. With rollback approved and the service still stopped, verify the current attachments against that copy. These commands retain the SQLite database being replaced. Keep the separately encrypted archive and the full schema 30 source.

```bash
test "$(systemctl show "$APP_UNIT" -p ActiveState --value)" = inactive
for suffix in -wal -shm -journal; do sudo test ! -e "$LIVE_DB$suffix"; done
as_app node "$BACKUP" verify "$ROLLBACK_SOURCE"
ROLLBACK_DB=$(as_app mktemp "${LIVE_DB}.rollback.XXXXXXXX")
as_app cp -- "$ROLLBACK_SOURCE" "$ROLLBACK_DB"
as_app chmod 0600 "$ROLLBACK_DB"
as_app node --input-type=module - "$BACKUP" "$ROLLBACK_DB" "$LIVE_FILES" <<'JS'
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const [, , script, database, files] = process.argv;
const { verifyDatabase, verifyAttachments } = await import(pathToFileURL(script));
assert.equal(verifyDatabase(database).schema, 29);
console.log(JSON.stringify({ verifiedLiveAttachments: await verifyAttachments(database, files) }));
JS
as_deploy git -C "$LIVE_APP" switch --detach "$PREVIOUS"
as_deploy npm --prefix "$LIVE_APP" ci --omit=dev
as_deploy npm --prefix "$LIVE_APP" run install:font -- --check
as_app ln -- "$LIVE_DB" "$ROLLBACK_DB.displaced"
as_app mv -T -- "$ROLLBACK_DB" "$LIVE_DB"
sudo systemctl start "$APP_UNIT"
systemctl is-active "$APP_UNIT" caddy "$BACKUP_TIMER"
curl --fail --silent --show-error https://workspace.conceptphotography.co.in/healthz
```

If SQLite sidecars appear after any read-only backup, stop before selecting another file. Have the operator verify that all writers are stopped and safely checkpoint the current database through SQLite. Then take and verify a new frozen snapshot before continuing.

If the current file store fails checksum verification against the chosen copy, recover and verify the matching file store in a separate protected location before changing service paths. The compatibility copy retains legacy-visible records including new bookings, receipts and expenses. The verified schema 30 source retains the added fields, pending proposals, lock metadata and import audit details. Keep approval and reconciliation work paused on the old version. Any writes on the compatibility release must be reconciled with the protected schema 30 source before reactivation.

[Workforce schema and rollback guide](WORKSPACE_MANAGEMENT_ENHANCEMENTS.md) · [Existing backup and recovery guide](OPERATIONS.md)
