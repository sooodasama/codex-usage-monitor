# Troubleshooting / 常见问题

| Symptom | What to check |
| --- | --- |
| Installer cannot find `CodexMonitor.exe` | Use the Windows x64 release ZIP and extract it completely. Source ZIPs include the build scripts but omit binaries. |
| 系统阻止脚本或未签名程序 | 先检查来源、脚本和校验和。遵循本机策略，受管设备请联系管理员。可以从源码构建或只使用标签页。 |
| Existing marketplace | Run `.\scripts\install.ps1 -CheckOnly` and inspect the old root. Use [the documented migration](installation.md) for your own single-plugin source only. |
| v0.4.1 提示升级但安装失败 | 预览版无法直接切换到正式渠道。请按[迁移步骤](installation.md#from-preview)手动安装一次正式版。 |
| 标签页没有出现 | 确认插件已启用，重启客户端。在已有本机记录的聊天中新增标签。若刚安装 Node，确认新开的终端可执行 `node -v`。 |
| No local statistics | Confirm the client uses the same `CODEX_HOME` and has a local `state_5.sqlite` and session logs. Cloud chats, missing owner metadata and incompatible schemas can leave the view empty. |
| 切换聊天后浮窗有延迟 | 取消手动锁定。多个窗口共用最后一次保存的路由，客户端保存前会有延迟。优先使用当前聊天的标签页，或选择内嵌启动。 |
| Speed is unchanged | A stream may continue before the next usable usage event. The last valid reading stays visible. [Metric definitions](metrics.md) explain the sampling rules. |
| 内嵌后仍看到浮窗 | 先完全退出客户端，再使用专用快捷方式。新版本客户端可能改变标题栏或不再支持调试管道。此时可以保留浮窗。 |
| Floating bar is misplaced | Middle-click to reset automatic positioning. The bar can hide when the target is inactive, minimized or covered by an embedded instance. |
| 看不到压缩摘要 | 检查当前代理和最新一次请求。只有检查点而没有可用的压缩输出或旧摘要时，插件无法还原实际占用。 |
| Totals differ from billing | Check unpriced models, the archive option, excluded branches, missing logs and the displayed FX date. Usage is reconstructed locally. |
| 标签页内下载或外链被宿主拦截 | 可在独立浮窗尝试报表导出。独立浮窗也会拦截外部新窗口。汇率提供方链接可从[指标说明](metrics.md)打开。 |

## Reporting a problem

Include versions, the chosen surface and reproducible steps with fake data. The native helper writes `%LOCALAPPDATA%\CodexUsageMonitor\desktop.log`. Inspect it locally and share only short, sanitized errors. Never attach your Codex profile, database or raw session files. See [privacy](../PRIVACY.md) and [security](../SECURITY.md).
