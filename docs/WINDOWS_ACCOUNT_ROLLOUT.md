# Windows rollout for account management

The office owner runs these commands on the company Windows server. The source checkout is already at `G:\ConceptPhotography\Workspace`. Use the approved release for rehearsal and record its exact commit. Use a separate data directory before rehearsing startup, location checks or upgrades. The existing live site and existing office database require their own cutover approval.

## Update the existing checkout for an approved rehearsal

Stop the office workspace and proxy only in the agreed maintenance window if this checkout is in use. If the existing service must remain available during rehearsal, use a worktree outside its checkout and point the rehearsal commands at that worktree. Set any owner-approved local changes aside through the established Git workflow before checkout.

```powershell
Set-Location 'G:\ConceptPhotography\Workspace'
git status --short
git fetch origin tag v1.0.0-rc.4
git checkout --detach v1.0.0-rc.4
git rev-parse HEAD
npm.cmd ci --omit=dev
npm.cmd run install:font -- 'G:\ConceptPhotography\PrivateFiles\Nohemi-Font-Family.zip'
npm.cmd run install:font -- --check
```

Compare the full output of `git rev-parse HEAD` with the release verification. The temporary synthetic rehearsal uses a separate loopback port and temporary database. [Verified tag](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.4)

```powershell
.\scripts\setup-office.ps1 -CheckOnly
.\scripts\setup-office.ps1
```

Close the synthetic rehearsal before preparing the persistent data file. For an isolated clean-data rehearsal, use `G:\ConceptPhotography\Rehearsal\Data` and separate folders for files, logs and backups. To rehearse an upgrade, restore a verified backup into that separate directory first.

## Prepare an approved clean persistent database

Check that `E:` and the backup directory are available and that the Windows service account can read the checkout and write to the data, log, private-file and backup directories. Restrict those directories to the authorized service account and administrators.

```powershell
Set-Location 'G:\ConceptPhotography\Workspace'
$workspaceDatabase = 'G:\ConceptPhotography\Data\workforce.sqlite'
if (Test-Path -LiteralPath $workspaceDatabase) { throw 'An existing database was found. Follow the upgrade procedure.' }
@('G:\ConceptPhotography\Data','G:\ConceptPhotography\PrivateFiles','G:\ConceptPhotography\Logs','E:\ConceptPhotographyBackups') |
  ForEach-Object { New-Item -ItemType Directory -Path $_ -Force | Out-Null }
if (!(Test-Path -LiteralPath '.env')) {
  @(
    'HOST=127.0.0.1'
    'PORT=3000'
    'DATABASE_PATH=G:/ConceptPhotography/Data/workforce.sqlite'
    'FILE_STORAGE_DIRECTORY=G:/ConceptPhotography/PrivateFiles/WorkspaceAttachments'
    'WORKSPACE_LOG_DIRECTORY=G:/ConceptPhotography/Logs'
    'BACKUP_DIRECTORY=E:/ConceptPhotographyBackups'
    'ENABLE_WEB_PUSH=0'
  ) | Set-Content -LiteralPath '.env' -Encoding ascii
} else {
  notepad .env
}
```

In an existing `.env`, review the six path and listen settings above and preserve unrelated approved values. Use an attachment subdirectory so the font archive stays separate from uploaded files. Use a new path for a clean deployment. Keep any old data file and its attachment directory together during transfer. For a reverse-proxied deployment after HTTPS and DNS acceptance, configure the approved proxy and add `PUBLIC_ORIGIN=https://workspace.conceptphotography.co.in` and `TRUST_PROXY_IP=127.0.0.1` if the proxy runs on the same computer. Use loopback during the local rehearsal. [HTTPS and office setup](INSTALLATION.md#https-and-phone-access)

```powershell
npm.cmd run create-local-admin
npm.cmd run inspect:data
.\scripts\start-server.ps1 -LogToFile
```

After provisioning and before adding records, inspect-data reports one employee and zero rows in the counted business tables. Open a second PowerShell window for the health check.

```powershell
Set-Location 'G:\ConceptPhotography\Workspace'
.\scripts\health-check.ps1 -BaseUrl 'http://127.0.0.1:3000'
Start-Process 'http://127.0.0.1:3000'
```

At first sign-in, replace the temporary password and confirm the profile and timezone. With approved HTTPS in service, use `https://workspace.conceptphotography.co.in` for the health check and employee URL.

## Back up, recover, and upgrade an existing database

From the authorized server checkout, review `.env` and take a verified backup of the selected database and private attachments. Record the backup path and keep it on the approved separate drive.

```powershell
Set-Location 'G:\ConceptPhotography\Workspace'
.\scripts\backup.ps1
npm.cmd run inspect:data
npm.cmd run create-local-admin -- --recover conceptphotography07@gmail.com --confirm
```

Run the last command only when recovering access. Substitute the current administrator email if it changed. The recovery prompts are hidden. For an existing database upgrade, keep the existing account and its password. Under schema 29 the server verifies a pre-migration SQLite snapshot before applying the additive migration. Make the full database and attachment backup before an update. For an approved later production cutover, `scripts\update.ps1 -ApprovedCommit APPROVED_MAIN_SHA` additionally verifies the commit is on `origin/main`. Rehearse restoration with copies before any cutover. [Backup and recovery](OPERATIONS.md#backup-and-recovery) · [Production cutover](PRODUCTION_CUTOVER.md)

## Review suspected rehearsal data

Treat all existing records as potentially real until you verify their origin. Prepare a full verified backup and restore it to an isolated copy. Run the read-only `npm.cmd run inspect:data` against that copy. It shows provenance and row counts without names, credentials or financial values.

A `rehearsal` marker and run ID establish that the database was initially seeded by the isolated rehearsal command. They do not establish the origin of records added later. A `legacy-unclassified` file has no trusted fixture marker. Review operator records, authorized source exports and backup history to establish whether any records are synthetic. A name, email domain or numeric amount alone is insufficient evidence.

Compare the record counts, stored attachments and financial totals in the copy with the approved originals. If the owner confirms that the entire database and its private-file directory are solely a disposable rehearsal, stop its service, record the confirmation and verified backup, then quarantine both together outside the live path. Verify that the intended persistent database starts and reconciles before any separately authorized deletion of the quarantine. For mixed or unclassified data, keep the source intact. Cleanup of individual proven synthetic records needs a separately reviewed and confirmed record list and dependency checks. [Backup recovery](OPERATIONS.md#backup-and-recovery)
