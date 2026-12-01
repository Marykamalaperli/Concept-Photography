param([string]$NodePath = 'node', [switch]$LogToFile)
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
if (!(Test-Path '.env')) { throw 'Run .\scripts\install.ps1 first.' }
if ($LogToFile) {
    $configuredLogDirectory = & $NodePath --env-file=.env --eval 'process.stdout.write(process.env.WORKSPACE_LOG_DIRECTORY ?? String())'
    if ($LASTEXITCODE -ne 0) { throw 'Could not read the workspace log directory setting.' }
    $logDirectory = if ($configuredLogDirectory) { $configuredLogDirectory } else { 'data\logs' }
    New-Item -ItemType Directory -Path $logDirectory -Force | Out-Null
    $stamp = Get-Date -Format 'yyyy-MM-dd'
    $log = Join-Path $logDirectory "workspace-$stamp.log"
    & $NodePath --env-file=.env server.js >> $log 2>&1
} else {
    & $NodePath --env-file=.env server.js
}
if ($LASTEXITCODE -ne 0) { throw 'The workspace server exited with an error.' }
