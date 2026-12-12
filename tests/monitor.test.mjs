import assert from 'node:assert/strict';
import { test, after } from 'node:test';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { zstdCompressSync } from 'node:zlib';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-monitor-test-'));
process.env.CUM_DATA_DIR = tmp;
const { Monitor, parseBuffer, saveSettings, settings } = await import(
  '../plugins/codex-usage-monitor/src/index.mjs'
);
const db = new DatabaseSync(path.join(tmp, 'state_5.sqlite'));
db.exec(
  'CREATE TABLE threads(id TEXT,rollout_path TEXT,title TEXT,cwd TEXT,originator TEXT,agent_role TEXT,creator_account_id TEXT,archived INT,recency_at_ms INTEGER,updated_at_ms INTEGER,model TEXT);CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT);'
);
fs.mkdirSync(path.join(tmp, 'sessions'));
const line = (type, p) =>
  JSON.stringify({ timestamp: new Date().toISOString(), type, payload: p }) + '\n';
const msg = (type, attrs = {}) => line('event_msg', { type, turn_id: 'u', ...attrs });
const record = (n) =>
  line('token_usage_record', {
    response_id: 'res' + n,
    model: 'demo',
    usage: {
      input_tokens: 100,
      cached_input_tokens: 80,
      output_tokens: n,
      reasoning_output_tokens: 4,
      total_tokens: 100 + n,
    },
  });
const turns =
  msg('task_started', { model_context_window: 500 }) +
  line('response_item', {
    type: 'message',
    role: 'user',
    content: [{ text: 'private prompt for local aggregation' }],
  }) +
  msg('item_completed', {
    started_at_ms: 100,
    completed_at_ms: 2100,
    item: { type: 'AgentMessage', phase: 'final_answer' },
    content_token_count: 60,
  }) +
  record(70) +
  msg('token_count', {
    info: { last_token_usage: { total_tokens: 170 }, model_context_window: 500 },
    rate_limits: {
      primary: {
        used_percent: 31,
        window_minutes: 10080,
        resets_at: Math.floor(Date.now() / 1000) + 7200,
      },
    },
  }) +
  msg('task_complete', { duration_ms: 11444, time_to_first_token_ms: 2300 });
function add(id, account, n, text, z = false) {
  const p = path.join(tmp, 'sessions', id + '.jsonl' + (z ? '.zst' : ''));
  fs.writeFileSync(p, z ? zstdCompressSync(Buffer.from(text)) : text);
  db.prepare("INSERT INTO threads VALUES(?,?,?,?,'Codex Desktop',NULL,?,?,?,?,?)").run(
    id,
    p,
    'sample',
    'test',
    account,
    z ? 1 : 0,
    n,
    n,
    'demo'
  );
  return p;
}
const log = add('root', 's', 100, turns);
add('B', 's', 90, record(91));
add('other', 'other', 80, record(800));
add('archive', null, 55, turns, true);
const m = new Monitor(tmp);
const snap = (id = 'root') => m.snapshot(new URLSearchParams('range=all&force=1'), id);
test('completed text speed, TTFT, cache partition and weekly quota in primary', () => {
  let d = snap(),
    a = d.activeConversation;
  assert.equal(a.latestTokPerSec, 30);
  assert.equal(a.latestTtftSec, 2.3);
  assert.equal(a.latestCacheHitPct, 80);
  assert.equal(a.context.usedPct, 34);
  assert.equal(a.totalTokens, 170);
  assert.equal(a.stepCount, 1);
  assert.equal(a.inputTokens, 20);
  assert.equal(a.cacheReadTokens, 80);
  assert.equal(a.outputTokens, 70);
  assert.equal(d.quotas.activePool.weeklyUsedPct, 31);
  assert.equal(d.quotas.activePool.usedPct, undefined);
  assert.equal(d.codex.available, 2);
  assert.equal(d.consumption.account.totalTokens, 361);
  assert.ok(!JSON.stringify(d).includes('private prompt'));
  assert.equal(snap('B').activeConversation.totalTokens, 191);
  assert.equal(snap('unavailable').codex.missing, true);
});
test('partial lines, duplicate ids, append, cancellation and rotation', () => {
  const v = record(13),
    first = v.slice(0, 45);
  fs.appendFileSync(log, msg('task_started') + first);
  assert.equal(snap().activeConversation.isRunning, true);
  fs.appendFileSync(log, v.slice(45) + v + msg('turn_aborted'));
  let a = snap().activeConversation;
  assert.equal(a.isRunning, false);
  assert.equal(a.stepCount, 2);
  assert.equal(a.totalTokens, 283);
  fs.writeFileSync(log, turns);
  assert.equal(snap().activeConversation.stepCount, 1);
});
test('legacy counter, malformed line and explicit estimated price', () => {
  const u = msg('token_count', {
    info: {
      total_token_usage: { total_tokens: 30 },
      last_token_usage: {
        input_tokens: 21,
        cached_input_tokens: 10,
        output_tokens: 9,
        total_tokens: 30,
      },
    },
  });
  const s = parseBuffer(null, Buffer.from('bad line\n' + u + u));
  assert.equal(s.steps.length, 1);
  assert.equal(s.errors, 1);
  saveSettings({ prices: { demo: [10, 1, 20] } });
  assert.deepEqual(settings().prices.demo, [10, 1, 20]);
  assert.equal(snap().activeConversation.sessionCostUsd, (20 * 10 + 80 + 70 * 20) / 1e6);
});
test('opt-in archived zstandard files and agents', () => {
  saveSettings({ includeLegacy: true });
  assert.equal(snap('archive').activeConversation.totalTokens, 170);
  db.exec("INSERT INTO thread_spawn_edges VALUES('root','B')");
  const a = snap().activeConversation;
  assert.equal(a.subagentCount, 1);
  assert.equal(a.aggregated.totalTokens, 361);
});
test('upstream-like request speed, early TTFT, completed TTFT and tool wait excluded', () => {
  let s = null;
  const add = (ms, type, payload) => {
    s = parseBuffer(
      s,
      Buffer.from(
        JSON.stringify({ timestamp: new Date(1700000000000 + ms).toISOString(), type, payload }) + '\n'
      )
    );
  };
  add(0, 'event_msg', { type: 'task_started', turn_id: 't' });
  add(2000, 'event_msg', {
    type: 'item_completed',
    item: { type: 'Reasoning' },
    started_at_ms: 1700000001200,
    completed_at_ms: 1700000002000,
  });
  add(5000, 'token_usage_record', {
    turn_id: 't',
    usage: { total_tokens: 400, input_tokens: 100, output_tokens: 300 },
  });
  assert.equal(s.steps[0].tokPerSec, 60);
  assert.equal(s.steps[0].ttftSec, 1.2);
  add(65000, 'response_item', { type: 'custom_tool_call_output', output: 'ok' });
  add(67000, 'token_usage_record', {
    turn_id: 't',
    usage: { total_tokens: 300, input_tokens: 100, output_tokens: 200 },
  });
  assert.equal(s.steps[1].tokPerSec, 100);
  assert.equal(s.steps[1].ttftSec, null);
  add(68000, 'event_msg', { type: 'task_complete', turn_id: 't', time_to_first_token_ms: 1333 });
  assert.equal(s.steps[0].ttftSec, 1.333);
  assert.equal(s.steps[0].ttftSource, 'native');
});
after(() => {
  m.close();
  db.close();
  if (path.dirname(tmp) === os.tmpdir() && path.basename(tmp).startsWith('codex-monitor-test-'))
    fs.rmSync(tmp, { recursive: true, force: true });
});
