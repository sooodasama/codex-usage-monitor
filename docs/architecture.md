# Architecture / 架构

The repository is a single local marketplace. The unit Codex copies to its plugin cache is [plugins/codex-usage-monitor](../plugins/codex-usage-monitor/). Runtime imports stay under that directory. Build tools, tests and public docs live outside it.

```mermaid
flowchart LR
    DB[(Codex local SQLite)] --> IDX[Thread index and route watcher]
    LOG[JSONL and Zstandard logs] --> PAR[Event parser]
    IDX --> MON[Monitor]
    PAR --> MON
    MON --> SVC[PanelService]
    PREF[Preferences and FX cache] <--> SVC
    GH[GitHub releases and prices] --> UPD[Maintenance]
    UPD --> SVC
    UPD --> INSTALL[Managed Windows installer]
    SVC --> MCP[MCP stdio]
    SVC --> DESK[Desktop stdio]
    SVC --> PIPE[Private app pipe]
    MCP --> TAB[Chat tab]
    DESK --> WIN[WebView2 overlay]
    PIPE --> DOM[Embedded title bar]
    U[Upstream UI and Codex patches] --> BUILD[UI build]
    BUILD --> TAB
    BUILD --> WIN
    BUILD --> DOM
```

## Source map

Paths below are relative to the plugin root unless marked otherwise.

| Code | Responsibility |
| --- | --- |
| `plugin.json`, `mcp.json` | Plugin identity, launcher and version. Compatibility manifests live in `.codex-plugin/` and `.mcp.json`. |
| `server.mjs` | Private app tools, versioned HTML resource and the desktop stdio protocol. The Windows helper starts only when present. |
| `launch.mjs`, `inpage.mjs` | Start the optional embedded session, track host targets and connect the page to the monitor. |
| `desktop/` | .NET 10 entry point, WebView2 bridge, floating windows, UI Automation, placement and diagnostics. |
| `src/adapters/` | Validate SQLite schema, access thread metadata and dispatch panel requests from each transport. |
| `src/core/monitor.mjs` | Select account and focus, reuse parsed logs, manage archive loading and assemble snapshots. |
| `src/telemetry/` | Parse events, attribute compaction and build context, per-agent, consumption and aggregate views. |
| `src/services/`, `assets/prices.json` | Validated preferences, file watching, reference quotes and FX cache. |
| `src/updater/` | Configured release feed, per-profile update locking, catalog refresh, archive validation and managed installer handoff. |
| `vendor/`, `vendor.lock.json` | Pinned upstream files with SHA-256 digests. Keep these files byte-identical. |
| `patches/`, `src/ui/`, `src/build.mjs` | Host, layout, cost and context adaptations, browser bridges and bundle generation. |
| Repository `scripts/` and `tests/` | Build, install, packaging, integrity checks and isolated fixtures. |

## Thread selection and refresh

三种入口分别持有统计实例，共用 `PanelService`。标签页要求宿主提供会话 ID，找不到本机记录时提示无数据。内嵌标题栏优先读取当前页面。浮窗监听 `desktop-last-route-v1`，也可手动锁定。保存路由涉及多个账号而无法确定归属时，不猜测当前会话。

The index opens `state_5.sqlite` read-only. Missing required columns stop the query. Optional columns and a missing spawn-edge table have fallbacks. Account or archive-scope changes invalidate the log cache. A digest of the last parsed boundary helps detect logs rewritten in place. Log events are coalesced for about 75 ms. A separate route watcher polls as a fallback, so switching threads does not require sending another message. Host persistence and new log events can lag independently.

## UI build and fallback

1. `scripts/verify.mjs` checks the marketplace, both manifest formats, version, icons and the upstream lock.
2. `src/build.mjs` applies the Codex patches in memory. It generates `panel.html` for the tab and overlay, plus `embedded.bundle.gz` for the launcher. The source-only tab can build the HTML on demand.
3. The desktop launcher opens a private pipe to its own client process. Only a confirmed embedded mount suppresses the overlay. A missing target or incompatible layout can leave the overlay active.
4. `scripts/release.mjs` packages the source first, adds the verified bundles and Windows runtime files, checks archive contents and documentation links and writes SHA-256 digests. In Git checkouts it also compares the source archive against tracked and unignored files.

本项目保留上游面板的视觉和交互。Codex 适配仅支持本地会话、标题栏与右侧标签。Antigravity 的输入框挂载、账号管理、配额预占、远程 SSH和上下文改写不在本项目范围内。详见[指标口径](metrics.md)和[数据边界](../PRIVACY.md)。

See [updates and compatibility](updates.md) for the maintenance controls and differences between managed Windows and source installations.
