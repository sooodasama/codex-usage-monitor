# Privacy and storage / 隐私与本地数据

The monitor processes Codex session records on the machine running the plugin. It does not require a separate sign-in or API key. There is no project analytics server. The desktop client and its plugin host have their own data handling.

## Inputs

| Location | Use |
| --- | --- |
| `CODEX_HOME/state_5.sqlite` | Read-only thread index, owner markers, titles, project paths, model identifiers and direct agent relationships when available. |
| `CODEX_HOME/.codex-global-state.sqlite` | Read-only last desktop route for chat selection. |
| `CODEX_HOME/sessions` and `archived_sessions` | Parse indexed JSONL and supported Zstandard logs, including message and tool records, to calculate timing, tokens, context composition and quota snapshots. |
| `~/.gemini/antigravity/sidecar_data/usage-monitor/panel/data/fx_rates_cache.json` | Read an existing public USD rate cache if available. No Antigravity installation is required. |
| Desktop window and page | The overlay reads window and UI Automation bounds and can sample a single nearby background pixel. The opt-in embedded mode reads page navigation and adds controls to the title bar. |

插件需要在本机处理包含聊天和工具内容的记录。面板展示统计、标题、项目和模型等信息，打开标签的工具不返回聊天正文。旧归档可能缺少账号标记，默认不主动合并。账号筛选依赖现有元数据，不能作为共享电脑上的权限隔离手段。

## Storage

Under `%LOCALAPPDATA%\CodexUsageMonitor` the helper can retain `desktop.log`, `anchor.txt`, WebView2 state, installation copies and a profile subdirectory named from a hash of the Codex home path. The profile stores `preferences.json` and `fx_rates_cache.json`. Different accounts sharing a Codex home can share these preferences. The Codex CLI maintains its own plugin registration and cache. The installer records the local Node executable path only in its installed copy.

卸载会保留偏好、诊断日志和浏览器缓存。若要清除残留，请先卸载并退出相关进程，检查上述目录中是否还有其他配置在用，只移除确认不再需要的监控数据。另行管理已下载的备份和导出报表，保留 Codex 自身会话目录。

## Network

When the secondary currency needs fresh rates, the service sends fixed public USD requests to [Frankfurter](https://api.frankfurter.dev/v1/latest?base=USD) and, if needed, [Rates By Exchange Rate API](https://www.exchangerate-api.com/) at `open.er-api.com/v6/latest/USD`. Providers see normal request metadata such as IP address. The requests contain no thread IDs, messages, usage data, prices or credentials. Select USD to skip further lookups. The update policy is independent of the FX setting.

Builds bound to a repository normally contact the public GitHub Releases API and the repository's raw price file on the main branch. Manual installation or an explicit choice of automatic updates downloads the release checksum and Windows ZIP from GitHub's release servers. These requests send no chat, account, usage or preference payload. GitHub receives ordinary request metadata. Select **关闭更新** to stop automatic GitHub checks and USD to skip FX lookups.

Updater state, prices and the last result are cached per profile, source and version in `updates-*.json`. A temporary lock coordinates concurrent readers. Managed upgrades can retain the previous installed package until another installation or uninstall. No scheduled task is created.

## Sharing reports

Use synthetic sessions for screenshots and bug reports. Redact names, paths, identifiers, custom prices and task details from exports. Never publish live databases, raw logs, a Codex profile or the Windows installation directory. The repository's [example assets](docs/images/) are generated with synthetic data.
