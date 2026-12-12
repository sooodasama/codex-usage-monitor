import { shortId } from '../telemetry/model.mjs';
import { maintenance } from '../updater/maintenance.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { home, settings, fx } from '../services/settings.mjs';
import { price, quote } from '../services/pricing.mjs';
import { ThreadIndex } from '../adapters/thread-index.mjs';
import { fresh, loadLog } from '../telemetry/rollout.mjs';
import { sum } from '../telemetry/totals.mjs';
import { quotas, workspace, consumption } from '../telemetry/consumption.mjs';
import {
  running,
  lastSpeed,
  liveActivity,
  agentIdentity,
  agent,
  aggregateAgents,
} from '../telemetry/agents.mjs';
import { ratio } from './numbers.mjs';

export class Monitor {
  cache = new Map();
  rev = 0;
  last = 0;
  rows = [];
  focusId = '';
  pin = '';
  pending = false;
  constructor(root = home, updates = maintenance) {
    this.updates = updates;
    this.root = root;
    this.index = new ThreadIndex(root);
  }
  refresh(force = false) {
    if (!force && Date.now() - this.last < 900) return;
    const { rows: raw, parents } = this.index.read();
    this.parents = parents;
    const set = settings();
    const account = (
      raw.find((r) => r.id === this.focusId) ||
      raw.find((r) => r.originator === 'Codex Desktop' && !r.archived) ||
      raw[0]
    )?.creator_account_id;
    const withLegacy = !!set.includeLegacy;
    if (this.account !== account || this.legacy !== withLegacy) {
      this.cache.clear();
      this.account = account;
      this.legacy = withLegacy;
      this.rev++;
    }
    const allowed = [path.join(this.root, 'sessions'), path.join(this.root, 'archived_sessions')].map(
      (p) => path.resolve(p).toLowerCase() + path.sep
    );
    this.rows = raw.filter((row) => {
      if (row.creator_account_id !== account && !(withLegacy && !row.creator_account_id && row.archived))
        return false;
      if (!row.creator_account_id && row.archived && !withLegacy && row.id !== this.focusId)
        return false;
      const abs = path.resolve(row.rollout_path.replace(/^\\\\\?\\/, ''));
      if (
        !allowed.some((x) => abs.toLowerCase().startsWith(x)) ||
        (!abs.endsWith('.jsonl') && !abs.endsWith('.jsonl.zst'))
      )
        return false;
      row.rollout_path = abs;
      row.workspace = workspace(row.cwd);
      row.project = row.workspace.name;
      row.title = (row.title || '未命名会话').replace(/[\n\r]+/g, ' ').slice(0, 52);
      row.origin = row.originator === 'Codex Desktop' ? 'Codex Desktop' : row.originator || '旧版 Codex';
      return fs.existsSync(abs);
    });
    const metadata = JSON.stringify(this.rows.map((r) => [r.id, r.cwd, r.title, r.origin, r.model]));
    if (this.metadata !== metadata) {
      this.metadata = metadata;
      this.rev++;
    }
    this.last = Date.now();
    const current = new Set(this.rows.map((r) => r.id));
    for (const k of this.cache.keys())
      if (!current.has(k)) {
        this.cache.delete(k);
        this.rev++;
      }
    for (const row of this.rows) {
      if (row.rollout_path.endsWith('.zst') && row.id !== this.focusId && row.id !== this.pin) continue;
      this.update(row);
    }
    if (withLegacy && !this.pending) {
      this.pending = true;
      const next = () => {
        const r = this.rows.find((x) => !this.cache.has(x.id) && !x.tried);
        if (!r || !this.legacy) {
          this.pending = false;
          return;
        }
        this.update(r, true);
        setTimeout(next, 50).unref();
      };
      setImmediate(next);
    }
  }
  update(row, archive = false) {
    row.tried = true;
    try {
      const prev = this.cache.get(row.id),
        old = prev?.mtime,
        size = prev?.size,
        s = loadLog(row, prev);
      if (prev !== s || old !== s.mtime || size !== s.size) this.rev++;
      if (archive) s.seen.clear();
      this.cache.set(row.id, s);
    } catch {
      this.errors = (this.errors || 0) + 1;
    }
  }
  snapshot(params = new URLSearchParams(), threadId = '', tiny = false) {
    const switched = this.focusId !== (threadId || '');
    this.focusId = threadId || '';
    const known =
      switched &&
      !params.has('force') &&
      this.rows.find(
        (r) => r.id === threadId && r.creator_account_id === this.account && this.cache.has(r.id)
      );
    if (known) {
      // Re-read only the destination and its agents. Keep any pending scan of
      // unrelated log changes for the next regular refresh.
      for (const r of this.rows) if (r === known || this.parents.get(r.id) === known.id) this.update(r);
    } else {
      this.refresh(switched || params.has('force') || this.dirty === true);
      this.dirty = false;
    }
    const settingsNow = settings();
    // Never block a conversation switch on a public exchange-rate request.
    if (!process.env.CUM_DATA_DIR && this.root === home) void fx.refresh(settingsNow);
    const byId = new Map(this.rows.map((r) => [r.id, r]));
    const key = params.get('conversationId') || this.pin || threadId;
    const row = key
      ? byId.get(key)
      : threadId === null
        ? null
        : this.rows.find(
            (x) => !x.archived && !this.parents.get(x.id) && x.origin === 'Codex Desktop'
          ) || this.rows[0];
    if (row && !this.cache.has(row.id)) this.update(row);
    const selected = row || { id: '', title: threadId === null ? '未选择本机会话' : '未找到本机会话' };
    const { cloudStatus, table } = this.updates.current();
    const envKey = JSON.stringify([this.rev, settingsNow.prices, cloudStatus.catalogVersion]);
    if (this.env !== envKey) {
      this.env = envKey;
      this.ledger = new Map();
      this.all = [];
      const quotes = new Map();
      for (const r of this.rows) {
        const state = this.cache.get(r.id);
        if (!state) continue;
        const a = state.steps.map((e) => {
          const step =
            e.modelLabel === 'Codex' && r.model
              ? { ...e, modelLabel: r.model, modelShort: shortId(r.model), modelUpstream: r.model }
              : e;
          return {
            ...price(step, settingsNow, quotes, table),
            project: r.project,
            origin: r.origin,
            title: r.title,
            id: r.id,
          };
        });
        this.ledger.set(r.id, a);
        if (!state.fork) for (const it of a) this.all.push(it);
      }
      this.slices = new Map();
    }
    const rows = this.rows.filter((x) => this.cache.has(x.id)),
      s = this.cache.get(selected.id) || fresh();
    const calls = this.ledger.get(selected.id) || [];
    const root = agent(selected, s, calls, 0, settingsNow.language);
    const families = new Map();
    for (const r of rows) {
      const parent = this.parents.get(r.id);
      if (!parent) continue;
      if (!families.has(parent)) families.set(parent, []);
      families.get(parent).push(r);
    }
    const children = (families.get(selected.id) || []).map((r, i) =>
      agent(r, this.cache.get(r.id), this.ledger.get(r.id) || [], i + 1, settingsNow.language)
    );
    const agents = [root, ...children],
      recentSteps = agents
        .flatMap((a) => a.recentSteps)
        .sort((a, b) => b.createdAtMs - a.createdAtMs)
        .slice(0, 1200);
    const flat = agents.flatMap((a) => this.ledger.get(a.cascadeId) || []);
    const aggregated = aggregateAgents(agents, flat, recentSteps);
    const activeConversation = {
      ...root,
      agents,
      aggregated,
      subagentCount: children.length,
      hasSubagents: !!children.length,
      totalStepsAllAgents: flat.length,
    };
    const conversations = rows.map((r) => {
      const z = this.cache.get(r.id),
        list = this.ledger.get(r.id) || [];
      return {
        cascadeId: r.id,
        title: r.title,
        isRunning: running(z),
        stepCount: list.length,
        totalStepCount: list.length,
        lastModifiedMs: z.lastActivity || r.updated_at_ms,
        contextUsedPct: ratio(z.used, z.limit),
        sessionCostUsd: sum(list).costUsd,
        latestTokPerSec: lastSpeed(list),
        activeModelLabel: z.model || r.model,
        subagentCount: 0,
      };
    });
    const summaries = new Map(conversations.map((x) => [x.cascadeId, x])),
      runningConversations = [];
    for (const x of conversations) {
      if (summaries.has(this.parents.get(x.cascadeId))) continue;
      const members = families.get(x.cascadeId) || [];
      x.subagentCount = members.length;
      x.totalStepCount = x.stepCount + members.reduce((n, r) => n + summaries.get(r.id).stepCount, 0);
      const runningSubagentCount = members.filter((r) => summaries.get(r.id).isRunning).length;
      if (!x.isRunning && !runningSubagentCount) continue;
      const subagents = members.map((r, i) => {
        const child = summaries.get(r.id);
        return {
          ...child,
          ...agentIdentity(r, i + 1),
          liveActivity: child.isRunning
            ? liveActivity(r, this.cache.get(r.id), child.activeModelLabel)
            : null,
        };
      });
      runningConversations.push({
        ...x,
        isMainRunning: x.isRunning,
        isRunning: true,
        isCurrentSelected: x.cascadeId === selected.id,
        mainActivity: x.isRunning
          ? liveActivity(byId.get(x.cascadeId), this.cache.get(x.cascadeId), x.activeModelLabel)
          : null,
        runningSubagentCount,
        subagents,
      });
    }
    const lastLimit = rows
      .filter((r) => r.creator_account_id === this.account)
      .map((r) => this.cache.get(r.id))
      .filter((s) => s.quotaTime)
      .sort((a, b) => b.quotaTime - a.quotaTime)[0];
    const q = quotas(lastLimit, this.all),
      plan = String(lastLimit?.quota?.plan_type || 'Codex');
    const slice = [
      selected.id,
      params.get('range'),
      params.get('startMs'),
      params.get('endMs'),
      Math.floor(Date.now() / 60000),
    ].join('/');
    if (!tiny && !this.slices.has(slice)) {
      if (this.slices.size > 14) this.slices.clear();
      this.slices.set(slice, consumption(this.all, selected.id, params, q, byId));
    }
    const base = {
      ok: true,
      hostPlatform: 'win32',
      settings: settingsNow,
      account: { tierName: plan, planName: plan, totalConversations: rows.length, status: 'ready' },
      runningConversations,
      conversations,
      activeConversation,
      cloudStatus,
      quotas: q,
      generatedAtMs: Date.now(),
      fxStatus: fx.current(),
      codex: {
        bound: !!threadId,
        missing: !!key && !row,
        turn: root.turnCount,
        updated: s.lastActivity,
        errors: s.errors,
        compactions: s.compactions,
        available: rows.length,
        expected: this.rows.length,
        pending: this.pending,
        priceMissing: aggregated.unpricedCalls,
        quote: quote(aggregated.activeModelLabel, settingsNow.prices, table),
        mode:
          threadId && key === threadId
            ? '当前会话'
            : key
              ? '锁定会话'
              : threadId === null
                ? '未选择会话'
                : '最近活跃',
        aborted: s.turn?.status === 'aborted',
        history: tiny
          ? []
          : s.turns
              .slice(-250)
              .reverse()
              .map((t) => ({
                n: t.idx,
                ms: t.duration,
                ttft: t.ttft,
                status: t.status,
                ts: t.start,
                speed: t.speed ? (1000 * t.speed.chars) / t.speed.ms : null,
              })),
      },
    };
    if (tiny) {
      base.conversations = conversations.slice(0, 2);
      for (const a of [...agents, aggregated, activeConversation])
        a.recentSteps = a.recentSteps.slice(0, 25);
      return base;
    }
    return { ...base, ...this.slices.get(slice) };
  }
  close() {
    this.legacy = false;
    this.index.close();
  }
}
