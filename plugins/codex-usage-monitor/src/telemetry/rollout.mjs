import { shortId } from '../telemetry/model.mjs';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { zstdDecompressSync } from 'node:zlib';
import { num, ratio } from '../core/numbers.mjs';
import { context, rebuildCheckpoint } from './context.mjs';
export function fresh() {
  return {
    offset: 0,
    steps: [],
    turns: [],
    usage: null,
    ctx: {},
    limit: null,
    model: null,
    quota: null,
    quotaTime: 0,
    lastActivity: 0,
    compactions: 0,
    seen: new Map(),
    compactionIds: new Set(),
    errors: 0,
  };
}
function markCompaction(step) {
  Object.assign(step, {
    isCompaction: true,
    isCompactionStep: true,
    stepType: 'compaction',
    speedSampleEligible: false,
  });
}
function onRecord(s, d) {
  const p = d.payload ?? {},
    tt = Date.parse(d.timestamp) || 0,
    k = p.type;
  s.lastActivity = Math.max(s.lastActivity, tt);
  if (d.type === 'session_meta') {
    s.model = p.model || s.model;
    s.fork = !!p.forked_from_id;
    return;
  }
  if (d.type === 'turn_context') {
    s.model = p.model || s.model;
    return;
  }
  if (d.type === 'response_item') {
    context(s, p);
    if (
      s.turn?.status === 'running' &&
      ['function_call_output', 'custom_tool_call_output', 'tool_search_output'].includes(k)
    ) {
      // A request made after tool execution cannot begin before the last result.
      s.boundary = tt;
      s.firstEvent = 0;
    }
    return;
  }
  if (d.type === 'compacted' || k === 'context_compacted') {
    // A compacted record usually follows its usage. A restored checkpoint can
    // refer to a response outside this file, never consume a different ID for it.
    const id = p.compaction_response_id || p.latest_token_usage_record?.response_id || p.response_id;
    if (id) {
      if (s.compactionIds.has(id)) return;
      s.compactionIds.add(id);
      const step = s.steps[s.seen.get(id)];
      if (step) markCompaction(step);
      s.pendingCompaction = false;
    } else {
      if (s.pendingCompaction || (k === 'context_compacted' && s.lastCheckpoint)) return;
      s.pendingCompaction = !p.replacement_history && s.turn?.status === 'running';
    }
    rebuildCheckpoint(s, p, id);
    s.lastCheckpoint = true;
    s.compactions++;
    s.boundary = tt;
    s.firstEvent = 0;
    s.pendingSpeed = null;
    return;
  }
  if (k === 'task_started') {
    s.limit = p.model_context_window || s.limit;
    s.turn = {
      id: p.turn_id,
      start: tt,
      idx: s.turns.length + 1,
      status: 'running',
      first: s.steps.length,
    };
    s.turns.push(s.turn);
    s.pendingSpeed = null;
    s.pendingCompaction = false;
    s.lastCheckpoint = false;
    s.boundary = tt;
    s.firstEvent = 0;
    return;
  }
  const t = s.turn;
  if (k === 'task_complete' || k === 'turn_aborted' || k === 'task_failed') {
    if (!t || (p.turn_id && p.turn_id !== t.id)) return;
    t.status = k === 'task_complete' ? 'done' : 'aborted';
    t.duration = num(p.duration_ms) || tt - t.start;
    t.ttft = num(p.time_to_first_token_ms) / 1000 || null;
    if (t.ttft && s.steps[t.first] && !s.steps[t.first].isCompactionStep)
      Object.assign(s.steps[t.first], { ttftSec: t.ttft, ttftSource: 'native' });
    s.firstEvent = 0;
    s.boundary = 0;
    s.pendingCompaction = false;
    const tail = s.steps.at(-1);
    if (tail && tail.turnIndex === t.idx) {
      tail.turnDurationSec = t.duration / 1000;
      tail.aborted = t.status !== 'done';
    }
    return;
  }
  if (k === 'item_completed' && t) {
    if (p.item?.type === 'ContextCompaction') {
      s.boundary = tt;
      s.firstEvent = 0;
      s.pendingSpeed = null;
      s.pendingCompaction = false;
    }
    const ms = p.completed_at_ms - p.started_at_ms;
    if (
      s.boundary &&
      ['Reasoning', 'AgentMessage'].includes(p.item?.type) &&
      p.started_at_ms > s.boundary &&
      p.started_at_ms <= tt + 100
    ) {
      s.firstEvent = s.firstEvent ? Math.min(s.firstEvent, p.started_at_ms) : p.started_at_ms;
    }
    if (p.item?.type === 'AgentMessage' && p.content_token_count > 0 && ms >= 200) {
      s.pendingSpeed = { chars: p.content_token_count, ms, phase: p.item.phase || 'message' };
      t.speed = s.pendingSpeed;
    }
    if (p.item?.type && p.item.type !== 'UserMessage') t.activity = p.item.type;
    return;
  }
  if (k === 'token_count') {
    if (p.rate_limits && (p.rate_limits.primary || p.rate_limits.secondary)) {
      s.quota = p.rate_limits;
      s.quotaTime = tt;
    }
    if (!p.info) return;
    s.limit = p.info.model_context_window || s.limit;
    const u = p.info.last_token_usage;
    if (u?.total_tokens > 0) s.used = u.total_tokens;
    if (s.hasRecord || !u) return;
    const cumulative = p.info.total_token_usage?.total_tokens;
    if (cumulative && s.lastTotal === cumulative) return;
    s.lastTotal = cumulative;
  } else if (d.type === 'token_usage_record') {
    s.hasRecord = true;
    if (p.response_id && s.seen.has(p.response_id)) return;
    s.model = p.model || s.model;
  } else return;
  const u = p.usage || p.info?.last_token_usage;
  if (!u || !u.total_tokens) return;
  const responseId = d.type === 'token_usage_record' ? p.response_id : null;
  const compact = s.pendingCompaction || s.compactionIds.has(responseId);
  if (responseId) s.seen.set(responseId, s.steps.length);
  const cache = Math.min(
      num(u.cached_input_tokens ?? u.input_tokens_details?.cached_tokens),
      num(u.input_tokens)
    ),
    input = num(u.input_tokens) - cache,
    output = num(u.output_tokens),
    thinking = Math.min(
      num(u.reasoning_output_tokens ?? u.output_tokens_details?.reasoning_tokens),
      output
    );
  const cacheWriteTokens = Math.min(
    input,
    num(u.cache_write_input_tokens ?? u.input_tokens_details?.cache_write_tokens)
  );
  const cacheWrite12hTokens = Math.min(
    cacheWriteTokens,
    num(u.input_tokens_details?.cache_write_tokens_details?.ttl_12h_tokens)
  );
  const speed = s.pendingSpeed,
    model = s.model || 'Codex';
  const elapsed = tt - s.boundary;
  const timed =
    !!s.boundary &&
    t?.status === 'running' &&
    elapsed >= 500 &&
    elapsed < 15 * 60 * 1000 &&
    !compact &&
    output > 0 &&
    (!p.turn_id || p.turn_id === t.id);
  const firstSec =
    timed && s.firstEvent > s.boundary && s.firstEvent <= tt ? (s.firstEvent - s.boundary) / 1000 : null;
  const tps = timed ? (1000 * output) / elapsed : speed ? (1000 * speed.chars) / speed.ms : null;
  const streamMs =
    timed && firstSec && elapsed - firstSec * 1000 >= 500 ? elapsed - firstSec * 1000 : null;
  if (t && timed) t.speed = { chars: output, ms: elapsed };
  s.steps.push({
    stepIndex: s.steps.length + 1,
    turnIndex: t?.idx || 1,
    createdAtMs: tt,
    modelLabel: model,
    modelShort: shortId(model),
    modelUpstream: model,
    inputTokens: input,
    cacheReadTokens: cache,
    cacheWriteTokens,
    cacheWrite12hTokens,
    outputTokens: output,
    thinkingTokens: thinking,
    responseTokens: output - thinking,
    cacheHitPct: ratio(cache, input + cache),
    totalTokens: input + cache + output,
    contextTokens: input + cache + output,
    isTurnStart: t?.first === s.steps.length,
    ttftSec: firstSec,
    ttftSource: firstSec ? 'inferred' : 'unavailable',
    tokPerSec: tps,
    totalDurationSec: timed ? elapsed / 1000 : null,
    speedBasis: timed ? 'request_estimate' : speed ? 'message' : 'unavailable',
    speedSampleEligible: timed ? output >= 50 : !!speed,
    textTokens: speed?.chars || 0,
    textMs: speed?.ms || 0,
    phase: speed?.phase,
    streamTokPerSec: streamMs ? (output * 1000) / streamMs : null,
    streamSec: streamMs ? streamMs / 1000 : null,
    isCompaction: false,
    isCompactionStep: false,
    stepType: 'model',
  });
  if (compact) {
    const step = s.steps.at(-1);
    markCompaction(step);
    // A late record for an earlier checkpoint cannot replace the current estimate.
    if ((s.pendingCompaction || responseId === s.checkpointId) && step.responseTokens > 0) {
      s.ctx.checkpointTokens = step.responseTokens;
      s.checkpointBasis = 'output';
    }
  }
  s.lastCheckpoint = compact;
  s.pendingCompaction = false;
  s.pendingSpeed = null;
  s.boundary = compact ? tt : 0;
  s.firstEvent = 0;
  s.used = input + cache + output;
}
export function parseBuffer(s, buf, complete = false) {
  s = s || fresh();
  let pos = 0;
  while (pos < buf.length) {
    let end = buf.indexOf(10, pos);
    if (end < 0) {
      if (!complete) break;
      end = buf.length;
    }
    if (end > pos + 2)
      try {
        onRecord(s, JSON.parse(buf.toString('utf8', pos, end)));
      } catch {
        s.errors++;
      }
    pos = Math.min(buf.length, end + 1);
  }
  s.offset += pos;
  return s;
}
// Truncating and rewriting a live log can preserve its file ID and increase its
// size. Check the last parsed boundary before treating that growth as an append.
// Keep only a bounded digest, never the original text, in the incremental cache.
function boundaryDigest(fd, offset) {
  if (!offset) return null;
  const n = Math.min(512, offset);
  const tail = Buffer.alloc(n);
  if (fs.readSync(fd, tail, 0, n, offset - n) !== n) throw new Error('Log changed while reading');
  return createHash('sha256').update(tail).digest('hex');
}

