# Concept Photography office rehearsal on Windows

Perform these steps on the physical Windows office computer when the office owner approves a **controlled rehearsal**. Use synthetic users and schedules until the owner approves the authorized data rehearsal. The candidate tag `v1.0.0-rc.1` identifies commit `595603b1a656d8ffd5262d26b2269bdd581d118a`. [Verified GitHub candidate](https://github.com/Marykamalaperli/Concept-Photography/tree/v1.0.0-rc.1)

## 1. Install the prerequisites and verify the checkout

Install Git for Windows and Node.js 24 with npm. Open **Windows PowerShell** under the office setup account. Use a new rehearsal folder and a disk approved for office records. Replace the example folders if your machine uses different drives. Keep the checkout, private data and backups in separate directories. Use a separate backup drive if available. [Git for Windows](https://git-scm.com/download/win) · [Node.js downloads](https://nodejs.org/en/download)

```powershell
$ErrorActionPreference = 'Stop'
git --version
if ($LASTEXITCODE -ne 0) { throw 'Install Git for Windows and reopen PowerShell.' }
$nodeVersion = node --version
if ($LASTEXITCODE -ne 0 -or $nodeVersion -notmatch '^v24\.') { throw 'Install Node.js 24 and reopen PowerShell.' }
npm.cmd --version
if ($LASTEXITCODE -ne 0) { throw 'Check the Node.js installation and npm.' }

$checkout = 'C:\ConceptOfficeRehearsal\workspace'
$dataDirectory = 'C:\ConceptOfficeRehearsal\private data'
$backupDirectory = 'C:\ConceptOfficeRehearsal\backup copies'
$port = 3000
$tag = 'v1.0.0-rc.1'
$expected = '595603b1a656d8ffd5262d26b2269bdd581d118a'

if (Test-Path -LiteralPath $checkout) { throw 'Choose a new checkout folder for this rehearsal.' }
New-Item -ItemType Directory -Path (Split-Path -Parent $checkout) -Force | Out-Null
git clone --branch $tag https://github.com/Marykamalaperli/Concept-Photography.git $checkout
if ($LASTEXITCODE -ne 0) { throw 'Clone failed.' }
Set-Location -LiteralPath $checkout
$actual = git rev-parse --verify HEAD
if ($LASTEXITCODE -ne 0 -or $actual -cne $expected) { throw 'The checkout does not match the verified candidate.' }
git status --short --branch
Set-ExecutionPolicy -Scope Process RemoteSigned
```

## 2. Preview both roles and run the release checks

```powershell
.\scripts\setup-office.ps1 -CheckOnly
.\scripts\setup-office.ps1
```

Open the loopback address printed in the terminal. Use the printed temporary administrator and employee credentials to review attendance, the calendar and an approval. Press **Ctrl+C** in that terminal to end the demonstration and clean up its data. Give this a moment before returning to the checkout. Then run the full verification.

```powershell
Set-Location -LiteralPath $checkout
npm.cmd ci
if ($LASTEXITCODE -ne 0) { throw 'Dependency installation failed.' }
npm.cmd run verify:release
if ($LASTEXITCODE -ne 0) { throw 'Release verification failed. Stop and review the output.' }
```

The verification command runs the regression suite, dependency audit, launcher build and synthetic migration. The expected migration result reports schema 27, two employees, 60 minutes of attendance, 55,501 paise received and a successful separate restore. [Migration details](https://github.com/Marykamalaperli/Concept-Photography/blob/v1.0.0-rc.1/docs/MIGRATION.md)

## 3. Set up persistent rehearsal data and create the local admin

Confirm that the chosen port is available. If it is in use, choose a different free port and set `$port` before configuring the wizard. If you chose a second drive for backups, check that it is mounted before running the wizard.

```powershell
if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
    throw "Port $port is occupied. Choose another free port for the rehearsal."
}
.\scripts\setup-office.ps1 -Mode Configure -DataDirectory $dataDirectory -BackupDirectory $backupDirectory -Port $port -CheckOnly
.\scripts\setup-office.ps1 -Mode Configure -DataDirectory $dataDirectory -BackupDirectory $backupDirectory -Port $port
Get-Content -LiteralPath .env | Select-String '^(HOST|PORT|DATABASE_PATH|BACKUP_DIRECTORY)='
```

Check that `HOST=127.0.0.1` and `DATABASE_PATH` points to `workforce.sqlite` in the chosen rehearsal data directory. The default attachment directory is alongside that file. Existing `.env` files are preserved. Use Windows file permissions to give the designated workspace service account and approved administrators access to the required checkout, configuration and data paths. Give the backup account access to the backup location. Confirm the access under the intended Windows identities before registering scheduled tasks.

```powershell
npm.cmd run create-local-admin
if ($LASTEXITCODE -ne 0) { throw 'Administrator creation failed.' }
.\scripts\start-server.ps1
```

Enter the temporary password at the hidden prompts. The command creates the primary administrator once in an empty rehearsal database. Replace the temporary password at first sign-in. Keep the server running in that terminal. In a second terminal run these commands, with the same path and port you configured.

```powershell
Set-Location -LiteralPath 'C:\ConceptOfficeRehearsal\workspace'
Set-ExecutionPolicy -Scope Process RemoteSigned
$port = 3000
$baseUrl = "http://127.0.0.1:$port"
.\scripts\health-check.ps1 -BaseUrl $baseUrl
Start-Process $baseUrl
```

Sign in as the rehearsal administrator. Create a limited synthetic employee and verify that each role opens its own dashboard.

## 4. Register Windows startup and backup tasks

Stop the foreground server with **Ctrl+C**. Open Windows PowerShell **as administrator**. Use the dedicated limited Windows service account approved by your office. Windows Task Scheduler stores its credentials. The registration script stops if tasks with these names already exist, so inspect their configuration if the machine has a prior installation.

```powershell
Set-Location -LiteralPath 'C:\ConceptOfficeRehearsal\workspace'
Set-ExecutionPolicy -Scope Process RemoteSigned
.\scripts\setup-autostart.ps1 -ServiceCredential (Get-Credential)
.\scripts\service.ps1 Start
.\scripts\service.ps1 Status
Get-ScheduledTask -TaskName 'Concept Photography Workspace','Concept Photography Backup' |
    Select-Object TaskName,State
```

After the workspace task is running, recheck it. Substitute your selected port as needed.

```powershell
.\scripts\health-check.ps1 -BaseUrl 'http://127.0.0.1:3000'
.\scripts\service.ps1 Restart
```

Repeat the health check after restart. During the rehearsal, reboot Windows and verify the workspace starts automatically. Review Task Scheduler history and the workspace log under `data\logs`. The backup task runs at 02:00 in Windows local time. [Operational guidance](https://github.com/Marykamalaperli/Concept-Photography/blob/v1.0.0-rc.1/docs/OPERATIONS.md)

## 5. Prepare HTTPS and test employee mobile access

Use a **separate rehearsal hostname** approved by the office. Make it resolve to the rehearsal Windows machine from your test phones. Install Caddy 2 from its official Windows download, or use the office’s approved reverse proxy. The example uses Caddy and assumes the configured Node app is bound to loopback. For a public certificate, first arrange DNS and certificate validation. For LAN-only testing with an approved private CA, configure and trust that CA on the designated phones before testing. Use HTTPS for browser geolocation on phones connected over the LAN. [Windows HTTPS installation](https://github.com/Marykamalaperli/Concept-Photography/blob/v1.0.0-rc.1/docs/INSTALLATION.md#https-and-phone-access) · [Caddy](https://caddyserver.com/download)

Run these commands from the rehearsal checkout in an elevated PowerShell terminal. Replace the example port if needed. When prompted, enter the approved rehearsal hostname with no scheme or path. The file example uses Caddy’s default public certificate workflow. For an office-trusted TLS certificate, use the corresponding approved Caddy TLS configuration instead.

```powershell
Set-Location -LiteralPath 'C:\ConceptOfficeRehearsal\workspace'
$port = 3000
$rehearsalHost = (Read-Host 'Enter the approved DNS hostname for rehearsal').Trim()
if ($rehearsalHost -notmatch '^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$') { throw 'Use an approved DNS hostname with no URL or path.' }
$httpsAddress = "https://$rehearsalHost"
$envFile = Join-Path (Get-Location).Path '.env'
if (Select-String -LiteralPath $envFile -Pattern '^(PUBLIC_ORIGIN|TRUST_PROXY_IP)=' -Quiet) {
    throw 'Review the existing HTTPS settings for this rehearsal before continuing.'
}
$proxyConfig = Join-Path (Split-Path -Parent (Get-Location).Path) 'Caddyfile.rehearsal'
[IO.File]::WriteAllText($proxyConfig, "$rehearsalHost {`n    reverse_proxy 127.0.0.1:$port`n}`n", [Text.UTF8Encoding]::new($false))
caddy.exe validate --config $proxyConfig --adapter caddyfile
if ($LASTEXITCODE -ne 0) { throw 'Fix the Caddy configuration before proceeding.' }
Copy-Item -LiteralPath $envFile -Destination "$envFile.rehearsal-http"
Add-Content -LiteralPath $envFile -Value @('', "PUBLIC_ORIGIN=$httpsAddress", 'TRUST_PROXY_IP=127.0.0.1')
.\scripts\service.ps1 Restart
caddy.exe run --config $proxyConfig --adapter caddyfile
```

Leave Caddy running for the session. From a second console test the approved hostname and HTTPS health endpoint. Confirm the certificate is trusted from the phone browser.

```powershell
Set-Location -LiteralPath 'C:\ConceptOfficeRehearsal\workspace'
$rehearsalHost = (Read-Host 'Enter the same rehearsal hostname').Trim()
Resolve-DnsName $rehearsalHost
Test-NetConnection $rehearsalHost -Port 443
.\scripts\health-check.ps1 -BaseUrl "https://$rehearsalHost"
```

On an Android phone and an iPhone, open the HTTPS address and sign in as a synthetic employee. Verify permission prompts, office and assigned shoot pins, clock-in and clock-out, return tracking while the app can obtain GPS, and the recorded behavior when the phone is locked or location is unavailable. For closed-app Web Push, enable the optional feature with the documented contact configuration, restart the workspace and opt in on each test phone. Schedule a test shift far enough ahead to check the 30-minute reminder. Record foreground and closed-app delivery separately. Also record proxy startup after reboot and remote access if the office approves it. [Mobile and office checklist](https://github.com/Marykamalaperli/Concept-Photography/blob/v1.0.0-rc.1/docs/PRODUCTION_ACCEPTANCE.md)

## 6. Verify backup and restore to a separate SQLite file

From the rehearsal checkout, use the same folders configured above. Keep each snapshot and its adjacent `.files` directory together if there are private attachments.

```powershell
Set-Location -LiteralPath 'C:\ConceptOfficeRehearsal\workspace'
$backupDirectory = 'C:\ConceptOfficeRehearsal\backup copies'
$dataDirectory = 'C:\ConceptOfficeRehearsal\private data'
.\scripts\backup.ps1
$snapshot = Get-ChildItem -LiteralPath $backupDirectory -Filter 'workspace-*.sqlite' -File |
    Sort-Object LastWriteTimeUtc -Descending | Select-Object -First 1
if (!$snapshot) { throw 'No rehearsal backup was found.' }
node .\scripts\database-backup.js verify $snapshot.FullName
if ($LASTEXITCODE -ne 0) { throw 'The snapshot failed verification.' }
$restored = Join-Path $dataDirectory ('restore-check-' + [guid]::NewGuid().ToString('N') + '.sqlite')
.\scripts\restore.ps1 -Backup $snapshot.FullName -NewDatabase $restored
node .\scripts\database-backup.js verify $restored
if ($LASTEXITCODE -ne 0) { throw 'The restored copy failed verification.' }
```

Record the candidate SHA, backup and restore paths, reconciliation, time in IST, and the person who checked each step. Confirm a scheduled backup as well. Use the office checklist to sign off Windows service operation, certificate trust, phones, GPS, notifications, and restoration before scheduling authorized migration or requesting production release approval. [Office acceptance checklist](https://github.com/Marykamalaperli/Concept-Photography/blob/v1.0.0-rc.1/docs/PRODUCTION_ACCEPTANCE.md)

For the current candidate and primary administrator process, use the [company Windows rollout](WINDOWS_ACCOUNT_ROLLOUT.md).
