# Updates / 版本更新

[中文首页](../README.zh-CN.md) · [English](../README.md) · [Installation](installation.md) · [Security](../SECURITY.md)

Open **Control Center → General → Version updates**. The screenshot uses a simulated 0.4.3 release to demonstrate the prompt. It does not indicate that this version has been published.

<img src="images/updates-zh.png" width="520" alt="控制中心中的三个更新选项、当前版本和模拟的新版本提示">

**v0.4.2 正式版**只检查后续正式版。从 v0.4.1 预览版切换时请按[迁移步骤](installation.md#from-preview)手动安装一次。旧版安装器会拒绝渠道不一致的更新包，重复点击升级也无法切换渠道。

## 三种更新方式

| 选项 | 后台行为 | 手动操作 |
| --- | --- | --- |
| 仅提示新版本，手动更新（默认） | 正常使用面板时检查版本和价格，发现新版后在标题栏及面板顶部提示 | 点版本提示或「升级至」开始安装 |
| 自动更新 | Windows 安装器管理的版本可在后台下载、校验并切换安装来源 | 安装失败可手动重试 |
| 关闭更新 | 不主动请求 GitHub，不显示升级标记 | 仍可手动检查版本、更新价格及升级 |

- 「检查更新」只检查版本。找到新版本后，按钮变为升级入口。「更新价格表」只刷新价格。参考汇率另有独立缓存和同步操作。
- 后台检查由面板读数触发，通常间隔 6 小时。请求失败后至少等 5 分钟再自动重试。不同入口使用同一个本地锁，同一版本自动安装失败后等待手动重试或下一版。
- 升级会保留偏好、标题栏模式和安装器管理的快捷方式。当前客户端继续运行旧代码。看到「重启客户端生效」后，保存工作并完全退出客户端，等浮窗退出后重新启动。插件不强制结束聊天。
- 来自 Git 工作目录和直接注册的源码包不会自动覆盖源码。更新相应目录后重新注册，详见[安装指南](installation.md)。
- 显示「未配置发布仓库」意味着当前构建未绑定 GitHub，无法获取线上版本或价格表。内置价表、自定义价格及本地统计仍可用。
- 插件只通过安装包中指定的仓库升级。导入显示偏好不会启用自动安装。恢复默认设置后回到手动更新。0.4.0 及更早版本首次升级需要使用新安装器。

## Release channels

The ZIPs produced by GitHub Actions embed the building repository in `assets/channel.json`. A plain checkout starts unbound. For a local distributor build set `CUM_RELEASE_REPOSITORY` to your trusted public `owner/repository` before packaging. Keep the main branch's price table at `plugins/codex-usage-monitor/assets/prices.json`. The updater never contacts the Antigravity repository.

The client reads up to 30 entries from the [GitHub Releases API](https://docs.github.com/en/rest/releases/releases#list-releases). It selects a higher numeric `vX.Y.Z` tag with a complete Windows x64 ZIP and `SHA256SUMS.txt`. Drafts are ignored. The v0.4.2 stable build sets `preview` to `false` and ignores prereleases. Preview builds also consider public prereleases. The installer requires matching channels. To move from v0.4.1 preview to stable, [install the new ZIP manually once](installation.md#from-preview).

The installed helper checks the release checksum, the GitHub asset digest when available, archive bounds, identity, channel, version and current marketplace owner. The existing local installer switches registration and attempts to restore the previous marketplace if registration fails. This protects the installation step. It cannot detect all runtime regressions after a successful install. Keep a known-good ZIP for manual recovery.

The updater uses GitHub over HTTPS. Hashes from the same release cannot independently authenticate its publisher. Keep automatic updates disabled for untrusted builds. See [local data and network requests](../PRIVACY.md).

## Codex 与上游面板

| 上游功能 | Codex 版 |
| --- | --- |
| 标题栏、悬停切换、数字动效、布局、统计和导出 | 沿用上游界面，读取本地 Codex 会话 |
| 更新方式、版本提醒、价格同步、汇率同步 | 复用上游控件，发布来源和安装器由本项目管理 |
| 模型标识、重建缓存、恢复默认、便携布局备份 | 「其他」标签。完整备份和自定义价格在「常规 → Codex 数据设置」 |
| 会话中心 | 只读搜索标题或模型、重新检测和导出筛选结果。导出包含标题、模型、调用次数、最后活动时间及运行状态 |
| 写入、删除或迁移原始会话，切换 Google 账号，配额预占，修改宿主上下文 | 未接入，不向 Codex 发送这些操作 |
| Antigravity 输入框挂载、IDE 与 CLI 注入、远程主机、代理配置和宿主翻译 | 未接入。桌面入口见[安装说明](installation.md) |
