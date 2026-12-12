import path from 'node:path';
import { sum, models, group } from './totals.mjs';
const day = 86400000,
  hour = 3600000,
  clamp = (n, min, max) => Math.min(max, Math.max(min, Number(n) || 0));
export function quotas(s, all) {
  const q = s?.quota || {},
    pool = { poolKey: 'Codex', family: 'Codex', poolLabel: 'Codex', isAvailable: false },
    weekly = { isOfficial: true };
  for (const w of [q.primary, q.secondary]) {
    if (!w || !Number.isFinite(w.used_percent) || ![300, 10080].includes(w.window_minutes)) continue;
    const end = w.resets_at * 1000,
      used = w.used_percent,
      reset = end ? new Date(end).toISOString() : null;
    if (end && end <= Date.now()) continue;
    const stats = end
      ? sum(all.filter((t) => t.createdAtMs >= end - w.window_minutes * 60000 && t.createdAtMs <= end))
      : null;
    if (w.window_minutes === 10080) {
      Object.assign(weekly, stats, { usedPct: used, remainingPct: 100 - used, resetTime: reset });
      Object.assign(pool, {
        weeklyUsedPct: used,
        weeklyRemainingPct: 100 - used,
        weeklyResetTime: reset,
        cycleWeekly: stats,
      });
    } else
      Object.assign(pool, { usedPct: used, remainingPct: 100 - used, resetTime: reset, cycle5h: stats });
    pool.isAvailable = true;
  }
  const meta = {
    fetchedAtMs: s?.quotaTime || 0,
    hasOfficialData: pool.isAvailable,
    isStale: Date.now() - (s?.quotaTime || 0) > 1800000,
  };
  return { meta, activePool: pool, pools: [pool], weekly };
}
export function workspace(cwd) {
  if (!cwd) return { key: '', name: '未指定项目', path: '', short: '未指定项目' };
  const windows = /^(?:[a-z]:|[\\/]{2})/i.test(cwd) || cwd.includes('\\');
  const api = windows ? path.win32 : path.posix;
  const normalized = api.normalize(cwd.replace(/^\\\\\?\\UNC\\/i, '\\\\').replace(/^\\\\\?\\/, ''));
  const full =
    api.parse(normalized).root === normalized ? normalized : normalized.replace(/[\\/]+$/, '');
  const name = api.basename(full) || full,
    parent = api.basename(api.dirname(full));
  return {
    key: windows ? full.toLowerCase() : full,
    name,
    path: full,
    short: parent ? api.join(parent, name) : full,
  };
}
export function consumption(all, id, params, q, byId) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const now = Date.now(),
    key = params.get('range') || 'today',
    wk = Date.parse(q.weekly.resetTime);
  let startMs = +today,
    endMs = now;
  const spans = { '7d': 7, '14d': 14, '30d': 30 };
  if (key === '24h') startMs = now - day;
  if (spans[key]) startMs -= day * (spans[key] - 1);
  if (key === 'all') startMs = all.reduce((a, b) => Math.min(a, b.createdAtMs), now);
  if (key === 'cycle') startMs = wk ? wk - 7 * day : now - 7 * day;
  if (key === 'custom') {
    startMs = clamp(params.get('startMs'), new Date('2020-01-01').valueOf(), now);
    endMs = clamp(params.get('endMs'), startMs, now);
  }
  const items = all.filter((s) => s.createdAtMs >= startMs && s.createdAtMs <= endMs);
  const set = items.filter((s) => s.id === id);
  const step = endMs - startMs <= 2 * day ? hour : day,
    clock = new Date(startMs);
  if (step === hour) clock.setMinutes(0, 0, 0);
  else clock.setHours(0, 0, 0, 0);
  const buckets = [],
    monthlySeries = [],
    year = today.getFullYear();
  for (let ms = +clock; ms <= endMs && buckets.length < 5000; ms += step) buckets.push([]);
  for (const s of items) buckets[Math.floor((s.createdAtMs - clock) / step)]?.push(s);
  const trendSeries = buckets.map((v, index) => {
    const ms = +clock + index * step,
      d = new Date(ms);
    return {
      ...sum(v),
      index,
      startMs: ms,
      endMs: ms + step,
      granularity: step === hour ? 'hour' : 'day',
      label: step === hour ? d.getHours() + ':00' : d.getMonth() + 1 + '/' + d.getDate(),
      fullLabel: d.toLocaleString('zh-CN'),
      models: models(v),
    };
  });
  for (let i = 0; i < 12; i++) {
    const a = +new Date(year, i, 1),
      b = +new Date(year, i + 1, 1),
      v = all.filter((s) => s.createdAtMs >= a && s.createdAtMs < b);
    monthlySeries.push({
      ...sum(v),
      month: i + 1,
      index: i,
      startMs: a,
      endMs: b,
      year,
      label: i + 1 + '月',
      models: models(v),
    });
  }
  const bucket = (k, v) => ({ name: k, label: k, models: models(v) });
  const projects = new Map(),
    names = new Map(),
    shortNames = new Map();
  for (const item of items) {
    const project = byId.get(item.id).workspace;
    if (projects.has(project.key)) continue;
    projects.set(project.key, project);
    const name = project.name.toLowerCase(),
      short = project.short.toLowerCase();
    names.set(name, (names.get(name) || 0) + 1);
    shortNames.set(short, (shortNames.get(short) || 0) + 1);
  }
  const topWorkspaces = group(
    items,
    (s) => byId.get(s.id).workspace.key,
    (key, v) => {
      const project = projects.get(key);
      let label = project.name;
      if (names.get(label.toLowerCase()) > 1 && project.path)
        label = shortNames.get(project.short.toLowerCase()) === 1 ? project.short : project.path;
      return {
        ...bucket(label, v),
        workspace: label,
        workspaceName: label,
        title: label,
        workspaceKey: key,
        workspacePath: project.path,
        sessionCount: new Set(v.map((x) => x.id)).size,
      };
    }
  ).slice(0, 60);
  const result = {
    selectedRange: {
      key,
      startMs,
      endMs,
      label: {
        today: '今天',
        cycle: '本周期',
        all: '全部',
        custom: '自定义',
        '7d': '7天',
        '14d': '14天',
        '30d': '30天',
        '24h': '1天',
      }[key],
      isFallbackWeek: !wk,
    },
    revision: all.length,
    session: sum(set),
    account: sum(items),
    trendSeries,
    monthlySeries,
    monthlyYear: year,
    topConversations: group(
      items,
      (s) => s.id,
      (k, v) => ({
        ...bucket(k, v),
        cascadeId: k,
        title: v[0].title,
        sourceName: v[0].origin,
        appSource: v[0].origin,
      })
    ).slice(0, 60),
    topWorkspaces,
    sourcesBreakdown: group(
      items,
      (s) => s.origin,
      (k, v) => ({ ...bucket(k, v), source: k, sourceId: k, sourceLabel: k, title: k })
    ),
  };
  return { consumption: result, modelBreakdown: models(items) };
}
