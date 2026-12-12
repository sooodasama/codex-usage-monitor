[CmdletBinding()]
param(
    [ValidateSet('Overlay','Embedded')][string]$Mode='Overlay',
    [switch]$CheckOnly, [switch]$ReplaceSource, [switch]$NoLaunch,
    [string]$ShortcutDirectory, [string]$UpdateRoot, [string]$ExpectedOwner
)
. "$PSScriptRoot/common.ps1"
if ($UpdateRoot) {
    if (!$NoLaunch -or $ReplaceSource -or $ExpectedOwner -notmatch '^[0-9a-f]{32}$') { throw 'Invalid managed update.' }
    $repo = (Resolve-Path -LiteralPath $UpdateRoot).Path
}
$plugin = Join-Path $repo "plugins\$pluginName"
$version = (Get-Content "$plugin/plugin.json" -Raw -Encoding UTF8 | ConvertFrom-Json).version
foreach ($component in @('app\CodexMonitor.exe','panel.html','embedded.bundle.gz','server.mjs')) {
    if (!(Test-Path -LiteralPath (Join-Path $plugin $component) -PathType Leaf)) {
        throw "Missing $component. Extract the complete Windows release ZIP, not a source archive."
    }
}
$node = (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source
if ([int](& $node -p 'parseInt(process.versions.node)') -lt 24) { throw 'Node.js 24 or newer is required.' }
if (!((dotnet --list-runtimes) -match '^Microsoft.WindowsDesktop.App 10\.')) { throw 'Install the .NET 10 Desktop Runtime.' }
$keys = @('HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\*','HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\*','HKCU:\SOFTWARE\Microsoft\EdgeUpdate\Clients\*')
$wv = Get-ItemProperty -Path $keys -ErrorAction SilentlyContinue | Where-Object { $_.name -like '*WebView2*' -and $_.pv -and $_.pv -ne '0.0.0.0' }
if (!$wv) { throw 'Install Microsoft Edge WebView2 Runtime.' }
$old = Get-MonitorSource
$owned = Test-OwnedSource $old
if ($UpdateRoot -and (!$owned -or (Split-Path $old -Leaf) -ne $ExpectedOwner)) { throw 'The marketplace has changed. Restart the monitor.' }
$previousKey = if ($UpdateRoot) { $ExpectedOwner } else { '' }
$previousBackup = if ($owned) { Get-MonitorBackup $old } else { '' }
Write-Host "Codex $($package.Version) / monitor $version / $Mode / Node $(& $node -v)"
if ($old) { Write-Host "Current marketplace: $old" }
if ($CheckOnly) { return }
if ($old -and !$owned) {
    if (!$ReplaceSource) { throw 'Existing external marketplace. Confirm it belongs to this monitor and run again with -ReplaceSource.' }
    $previous = Get-Content (Join-Path $old '.agents\plugins\marketplace.json') -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($previous.name -ne $marketName -or @($previous.plugins).Count -ne 1 -or $previous.plugins[0].name -ne $pluginName) {
        throw 'Existing marketplace is shared or unrelated. It was left unchanged.'
    }
}
# Stage a durable copy. A release can be unpacked in a temporary downloads folder.
$key = [Guid]::NewGuid().ToString('N')
$stage = Join-Path $packages $key
$dest = Join-Path $stage "plugins\$pluginName"
$exe = "plugins\$pluginName\app\CodexMonitor.exe"
$oldExe = if ($owned) { Join-Path $old $exe } else { '' }
$removed = $false
$added = $false
try {
    [IO.Directory]::CreateDirectory((Split-Path $dest -Parent)) | Out-Null
    [IO.File]::WriteAllText((Join-Path $stage '.monitor-install'),"$key|$homeDir")
    Copy-Item -LiteralPath (Join-Path $repo '.agents') -Destination $stage -Recurse -Force
    Copy-Item -LiteralPath $plugin -Destination $dest -Recurse -Force
    [IO.File]::WriteAllText((Join-Path $dest 'node-path.txt'),$node)
    [IO.File]::WriteAllText((Join-Path $dest '.monitor-owner'),$key)
    $options = @{mode=$Mode;shortcutDirectory=$ShortcutDirectory;previous=$previousKey} | ConvertTo-Json -Compress
    [IO.File]::WriteAllText((Join-Path $stage 'monitor-options.json'),$options)
    [IO.Directory]::CreateDirectory((Join-Path $stage 'scripts')) | Out-Null
    foreach ($file in @('common.ps1','install.ps1','uninstall.ps1')) {
        Copy-Item -LiteralPath (Join-Path $repo "scripts\$file") -Destination (Join-Path $stage 'scripts')
    }
    if (!$UpdateRoot) { Stop-MonitorHelper }
    if ($old) {
        Invoke-MonitorCli @('plugin','marketplace','remove',$marketName) | Out-Null
        $removed = $true
    }
    Invoke-MonitorCli @('plugin','marketplace','add',$stage) | Out-Null
    $added = $true
    $info = Invoke-MonitorCli @('plugin','add',$selector)
    if ($info.version -ne $version -or !(Test-Path -LiteralPath (Join-Path $info.installedPath 'app\CodexMonitor.exe'))) { throw 'Incomplete installation.' }
    $linkTarget = if ($Mode -eq 'Embedded') { Join-Path $stage $exe } else { '' }
    Set-MonitorLinks $ShortcutDirectory $linkTarget $oldExe
} catch {
    if ($added) {
        if (!$old) { Invoke-MonitorCli @('plugin','remove',$selector) | Out-Null }
        Invoke-MonitorCli @('plugin','marketplace','remove',$marketName) | Out-Null
    }
    if ($removed) {
        Invoke-MonitorCli @('plugin','marketplace','add',$old) | Out-Null
        Invoke-MonitorCli @('plugin','add',$selector) | Out-Null
    }
    if (Test-OwnedSource $stage) { Remove-MonitorPackage $stage }
    throw
}
# Keep the in-use source until a subsequent upgrade or removal.
if ($owned -and !$UpdateRoot) { Remove-MonitorPackage $old }
if ($previousBackup) {
    try { Remove-MonitorPackage $previousBackup } catch { Write-Warning 'A previous monitor copy is still in use.' }
}
if (!$NoLaunch) { Start-Process -FilePath (Join-Path $info.installedPath 'app\CodexMonitor.exe') -ArgumentList '--launch' -WindowStyle Hidden }
Write-Host "Installed $selector $version. Restart the desktop client to refresh plugin discovery."
if ($Mode -eq 'Embedded') { Write-Host 'For embedded mode, fully exit the app and use the new ChatGPT - Codex Usage Monitor shortcut.' }
