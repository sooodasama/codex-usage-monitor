# Metrics / 指标口径

Readings are reconstructed from local events. They can lag the stream or differ from the provider's billing and account pages.

| 指标 | 计算方式和边界 |
| --- | --- |
| 运行数 | 汇总同账号的任务。尚未完成的任务连续 15 分钟没有新事件后不再计入。速度、延迟和上下文跟随选中的聊天。 |
| 输出速度 | 最近一次可计算请求的输出 token 除以估计耗时。起点取轮次开始或上一批工具的最后一次返回。缺少可靠起点时，回退到已完成文本的速度。 |
| 首字延迟 | 从请求起点到首个可观察输出事件。完成后用本机记录的首字时间校正本轮第一步。 |
| 上下文占用 | 最新请求的总 token 除以记录的模型窗口。分类用保留的消息和工具等记录估算，可能因舍入出现差值。 |
| 额度 | 最近一次可用的 5 小时和每周快照，缺失周期留空。 |
| 调用明细 | 优先使用调用级记录，兼容只有累计事件的旧日志。单一视图最多保留最近 1,200 步，累计用量另算。 |
| 项目和会话 | 项目按完整路径分组，同名项目补充父目录或路径。区间内的会话按 ID 去重。账号合计排除已标记的分支日志，可能少算分支后的新调用。 |

**Agents.** The combined view includes the main agent and direct children. Live metrics prefer a recently active agent with readings. The context view can be pinned to the main agent. Short or compacting calls can be excluded from averages even when their tokens count toward totals.

## Compaction / 压缩摘要

<img src="images/context-zh.png" width="510" alt="压缩摘要在上下文窗口中的估算占用">

<img src="images/context-en.png" width="510" alt="Estimated checkpoint share of the context window">

After compaction, the monitor estimates the retained checkpoint from the compaction response's output minus reasoning tokens. When only older plaintext summaries are available it estimates from text length. It does not decrypt summaries or use ciphertext length. The panel reserves this estimate before assigning the rest of the recorded total and marks it with **≈**.

有响应 ID 时优先精确关联。旧日志缺少 ID 时，在同一轮内按事件顺序推断。无法匹配的历史检查点不会产生额外计费步骤。实际压缩调用仍计入用量和费用，均速、首字均值和有效样本排除这些步骤。缺失可靠依据时，可能只看到总量变化。

## Costs and exchange rates / 费用与汇率

- The [bundled USD table](../plugins/codex-usage-monitor/assets/prices.json) is a versioned estimate. Compare it with [API pricing](https://developers.openai.com/api/docs/pricing) and [prompt caching](https://developers.openai.com/api/docs/guides/prompt-caching) before relying on it. Subscription charges, priority service, tools and promotions are outside the estimate.
- 输入量先扣除缓存读取。按每百万 token 单价计算普通输入、缓存读取和输出。推理已包含在输出内。内置价表中支持区分缓存写入的模型将写入从普通输入中拆出，短期写入按输入价的 1.25 倍、12 小时按 2.5 倍估算。缺少时长按短期计算。
- For models with a long-context tier, total input including cache reads above 272,000 tokens selects the high tier per request. See [pricing.mjs](../plugins/codex-usage-monitor/src/services/pricing.mjs) for multipliers and exceptions. Custom prices use a single tier with writes at the normal input rate.
- 优先匹配自定义模型名、规范化模型名和 `default`，最后查内置表。未知价格不计入小计。缓存节省按读取量乘以输入与缓存读取价差计算。改价后历史统计按新价格重算。
- Non-USD display uses the best available local FX cache, normally refreshed after 24 hours or for a missing currency. The service tries [Frankfurter](https://api.frankfurter.dev/v1/latest?base=USD), then [Rates By Exchange Rate API](https://www.exchangerate-api.com/). Failed requests retain cached or bundled fallback rates. Conversion uses unrounded rates. Only the displayed result is rounded.