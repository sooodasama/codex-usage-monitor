# Codex Usage & Speed Monitor

Track generation speed, time to first token, context use and quota snapshots in Codex for Windows.

**[Download Windows x64 ZIP](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.2/codex-usage-monitor-0.4.2-win-x64.zip)** · [Release v0.4.2 · Stable](https://github.com/sooodasama/codex-usage-monitor/releases/tag/v0.4.2) · [SHA-256](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.2/SHA256SUMS.txt)

**English** · [简体中文](README.zh-CN.md) · [Install guide](docs/installation.md) · [All releases](https://github.com/sooodasama/codex-usage-monitor/releases)

<p align="center">
  <img src="docs/images/placement-en.png" alt="Title bar metrics and the Live panel in the upper right of a Codex new chat" width="100%" /><br />
  <sub>Experimental title bar mode. The window recreates the Codex new chat screen. The monitor uses sample session data.</sub>
</p>

[Features](#features) · [Screenshots](#screenshots) · [Compatibility](#compatibility) · [Installation](#installation) · [Usage and updates](#usage-and-updates) · [Development](#development)

## Features

- **Follow the active chat.** Check running tasks, output speed, first-token latency and context use. Hover for recent readings or click the task count to inspect agents.
- **Inspect the context window.** Compare message, tool and system prompt usage. After compaction, **Checkpoint ≈** estimates how much space the summary occupies. The monitor shows the most recent five-hour and weekly quota snapshots when available.
- **Compare usage.** Explore trends by date, project, model and session. Inspect individual calls, cache hits, reasoning tokens and estimated costs. Set your own rates, choose a reference currency or export a report.
- **Customize the display.** Reorder title bar metrics, change layouts, fonts and colors, back up settings, and search local sessions by title or model.

## Screenshots

<p align="center">
  <img src="docs/images/bar-en.png" alt="Title bar readings" width="320" /><br />
  <img src="docs/images/motion.gif" alt="Hover previews for output speed and time to first token" width="540" /><br />
  <sub>The monitor is shown with sample session data.</sub>
</p>

All four tabs show sample sessions. Select an image to open it at full size.

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/images/overview-en.png" alt="Live overview" width="100%" /><br /><b>Live overview</b></td>
    <td align="center" width="50%"><img src="docs/images/consumption-en.png" alt="Usage trends" width="100%" /><br /><b>Usage trends</b></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/images/steps-en.png" alt="Call details" width="100%" /><br /><b>Call details</b></td>
    <td align="center" width="50%"><img src="docs/images/settings-en.png" alt="Controls" width="100%" /><br /><b>Controls</b></td>
  </tr>
</table>

## Compatibility

The full package targets the Microsoft Store edition of Codex Desktop on Windows x64. The panel works best in dark windows. There are no packages for macOS, Linux or the standalone CLI.

| Surface | How to open it | Which chat it follows |
| --- | --- | --- |
| Right-hand tab | Add a tab and choose **用量监控** | The thread supplied by the client |
| Floating bar | Use your usual desktop shortcut | The last saved chat, with manual pinning |
| Embedded title bar (experimental) | Fully exit the client and launch **ChatGPT - Codex Usage Monitor** | The page route or sidebar selection, falling back to the saved route |

## Installation

### Windows package

**Upgrading from the v0.4.1 preview?** Install the stable ZIP manually once. The preview updater can detect the release but cannot switch channels. [Migration steps](docs/installation.md#from-preview)

1. Check the [requirements](docs/installation.md). You need the Store app with its plugin CLI, Node.js 24+, .NET 10 Desktop Runtime (x64) and WebView2.
2. Download [codex-usage-monitor-0.4.2-win-x64.zip](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.2/codex-usage-monitor-0.4.2-win-x64.zip) and [SHA256SUMS.txt](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.2/SHA256SUMS.txt). Verify the hash and extract the entire ZIP. The Windows binaries are unsigned.
3. Run `Install.cmd`. Choose **1** for the floating bar and chat tab or **2** to also create the embedded launcher. Restart the client and open a local chat.

The experimental launcher uses a private debugging pipe to access the client page and mount the bar. It leaves the installed client files intact. Client updates can break this integration. Review [security](SECURITY.md) before enabling it. To remove the package, exit the client and run `Uninstall.cmd`.

### Chat tab only

Download the [matching source ZIP](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.2/codex-usage-monitor-0.4.2-source.zip) or clone this repository and follow the [tab registration guide](docs/installation.md#tab-only). The source package omits the Windows host. The tab runs without an npm install.

## Usage and updates

- Click speed, latency or context to open the panel. Right-click to refresh and press Esc to dismiss. Middle-click the floating bar to position it, or hold Ctrl and scroll to nudge it horizontally.
- The default language is Simplified Chinese. Open **控制中心 → 常规** to switch languages. Some Codex-specific controls remain in Chinese.
- Under **Controls → General**, choose manual, automatic or disabled updates. The default is a notification. The stable channel skips prereleases. Managed Windows upgrades take effect after a full client restart. Prices can be refreshed separately. See the [update guide](docs/updates.md).
- Speed reflects the most recent measurable request. Context totals come from local logs. Category sizes and costs are estimates. See [how metrics are calculated](docs/metrics.md).

The monitor reads local session records. Release builds contact GitHub for version checks and price updates. Select USD to skip exchange-rate requests. Keep session logs, exports and private paths out of public issues.

[Configuration](docs/configuration.md) · [Troubleshooting](docs/troubleshooting.md) · [Privacy](PRIVACY.md) · [Changelog](CHANGELOG.md)

## Development

Use Node.js 24+ and the .NET 10 SDK. Run these commands from the repository root.

```powershell
npm ci --ignore-scripts
npm run verify
npm run build
npm test
```

[Architecture](docs/architecture.md) · [UI tests and packaging](CONTRIBUTING.md) · [Report a bug](https://github.com/sooodasama/codex-usage-monitor/issues/new/choose)

## Credits and license

This independent community project adapts the [Antigravity Usage & Speed Monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor) 1.6.3 panel to local Codex records. It has no affiliation with OpenAI, Google or the upstream developers.

Modified for Codex on 2026-12-13. The Windows host, data adapters and build-time UI changes are distributed with their source under [GPL-3.0-only](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for upstream, font and WebView2 terms.
