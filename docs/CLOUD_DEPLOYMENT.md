# Cloud preparation and acceptance

Status: cleanup candidate only. No cloud account, host, backup destination, DNS or production deployment has been provisioned by this change.

## Scope

Run the existing Node.js 24+ and SQLite workspace entirely on an independent online Linux host with persistent storage, HTTPS and no company-computer dependency. Preserve UI, account and attendance controls, finance, privacy, migrations, retention settings and backup integrity. Do not rewrite the database layer just to remove Windows setup scripts.

## Isolation and cost

- Retain the current authoritative Bluehost nameservers and all existing main, www, hr, email and other DNS records. Verify that workspace is unused; only then add its own record to the new cloud endpoint.
- Keep legacy main, deployment workflows and Supabase unchanged until a separate owner-approved cutover. Do not publish a Pages launcher as a substitute for a running backend.
- Verify actual free-tier eligibility, region capacity, persistent volume limits, public connectivity, storage and backup limits. Free service availability is not guaranteed. Do not enable paid resources or overages without authorization.
- The public GitHub repository is for code only. Never upload real SQLite files, attachment backups, passwords, environment secrets or licensed font archives to GitHub or CI artifacts.

## Runtime requirements (not a provider provisioning script)

Use an unprivileged dedicated service identity, reviewed source and Node.js 24+, an external persistent database directory, a private attachment directory, restricted secrets, durable logs and a separate encrypted off-host backup destination. Example settings (paths must be provisioned and access-controlled first):

```dotenv
HOST=127.0.0.1
PORT=3000
DATABASE_PATH=/var/lib/concept-workspace/data/workforce.sqlite
FILE_STORAGE_DIRECTORY=/var/lib/concept-workspace/attachments
WORKSPACE_LOG_DIRECTORY=/var/log/concept-workspace
BACKUP_DIRECTORY=/var/lib/concept-workspace/backups
PUBLIC_ORIGIN=https://workspace.conceptphotography.co.in
TRUST_PROXY_IP=127.0.0.1
ENABLE_WEB_PUSH=0
```

Set PUBLIC_ORIGIN only for the approved HTTPS endpoint. TRUST_PROXY_IP is valid only for a correctly configured same-host reverse proxy that overwrites forwarded client headers. Keep the backend loopback-only. Use a reviewed Linux service configuration, secure TLS proxy and scheduled backup process. The example backup directory is staging, not a disaster-recovery copy.

The provider-specific deployment and update procedure, including restart, schema migration rollback, service hardening, backup encryption, quota alarms and independent recovery, must be implemented and tested before release. Review font distribution permissions and install the owner-supplied unmodified font securely rather than committing it.

## Data and recovery

Identify the authoritative legacy data source and the isolated Windows rehearsal separately. Do not merge rehearsal/demo records into real data or silently create an empty replacement for a populated business database. Use an approved export and import or verified backup restoration with record counts and attachment checksums. Preserve the old source until recovery and cutover are verified.

The retained cross-platform backup CLI accepts:

```sh
node --env-file=.env scripts/database-backup.js backup
node scripts/database-backup.js verify /path/to/backup.sqlite
node scripts/database-backup.js restore /path/to/backup.sqlite /path/to/new-database.sqlite
```

Keep each backup together with its matching .files directory, where present. Restore to a new isolated destination; verify file integrity and representative business records. The backup CLI applies retention, so preserve protected recovery copies separately. Store encrypted copies outside the compute instance.

## Release gates

- Core CI and synthetic migration pass; Linux runtime and actual cloud storage tested.
- Private production configuration, access control, HTTPS and proxy boundaries verified.
- All required accounts, records, attachments, reports and mobile attendance tested; GPS limits disclosed to staff.
- Backup and independent restoration verified; restart and approved update rollback rehearsed.
- Current website, other subdomains and email checked before and after the isolated workspace DNS change.
- Owner approves the specific release and any legacy data freeze/cutover before production writes are enabled.

## Office decommissioning

Stop only verified workspace Node.js and Caddy processes. Disable/remove only verified project startup tasks and dedicated service account; never touch unrelated software. Keep the RC.4 checkout, configuration, private data, backups and font materials until their required contents have been securely migrated or archived and verified. Delete project-only local artifacts only after the owner approves the inventory. No change in GitHub can delete or stop processes on the physical office computer.

Previous Windows scripts and their platform-specific tests remain recoverable at the immutable v1.0.0-rc.4 release. Historical office documents must not be treated as current installation instructions.
