import { shortId } from '../telemetry/model.mjs';
import { sum, models } from './totals.mjs';
import { ctx } from './context.mjs';
export function running(s) {
  return s?.turn?.status === 'running' && Date.now() - s.lastActivity < 15 * 60 * 1000;
}
export const lastSpeed = (steps) =>
  steps.findLast((z) => !z.isCompactionStep && z.tokPerSec)?.tokPerSec ?? null;
export function liveActivity(row, s, model) {
  return {
    phase: 'model',
    label: '运行中',
    detail: model,
    startedAtMs: s.turn.start,
    signature: row.id + ':' + s.turn.idx,
  };
}
export function agentIdentity(row, idx) {
  return {
    agentId: idx ? row.id : 'main',
    index: idx,
    agentOrdinal: idx,
    agentKind: idx ? 'subagent' : 'main',
    isMain: !idx,
    shortLabel: idx ? '子代理 #' + idx : '主代理',
    badgeText: idx ? '子' + idx : '主',
    role: row.agent_role || '',
  };
}
export function agent(row, s, steps, idx, language) {
  const last = steps.at(-1),
    latest = lastSpeed(steps),
    first = steps.findLast((z) => !z.isCompactionStep && z.ttftSec),
    total = sum(steps),
    isRunning = running(s);
  const currentWait =
    isRunning && s.firstEvent > s.boundary && s.boundary ? (s.firstEvent - s.boundary) / 1000 : null;
  const identity = agentIdentity(row, idx),
    model = s.model || row.model || 'Codex',
    ctxData = ctx(s, language);
  return {
    ...total,
    cascadeId: row.id,
    title: row.title,
    isRunning,
    status: isRunning ? 'CASCADE_RUN_STATUS_RUNNING' : 'IDLE',
    ...identity,
    lastModifiedMs: s.lastActivity || row.updated_at_ms || 0,
    stepCount: steps.length,
    latestTokPerSec: latest,
    lastKnownTokPerSec: latest,
    latestTtftSec: currentWait || first?.ttftSec || null,
    lastKnownTtftSec: first?.ttftSec ?? null,
    latestStreamTokPerSec: last?.isCompactionStep ? null : (last?.streamTokPerSec ?? null),
    latestStreamSec: last?.isCompactionStep ? null : (last?.streamSec ?? null),
    latestStreamSpeedReason:
      !last?.isCompactionStep && last?.streamTokPerSec ? 'estimated' : 'unavailable',
    latestStepCostUsd: last?.costUsd ?? null,
    sessionCostUsd: total.costUsd,
    sessionUnpricedCalls: total.unpricedCalls,
    latestOutputTokens: last?.outputTokens,
    latestThinkingTokens: last?.thinkingTokens,
    latestPromptTokens: last ? last.inputTokens + last.cacheReadTokens : 0,
    latestCacheHitPct: last?.cacheHitPct ?? null,
    activeModelLabel: model,
    activeModelShort: shortId(model),
    activeModelUpstream: model,
    context: ctxData,
    contextUsedPct: ctxData.usedPct,
    modelBreakdown: models(steps),
    turnCount: s.turns.length,
    compactions: s.compactions,
    liveActivity: isRunning ? liveActivity(row, s, model) : null,
    recentSteps: steps
      .slice(-1200)
      .reverse()
      .map((x) => ({
        ...x,
        agentId: identity.agentId,
        agentIndex: idx,
        isSubagent: !!idx,
        agentBadge: identity.badgeText,
        rootTurnIndex: x.turnIndex,
        isLatestTurn: x.turnIndex === s.turn?.idx,
        isRootLatestTurn: x.turnIndex === s.turn?.idx,
        isRootTurnStart: x.isTurnStart,
      })),
  };
}
export function aggregateAgents(agents, flat, recentSteps) {
  const [main] = agents,
    totals = sum(flat);
  const ordered = agents
    .slice()
    .sort((a, b) => Number(b.isRunning) - Number(a.isRunning) || b.lastModifiedMs - a.lastModifiedMs);
  const active = ordered[0],
    metrics = ordered.find((a) => a.stepCount) || active;
  return {
    ...metrics,
    ...totals,
    cascadeId: main.cascadeId,
    title: main.title,
    agentId: 'all',
    agentKind: 'all',
    agentOrdinal: 0,
    index: -1,
    shortLabel: '全部汇总',
    badgeText: '全部',
    isMain: false,
    role: '',
    activeAgentId: active.agentId,
    activeAgentKind: active.agentKind,
    activeAgentOrdinal: active.agentOrdinal,
    activeAgentBadge: active.badgeText,
    activeAgentShortLabel: active.shortLabel,
    activeAgentRole: active.role,
    lastModifiedMs: active.lastModifiedMs,
    isRunning: active.isRunning,
    status: active.status,
    liveActivity: active.liveActivity && {
      ...active.liveActivity,
      agentId: active.agentId,
      agentBadge: active.badgeText,
      isMain: active.isMain,
    },
    turnCount: main.turnCount,
    compactions: agents.reduce((n, a) => n + a.compactions, 0),
    recentSteps,
    stepCount: flat.length,
    sessionCostUsd: totals.costUsd,
    sessionUnpricedCalls: totals.unpricedCalls,
    modelBreakdown: models(flat),
  };
}
