# Windows PowerShell 5.1 / PowerShell 7
$ErrorActionPreference = 'Stop'
$marketName = 'local-codex-monitor'
$pluginName = 'codex-usage-monitor'
$selector = "$pluginName@$marketName"
$repo = Split-Path -Parent $PSScriptRoot
$homeDir = if ($env:CODEX_HOME) { $env:CODEX_HOME } else { Join-Path $HOME '.codex' }
$homeDir = [IO.Path]::GetFullPath($homeDir)
$packages = Join-Path $env:LOCALAPPDATA 'CodexUsageMonitor\installed'
$package = Get-AppxPackage -Name OpenAI.Codex | Select-Object -First 1
if (!$package) { throw 'Install the Windows Store desktop app (OpenAI.Codex) first.' }
$cli = Join-Path $package.InstallLocation 'app\resources\codex.exe'
if (!(Test-Path -LiteralPath $cli -PathType Leaf)) { throw 'The packaged Codex CLI is missing.' }

function Invoke-MonitorCli([string[]]$Parameters) {
    # Avoid discovering the unpacked repository itself as an implicit marketplace.
    Push-Location $env:SystemRoot
    # Codex writes UTF-8 JSON even when a hidden Windows PowerShell inherits
    # a legacy OEM code page. Preserve Unicode paths across the CLI boundary.
    $originalEncoding = [Console]::OutputEncoding
    try {
        [Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
        $result = & $cli @Parameters --json
    } finally {
        [Console]::OutputEncoding = $originalEncoding
        Pop-Location
    }
    if ($LASTEXITCODE) { throw "Codex CLI failed: $($Parameters[0..1] -join ' ')" }
    if ($result) { $result | ConvertFrom-Json }
}

function Get-MonitorSource {
    $sources = Invoke-MonitorCli @('plugin','marketplace','list')
    ($sources.marketplaces | Where-Object { $_.name -eq $marketName } | Select-Object -First 1).root
}

function Test-OwnedSource([string]$Source) {
    if (!$Source -or !(Test-Path -LiteralPath $Source -PathType Container)) { return $false }
    $resolved = (Resolve-Path -LiteralPath $Source).Path
    $leaf = Split-Path $resolved -Leaf
    $marker = Join-Path $resolved '.monitor-install'
    return ((Split-Path $resolved -Parent) -eq [IO.Path]::GetFullPath($packages) -and
        $leaf -match '^[0-9a-f]{32}$' -and (Test-Path -LiteralPath $marker -PathType Leaf) -and
        (Get-Content $marker -Raw -Encoding UTF8).Trim() -eq "$leaf|$homeDir")
}

function Remove-MonitorPackage([string]$Source) {
    if (!(Test-OwnedSource $Source)) { throw 'Refusing to remove an unmanaged marketplace.' }
    $target = (Resolve-Path -LiteralPath $Source).Path
    foreach ($d in @($packages,$target)) {
        if ((Get-Item -LiteralPath $d -Force).Attributes -band [IO.FileAttributes]::ReparsePoint) {
            throw 'Refusing to clean a redirected directory.'
        }
    }
    if (Get-ChildItem -LiteralPath $target -Recurse -Force -Attributes ReparsePoint) { throw 'Unexpected link in installation.' }
    Remove-Item -LiteralPath $target -Recurse -Force
}

function Stop-MonitorHelper {
    $prefix = Join-Path $homeDir "plugins\cache\$marketName\$pluginName\"
    foreach ($proc in @(Get-Process CodexMonitor -ErrorAction SilentlyContinue)) {
        if (!$proc.Path -or !$proc.Path.StartsWith($prefix,[StringComparison]::OrdinalIgnoreCase)) { continue }
        Start-Process -FilePath $proc.Path -ArgumentList '--stop' -WindowStyle Hidden -Wait
        if (!$proc.WaitForExit(5000)) { throw 'Close the monitor from its tray menu and try again.' }
    }
}

function Set-MonitorLinks([string]$Folder,[string]$Target,[string]$Previous) {
    $shell = New-Object -ComObject WScript.Shell
    $folders = if ($Folder) { @($Folder) } else { @([Environment]::GetFolderPath('DesktopDirectory'),[Environment]::GetFolderPath('Programs')) }
    foreach ($dir in $folders) {
        if (!$dir) { continue }
        $file = Join-Path $dir 'ChatGPT - Codex Usage Monitor.lnk'
        if (!(Test-Path -LiteralPath $file) -and !$Target) { continue }
        if ($Target) { [IO.Directory]::CreateDirectory($dir) | Out-Null }
        $link = $shell.CreateShortcut($file)
        if ((Test-Path -LiteralPath $file) -and (!$Previous -or $link.TargetPath -ne $Previous -or $link.Arguments -ne '--embedded')) {
            Write-Warning "Leaving an existing shortcut unchanged: $file"
            continue
        }
        if ($Target) {
            $link.TargetPath = $Target
            $link.Arguments = '--embedded'
            $link.WorkingDirectory = Split-Path $Target -Parent
            $link.Save()
        } else { Remove-Item -LiteralPath $file -Force }
    }
}

function Get-MonitorBackup([string]$Source) {
    if (!(Test-OwnedSource $Source)) { return }
    $options = Join-Path $Source 'monitor-options.json'
    if (!(Test-Path -LiteralPath $options -PathType Leaf)) { return }
    $previous = (Get-Content -LiteralPath $options -Raw -Encoding UTF8 | ConvertFrom-Json).previous
    if ($previous -match '^[0-9a-f]{32}$') {
        $backup = Join-Path $packages $previous
        if ($backup -ne $Source -and (Test-OwnedSource $backup)) { return $backup }
    }
}
