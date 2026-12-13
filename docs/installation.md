# Installation and upgrades / 安装、升级与卸载

[English overview](../README.md) · [中文首页](../README.zh-CN.md) · [Troubleshooting](troubleshooting.md)

## Windows x64

| Requirement | Check |
| --- | --- |
| Store desktop app with the packaged Codex plugin CLI | `Get-AppxPackage OpenAI.Codex` |
| [Node.js](https://nodejs.org/) 24+ on PATH | `node -v` |
| [.NET 10 Desktop Runtime](https://dotnet.microsoft.com/download/dotnet/10.0) x64 | `dotnet --list-runtimes` contains `Microsoft.WindowsDesktop.App 10.` |
| [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) | Checked by the installer |

Local checks used Store package 26.1209.2770.0, CLI 0.177.1 and Node 24.20.0. The desktop DOM, saved route and SQLite schema can change between releases. The dashboard is designed for dark windows.

请下载 Windows 完整包及同一版本的 `SHA256SUMS.txt`，从下载目录运行以下命令，逐字核对对应行。校验和只用于核对文件，请同时确认下载来源可信。安装程序没有代码签名。

Check the hash against the matching release entry before extracting. The executable is unsigned. Use a trusted source and review the scripts. Follow your system's script execution policy.

```powershell
Get-FileHash .\codex-usage-monitor-0.4.2-win-x64.zip -Algorithm SHA256
```

Extract the **whole** ZIP to a short local path. Double-click `Install.cmd` or run one install command below from the extracted root. The check command reports the current marketplace and validates prerequisites without registering the plugin.

```powershell
.\scripts\install.ps1 -CheckOnly
.\scripts\install.ps1 -Mode Overlay
```

选 **1** 可保留平时的启动方式。安装完成后重新打开客户端，进入本机聊天，在右侧新增「用量监控」标签。桌面浮窗由插件服务启动。仅使用源码版时没有浮窗。

For option **2**, read [the embedded-mode boundary](../SECURITY.md) and run this instead.

```powershell
.\scripts\install.ps1 -Mode Embedded
```

选 **2** 会在桌面和开始菜单创建 `ChatGPT - Codex Usage Monitor`。先保存工作，**完全退出**客户端，再从该快捷方式启动。若客户端还在运行，启动器可能只唤起已有窗口。下次从原入口打开即可恢复浮窗。选择内嵌模式时也保留浮窗作为回退。

The installer stages a copy under `%LOCALAPPDATA%\CodexUsageMonitor\installed` and uses the bundled Codex CLI to register `local-codex-monitor`. Keep the extracted installer for removal or use a fresh copy of the same release. Pass `-NoLaunch` to defer starting the monitor. Installing does not close the desktop client.

## From preview

**v0.4.1 预览版 → v0.4.2 正式版**（Windows 完整包）

1. 从 [v0.4.2](https://github.com/sooodasama/codex-usage-monitor/releases/tag/v0.4.2) 下载 Windows x64 完整包和校验清单，核对 SHA-256，解压到空目录。
2. 保存工作，完全退出 Codex 和托盘中的监控程序。用原来的 Windows 账户和同一个 `CODEX_HOME` 双击运行新包的 `Install.cmd`，选择原来的模式。安装器会替换托管的旧版本并保留偏好，无需先卸载。
3. 重新启动 Codex。使用内嵌标题栏时从专用快捷方式启动。在「控制中心 → 常规」核对版本号。此后只接收正式版更新，已有的更新偏好会保留。

The v0.4.1 preview may offer v0.4.2 and then reject it because the channels differ. Download and verify the stable Windows ZIP, extract it to an empty directory, save your work and exit Codex and the tray monitor. Run `Install.cmd` from the new ZIP with the same account, `CODEX_HOME` and mode. Restart the client and check the version under **Controls → General**. This one-time manual installation keeps preferences. Future checks skip prereleases.

仅通过源码注册标签页的用户请按[标签页安装说明](#tab-only)更新来源。For a source-only installation, update and register the source as described under [Tab only](#tab-only).

## Upgrade or change modes / 升级或切换模式

1. Save work, fully exit embedded sessions and close the tray monitor. Extract the new release into an empty directory. Re-run `Install.cmd` with the desired mode. The managed source is replaced and preferences are kept.
2. 首次从 0.3.x 或已有源码市场迁移时，先运行 `.\scripts\install.ps1 -CheckOnly`。确认输出路径只服务于这个插件，再显式切换来源。旧源码目录及旧版手动创建的快捷方式仍由你管理。
3. If another project owns this name, stop and resolve the marketplace conflict first. A shared marketplace is rejected even with `-ReplaceSource`. Use the same `CODEX_HOME` for install, upgrade and removal.

```powershell
.\scripts\install.ps1 -Mode Embedded -ReplaceSource
```

## Tab only

For a source checkout or source ZIP, only Node 24+ and a compatible desktop client with its CLI are needed. Run in the **repository root**. The UI is built in memory on first read when `panel.html` is absent. Keep this directory available as the local marketplace. No npm install is required for the tab.

只装右侧标签页时，在源码根目录用 PowerShell 运行下列命令。该方式与完整安装包使用同一市场名称。若已安装完整版，请先用原安装包卸载。

```powershell
$repo = (Get-Location).Path
$cli = Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app\resources\codex.exe'
Push-Location $env:SystemRoot
try {
    & $cli plugin marketplace add $repo
    if ($LASTEXITCODE) { throw 'Marketplace registration failed' }
    & $cli plugin add codex-usage-monitor@local-codex-monitor
} finally { Pop-Location }
```

Restart the desktop client and open an existing local thread. For development changes, rebuild generated files if present, reinstall from the source and restart the plugin host.

## Remove / 卸载

**Windows ZIP** — Exit the embedded client, then run `Uninstall.cmd`. This removes the managed plugin, marketplace, installer-owned shortcuts and installed source. Preferences, desktop logs and the WebView profile remain. [Storage locations](../PRIVACY.md) list what is retained.

**仅标签页或手动来源** — 请在源码目录之外运行下列命令，先确认市场只含此插件。Windows 安装器不会接管或卸载手动来源。

```powershell
$cli = Join-Path (Get-AppxPackage OpenAI.Codex).InstallLocation 'app\resources\codex.exe'
& $cli plugin marketplace list
& $cli plugin remove codex-usage-monitor@local-codex-monitor
& $cli plugin marketplace remove local-codex-monitor
```
