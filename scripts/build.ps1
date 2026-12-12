[CmdletBinding()]
param([string]$NuGetSource)
$ErrorActionPreference = 'Stop'
Push-Location (Split-Path -Parent $PSScriptRoot)
try {
    $plugin = 'plugins/codex-usage-monitor'
    $version = (Get-Content "$plugin/plugin.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
    node scripts/verify.mjs
    if ($LASTEXITCODE) { throw 'Source verification failed' }
    node scripts/build-ui.mjs
    if ($LASTEXITCODE) { throw 'Panel build failed' }
    $argsRestore = @('restore', "$plugin/desktop", '--locked-mode')
    if ($NuGetSource) { $argsRestore += @('--source', $NuGetSource, '-p:NuGetAudit=false') }
    dotnet @argsRestore
    if ($LASTEXITCODE) { throw 'Locked package restore failed' }
    dotnet publish "$plugin/desktop" -c Release --no-restore -o .artifacts/native "-p:Version=$version" -p:ContinuousIntegrationBuild=true
    if ($LASTEXITCODE) { throw 'Native build failed' }
} finally { Pop-Location }