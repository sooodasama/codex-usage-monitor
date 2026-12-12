# Codex Usage & Speed Monitor

[English](README.md) · [安装和卸载](docs/installation.md) · [指标口径](docs/metrics.md) · [架构](docs/architecture.md) · [更新记录](CHANGELOG.md)

**0.4.1 预览版 · Windows x64 · GPLv3**

在 Codex 聊天窗口里查看运行中的任务、输出速度、首字延迟和上下文占用。悬停查看走势，点击打开完整面板，进一步查看主代理和子代理的用量、调用明细与费用估算。

<img src="docs/images/bar-zh.png" width="320" alt="运行任务、输出速度、首字延迟和上下文占用">

<img src="docs/images/motion.gif" width="540" alt="悬停预览从输出速度切换到首字延迟">

本项目沿用 [Antigravity Usage & Speed Monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor) 1.6.3 的面板，读取本机 Codex 数据。由社区独立维护，与 OpenAI、Google 及上游项目方无隶属关系。

## 选一个入口

| 入口 | 打开方式 | 跟随哪个聊天 |
| --- | --- | --- |
| 右侧标签页 | 在聊天右侧新增标签，选择「用量监控」 | 宿主传入的当前聊天 |
| 独立浮窗 | 装好 Windows 版后继续用原来的快捷方式 | 客户端最后保存的聊天，可手动锁定 |
| 内嵌标题栏（实验性） | 完全退出客户端后，从「ChatGPT - Codex Usage Monitor」启动 | 优先读取页面路由或侧栏选中项，必要时使用已保存的路由 |

希望保留平时的启动习惯，可以直接选浮窗。内嵌模式通过私有调试管道把组件放进客户端 DOM，有权访问页面，不改写客户端安装文件。启用前请阅读[安全说明](SECURITY.md)。

## 快速安装

1. 在发布附件中选择 `codex-usage-monitor-0.4.1-win-x64.zip`，按[安装指南](docs/installation.md)核对环境和 SHA-256。需要商店版客户端、Node.js 24 或更高版本、.NET 10 桌面运行时和 WebView2。
2. 完整解压，运行 `Install.cmd`。选 **1** 安装浮窗和右侧标签页，选 **2** 额外创建内嵌启动快捷方式。预览版程序尚未签名。
3. 重启客户端，打开有本地记录的聊天。鼠标移到数字上查看预览，点击运行数查看任务，点击其他指标打开四页面板。右键刷新，按 Esc 收起。

只需要右侧标签页时，可[直接注册源码目录](docs/installation.md#tab-only)。源码包不含 Windows 可执行文件，完整打包步骤见[开发指南](CONTRIBUTING.md)。

## 面板里能看到什么

<img src="docs/images/overview-zh.png" width="540" alt="实时监控面板，包含输出速度、上下文分类、可用额度和子代理">

- **实时监控**按聊天展示最近一次可计算的请求。长回复中暂时没有用量事件时，速度会保留上次读数。
- **上下文窗口**沿用本机记录的总量。自动压缩后，带 ≈ 的「压缩摘要」表示估算占用，悬停可看估算依据。
- **用量统计和调用明细**可按时间、模型、项目和代理查看。价格按参考价表计算，实际扣费以账单为准。
- **控制中心**可调整显示项、参考货币、价格和归档范围，支持备份设置。汇率更新只请求公开的美元汇率，选 USD 可停止请求。

## 版本更新

在「控制中心 → 常规」切换手动更新、自动更新或关闭更新。默认只提示。通过安装器安装的 Windows 发行版支持原地升级，下次启动客户端时生效。源码和未配置仓库的本地构建见[更新说明](docs/updates.md)。

「会话」支持按标题或模型搜索并导出统计。「其他」可切换模型标识、重建本机统计缓存、备份布局或恢复默认设置。

演示图使用模拟会话。请勿公开真实日志、导出报表和含敏感内容的截图。

[配置指南](docs/configuration.md) · [常见问题](docs/troubleshooting.md) · [数据和隐私](PRIVACY.md)

## 许可和来源

2026-12-13 完成此版 Codex 适配。Windows 宿主、统计适配和构建时界面补丁随源码按 [GPL-3.0-only](LICENSE) 分发。上游项目、字体及 WebView2 的许可见[第三方声明](THIRD_PARTY_NOTICES.md)。
