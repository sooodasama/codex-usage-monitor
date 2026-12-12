import { ratio } from '../core/numbers.mjs';
export function sum(steps) {
  let inputTokens = 0,
    outputTokens = 0,
    cacheReadTokens = 0,
    thinkingTokens = 0,
    costUsd = 0,
    unpricedCalls = 0,
    cacheSavingsUsd = 0,
    textMs = 0,
    textTokens = 0,
    lat = 0,
    firsts = 0;
  let sampleCount = 0,
    excludedCount = 0;
  const excludedReasons = {};
  for (const s of steps) {
    inputTokens += s.inputTokens;
    outputTokens += s.outputTokens;
    cacheReadTokens += s.cacheReadTokens;
    thinkingTokens += s.thinkingTokens;
    if (s.costUsd == null) unpricedCalls++;
    else costUsd += s.costUsd;
    cacheSavingsUsd += s.cacheSavingsUsd || 0;
    if (s.isCompactionStep) continue;
    if (s.speedSampleEligible) {
      sampleCount++;
      if (s.totalDurationSec) {
        textMs += s.totalDurationSec * 1000;
        textTokens += s.outputTokens;
      } else {
        textMs += s.textMs || 0;
        textTokens += s.textTokens || 0;
      }
    } else {
      excludedCount++;
      const reason = s.totalDurationSec ? 'short_output' : 'incomplete_or_invalid_timing';
      excludedReasons[reason] = (excludedReasons[reason] || 0) + 1;
    }
    if (Number.isFinite(s.ttftSec) && s.ttftSec >= 0) {
      lat += s.ttftSec;
      firsts++;
    }
  }
  const totalTokens = inputTokens + cacheReadTokens + outputTokens;
  const avgTokPerSec = textMs ? (textTokens * 1000) / textMs : null,
    avgTtftSec = firsts ? lat / firsts : null,
    cacheHitPct = ratio(cacheReadTokens, inputTokens + cacheReadTokens);
  return {
    calls: steps.length,
    inputTokens,
    outputTokens,
    cacheReadTokens,
    thinkingTokens,
    responseTokens: outputTokens - thinkingTokens,
    totalTokens,
    tokens: totalTokens,
    costUsd: unpricedCalls && unpricedCalls === steps.length ? null : costUsd,
    cacheSavingsUsd,
    cacheSavedUsd: cacheSavingsUsd,
    savedCostUsd: cacheSavingsUsd,
    unpricedCalls,
    cacheHitPct,
    sessionCacheHitPct: cacheHitPct,
    avgTokPerSec,
    avgTtftSec,
    speedSummary: {
      tokens: textTokens,
      seconds: textMs / 1000,
      sampleCount,
      excludedCount,
      excludedReasons,
      avgTokPerSec,
    },
    ttftSummary: { avgSec: avgTtftSec, sampleCount: firsts },
  };
}
export function group(steps, key, fn) {
  const groups = new Map();
  for (const s of steps) {
    const k = key(s);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(s);
  }
  return [...groups]
    .map(([k, v]) => ({ ...fn(k, v), ...sum(v) }))
    .sort((a, b) => b.totalTokens - a.totalTokens);
}
export const models = (steps) =>
  group(
    steps,
    (s) => s.modelLabel,
    (k) => ({ shortName: k, label: k, upstreamName: k })
  );
