# Rio Ad Agency release on Oracle Cloud

Use this procedure after the owner approves the exact candidate commit for production. The candidate branch is `feature/rio-ad-agency-cloud-integration`, based on `36fdbd3c613d42ea45b103f7ef7e3211779692a3`. Record the approved commit and maintenance window in IST in the deployment record.

## 1. Verify the release

- Check the Ubuntu and Windows run for the exact candidate SHA. Review the mobile and desktop branding captures. Both original logo variants and locally installed NOHEMI must be present in the accepted rehearsal.
- Confirm the Node.js version and run the release in an isolated checkout with a restored copy of the database and private attachments. The Oracle baseline and candidate both use SQLite schema 29. Compare employee, attendance, attachment, payroll and finance records before and after this rehearsal. Verify the current login, assignment and reporting flows.
- On production, identify the current application unit, backup service and timer, app checkout, external configuration, database and private-file paths from the existing deployment record. Confirm the current working release SHA and that both the application and Caddy are healthy. Keep the existing systemd units, Caddy, monitoring and Oracle Object Storage settings in place.

For a checkout using the existing Git workflow, run these commands beforehand as the deployment user. Substitute the approved values for the uppercase arguments. Place the staging directory beside the live checkout with its own dependencies.

```sh
set -eu
baseline=36fdbd3c613d42ea45b103f7ef7e3211779692a3
candidate=APPROVED_CANDIDATE_SHA
repo=/path/to/existing/checkout
stage=/path/to/new/staging-worktree

git -C "$repo" fetch origin feature/rio-ad-agency-cloud-integration
git -C "$repo" merge-base --is-ancestor "$baseline" "$candidate"
git -C "$repo" merge-base --is-ancestor "$candidate" FETCH_HEAD
git -C "$repo" diff --exit-code "$baseline" "$candidate" -- store.js sqlite-adapter.js \
  lib/workspace-database.js scripts/database-backup.js scripts/migration/ .env.example .github/workflows/
git -C "$repo" worktree add --detach "$stage" "$candidate"

cd "$stage"
npm ci --omit=dev
npm run install:font -- /approved/private/path/Nohemi-Font-Family.zip
npm run install:font -- --check
test -s public/rio-ad-agency-stacked-dark.png
test -s public/rio-ad-agency-horizontal-dark.png
```

Check the transparent artwork on the sign-in photo and the black drawer in Light, Dark, and System modes. Compare the orange spiral and wordmark shapes with the approved originals in `public/rio-ad-agency-stacked.png` and `public/rio-ad-agency-horizontal.png`. The displayed variants use white lettering on these dark surfaces. Both black-lettered variants are available for light surfaces. The app displays text branding if a Rio logo file is absent. Treat missing or unverified artwork as an open release check. If Git reports unapproved local changes, reconcile them before proceeding.

## 2. Take and verify a backup

1. Confirm the existing backup timer is active and its latest encrypted archive is readable in the established Oracle Object Storage location. Verify that its lifecycle protection covers the pre-release recovery point and that monitoring sees successful backups.
2. Use the existing backup service to create an encrypted pre-release archive. Verify that the archive contains the SQLite database and its matching attachments, and confirm the remote object's checksum and successful decryption in a restricted rehearsal directory. Leave the recovery key and bucket configuration in their existing secret stores.
3. Verify the unpacked snapshot with the cross-platform backup CLI, then restore it to a new path. Keep its matching `.files` directory together with the SQLite file.

```sh
node "$stage/scripts/database-backup.js" verify /approved/rehearsal/backup.sqlite
node "$stage/scripts/database-backup.js" restore /approved/rehearsal/backup.sqlite \
  /approved/rehearsal/restore/workforce.sqlite
```

Record the verified backup identifier, checksum and schema. Test representative attachment access and reconcile representative attendance and financial figures on the isolated restore. Use the existing encrypted backup workflow for production. Its schedule, retention, lifecycle rules and monitoring remain external.

## 3. Switch the application after approval

Record the current commit and release path before proceeding. Announce the maintenance window and use the established maintenance procedure to pause writes. Stop only the workspace application. If the final backup unit requires the workspace service to be running, use its documented quiesced-backup path instead of a service start that would reopen writes. Take and verify the final backup before switching.

With an existing release pointer, use the host's established cutover command to select the verified staging directory. For a fixed checkout, use the following sequence with the existing service name and checkout. Run Git and npm as the account authorized to manage the checkout.

```sh
app_unit=EXISTING_WORKSPACE_SYSTEMD_UNIT
previous=$(git -C "$repo" rev-parse HEAD)
test -z "$(git -C "$repo" status --porcelain)"
printf 'Previous workspace release %s\n' "$previous"
sudo systemctl stop "$app_unit"
```

Complete and verify the final encrypted snapshot before continuing. After the owner confirms the recovery point, switch source and start the same application unit.

```sh
git -C "$repo" switch --detach "$candidate"
cd "$repo"
npm ci --omit=dev
npm run install:font -- --check
sudo systemctl start "$app_unit"
```

If the live font check fails, install the owner-supplied archive using the same local install command used in staging before starting the service. Keep the service's existing external environment, database, attachments, and backup paths. Catch any command failure before starting the candidate. Leave Caddy, DNS and the Object Storage integration in their existing configurations.

## 4. Verify and resume operations

- Check the app unit and the loopback and approved HTTPS health endpoints. Confirm Caddy and HTTPS certificate health and review service errors through the established monitoring.

```sh
sudo systemctl is-active "$app_unit"
curl --fail --silent --show-error http://127.0.0.1:3000/healthz
curl --fail --silent --show-error https://workspace.conceptphotography.co.in/healthz
```

Use the existing deployment port and origin if these differ. Check both logos and NOHEMI on a phone and desktop. Verify sign-in, role-scoped employee access, an existing verified attachment, attendance totals and financial reporting. Test write flows in the isolated rehearsal. Reconcile a sample of real records read-only after the switch. Resume normal operations when the owner accepts the checks, then verify the next scheduled encrypted upload and monitoring signal.

## 5. Roll back safely

If the candidate fails, pause writes and select the previously recorded source release. For a fixed checkout, stop the same workspace unit, switch to the recorded `$previous` SHA, run its pinned `npm ci --omit=dev`, confirm the local font, and start the unit. Recheck loopback health, HTTPS and a real authorized read-only sign-in. Leave Caddy, backup timers, monitoring and bucket settings in place.

The release leaves the data schema unchanged, so a code rollback can retain the live database and private files, including records made after the update. The earlier checkout can authenticate users with existing role grants, but its role editor only offers roles it knows. Keep Rio assignments recorded and use the reviewed integrated release to edit them when service resumes. If a separate data incident requires recovery, first protect the current database and attachments, then decrypt and verify the chosen encrypted snapshot and restore it into a new location. Reconcile writes since that snapshot before selecting a recovery database. Never overwrite the live copy with an earlier backup in place.

- [Cloud deployment baseline](CLOUD_DEPLOYMENT.md)
- [Font installation and license](FONT_LICENSES.md)
- [Approved source baseline](https://github.com/Marykamalaperli/Concept-Photography/commit/36fdbd3c613d42ea45b103f7ef7e3211779692a3)
