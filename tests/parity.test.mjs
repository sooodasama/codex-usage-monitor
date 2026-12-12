import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { resolveScopedConversation } from '../plugins/codex-usage-monitor/vendor/src/domain/telemetrySelectors.js';
import { sampleSummary } from '../plugins/codex-usage-monitor/vendor/src/domain/stepDiagnostics.js';
import {
  buildConsumptionMarkdownReport,
  buildConsumptionXlsx,
} from '../plugins/codex-usage-monitor/vendor/src/reports/consumptionReport.js';
import { buildStepsXlsx } from '../plugins/codex-usage-monitor/vendor/src/reports/stepsReport.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-parity-'));
process.env.CUM_DATA_DIR = dir;
const { Monitor, parseBuffer } = await import('../plugins/codex-usage-monitor/src/index.mjs');
const db = new DatabaseSync(path.join(dir, 'state_5.sqlite'));
db.exec(
  'CREATE TABLE threads(id TEXT,rollout_path TEXT,title TEXT,cwd TEXT,originator TEXT,agent_role TEXT,creator_account_id TEXT,archived INT,recency_at_ms INTEGER,updated_at_ms INTEGER,model TEXT);CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT);'
);
fs.mkdirSync(path.join(dir, 'sessions'));
const base = Date.now() - 40000;
const line = (ms, type, payload) =>
  JSON.stringify({ type, timestamp: new Date(base + ms).toISOString(), payload }) + '\n';
const record = (ms, id, model = 'gpt-6.3-astra', output_tokens = 320) =>
  line(ms, 'token_usage_record', {
    response_id: id,
    model,
    usage: {
      input_tokens: 20000,
      cached_input_tokens: 16000,
      output_tokens,
      total_tokens: 20000 + output_tokens,
    },
  });
function log(id, n, model, output, offset, done) {
  let text = line(offset, 'event_msg', {
    type: 'task_started',
    turn_id: id,
    model_context_window: 50000,
  });
  for (let i = 0; i < n; i++) {
    const t = offset + i * 5000;
    if (i) text += line(t, 'response_item', { type: 'function_call_output', output: 'ok' });
    text += line(t + 1500, 'event_msg', {
      type: 'item_completed',
      item: { type: 'Reasoning' },
      started_at_ms: base + t + 1000,
      completed_at_ms: base + t + 1500,
    });
    text += record(t + 4000, id + i, model, output);
  }
  if (done)
    text += line(offset + n * 5000, 'event_msg', {
      type: 'task_complete',
      turn_id: id,
      time_to_first_token_ms: 1000,
    });
  fs.writeFileSync(path.join(dir, 'sessions', id + '.jsonl'), text);
}
for (const [id, cwd, model] of [
  ['main', 'C:\\source\\myapp', 'gpt-6.3-astra'],
  ['worker', '\\\\?\\c:\\SOURCE\\myapp\\', 'gpt-5.4'],
]) {
  const file = path.join(dir, 'sessions', id + '.jsonl');
  db.prepare("INSERT INTO threads VALUES(?,?,?,?,'Codex Desktop',?,'owner',0,?,?,?)").run(
    id,
    file,
    id,
    cwd,
    id === 'main' ? null : id,
    base,
    base,
    model
  );
}
db.exec("INSERT INTO thread_spawn_edges VALUES('main','worker')");
log('main', 3, 'gpt-6.3-astra', 320, 0, true);
log('worker', 2, 'gpt-5.4', 320, 7500, false);
const monitor = new Monitor(dir),
  snap = () => monitor.snapshot(new URLSearchParams('range=all&force=1'), 'main');
const initial = snap(),
  locale = { locale: 'zh-CN' };
