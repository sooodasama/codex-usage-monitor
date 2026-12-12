# Configuration / 配置指南

Open the dashboard, then **控制中心** (Control Center). The monitor starts in Simplified Chinese. The upstream UI includes a language selector. Codex-specific data settings and some errors are still in Chinese.

## Maintenance / 维护

- **常规**里有[版本与价格更新](updates.md)。自动安装需要安装器管理的 Windows 包和已配置的发布仓库。
- **会话**支持检索本地记录并导出筛选后的统计。导出含会话标题，请注意脱敏。
- **其他**可以切换模型 ID 显示，重建当前统计服务的内存缓存，以及导入导出便携布局。连续两次点击恢复默认按钮会重置偏好和自定义单价。完整设置备份在「常规」中。

## Display / 显示

- Use the control center to select the visible metrics, language, reference currency and supported layouts. The title bar starts with speed, first token and context. Imported composer positions and unsupported quota fields are filtered.
- 浮窗默认跟随客户端。可从面板顶部锁定聊天，选回自动跟随后解除。中键打开位置菜单，Ctrl 加滚轮左右微调，选择「还原自动定位」清除手动位置。内嵌模式的位置由宿主标题栏决定。
- Select **USD** to hide the secondary amount and skip new FX requests. The language-based default can choose another currency.

## Codex 数据设置 / Local data

Under the general settings, expand **Codex 数据设置**. The custom price editor accepts a JSON object. Each value contains three USD amounts per million tokens in this order — fresh input, cached input, output. The following is a fictional example.

```json
{
  "example-model": [1.0, 0.1, 4.0]
}
```

点「添加当前模型」可填入本机模型名。每项需为三个非负数字，均小于 100000。保存后按当前价格重算历史费用。清空自定义条目并保存 `{}` 可恢复内置参考价。可用 `default` 为未单独设置的模型指定统一价格，它也会覆盖内置价。

**加入未标识账号的旧版归档** is off by default. Enabling it can mix records from different accounts. Compressed archive processing runs in the background. Turn this off when sharing a device or changing accounts.

Use **备份配置** to download `codex-monitor.json` and **导入** to load a trusted backup. This file contains preferences, including custom prices. Review it before sharing. Statistics exports can also contain project and chat names.

## Local paths

| Variable | Purpose |
| --- | --- |
| `CODEX_HOME` | Codex profile to read. Defaults to `~/.codex`. Match the desktop app and CLI. |
| `CUM_DATA_DIR` | Isolate Node settings and FX fixtures for tests. Skips external cache and live FX refresh. |
| `CUM_DESKTOP_DATA` | Override the native helper's local state path for testing. The launcher still uses its normal local log. |
| `PWEXE` | Optional Chromium executable for the browser test suite. |

Use [the installer](installation.md) for launch mode changes. Replacing the generated UI files in the plugin cache will be lost on upgrade.
