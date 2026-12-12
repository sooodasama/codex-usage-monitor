[CmdletBinding()]
param([string]$NuGetSource)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    & "$PSScriptRoot/build.ps1" -NuGetSource $NuGetSource
    npm.cmd test
    if ($LASTEXITCODE) { throw 'Tests failed' }
    node scripts/release.mjs
    if ($LASTEXITCODE) { throw 'Archive verification failed' }
} finally { Pop-Location }