after(() => {
  monitor.close();
  db.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('hover statistics describe the same five samples as the session', () => {
  const a = initial.activeConversation.aggregated;
  assert.match(sampleSummary(a.speedSummary), /5\/5/);
  assert.equal(a.avgTokPerSec, 80);
  assert.deepEqual(a.ttftSummary, { sampleCount: 5, avgSec: 1 });
  assert.equal(a.latestStreamSec, 3);
  assert.equal(a.sessionCacheHitPct, 80);
});
test('cache discount reaches upstream Excel and Markdown without changing cost', () => {
  const { consumption: c, modelBreakdown: models } = initial;
  assert.equal(c.account.totalTokens, 101600);
  assert.equal(c.account.costUsd.toFixed(4), '0.1912');
  assert.equal(c.account.savedCostUsd.toFixed(4), '0.4368');
  assert.match(buildConsumptionMarkdownReport(c, models, locale), /缓存节省 \$0\.44/);
  // The bundled workbook writer uses uncompressed OOXML entries.
  const xml = Buffer.from(buildConsumptionXlsx(c, models, locale)).toString();
  assert.match(xml, /<v>0\.436(?:8|79)/);
  assert.match(xml, /Codex Desktop/);
});
test('Windows aliases share session counts, separate paths with the same basename stay distinct', () => {
  const { topWorkspaces: w, topConversations: t } = initial.consumption;
  assert.equal(w.length, 1);
  assert.equal(w[0].sessionCount, 2);
  assert.ok(t.length === 2 && t.every((c) => c.sourceName === 'Codex Desktop'));
  db.prepare("UPDATE threads SET cwd=? WHERE id='worker'").run('C:\\copy\\myapp');
  const split = snap().consumption.topWorkspaces;
  assert.equal(new Set(split.map((x) => x.label)).size, 2);
  assert.deepEqual(split.map((x) => x.label).sort(), ['copy\\myapp', 'source\\myapp']);
  assert.equal(new Set(split.map((x) => x.workspaceKey)).size, 2);
  assert.deepEqual(
    split.map((x) => x.sessionCount),
    [1, 1]
  );
});
test('running child supplies current metrics, root scope and context lock remain independent', () => {
  log('worker', 2, 'gpt-5.4', 520, 7500, false);
  const data = snap(),
    { scopedConv: a, ctxAgent } = resolveScopedConversation(data, 'all', 'auto');
  assert.equal(a.activeAgentId, 'worker');
  assert.equal(ctxAgent.agentId, 'worker');
  assert.equal(resolveScopedConversation(data, 'all', 'main').ctxAgent.agentId, 'main');
  assert.equal(resolveScopedConversation(data, 'main').scopedConv.latestTokPerSec, 80);
  assert.equal(a.cascadeId, 'main');
  assert.equal(a.latestTokPerSec, 130);
  assert.equal(a.activeModelLabel, 'gpt-5.4');
  assert.equal(a.latestStepCostUsd, a.recentSteps[0].costUsd);
  assert.equal(a.stepCount, 5);
  assert.equal(a.totalTokens, 102000);
  assert.equal(data.runningConversations.length, 1);
  assert.equal(data.runningConversations[0].runningSubagentCount, 1);
  assert.equal(data.runningConversations[0].isMainRunning, false);
  assert.equal(data.runningConversations[0].subagents[0].latestTokPerSec, 130);
});
test('mark the actual compacted response across reads exactly once and exclude it from timing only', () => {
  const marker = line(15200, 'compacted', { compaction_response_id: 'main2' });
  const file = path.join(dir, 'sessions', 'main.jsonl');
  fs.appendFileSync(
    file,
    marker +
      marker +
      line(15700, 'event_msg', { type: 'task_started', turn_id: 'next' }) +
      record(19700, 'next')
  );
  const a = snap().activeConversation;
  assert.equal(a.compactions, 1);
  assert.deepEqual(
    a.recentSteps.map((x) => x.isCompactionStep),
    [false, true, false, false]
  );
  assert.equal(a.speedSummary.sampleCount, 3);
  assert.equal(a.speedSummary.excludedCount, 0);
  assert.equal(a.ttftSummary.sampleCount, 2);
  assert.equal(a.totalTokens, 4 * 20320);
  assert.equal(a.sessionCostUsd.toFixed(4), '0.2048');
  const xml = Buffer.from(buildStepsXlsx(a.recentSteps, locale)).toString();
  assert.match(xml, /自动压缩/);
  assert.match(xml, /含 1 次压缩/);
});
test('unresolved checkpoints, out-of-order IDs and older marker-only logs', () => {
  const begin = line(0, 'event_msg', { type: 'task_started' });
  const restored = line(100, 'compacted', { latest_token_usage_record: { response_id: 'old' } });
  const exact = line(200, 'compacted', { compaction_response_id: 'later' });
  const legacy = line(300, 'compacted', { message: 'summary' });
  const parse = (text) =>
    parseBuffer(null, Buffer.from(begin + text)).steps.map((s) => s.isCompactionStep);
  assert.deepEqual(parse(restored + record(2000, 'a')), [false]);
  assert.deepEqual(parse(exact + record(2000, 'a') + record(3000, 'later') + record(4000, 'b')), [
    false,
    true,
    false,
  ]);
  assert.deepEqual(parse(legacy + record(2000, 'a') + record(3000, 'b')), [true, false]);
});

const retained = [
  { type: 'message', role: 'developer', content: [{ text: 'retained system instructions' }] },
  { type: 'additional_tools', tools: [{ name: 'mcp_example' }, { name: 'local_tool' }] },
  { type: 'message', role: 'user', content: [{ text: 'retained user input' }] },
  { type: 'compaction', encrypted_content: 'opaque'.repeat(20000) },
];
const saved = (id, output, reasoning) => ({
  response_id: id,
  usage: {
    input_tokens: 240000,
    output_tokens: output,
    reasoning_output_tokens: reasoning,
    total_tokens: 240000 + output,
  },
});
const checkpoint = (id, extra = {}) =>
  line(21000, 'compacted', {
    message: '',
    compaction_response_id: id,
    replacement_history: retained,
    ...extra,
  });
const countAfter = (n) =>
  line(21500, 'event_msg', { type: 'token_count', info: { last_token_usage: { total_tokens: n } } });
test('encrypted checkpoint reserves only the current output, retains messages and preserves the reported total', () => {
  const file = path.join(dir, 'sessions', 'main.jsonl');
  const before = fs.readFileSync(file);
  const isolated = new Monitor(dir);
  const read = () => isolated.snapshot(new URLSearchParams('force=1'), 'main').activeConversation;
  try {
    fs.writeFileSync(
      file,
      line(0, 'event_msg', { type: 'task_started', turn_id: 'a', model_context_window: 258400 }) +
        line(100, 'response_item', { type: 'function_call_output', output: 'discarded result' }) +
        line(2000, 'token_usage_record', saved('first', 1200, 200)) +
        checkpoint('first') +
        countAfter(35000)
    );
    const first = read().context;
    assert.equal(first.checkpointTokens, 1000);
    assert.equal(first.toolResultsTokens, undefined);
    assert.equal(first.totalTokens, 35000);
    fs.appendFileSync(
      file,
      line(20500, 'token_usage_record', saved('second', 4415, 200)) +
        checkpoint('second') +
        countAfter(40693)
    );
    const a = read(),
      c = a.context;
    assert.equal(a.stepCount, 2);
    assert.equal(c.checkpointTokens, 4215);
    assert.equal(c.totalTokens, 40693);
    assert.equal(c.usedPct, (40693 / 258400) * 100);
    assert.equal(c.channelDetails.checkpoint[0].exact, false);
    assert.match(c.channelDetails.checkpoint[0].name, /估算/);
    for (const k of ['systemPromptTokens', 'userInputTokens', 'systemToolsTokens', 'mcpToolsTokens'])
      assert(c[k] > 0);
    const categorized = Object.keys(c).filter(
      (k) => k.endsWith('Tokens') && !['totalTokens', 'limitTokens'].includes(k)
    );
    assert.equal(
      categorized.reduce((sum, k) => sum + c[k], 0),
      c.totalTokens
    );
    assert.doesNotMatch(JSON.stringify(c), /opaque|retained user input|discarded result/);
    fs.appendFileSync(
      file,
      line(22000, 'response_item', { type: 'function_call_output', output: 'x'.repeat(50000) }) +
        countAfter(55000)
    );
    const later = read().context;
    assert.equal(later.checkpointTokens, 4215);
    assert(later.toolResultsTokens > 0);
    assert.equal(later.totalTokens, 55000);
  } finally {
    isolated.close();
    fs.writeFileSync(file, before);
  }
});
test('restored checkpoints use matching embedded usage, ignore unrelated IDs and never measure ciphertext', () => {
  const parse = (text) => parseBuffer(null, Buffer.from(text));
  const exact = parse(checkpoint('id', { latest_token_usage_record: saved('id', 1300, 100) }));
  assert.equal(exact.steps.length, 0);
  assert.equal(exact.ctx.checkpointTokens, 1200);
  assert.equal(
    parse(checkpoint('id', { latest_token_usage_record: saved('other', 1300, 100) })).ctx
      .checkpointTokens,
    0
  );
  assert.equal(parse(checkpoint('id')).ctx.checkpointTokens, 0);
  const text = parse(checkpoint('id', { message: 'summary text' }));
  assert.equal(text.ctx.checkpointTokens, 3);
  assert.equal(text.checkpointBasis, 'text');
});
test('late usage updates only the relevant checkpoint, nested reasoning excluded', () => {
  const state = parseBuffer(null, Buffer.from(checkpoint('old') + checkpoint('current')));
  const update = (id) =>
    parseBuffer(
      state,
      Buffer.from(
        line(22000, 'token_usage_record', {
          response_id: id,
          usage: {
            output_tokens: id === 'old' ? 700 : 500,
            output_tokens_details: { reasoning_tokens: 100 },
            total_tokens: 1700,
          },
        })
      )
    );
  update('current');
  assert.equal(state.ctx.checkpointTokens, 400);
  update('old');
  assert.equal(state.ctx.checkpointTokens, 400);
  assert.equal(state.steps.length, 2);
});
