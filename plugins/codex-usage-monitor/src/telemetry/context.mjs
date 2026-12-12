import { num, ratio } from '../core/numbers.mjs';
function weight(txt) {
  if (!txt || typeof txt !== 'string') return 0;
  return Math.ceil((txt.length + Math.max(0, Buffer.byteLength(txt) - txt.length) * 1.4) / 4);
}
function addctx(s, k, v) {
  s.ctx[k] = (s.ctx[k] || 0) + weight(v);
}
export function context(s, p, summary = '') {
  switch (p.type) {
    case 'additional_tools':
      for (const t of p.tools || [])
        addctx(
          s,
          /mcp/i.test(t.name || t.namespace || '') ? 'mcpToolsTokens' : 'systemToolsTokens',
          JSON.stringify(t)
        );
      break;
    case 'message':
      for (const part of p.content || []) {
        const v = part.text || '';
        if (!v || v === summary) continue;
        const k =
          p.role === 'assistant'
            ? 'assistantTokens'
            : /^(<subagent|<agent_notification|<collaboration)/i.test(v)
              ? 'subagentTokens'
              : v.includes('<skills_instructions>') && p.role !== 'user'
                ? 'skillsTokens'
                : v.startsWith('# AGENTS.md') || v.startsWith('<user_instructions>')
                  ? 'userRulesTokens'
                  : p.role === 'user'
                    ? 'userInputTokens'
                    : 'systemPromptTokens';
        addctx(s, k, v);
      }
      break;
    case 'function_call_output':
    case 'custom_tool_call_output':
      addctx(s, 'toolResultsTokens', typeof p.output === 'string' ? p.output : JSON.stringify(p.output));
      break;
    case 'function_call':
    case 'custom_tool_call':
      addctx(s, 'assistantTokens', p.arguments || p.input);
      break;
  }
}
const staticChannels = [
  'systemPromptTokens',
  'systemToolsTokens',
  'mcpToolsTokens',
  'skillsTokens',
  'userRulesTokens',
];
export function rebuildCheckpoint(s, p, id) {
  // replacement_history is the new context, not an append to the previous one.
  // Never count serialized ciphertext or replay retained messages as billable calls.
  const previous = s.ctx;
  s.ctx = {};
  const history = p.replacement_history;
  if (Array.isArray(history)) {
    for (const item of history) {
      if (item && item.type !== 'compaction') context(s, item, p.message);
    }
  } else {
    for (const key of staticChannels) if (previous[key]) s.ctx[key] = previous[key];
  }
  s.checkpointId = id || null;
  const step = id ? s.steps[s.seen.get(id)] : null;
  const record = p.latest_token_usage_record;
  const usage = id && record?.response_id === id ? record.usage : null;
  const body =
    step?.responseTokens ??
    Math.max(
      0,
      num(usage?.output_tokens) -
        num(usage?.reasoning_output_tokens ?? usage?.output_tokens_details?.reasoning_tokens)
    );
  s.ctx.checkpointTokens = body || weight(p.message);
  s.checkpointBasis = body ? 'output' : 'text';
}
export function ctx(s, language) {
  const totalTokens = s.used || 0,
    limitTokens = s.limit || 0;
  const out = { totalTokens, limitTokens, usedPct: ratio(totalTokens, limitTokens), estimated: true };
  // Reserve the summary once. Proportional allocation of the whole context would
  // make its size drift every time a new message or tool result arrives.
  const checkpoint = Math.min(totalTokens, num(s.ctx.checkpointTokens));
  if (checkpoint) {
    const zh = language?.startsWith('zh'),
      output = s.checkpointBasis === 'output';
    const name = output
      ? zh
        ? '按压缩输出估算，已扣除推理'
        : 'Estimated from output excluding reasoning'
      : zh
        ? '按摘要文本长度估算'
        : 'Estimated from summary length';
    out.checkpointTokens = checkpoint;
    out.checkpointBasis = s.checkpointBasis;
    out.channelDetails = { checkpoint: [{ name, tokens: checkpoint, exact: false }] };
  }
  const remaining = totalTokens - checkpoint;
  let left = remaining;
  const entries = Object.entries(s.ctx).filter(([k, v]) => k !== 'checkpointTokens' && v > 0);
  const weightSum = entries.reduce((n, [, v]) => n + v, 0);
  for (const [i, [k, v]] of entries.entries()) {
    out[k] = i === entries.length - 1 ? left : Math.min(left, Math.round((v * remaining) / weightSum));
    left -= out[k];
  }
  return out;
}
