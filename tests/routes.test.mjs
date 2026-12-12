// Start an isolated desktop backend with two idle threads. Only navigation changes.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { createRequire } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { localThread } from '../plugins/codex-usage-monitor/src/services/watch.mjs';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const [a, b] = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
assert.equal(localThread('/local/' + a + '?tab=1'), a);
assert.equal(localThread('/thread/' + b + '/details'), b);
assert.equal(localThread('/settings?target=/local/' + a), null);
assert.equal(localThread('/local/' + b + 'junk'), null);
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-routing-'));
fs.mkdirSync(path.join(root, 'sessions'));
const db = new DatabaseSync(path.join(root, 'state_5.sqlite'));
db.exec(
  'CREATE TABLE threads(id TEXT,rollout_path TEXT,title TEXT,cwd TEXT,originator TEXT,agent_role TEXT,creator_account_id TEXT,archived INT,recency_at_ms INTEGER,updated_at_ms INTEGER,model TEXT);CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT)'
);
const start = Date.now() - 40000;
for (const [id, token, input, stamp] of [
  [a, 200, 1700, 200],
  [b, 320, 3430, 100],
]) {
  const log = path.join(root, 'sessions', id + '.jsonl');
  const line = (ms, type, payload) =>
    JSON.stringify({
      timestamp: new Date(start + ms).toISOString(),
      type,
      payload: { ...payload, turn_id: 't' },
    }) + '\n';
  fs.writeFileSync(
    log,
    line(0, 'event_msg', { type: 'task_started', model_context_window: 5000 }) +
      line(4000, 'token_usage_record', {
        response_id: 'r',
        model: id === a ? 'gpt-test-a' : 'gpt-test-b',
        usage: { input_tokens: input, output_tokens: token, total_tokens: input + token },
      }) +
      line(4000, 'event_msg', {
        type: 'token_count',
        rate_limits: {
          primary: { used_percent: 32, window_minutes: 300 },
          secondary: { used_percent: 12, window_minutes: 10080 },
        },
      }) +
      line(4001, 'event_msg', {
        type: 'task_complete',
        duration_ms: 4001,
        time_to_first_token_ms: token * 10,
      })
  );
  db.prepare(
    "INSERT INTO threads VALUES(?,?,?,'desktop','Codex Desktop',NULL,'owner',0,?,?,'test')"
  ).run(id, log, 'Thread ' + id[0], stamp, stamp);
}
db.close();
const global = new DatabaseSync(path.join(root, '.codex-global-state.sqlite'));
global.exec(
  'CREATE TABLE settings(scope TEXT,key TEXT,value TEXT,PRIMARY KEY(scope,key)) WITHOUT ROWID'
);
const navigate = (id) =>
  global
    .prepare(
      "INSERT OR REPLACE INTO settings VALUES('electron-owner-atoms:test','desktop-last-route-v1',?)"
    )
    .run(JSON.stringify(id === a ? '/local/' + id : { route: id ? '/local/' + id : '/' }));
navigate(b);
fs.writeFileSync(
  path.join(root, 'fx_rates_cache.json'),
  JSON.stringify({
    base: 'USD',
    source: 'frankfurter',
    date: '2026-01-02',
    rates: { CNY: 6.6806, EUR: 0.91 },
    fetchedAtMs: Date.now(),
  })
);
const proc = spawn(
  process.execPath,
  [
    '--no-warnings',
    fileURLToPath(new URL('../plugins/codex-usage-monitor/server.mjs', import.meta.url)),
    '--desktop',
  ],
  {
    windowsHide: true,
    env: { ...process.env, CODEX_HOME: root, CUM_DATA_DIR: root },
    stdio: ['pipe', 'pipe', 'inherit'],
  }
);
const pending = new Map(),
  notices = [],
  pages = [];
let sequence = 0,
  browser;
