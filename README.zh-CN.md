<div align="center">

<img src="plugins/codex-usage-monitor/assets/icon.svg" alt="" width="84" />

# Codex Usage & Speed Monitor

在 Windows 版 Codex 里查看生成速度、首字延迟、上下文占用和剩余额度。

[![Preview](https://img.shields.io/badge/preview-v0.4.1-2A5E76?style=flat-square)](https://github.com/sooodasama/codex-usage-monitor/releases/tag/v0.4.1)
[![Downloads](https://img.shields.io/github/downloads/sooodasama/codex-usage-monitor/total?style=flat-square&color=0ea5e9)](https://github.com/sooodasama/codex-usage-monitor/releases)
[![Stars](https://img.shields.io/github/stars/sooodasama/codex-usage-monitor?style=flat-square&color=f59e0b)](https://github.com/sooodasama/codex-usage-monitor/stargazers)
[![Windows checks](https://img.shields.io/github/actions/workflow/status/sooodasama/codex-usage-monitor/ci.yml?branch=main&label=checks&style=flat-square)](https://github.com/sooodasama/codex-usage-monitor/actions/workflows/ci.yml)
[![License](https://img.shields.io/badge/license-GPLv3-3b82f6?style=flat-square)](LICENSE)
[![Windows x64](https://img.shields.io/badge/Windows-x64-6366f1?style=flat-square)](docs/installation.md)

[English](README.md) · **简体中文**

[功能](#功能) · [截图](#截图) · [支持范围](#支持范围) · [安装](#安装) · [使用与更新](#使用与更新) · [开发](#开发)

<img src="docs/images/preview-zh.png" alt="示例窗口右上角的内嵌指标与展开的实时监控面板" width="100%" />

**[下载 Windows x64 安装包](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.1/codex-usage-monitor-0.4.1-win-x64.zip)** · [版本说明](https://github.com/sooodasama/codex-usage-monitor/releases/tag/v0.4.1) · [SHA-256](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.1/SHA256SUMS.txt)

</div>

---

## 功能

- **跟踪当前聊天**　标题栏显示运行数、输出速度、首字延迟和上下文占比。悬停看最近几次请求的变化，点击运行数查看主代理和子代理。
- **查看上下文和额度**　按消息、工具、系统提示等类别拆分上下文。Codex 自动压缩后，标有 ≈ 的「压缩摘要」表示估算占用。额度显示本机记录中最近一次可用的 5 小时和每周快照。
- **分析用量和费用**　按日期、模型、项目和会话查看趋势。逐次检查输入、缓存命中、推理和输出，按参考单价估算费用，支持自定义价格、参考货币和导出。
- **自定义显示**　调整标题栏指标顺序、布局、字号和主题色，备份设置，或按标题和模型搜索本机会话。

## 截图

预览图在模拟窗口中运行插件。所有截图和动图均使用示例会话。

<p align="center">
  <img src="docs/images/bar-zh.png" alt="标题栏指标" width="320" /><br />
  <img src="docs/images/motion.gif" alt="悬停从输出速度切换到首字延迟" width="540" />
</p>

<table>
  <tr>
    <td align="center" width="50%"><img src="docs/images/overview-zh.png" alt="实时监控" width="100%" /><br /><b>实时监控</b></td>
    <td align="center" width="50%"><img src="docs/images/consumption-zh.png" alt="用量统计" width="100%" /><br /><b>用量统计</b></td>
  </tr>
  <tr>
    <td align="center" width="50%"><img src="docs/images/steps-zh.png" alt="调用明细" width="100%" /><br /><b>调用明细</b></td>
    <td align="center" width="50%"><img src="docs/images/settings-zh.png" alt="控制中心" width="100%" /><br /><b>控制中心</b></td>
  </tr>
</table>

## 支持范围

面向 Windows x64 的 Microsoft Store 版 Codex 桌面客户端。macOS、Linux 和独立 CLI 暂无对应安装包。界面适合深色窗口。

| 入口 | 打开方式 | 跟随哪个聊天 |
| --- | --- | --- |
| 右侧标签页 | 在聊天右侧新增标签，选择「用量监控」 | 客户端传入的当前聊天 |
| 独立浮窗 | 安装后继续用原来的快捷方式 | 客户端最后保存的聊天，可手动锁定 |
| 内嵌标题栏（实验性） | 完全退出客户端，从「ChatGPT - Codex Usage Monitor」启动 | 优先读取页面路由或侧栏选中项，必要时使用已保存的路由 |

## 安装

### Windows 完整包

1. 准备好带插件 CLI 的商店版客户端、Node.js 24 或更新版本、.NET 10 桌面运行时（x64）和 WebView2。见[环境检查](docs/installation.md)。
2. 下载 [codex-usage-monitor-0.4.1-win-x64.zip](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.1/codex-usage-monitor-0.4.1-win-x64.zip) 和 [SHA256SUMS.txt](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.1/SHA256SUMS.txt)，核对 SHA-256 后完整解压。预览版程序尚未签名。
3. 双击 `Install.cmd`，选 **1** 安装浮窗和右侧标签页，选 **2** 额外创建内嵌启动快捷方式。重启客户端，打开有本地记录的聊天。

内嵌模式通过私有调试管道访问客户端页面，在标题栏挂载组件。它保留原客户端安装文件，但可能受客户端升级影响。启用前请阅读[安全说明](SECURITY.md)。卸载时退出客户端并运行 `Uninstall.cmd`。

### 仅安装右侧标签页

下载[对应版本源码包](https://github.com/sooodasama/codex-usage-monitor/releases/download/v0.4.1/codex-usage-monitor-0.4.1-source.zip) 或克隆本仓库，按[标签页安装步骤](docs/installation.md#tab-only)注册本地插件。源码包不含 Windows 桌面程序。仅使用标签页无需安装 npm 依赖。

## 使用与更新

- 点击速度、延迟或上下文打开完整面板。右键刷新，按 Esc 收起。浮窗支持中键定位，按住 Ctrl 滚动鼠标滚轮可以微调位置。
- 在「控制中心 → 常规」选择手动、自动或关闭更新。默认只提醒。通过安装器安装的版本可以原地升级，完全退出客户端后重新启动生效。价格表可以单独更新。见[更新指南](docs/updates.md)。
- 速度取最近一次可计算的请求。上下文总量取自本机日志，分类为估算值。费用按参考价表计算，实际扣费以账单为准。见[指标口径](docs/metrics.md)。

监控数据取自本机。发行版的版本检查和价格更新会访问 GitHub。选用 USD 可停止汇率请求。请避免在公开反馈中附上真实会话、导出报表或私人路径。

[配置](docs/configuration.md) · [常见问题](docs/troubleshooting.md) · [数据和隐私](PRIVACY.md) · [更新记录](CHANGELOG.md)

## 开发

使用 Node.js 24+ 和 .NET 10 SDK。从仓库根目录运行以下命令。

```powershell
npm ci --ignore-scripts
npm run verify
npm run build
npm test
```

[架构](docs/architecture.md) · [界面测试与打包](CONTRIBUTING.md) · [报告问题](https://github.com/sooodasama/codex-usage-monitor/issues/new/choose)

## 来源与许可

本项目基于 [Antigravity Usage & Speed Monitor](https://github.com/yuhuan-dev/antigravity-usage-monitor) 1.6.3 的面板独立适配，由社区维护，与 OpenAI、Google 和上游项目方无隶属关系。

2026-12-13 完成此版 Codex 适配。Windows 宿主、数据适配和构建时界面补丁随源码按 [GPL-3.0-only](LICENSE) 分发。上游项目、字体及 WebView2 的许可见[第三方声明](THIRD_PARTY_NOTICES.md)。