export function loadLog(row, prev) {
  const file = row.rollout_path,
    stat = fs.statSync(file),
    zst = file.endsWith('.zst');
  if (prev && prev.ino === stat.ino && prev.mtime === stat.mtimeMs && prev.size === stat.size)
    return prev;
  let s = prev && prev.ino === stat.ino && prev.size < stat.size && !zst ? prev : fresh();
  if (zst)
    s = parseBuffer(
      null,
      zstdDecompressSync(fs.readFileSync(file), { maxOutputLength: 512 * 1024 * 1024 }),
      true
    );
  else {
    const fd = fs.openSync(file, 'r');
    try {
      if (s === prev && s.boundaryDigest !== boundaryDigest(fd, s.offset)) s = fresh();
      const b = Buffer.alloc(Math.min(16777216, stat.size - s.offset));
      while (s.offset < stat.size) {
        let n = fs.readSync(fd, b, 0, Math.min(b.length, stat.size - s.offset), s.offset);
        if (!n) break;
        const pos = s.offset;
        parseBuffer(s, b.subarray(0, n));
        if (s.offset === pos) {
          if (n === b.length && stat.size - s.offset > b.length) {
            let j = s.offset;
            while (j < stat.size) {
              const len = fs.readSync(fd, b, 0, Math.min(b.length, stat.size - j), j);
              if (!len) break;
              const nl = b.subarray(0, len).indexOf(10);
              if (nl >= 0) {
                s.offset = j + nl + 1;
                s.errors++;
                break;
              }
              j += len;
            }
            if (s.offset !== pos) continue;
          }
          break;
        }
      }
      s.boundaryDigest = boundaryDigest(fd, s.offset);
    } finally {
      fs.closeSync(fd);
    }
  }
  return Object.assign(s, { mtime: stat.mtimeMs, size: stat.size, ino: stat.ino });
}
