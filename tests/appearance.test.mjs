// Exercise both renderer entry points with the same three readings. No client
// process or credentials are needed for this test.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import { createDefaultSettingsObject } from '../plugins/codex-usage-monitor/vendor/backend/settings/schema.mjs';
const { chromium } = createRequire(import.meta.url)(process.env.PWLIB || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.PWEXE });
const code = gunzipSync(
  fs.readFileSync(new URL('../plugins/codex-usage-monitor/embedded.bundle.gz', import.meta.url))
).toString();
const thread = '11111111-1111-4111-8111-111111111111';
const agent = {
  cascadeId: thread,
  agentId: 'main',
  isMain: true,
  latestTokPerSec: 110,
  latestTtftSec: 7.1,
  recentSteps: [],
  contextUsedPct: 27,
  context: { usedPct: 27, totalTokens: 27000, limitTokens: 100000 },
};
const data = {
  ok: true,
  hostPlatform: 'win32',
  settings: { ...createDefaultSettingsObject(), language: 'zh-CN' },
  runningConversations: [],
  conversations: [],
  account: {},
  quotas: { pools: [] },
  activeConversation: { ...agent, agents: [agent], aggregated: { ...agent, agentId: 'all' } },
};
async function renderedDigits(page) {
  const session = await page.context().newCDPSession(page);
  try {
    const send = (...a) => session.send(...a);
    await send('DOM.enable');
    await send('CSS.enable');
    const { root } = await send('DOM.getDocument', { depth: 0 });
    const host = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '.wm-capsule-host' });
    const { node } = await send('DOM.describeNode', { nodeId: host.nodeId, depth: 1, pierce: true });
    const { nodeIds } = await send('DOM.pushNodesByBackendIdsToFrontend', {
      backendNodeIds: [node.shadowRoots[0].backendNodeId],
    });
    const digit = await send('DOM.querySelector', { nodeId: nodeIds[0], selector: '.wm-od-cell' });
    const { fonts } = await send('CSS.getPlatformFontsForNode', digit);
    assert(
      fonts.some((f) => f.isCustomFont && f.familyName === 'Google Sans Flex'),
      JSON.stringify(fonts)
    );
  } finally {
    await session.detach();
  }
}
async function checkSwitch(p, embedded) {
  const result = await p.evaluate(async (embedded) => {
    const root = document.querySelector('.wm-capsule-host').shadowRoot;
    const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const next = structuredClone(window.monitorData());
    const id = '22222222-2222-4222-8222-222222222222';
    const a = next.activeConversation;
    next.runningConversations = [{ cascadeId: id, isRunning: true }];
    for (const entry of [a, ...a.agents, a.aggregated]) {
      Object.assign(entry, {
        cascadeId: id,
        latestTokPerSec: 186,
        latestTtftSec: 4.5,
        contextUsedPct: 81,
      });
      Object.assign(entry.context, { usedPct: 81, totalTokens: 81000 });
    }
    const read = async () => structuredClone(next);
    if (embedded) {
      window.__readUsage = read;
      window.__codexRouteChanged(id);
    } else {
      window.__localTest = read;
      window.monitorRouteChanged(id);
    }
    const observed = new Map();
    const until = performance.now() + 560;
    while (performance.now() < until) {
      await frame();
      for (const el of root.querySelectorAll('.wm-od-track,.wm-ring-fill')) {
        for (const anim of el.getAnimations()) {
          const timing = anim.effect.getComputedTiming();
          const key = el.closest('[data-metric]')?.dataset.metric + '.' + anim.transitionProperty;
          if (timing.progress > 0 && timing.progress < 1) observed.set(key, timing.duration);
        }
      }
    }
    const pulse = root
      .querySelector('.wm-multi-dot')
      .getAnimations()
      .find((x) => x.animationName === 'wm-dot-pulse');
    return {
      changes: Object.fromEntries(observed),
      pulse: pulse?.effect.getComputedTiming().duration,
      tps: root.querySelector('[data-metric=tps] [data-od-value]')?.dataset.odValue,
      pct: root.querySelector('[data-metric=context] [data-od-value]')?.dataset.odValue,
    };
  }, embedded);
  assert.equal(result.changes['tps.transform'], 150, JSON.stringify(result));
  assert.equal(result.changes['ttft.transform'], 150, JSON.stringify(result));
  assert.equal(result.changes['context.transform'], 150, JSON.stringify(result));
  assert.equal(result.changes['context.stroke-dashoffset'], 240, JSON.stringify(result));
  assert.equal(result.pulse, 1500, JSON.stringify(result));
  assert.match(result.tps, /186/);
  assert.equal(result.pct, '81%');
}
try {
  for (const embedded of [false, true])
    for (const scale of [1, 1.5, 2]) {
      const p = await browser.newPage({
        viewport: { width: 1200, height: embedded ? 600 : 28 },
        deviceScaleFactor: scale,
      });
      p.setDefaultTimeout(2800);
      if (embedded) {
        await p.setContent(
          '<style>body{margin:0}header{height:36px;display:flex;align-items:center;justify-content:end;background:#1c1c1d}</style><header data-app-shell-titlebar><div data-app-shell-header-slot="end" style="display:flex;align-items:center"><div id="buttons" style="width:137px;height:36px"></div></div></header>'
        );
        await p.evaluate(
          (d) =>
            (window.codexMonitorLocal = (s) =>
              window.__usageResult(JSON.parse(s).id, structuredClone(d))),
          data
        );
        await p.addScriptTag({ content: code });
      } else {
        await p.addInitScript((d) => {
          window.__surface = 'capsule';
          window.__localTest = async () => structuredClone(d);
        }, data);
        await p.goto(new URL('../plugins/codex-usage-monitor/panel.html', import.meta.url).href);
      }
      const host = p.locator('.wm-capsule-host');
      await host.waitFor();
      await p.waitForFunction(() => window.monitorData?.()?.activeConversation?.latestTokPerSec === 110);
      assert.equal(await p.evaluate(() => window.monitorFontReady), true);
      await p.waitForTimeout(250);
      await renderedDigits(p);
      const box = await host.boundingBox();
      assert.equal(box.height, 28);
      assert(Math.abs(box.y - (embedded ? 4 : 0)) < 1);
      assert(Math.abs(1200 - box.x - box.width - (embedded ? 141 : 0)) <= 1);
      // Headless Chromium 145 throttles frames in a 28px-high window on Windows.
      // Keep the native geometry check above, then give the animation clock a full viewport.
      if (!embedded) await p.setViewportSize({ width: 1200, height: 600 });
      const multi = host.locator('.wm-multi-btn');
      const fill = () => multi.evaluate((b) => getComputedStyle(b).backgroundColor);
      const transparent = 'rgba(0, 0, 0, 0)';
      assert.equal(await fill(), transparent);
      if (!embedded) await p.evaluate(() => window.setMonitorMode({ kind: 'pointer', over: true }));
      await multi.hover();
      await p.waitForTimeout(205);
      assert.notEqual(await fill(), transparent);
      if (!embedded) await p.evaluate(() => window.setMonitorMode({ kind: 'pointer', over: false }));
      else await p.mouse.move(2, 100);
      await p.waitForTimeout(310);
      assert.equal(await fill(), transparent);
      await checkSwitch(p, embedded);
      console.log(
        embedded ? 'embedded' : 'native HTML',
        scale,
        'x',
        box.width,
        '×',
        box.height,
        'font, idle, hover, leave, conversation reels and ring OK'
      );
      await p.close();
    }
} finally {
  await browser.close();
}
