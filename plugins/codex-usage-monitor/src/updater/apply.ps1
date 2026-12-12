# Run only from a managed package. A trusted local installer performs the switch.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Archive,
    [Parameter(Mandatory)][ValidatePattern('^[0-9a-f]{64}$')][string]$Digest,
    [Parameter(Mandatory)][ValidatePattern('^\d+\.\d+\.\d+$')][string]$Version
)
$ErrorActionPreference = 'Stop'
$plugin = (Resolve-Path -LiteralPath "$PSScriptRoot\..\..").Path
$key = (Get-Content -LiteralPath "$plugin\.monitor-owner" -Raw -Encoding UTF8).Trim()
if ($key -notmatch '^[0-9a-f]{32}$') { throw 'Expected an installer-owned plugin.' }
$managed = Join-Path $env:LOCALAPPDATA "CodexUsageMonitor\installed\$key"
$previous = Get-Content -LiteralPath "$plugin\plugin.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$channel = Get-Content -LiteralPath "$plugin\assets\channel.json" -Raw -Encoding UTF8 | ConvertFrom-Json
if (!$channel.repository -or [version]$Version -le [version]$previous.version) { throw 'Invalid release source or version.' }
$inputFile = (Resolve-Path -LiteralPath $Archive).Path
if ((Get-FileHash -LiteralPath $inputFile -Algorithm SHA256).Hash -ne $Digest) { throw 'Hash mismatch.' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$dir = Join-Path (Split-Path $inputFile -Parent) 'unpacked'
if (Test-Path -LiteralPath $dir) { throw 'Expected an empty staging location.' }
$zip = [IO.Compression.ZipFile]::OpenRead($inputFile)
try {
    $seen = @{}
    $size = 0L
    if ($zip.Entries.Count -gt 2500) { throw 'Too many files.' }
    foreach ($entry in $zip.Entries) {
        $name = $entry.FullName
        $size += $entry.Length
        if ($size -gt 134217728 -or $entry.Length -gt 33554432) { throw 'Archive too large.' }
        if ($seen.ContainsKey($name) -or $name -match '[\\:\x00-\x1f]|(^|/)(\.{1,2}|(com[0-9]|lpt[0-9]|aux|con|prn|nul)(\.[^/]*)?)(/|$)|[. ](/|$)|^/|//') { throw 'Invalid archive entry.' }
        if ((($entry.ExternalAttributes -shr 16) -band 61440) -eq 40960) { throw 'Links are not supported.' }
        $seen[$name] = $true
    }
} finally { $zip.Dispose() }
[IO.Compression.ZipFile]::ExtractToDirectory($inputFile,$dir)
$next = Join-Path $dir 'plugins\codex-usage-monitor'
$manifest = Get-Content -LiteralPath "$next\plugin.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$compat = Get-Content -LiteralPath "$next\.codex-plugin\plugin.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$source = Get-Content -LiteralPath "$next\assets\channel.json" -Raw -Encoding UTF8 | ConvertFrom-Json
$market = Get-Content -LiteralPath "$dir\.agents\plugins\marketplace.json" -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.name -ne 'codex-usage-monitor' -or $manifest.version -ne $Version -or $compat.name -ne $manifest.name -or $compat.version -ne $Version -or $source.repository -ne $channel.repository -or $source.preview -ne $channel.preview) { throw 'Unexpected plugin manifest or channel.' }
if ($market.name -ne 'local-codex-monitor' -or @($market.plugins).Count -ne 1 -or $market.plugins[0].name -ne $manifest.name -or $market.plugins[0].source.path -ne './plugins/codex-usage-monitor') { throw 'Unexpected marketplace.' }
foreach ($config in @('mcp.json','.mcp.json')) {
    $service = (Get-Content -LiteralPath "$next\$config" -Raw -Encoding UTF8 | ConvertFrom-Json).mcpServers.codex_usage_monitor
    if ($service.command -ne 'node') { throw 'Invalid monitor launcher.' }
}
foreach ($required in @('src\updater\apply.ps1','app\CodexMonitor.dll','app\CodexMonitor.exe','server.mjs','panel.html','embedded.bundle.gz')) {
    if (!(Test-Path -LiteralPath "$next\$required" -PathType Leaf)) { throw 'Incomplete monitor package.' }
}
$options = Get-Content -LiteralPath "$managed\monitor-options.json" -Raw -Encoding UTF8 | ConvertFrom-Json
& "$managed\scripts\install.ps1" -Mode $options.mode -ShortcutDirectory $options.shortcutDirectory -UpdateRoot $dir -ExpectedOwner $key -NoLaunch
