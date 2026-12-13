# Security / 安全说明

The monitor runs local code under your Windows account. Review the release source, scripts, dependency locks and hashes before installing. The Windows executable is unsigned. The Windows ZIP contains the corresponding project source.

## Choose the access you need

- **Tab only** runs a Node stdio server. It receives a thread identifier from the host, reads local Codex records and exposes panel requests to the UI. Use [the source installation](docs/installation.md#tab-only) to avoid the native helper.
- **Overlay** adds a local .NET and WebView2 process, desktop window tracking and the same local statistics. The native host blocks new windows and limits in-view navigation.
- **Embedded** gives the launcher debugging access to the client page it starts. This is a privileged, experimental integration. The launcher uses a private child-process pipe without opening a network debugging port. It does not patch Store files or attach to an already running client. Client changes can break DOM mounting. Use the normal launcher when embedded access is unnecessary.

安装和更新使用客户端随附的 CLI 管理本地插件来源。安装器只清理它能识别为自己管理的安装目录和快捷方式。不要将不可信的目录注册为本地市场，不要将真实的插件缓存、个人偏好或会话记录当作发行包。

## Release trust

Manual notifications are the default. Enabling automatic updates allows the configured GitHub repository to distribute code for the next client session. The feed is fixed at build time. Both installation and price refresh use bounded downloads to a fixed set of HTTPS hosts. The updater verifies the ZIP against the release checksum and the asset digest when available. Neither is a separate code signature. See [update and recovery behavior](docs/updates.md).

## Reporting

Use the repository's private vulnerability reporting channel if it is enabled. If unavailable, ask the maintainer for a private contact without disclosing sensitive details. Include the version, affected surface, impact and a minimal synthetic reproduction. Do not post live logs, credentials, client databases or private examples in public issues.

The latest stable release is the maintenance target. No response-time guarantee is offered. See [Privacy](PRIVACY.md) for local files and network requests.