const rpc = (params) =>
  new Promise((resolve, reject) => {
    const id = ++sequence;
    const timeout = setTimeout(() => reject(Error('RPC timeout')), 4000);
    pending.set(id, (m) => {
      clearTimeout(timeout);
      m.error ? reject(Error(m.error.message)) : resolve(m.result);
    });
    proc.stdin.write(JSON.stringify({ id, method: 'panel', params }) + '\n');
  });
createInterface({ input: proc.stdout }).on('line', (line) => {
  const m = JSON.parse(line);
  if (m.id) {
    pending.get(m.id)?.(m);
    pending.delete(m.id);
    return;
  }
  notices.push(m);
  for (const p of pages)
    void p
      .evaluate(
        (x) => window.recvTest(x),
        m.method === 'preferencesChanged' ? { method: 'usageChanged' } : m
      )
      .catch(() => {});
});
async function change(id) {
  const count = notices.length;
  navigate(id);
  for (let n = 0; n < 90; n++) {
    if (notices.slice(count).some((m) => m.method === 'routeChanged' && m.params.thread === id)) return;
    await wait(20);
  }
  throw Error('Did not observe route change');
}
try {
  const read = (mode = 'capsule', pin = '', stale = a) =>
    rpc({ path: '/api/telemetry?conversationId=' + stale, mode, pin });
  assert.equal((await read()).activeConversation.cascadeId, b);
  await change(a);
  assert.equal((await read('panel', '', b)).activeConversation.cascadeId, a);
  await change(b);
  assert.equal((await read()).activeConversation.cascadeId, b);
  await read('panel', a);
  assert.equal((await read()).activeConversation.cascadeId, a);
  await change(null);
  assert.equal((await read()).activeConversation.cascadeId, a);
  await read('panel', '');
  assert.equal((await read()).activeConversation.cascadeId, '');
  await change(a);
  console.log('PASS selection, stale URL, manual lock, unlock and no active chat');
  if (process.env.PWEXE) {
    const { chromium } = createRequire(import.meta.url)(process.env.PWLIB || 'playwright');
    browser = await chromium.launch({ headless: true, executablePath: process.env.PWEXE });
    const failed = [];
    let mockCloud = null,
      upgradeClicks = 0;
    for (const surface of ['capsule', 'panel']) {
      const p = await browser.newPage({
        viewport: { width: 540, height: surface === 'panel' ? 608 : 28 },
      });
      p.setDefaultTimeout(2500);
      p.on('pageerror', (err) => failed.push(err.message));
      await p.exposeFunction('sendTest', async (params) => {
        if (mockCloud && params.path === '/api/plugin-update') {
          upgradeClicks++;
          mockCloud = {
            ...mockCloud,
            updateAvailable: false,
            pendingVersion: '0.9.0',
            statusNote: 'v0.9.0 已安装',
          };
          return { ok: true, restarting: false, cloudStatus: mockCloud };
        }
        try {
          const r = await rpc(params);
          if (mockCloud && params.path.startsWith('/api/telemetry')) r.cloudStatus = mockCloud;
          return r;
        } catch (e) {
          failed.push(params.path);
          throw e;
        }
      });
      await p.addInitScript((surface) => {
        window.__surface = surface;
        window.chrome.webview = {
          addEventListener: (_, fn) => (window.recvTest = (data) => fn({ data })),
          postMessage: async (m) => {
            if (m.method === 'panel')
              window.recvTest({ id: m.id, result: await window.sendTest(m.params) });
            if (m.method === 'resize') window.lastResize = m.params;
            if (m.method === 'hoverFrame') (window.hoverFrames ??= []).push(m.params);
          },
        };
      }, surface);
      await p.goto(new URL('../plugins/codex-usage-monitor/panel.html', import.meta.url).href);
      await p.waitForFunction(
        (id) =>
          window.monitorParts?.telemetryStore.getState().telemetry?.activeConversation?.cascadeId === id,
        a
      );
      pages.push(p);
    }
    const [cap, panel] = pages;
    const check = async (id, tps, pct) => {
      await Promise.all(
        pages.map((p) =>
          p.waitForFunction((id) => {
            const state = window.monitorParts.telemetryStore.getState();
            return (
              state.hostRouteConversationId === id &&
              state.telemetry?.activeConversation?.cascadeId === id
            );
          }, id)
        )
      );
      await cap.waitForFunction(
        ([tps, pct]) => {
          const root = window.localOverlay.capsuleShadow;
          const label = (k) =>
            root.querySelector('[data-metric=' + k + '] [aria-label]')?.getAttribute('aria-label');
          return label('tps')?.startsWith(tps) && label('context')?.includes(pct);
        },
        [tps, pct]
      );
    };
    await check(a, '50', '38%');
    await panel.evaluate(() => {
      const root = window.localOverlay.portalShadow;
      window.motion = [];
      root.addEventListener('animationstart', (e) =>
        window.motion.push([e.target.className, e.animationName])
      );
      root.addEventListener('transitionend', (e) =>
        window.motion.push([e.target.className, e.propertyName, e.elapsedTime])
      );
      window.setMonitorMode({ kind: 'peek', slot: 'tps', center: 150, sequence: 1 });
    });
    await wait(250);
    assert(
      await panel.evaluate(() =>
        window.motion.some(
          ([el, name]) => String(el).includes('wm-hover-tip') && name.startsWith('anim-modern-pop-in')
        )
      )
    );
    const then = Date.now();
    await change(b);
    await check(b, '80', '75%');
    console.log('A -> B, idle logs, selection to rendered labels', Date.now() - then, 'ms');
    await panel.waitForFunction(() =>
      window.localOverlay.portalShadow.querySelector('.wm-hover-tip')?.innerText.includes('80')
    );
    for (const [sequence, slot, center] of [
      [2, 'context', 31],
      [3, 'multi', 230],
      [4, 'ttft', 85],
    ]) {
      await panel.evaluate((payload) => window.setMonitorMode(payload), {
        kind: 'peek',
        slot,
        center,
        sequence,
        moving: true,
      });
      await panel.waitForFunction(
        (n) => window.hoverFrames?.some((f) => f.sequence === n && f.progress === 1),
        sequence
      );
      assert(
        await panel.evaluate(
          (n) => window.hoverFrames.some((f) => f.sequence === n && f.progress > 0 && f.progress < 1),
          sequence
        )
      );
      await wait(80);
    }
    const swaps = await panel.evaluate(() =>
      window.motion.filter(
        ([el, key, duration]) =>
          String(el).includes('is-content-entering') && key === 'transform' && duration === 0.2
      )
    );
    assert(swaps.length >= 3, JSON.stringify(await panel.evaluate(() => window.motion)).slice(-700));
    await panel.evaluate(() => window.setMonitorMode({ kind: 'retract', sequence: 5 }));
    await panel.waitForFunction(() =>
      window.hoverFrames.some((f) => f.sequence === 5 && f.progress > 0 && f.progress < 1)
    );
    await panel.evaluate(() =>
      window.setMonitorMode({ kind: 'peek', slot: 'context', sequence: 6, center: 31 })
    );
    await wait(280);
    assert(
      await panel.evaluate(
        () => window.localOverlay.isHoverOpen() && !window.localOverlay.panels.elements.hoverTipEl.hidden
      )
    );
    await panel.evaluate(() => window.setMonitorMode({ kind: 'retract', sequence: 7 }));
    await panel.waitForFunction(
      () =>
        window.hoverFrames.some((f) => f.sequence === 7 && f.progress === 1) &&
        window.localOverlay.panels.elements.hoverTipEl.hidden
    );
    console.log(
      'PASS hover entry, directional transitions, multi handoff, animated retract and rapid re-entry'
    );
    await panel.evaluate(() => window.setMonitorMode({ kind: 'panel', view: 'overview' }));
    await wait(280);
    await change(a);
    await check(a, '50', '38%');
    await panel.waitForFunction(() =>
      window.localOverlay.portalShadow.querySelector('.wm-popover-panel')?.innerText.includes('Thread 1')
    );
    await change(b);
    await change(a);
    await change(b);
    await check(b, '80', '75%');
    await wait(350);
    await check(b, '80', '75%');
    console.log('PASS capsule, tooltip, expanded panel and rapid B -> A -> B');
    const quote = await rpc({ path: '/api/fx-sync', body: {} });
    assert.equal(quote.fxStatus.rates.CNY, 6.6806);
    const hero = panel.locator('.wm-popover-panel .cons-hero-cost');
    const secondary = panel.locator('.wm-popover-panel .cons-hero-cost + span');
    const changeRates = async (body) => {
      await rpc({ path: '/api/settings', body });
      await panel.evaluate(() => window.refreshMonitor());
    };
    await panel.evaluate(() => window.setMonitorMode({ kind: 'panel', view: 'consumption' }));
    await hero.waitFor();
    await wait(250);
    assert.equal(await hero.innerText(), '未计价');
    await changeRates({ prices: { 'gpt-test-a': [1000, 0, 0] } });
    await wait(240);
    assert.equal(await hero.innerText(), '部分 $1.70');
    await changeRates({ prices: { 'gpt-test-a': [1000, 0, 0], 'gpt-test-b': [1000, 0, 0] } });
    await wait(240);
    assert.equal(await hero.innerText(), '$5.13');
    assert.match(await secondary.innerText(), /¥34/);
    assert.match(await secondary.getAttribute('title'), /6\.6806 CNY.*Frankfurter.*2026-01-02/);
    await changeRates({ displayCurrency: 'EUR' });
    await wait(240);
    assert.match(await secondary.innerText(), /€4\.7/);
    await changeRates({ displayCurrency: 'USD' });
    await wait(240);
    assert(await secondary.isHidden());
    await changeRates({
      displayCurrency: 'auto',
      topbarCapsuleSlots: ['cost', 'session_cost', 'context'],
    });
    await cap.waitForFunction(() =>
      ['cost', 'session_cost'].every(
        (k) =>
          window.localOverlay.capsuleShadow.querySelector('[data-metric=' + k + '] [data-od-value]')
            ?.dataset.odValue === '$3.43'
      )
    );
    await panel.evaluate(() => window.setMonitorMode({ kind: 'peek', slot: 'cost' }));
    await panel.waitForFunction(() =>
      window.localOverlay.panels.elements.hoverTipEl.innerText.includes('$3.43')
    );
    await panel.evaluate(() => window.setMonitorMode({ kind: 'panel', view: 'settings' }));
    await panel.waitForFunction(() =>
      window.localOverlay.portalShadow.querySelector('.wm-popover-panel')?.innerText.includes('6.68')
    );
    await changeRates({ topbarCapsuleSlots: ['tps', 'ttft', 'context'] });
    await cap.waitForFunction(
      () => window.localOverlay.capsuleShadow.querySelector('[data-metric]')?.dataset.metric === 'tps'
    );
    console.log('PASS unpriced, partial and priced USD, CNY, rate attribution, EUR and USD only');
    await panel.evaluate(() =>
      window.monitorParts.uiStore.setState(
        { activeView: 'settings', settingsSubTab: 'structure' },
        { sync: true }
      )
    );
    const layout = panel.locator('.wm-popover-panel');
    const preview = layout.locator('.capsule-preview-widget');
    const tab = async (key) => {
      await layout.locator('[data-structure-tab=' + key + ']').click();
      await wait(80);
    };
    for (const key of ['hover', 'overview', 'steps', 'mount']) {
      await tab(key);
      const text = await layout.innerText();
      assert.doesNotMatch(text, /Carbon|Flash|Google AI|Gemini|Antigravity|打开 IDE|安全审查/i);
      if (key === 'hover' || key === 'overview') assert.match(text, /75%/);
      if (key === 'steps') {
        assert.match(text, /gpt-test-b/);
        await change(a);
        await panel.waitForFunction(() =>
          window.localOverlay.portalShadow
            .querySelector('.settings-structure-stack')
            ?.innerText.includes('gpt-test-a')
        );
      }
    }
    const from = await preview.locator('[data-metric=tps]').boundingBox();
    const to = await preview.locator('[data-metric=context]').boundingBox();
    await panel.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await panel.mouse.down();
    await panel.mouse.move(to.x + to.width - 2, to.y + to.height / 2, { steps: 12 });
    await panel.mouse.up();
    await panel.mouse.move(15, 50);
    await wait(390);
    await cap.waitForFunction(
      () => window.localOverlay.capsuleShadow.querySelector('[data-metric]').dataset.metric === 'ttft'
    );
    const persisted = () => JSON.parse(fs.readFileSync(path.join(root, 'preferences.json'), 'utf8'));
    assert.deepEqual(persisted().topbarCapsuleSlots, ['ttft', 'context', 'tps']);
    for (const enabled of [false, true]) {
      await layout
        .locator('.settings-inline-row')
        .filter({ hasText: '显示标题栏监控' })
        .getByText(enabled ? '开启' : '关闭', { exact: true })
        .click();
      await cap.waitForFunction(
        (on) =>
          window.monitorData().settings.enableWindowOverlay === on && window.lastResize?.enabled === on,
        enabled
      );
      assert.equal(persisted().enableWindowOverlay, enabled);
    }
    console.log(
      'PASS live previews, cross-thread model, drag reorder, persisted off/on and secondary surface refresh'
    );
    for (const [key, label] of [
      ['gemini_5h', '68%'],
      ['gemini_weekly', '88%'],
    ]) {
      await layout.locator('[data-canvas-add=topbar-slot]').click();
      const menu = layout.locator('.canvas-menu-options:visible');
      const text = await menu.innerText();
      assert.doesNotMatch(text, /Gemini|Claude|Argon|Carbon/);
      assert.match(text, /Codex/);
      await menu.locator('[data-value=' + key + ']').click();
      await cap.waitForFunction(
        ([key, label]) =>
          window.localOverlay.capsuleShadow
            .querySelector('[data-metric=' + key + '] [aria-label]')
            ?.ariaLabel?.includes(label),
        [key, label]
      );
    }
    console.log('PASS add Codex 5h / weekly metrics to the 5-slot title bar');
    const checkpoint = {
      type: 'compacted',
      timestamp: new Date().toISOString(),
      payload: {
        compaction_response_id: 'r',
        message: '',
        replacement_history: [
          { type: 'message', role: 'user', content: [{ text: 'retained' }] },
          { type: 'compaction', encrypted_content: 'opaque' },
        ],
      },
    };
    fs.appendFileSync(path.join(root, 'sessions', a + '.jsonl'), JSON.stringify(checkpoint) + '\n');
    await panel.evaluate(() => window.setMonitorMode({ kind: 'panel', view: 'overview' }));
    const row = layout.locator('[data-ch-key=checkpoint]:visible').filter({ hasText: '≈ 200' });
    await row.getByText('≈ 200', { exact: true }).waitFor();
    await row.locator('.legend-label').hover();
    const tip = panel.locator('.ctx-hover-popover:visible');
    await tip.getByText(/按压缩输出估算/).waitFor();
    assert.doesNotMatch(await tip.innerText(), /已注入/);
    await panel.evaluate(() => window.setMonitorMode({ kind: 'peek', slot: 'context' }));
    await panel
      .locator('.wm-hover-tip [data-ch-key=checkpoint]')
      .getByText('≈ 200', { exact: true })
      .waitFor();
    console.log('PASS encrypted checkpoint estimate, tooltip and title bar preview');
    const subTab = async (name) => {
      await panel.evaluate((name) => {
        window.setMonitorMode({ kind: 'panel', view: 'settings' });
        window.monitorParts.uiStore.setState(
          { activeView: 'settings', settingsSubTab: name },
          { sync: true }
        );
      }, name);
      await wait(300);
    };
    await subTab('general');
    await layout.getByText('版本更新', { exact: true }).first().waitFor();
    const version = JSON.parse(
      fs.readFileSync(new URL('../plugins/codex-usage-monitor/plugin.json', import.meta.url))
    ).version;
    assert.ok((await layout.innerText()).includes('v' + version));
    const selectUpdate = layout
      .getByRole('combobox')
      .filter({ hasText: /手动更新|自动更新|关闭更新/ })
      .first();
    for (const [label, mode] of [
      ['关闭更新', 'off'],
      ['自动更新', 'auto'],
      ['仅提示新版本，手动更新', 'manual'],
    ]) {
      await selectUpdate.click();
      await panel.locator('.select-option-text:visible').filter({ hasText: label }).first().click();
      await panel.waitForFunction((m) => window.monitorData().settings.pluginUpdateMode === m, mode);
      assert.equal(persisted().pluginUpdateMode, mode);
    }
    await layout.getByText('更新价格表', { exact: true }).first().click();
    await layout
      .getByText(/此构建尚未绑定发布仓库/)
      .first()
      .waitFor();
    await layout.getByText('检查更新', { exact: true }).first().click();
    await layout
      .getByText(/此构建尚未绑定发布仓库/)
      .first()
      .waitFor();
    console.log('PASS running plugin version, three persisted modes and offline check feedback');
    mockCloud = {
      ...(await cap.evaluate(() => window.monitorData().cloudStatus)),
      configured: true,
      managed: true,
      installMode: 'zip',
      updateAvailable: true,
      statusNote: '',
      latestPluginVersion: '0.9.0',
    };
    await cap.evaluate(() => window.refreshMonitor());
    const updateButton = cap.locator('.wm-update-btn:visible').first();
    await updateButton.waitFor();
    await updateButton.click();
    await cap.waitForFunction(() => window.monitorData()?.cloudStatus?.pendingVersion === '0.9.0');
    assert.equal(upgradeClicks, 1);
    await updateButton.waitFor({ state: 'hidden' });
    mockCloud = null;
    await cap.evaluate(() => window.refreshMonitor());
    console.log('PASS title bar update action and pending restart');
    await subTab('sessions');
    await layout.locator('.cx-rows > div').first().waitFor();
    await layout.locator('.cx-sessions input').fill('Thread 2');
    assert.equal(await layout.locator('.cx-rows > div').count(), 1);
    assert.ok((await layout.locator('.cx-rows').innerText()).includes('Thread 2'));
    await layout.getByText('重新检测', { exact: true }).first().click();
    await subTab('other');
    assert.ok(!(await layout.innerText()).includes('argon-4-high'));
    await layout.getByText('重建本地轨迹缓存', { exact: true }).first().click();
    await layout.getByText('本地轨迹缓存已重建', { exact: true }).first().waitFor();
    await layout.getByText('恢复全部默认设置', { exact: true }).first().click();
    await layout.getByText('再次点击确认重置', { exact: true }).first().click();
    await layout.getByText('已恢复全部默认设置', { exact: true }).first().waitFor();
    assert.deepEqual(persisted(), { language: 'zh-CN' });
    console.log('PASS read-only session search, reindex and confirmed reset');
    assert.deepEqual(failed, []);
  }
} catch (e) {
  for (const page of pages)
    console.error(
      await page.evaluate(() => [
        window.monitorData()?.settings?.topbarCapsuleSlots,
        [
          ...(window.localOverlay?.capsuleShadow.querySelectorAll('[data-metric] [aria-label]') || []),
        ].map((el) => el.ariaLabel),
        window.localOverlay?.portalShadow
          .querySelector('.wm-popover-panel')
          ?.innerText?.slice(0, 170)
          .replace(/\s+/g, ' '),
      ])
    );
  throw e;
} finally {
  await browser?.close();
  global.close();
  if (proc.exitCode === null) {
    const exit = once(proc, 'exit');
    proc.stdin.end();
    await exit;
  }
  if (path.dirname(root) === os.tmpdir() && path.basename(root).startsWith('monitor-routing-'))
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 4 });
}
