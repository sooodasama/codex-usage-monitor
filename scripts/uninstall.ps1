[CmdletBinding()]
param([string]$ShortcutDirectory)
. "$PSScriptRoot/common.ps1"
$source = Get-MonitorSource
if (!$source) { Write-Host 'No monitor marketplace is registered.'; return }
if (!(Test-OwnedSource $source)) { throw 'Unmanaged marketplace. Use Codex plugin management to remove it.' }
Stop-MonitorHelper
Invoke-MonitorCli @('plugin','remove',$selector) | Out-Null
Invoke-MonitorCli @('plugin','marketplace','remove',$marketName) | Out-Null
Set-MonitorLinks $ShortcutDirectory '' (Join-Path $source "plugins\$pluginName\app\CodexMonitor.exe")
$backup = Get-MonitorBackup $source
Remove-MonitorPackage $source
if ($backup) { Remove-MonitorPackage $backup }
Write-Host 'Removed the monitor. Local preferences and WebView cache were retained.'
