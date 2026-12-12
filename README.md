# Codex Usage & Speed Monitor

[简体中文](README.zh-CN.md) · [Installation](docs/installation.md) · [Metrics](docs/metrics.md) · [Architecture](docs/architecture.md) · [Changelog](CHANGELOG.md)

**0.4.1 preview · Windows x64 · GPLv3**

See which tasks are running, how fast the last response arrived and how much context remains in the active Codex chat. Hover for history or open the full panel to inspect token usage, direct subagents and estimated API costs.

<img src="docs/images/bar-en.png" width="320" alt="Running tasks, output speed, first token latency and context used">

<img src="docs/images/motion.gif" width="540" alt="Switching from the speed preview to the first token preview">

This independent community project adapts the [Antigravity Usage & Speed Monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor) 1.6.3 panel to local Codex records. It has no affiliation with OpenAI, Google or the upstream developers.

## Choose a surface

| Surface | How to open | Which chat it follows |
| --- | --- | --- |
| Chat tab | Add a right-hand tab and choose **用量监控** | The thread supplied by the host |
| Floating bar | Launch the desktop app normally with the Windows package installed | The last saved desktop route, with manual pinning |
| Embedded title bar (experimental) | Fully exit the app and use **ChatGPT - Codex Usage Monitor** | The page route or selected sidebar item, with saved route fallback |

**Start with the floating bar** if you want to keep using your usual shortcut. The embedded launcher uses a private debugging pipe to add controls to the desktop DOM. This grants access to the page. It leaves the installed client files untouched. Review [security](SECURITY.md) before opting in.

## Install

1. For the full experience use the release asset `codex-usage-monitor-0.4.1-win-x64.zip`. Check [requirements and the SHA-256 digest](docs/installation.md). You need the Store desktop app, Node.js 24+, .NET 10 Desktop Runtime and WebView2.
2. Extract the entire archive. Run `Install.cmd` and choose **1** for the overlay or **2** to also create the embedded launcher. The preview binaries are unsigned.
3. Restart the client and open a local chat. The initial language is Simplified Chinese. Use **控制中心** to change it. A few Codex-specific controls remain in Chinese.

For the tab alone, [register the source checkout](docs/installation.md#tab-only). To build a Windows ZIP from this repository, see [Contributing](CONTRIBUTING.md). The source archive omits the compiled Windows host.

## Read the panel

Click the running count for tasks or another metric for the dashboard. Right-click to refresh and press Esc to dismiss. Screenshots and animations use synthetic sessions.

<img src="docs/images/overview-en.png" width="540" alt="Overview with request timing, costs, context breakdown, quota snapshots and a subagent">

The context ring tracks the latest reported total. **Checkpoint ≈** estimates the summary retained after compaction. Hover over the label to see its basis. Speed updates when a usable event arrives. Costs use a reference price table and may differ from your bill.

## Update the monitor

Open **Control Center → General** to check the installed version, update the price table, or choose manual, automatic or disabled updates. The default is a notification. Only managed Windows installations support in-place upgrades. The changes take effect after a normal client restart.

The [update guide](docs/updates.md) covers release channels and source installations. This example illustrates a simulated release.

<img src="docs/images/updates-en.png" width="470" alt="General settings with a simulated update available">

[Settings](docs/configuration.md) · [Troubleshooting](docs/troubleshooting.md) · [Privacy and local storage](PRIVACY.md)

## Source and licensing

The monitor reads local thread metadata and session logs. The optional exchange-rate lookup requests public USD data. Select USD to avoid those requests. Release builds also check GitHub for new versions and prices unless updates are off. Keep real logs, screenshots and exported reports private.

Modified for Codex on 2026-12-13. The Windows host, data adapters and build-time UI changes are distributed with their source under [GPL-3.0-only](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES.md) for upstream, font and WebView2 terms.
