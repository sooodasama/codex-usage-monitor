import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
const { chromium } = createRequire(import.meta.url)('playwright');
import os from 'node:os';
import { spawnSync } from 'node:child_process';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-demo-'));
const src = path.resolve('plugins/codex-usage-monitor');
const images = path.resolve('docs/images');
fs.mkdirSync(images, { recursive: true });
process.env.CODEX_HOME = dir;
process.env.CUM_DATA_DIR = dir;
const { Monitor, saveSettings } = await import(pathToFileURL(path.join(src, 'src/index.mjs')));
fs.mkdirSync(path.join(dir, 'sessions'));
const db = new DatabaseSync(path.join(dir, 'state_5.sqlite'));
db.exec(
  'CREATE TABLE threads(id TEXT,rollout_path TEXT,title TEXT,cwd TEXT,originator TEXT,agent_role TEXT,creator_account_id TEXT,archived INT,recency_at_ms INTEGER,updated_at_ms INTEGER,model TEXT);CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT)'
);
const now = Date.now(),
  t0 = now - 48000;
const [a, b, c] = ['1', '2', '3'].map((x) => x.repeat(8) + '-1111-4111-8111-' + x.repeat(12));
for (const [tid, n, ago, role, model] of [
  [a, 7, 0, null, 'gpt-6.3-astra'],
  [b, 6, 150, 'worker', 'gpt-5.4'],
  [c, 1, 106 * 86400000, null, 'gpt-6.2-sol'],
  ...[5, 14, 8, 4, 10, 2].map((count, i) => [
    String(i + 4).repeat(8) + '-1111-4111-8111-' + String(i + 4).repeat(12),
    count,
    (i + 1) * 86400000,
    null,
    i % 2 ? 'gpt-5.4' : 'gpt-6.3-astra',
  ]),
]) {
  const file = path.join(dir, 'sessions', tid + '.jsonl');
  let out = '';
  function add(t, type, d) {
    out +=
      JSON.stringify({
        type,
        timestamp: new Date(t0 + t - ago).toISOString(),
        payload: { turn_id: 'T', ...d },
      }) + '\n';
  }
  add(0, 'turn_context', { model });
  add(0, 'event_msg', { type: 'task_started', model_context_window: 50000 });
  add(30, 'response_item', { type: 'message', role: 'user', content: [{ text: 'Review mockup' }] });
  add(33, 'response_item', { type: 'message', role: 'developer', content: [{ text: 'test system' }] });
  for (let i = 0; i < n; i++) {
    let off = i * 5000;
    add(off + 1500, 'event_msg', {
      type: 'item_completed',
      started_at_ms: t0 + off + 1000 - ago,
      completed_at_ms: t0 + off + 1500 - ago,
      item: { type: 'Reasoning' },
    });
    const output = (tid === b ? 520 : 320) + (i === n - 1 ? 0 : [55, -65, 90, -30, 160][i % 5]);
    add(off + 4000, 'token_usage_record', {
      response_id: 'r' + i,
      model,
      usage: {
        input_tokens: 20000,
        cached_input_tokens: 16000,
        output_tokens: output,
        reasoning_output_tokens: 100,
        total_tokens: 20000 + output,
      },
    });
    add(off + 4000, 'event_msg', {
      type: 'token_count',
      info: {
        last_token_usage: {
          input_tokens: 20000,
          cached_input_tokens: 16000,
          output_tokens: output,
          total_tokens: 20000 + output,
        },
      },
      rate_limits: {
        primary: { used_percent: 32, window_minutes: 300, resets_at: Math.round(now / 1000 + 7200) },
        secondary: {
          used_percent: 12,
          window_minutes: 10080,
          resets_at: Math.round(now / 1000 + 360000),
        },
      },
    });
    if (tid === a && i === 1)
      add(off + 4420, 'compacted', {
        compaction_response_id: 'r1',
        replacement_history: [
          { type: 'message', role: 'user', content: [{ text: 'Review mockups. '.repeat(90) }] },
          { type: 'message', role: 'developer', content: [{ text: 'Example. '.repeat(250) }] },
          {
            type: 'additional_tools',
            tools: [{ name: 'mcp_example', description: 'UI testing. '.repeat(170) }],
          },
          { type: 'compaction', encrypted_content: 'opaque' },
        ],
      });
    if (i + 1 < n)
      add(off + 5000, 'response_item', {
        type: 'function_call_output',
        output: 'dummy test tool output',
      });
  }
  if (tid !== b)
    add(n * 5000, 'event_msg', {
      type: 'task_complete',
      duration_ms: n * 5000,
      time_to_first_token_ms: 1000,
    });
  fs.writeFileSync(file, out);
  db.prepare(
    "INSERT INTO threads VALUES(?,?,?,'codex-usage-monitor','Codex Desktop',?,'owner',0,?,?,?)"
  ).run(tid, file, 'Demo ' + tid[0], role, t0 - ago, t0 - ago, model);
}
db.prepare('INSERT INTO thread_spawn_edges VALUES(?,?)').run(a, b);
fs.writeFileSync(
  path.join(dir, 'fx_rates_cache.json'),
  JSON.stringify({
    base: 'USD',
    source: 'frankfurter',
    date: '2026-12-11',
    rates: { CNY: 6.6806 },
    fetchedAtMs: Date.now(),
  })
);
const m = new Monitor();
let demoVersion = false;
const browser = await chromium.launch({ headless: true, executablePath: process.env.PWEXE });
const errors = [];
async function load(mode) {
  const p = await browser.newPage({
    viewport: { width: mode === 'capsule' ? 320 : 540, height: mode === 'capsule' ? 28 : 608 },
    deviceScaleFactor: 1.5,
  });
  p.setDefaultTimeout(1800);
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 150)));
  p.on('console', (e) => {
    if (e.type() === 'error') errors.push(e.text().slice(0, 140));
  });
  await p.exposeFunction('runTest', ({ path: u, body }) => {
    const { pathname, searchParams } = new URL(u, 'https://test.invalid');
    if (pathname === '/api/telemetry') {
      const data = m.snapshot(searchParams, a, mode === 'capsule');
      if (demoVersion)
        Object.assign(data.cloudStatus, {
          configured: true,
          managed: true,
          installMode: 'zip',
          statusNote: '',
          latestPluginVersion: '0.4.3',
          updateAvailable: true,
        });
      return data;
    }
    if (pathname === '/api/settings') return { ok: true, settings: saveSettings(body) };
    throw Error('unhandled ' + pathname);
  });
  await p.addInitScript((s) => {
    window.__surface = s;
    window.__localTest = window.runTest;
  }, mode);
  await p.goto(pathToFileURL(path.join(src, 'panel.html')).href);
  await p.waitForFunction(() => window.monitorData?.()?.activeConversation?.stepCount === 7);
  return p;
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  const cap = await load('capsule');
  const panel = await load('panel');
  const change = (which, payload) => which.evaluate((pl) => window.setMonitorMode(pl), payload);
  const view = async (k) => {
    await change(panel, { kind: 'panel', view: k });
    await wait(360);
  };

  const refresh = async (patch) => {
    saveSettings(patch);
    await Promise.all([panel, cap].map((p) => p.evaluate(() => window.refreshMonitor())));
    await wait(500);
  };
  for (const language of ['zh-CN', 'en-US']) {
    const key = language.slice(0, 2);
    db.prepare('UPDATE threads SET title = ? || substr(id, 1, 1)').run(
      key === 'zh' ? '示例会话 ' : 'Demo chat '
    );
    m.refresh(true);
    await refresh({ language });
    await view('overview');
    await panel
      .locator('.wm-popover-panel .ctx-panel:visible')
      .first()
      .screenshot({ path: path.join(images, 'context-' + key + '.png') });
    await panel.screenshot({ path: path.join(images, 'overview-' + key + '.png') });
    await cap.screenshot({ path: path.join(images, 'bar-' + key + '.png') });
    for (const tab of ['consumption', 'steps', 'settings']) {
      await view(tab);
      if (tab === 'settings') {
        await panel
          .getByText(key === 'zh' ? '结构' : 'Structure', { exact: true })
          .filter({ visible: true })
          .first()
          .click();
        await panel.mouse.move(0, 0);
        await wait(360);
      }
      if (tab === 'consumption') {
        await panel
          .getByText(key === 'zh' ? '7天' : '7d', { exact: true })
          .filter({ visible: true })
          .first()
          .click();
        await panel.mouse.move(0, 0);
        await wait(650);
      }
      await panel.screenshot({ path: path.join(images, tab + '-' + key + '.png') });
    }
    demoVersion = true;
    await refresh({ language });
    await view('settings');
    await panel
      .getByText(key === 'zh' ? '常规' : 'General', { exact: true })
      .filter({ visible: true })
      .first()
      .click();
    await panel.mouse.move(0, 0);
    const update = panel.locator('.wm-popover-panel .cloud-actions-row:visible').first();
    await update.scrollIntoViewIfNeeded();
    await wait(250);
    await panel.screenshot({ path: path.join(images, 'updates-' + key + '.png') });
    demoVersion = false;
  }
  if (process.argv.includes('--motion')) {
    let frame = 0;
    for (const slot of ['tps', 'ttft']) {
      await change(panel, { kind: 'peek', slot, sequence: frame + 1, center: 200, moving: frame > 0 });
      for (let i = 0; i < 20; i++) {
        const image = await panel.screenshot();
        fs.writeFileSync(path.join(dir, String(frame++).padStart(3, '0') + '.png'), image);
        await wait(30);
      }
    }
    const result = spawnSync(
      'ffmpeg',
      [
        '-loglevel',
        'error',
        '-y',
        '-framerate',
        '13',
        '-i',
        path.join(dir, '%03d.png'),
        '-filter_complex',
        'crop=810:148:0:0,split[a][b];[a]palettegen[p];[b][p]paletteuse',
        '-loop',
        '0',
        path.join(images, 'motion.gif'),
      ],
      { windowsHide: true, stdio: 'inherit' }
    );
    if (result.status !== 0) throw Error('FFmpeg is required for --motion');
  }
  if (errors.length) throw Error(errors.join('\n'));
} finally {
  m.close();
  db.close();
  await browser.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
