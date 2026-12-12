// Local DOM test. Only the fixture document is eligible in this disposable build.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { setTimeout as wait } from 'node:timers/promises';
import os from 'node:os';
if (!process.env.PWEXE) throw Error('Specify PWEXE for this isolated Chromium UI test');
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'codex-embed-'));
process.env.CODEX_HOME = base;
process.env.CUM_DATA_DIR = path.join(base, 'prefs');
const file = path.join(base, 'fixture.html'),
  url = pathToFileURL(file).href;
fs.mkdirSync(path.join(base, 'sessions'), { recursive: true });
const plugin = fileURLToPath(new URL('../plugins/codex-usage-monitor/', import.meta.url));
for (const name of ['src', 'assets', 'plugin.json', 'embedded.bundle.gz', 'vendor'])
  fs.cpSync(path.join(plugin, name), path.join(base, name), { recursive: true });
const patched = fs
  .readFileSync(path.join(plugin, 'inpage.mjs'), 'utf8')
  .replace(/url\.startsWith\(['"]app:\/\/-\/['"]\)/, 'url===' + JSON.stringify(url));
fs.writeFileSync(path.join(base, 'inpage.mjs'), patched);
const { connectMonitor } = await import(pathToFileURL(path.join(base, 'inpage.mjs')));
const db = new DatabaseSync(path.join(base, 'state_5.sqlite'));
db.exec(
  'CREATE TABLE threads(id TEXT,rollout_path TEXT,title TEXT,cwd TEXT,originator TEXT,agent_role TEXT,creator_account_id TEXT,archived INT,recency_at_ms INTEGER,updated_at_ms INTEGER,model TEXT);CREATE TABLE thread_spawn_edges(parent_thread_id TEXT,child_thread_id TEXT);'
);
const log = path.join(base, 'sessions', 'test.jsonl');
const msg = (n, t) =>
  JSON.stringify({
    type: 'event_msg',
    timestamp: new Date(n).toISOString(),
    payload: { type: t, turn_id: 'T', model_context_window: 5000 },
  }) + '\n';
const stats = (n, count) =>
  JSON.stringify({
    type: 'token_usage_record',
    timestamp: new Date(n).toISOString(),
    payload: {
      turn_id: 'T',
      response_id: 'r' + count,
      usage: {
        total_tokens: 1700 + count,
        input_tokens: 1700,
        cached_input_tokens: 1200,
        output_tokens: count,
      },
    },
  }) + '\n';
const time = Date.now();
fs.writeFileSync(log, msg(time - 5500, 'task_started') + stats(time - 1500, 200));
const a = '11111111-1111-4111-8111-111111111111',
  b = '22222222-2222-4222-8222-222222222222';
const other = path.join(base, 'sessions', 'other.jsonl');
fs.writeFileSync(other, msg(time - 5500, 'task_started') + stats(time - 1500, 260));
const add = db.prepare(
  "INSERT INTO threads VALUES(?,?,'Test thread','local','Codex Desktop',NULL,'local',0,?,?, 'demo')"
);
add.run(a, log, 100, 100);
add.run(b, other, 90, 90);
db.close();
const state = new DatabaseSync(path.join(base, '.codex-global-state.sqlite'));
state.exec('CREATE TABLE settings(scope TEXT,key TEXT,value TEXT,PRIMARY KEY(scope,key))');
const switchTo = (id) =>
  state
    .prepare(
      "INSERT OR REPLACE INTO settings VALUES('electron-owner-atoms:test','desktop-last-route-v1',?)"
    )
    .run(JSON.stringify({ route: '/local/' + id }));
switchTo(a);
const hdr =
  '<header data-app-shell-titlebar><div data-app-shell-main-titlebar style="display:flex;align-items:center;height:44px"><div style="flex:1">Test</div><div data-app-shell-header-slot="end" style="display:grid"><div class="inline-flex gap-toolbar-action" style="display:flex;align-items:center"><div id="actions" style="width:200px;height:28px">Actions</div></div></div></div></header>';
fs.writeFileSync(
  file,
  '<!doctype html><html><meta charset="utf-8"><style>body{background:#1c1c1c;color:white;font-family:system-ui}</style><body>' +
    hdr +
    '<script>const h=' +
    JSON.stringify(hdr) +
    ';let changes=0; setInterval(()=>{const a=document.querySelector(".wm-capsule-host");if(!a?.shadowRoot)return;const el=a.shadowRoot.querySelector("[data-metric=tps] [aria-label]");const t=el?.getAttribute("aria-label");if(!t||!t.includes("t/s"))return;const p=document.querySelector(".wm-portal-host")?.shadowRoot;if(t.startsWith("80")&&changes===2){changes++;a.shadowRoot.querySelector(".wm-capsule-btn").click()}document.title=[a.dataset.dock, t, changes, document.querySelectorAll(".wm-capsule-host").length, Math.round(a.getBoundingClientRect().width), a.getBoundingClientRect().right<=document.querySelector("#actions").getBoundingClientRect().left, getComputedStyle(a).visibility,p?.querySelectorAll(".wm-popover-panel:not([hidden]) .long-pill-nav .pill-tab")?.length||0].join("|"); if(changes===0){changes++;setTimeout(()=>{document.querySelector("header").outerHTML=h;changes++},250)}},25)</script></html>'
);
const child = spawn(
  process.env.PWEXE,
  [
    '--remote-debugging-pipe',
    '--headless',
    '--disable-background-networking',
    '--no-first-run',
    '--window-size=1600,900',
    '--user-data-dir=' + path.join(base, 'browser'),
    url,
  ],
  { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true }
);
child.stderr.on('data', (d) => {
  const err = d.toString();
  if (/remote debugging|pipe|ERROR:CONSOLE/i.test(err)) console.log(err.slice(0, 120));
});
const header = () =>
  new Promise((resolve) => {
    const id = 99001;
    let tmp = '';
    function ondata(s) {
      tmp += s;
      if (!tmp.includes('\0')) return;
      const items = tmp.split('\0');
      tmp = items.pop();
      for (const x of items) {
        let r;
        try {
          r = JSON.parse(x);
        } catch {
          continue;
        }
        if (r.id === id) {
          clearTimeout(t);
          child.stdio[4].off('data', ondata);
          resolve(r.result.targetInfos.find((i) => i.url === url)?.title || '');
          return;
        }
      }
    }
    const t = setTimeout(() => {
      child.stdio[4].off('data', ondata);
      resolve('timeout');
    }, 1000);
    child.stdio[4].on('data', ondata);
    child.stdio[3].write(JSON.stringify({ method: 'Target.getTargets', id }) + '\0');
  });
try {
  connectMonitor(child, base, console.log);
  const init = Date.now();
  let info = '';
  for (let n = 0; n < 32; n++) {
    await wait(150);
    info = await header();
    if (info.includes('|2|1|') && fs.existsSync(path.join(base, 'embedded.active'))) break;
    if (info === 'timeout' || child.exitCode != null) break;
  }
  console.log('mounted', info, 'ms', Date.now() - init);
  assert.match(info, /flow\|50(\.0)? t\/s\|2\|1\|.+\|true\|visible/);
  const now = Date.now();
  fs.appendFileSync(
    log,
    JSON.stringify({
      type: 'response_item',
      timestamp: new Date(now - 1200).toISOString(),
      payload: { type: 'function_call_output' },
    }) +
      '\n' +
      stats(now, 96)
  );
  for (let i = 0; i < 38; i++) {
    await wait(35);
    info = await header();
    if (info.match(/80(\.0)? t\/s/)) break;
  }
  console.log('event to visible label', info, Date.now() - now, 'ms');
  assert.match(info, /80(\.0)? t\/s/);
  await wait(420);
  const after = await header();
  console.log('actual overlay click', after);
  assert(after.endsWith('|4'));
  for (const [id, tps] of [
    [b, '65'],
    [a, '80'],
  ]) {
    const start = Date.now();
    switchTo(id);
    for (let i = 0; i < 40; i++) {
      await wait(30);
      info = await header();
      if (info.includes('|' + tps)) break;
    }
    assert.ok(info.includes('|' + tps) && info.endsWith('|4'), info);
    console.log('embedded idle navigation', info, Date.now() - start, 'ms');
  }
  child.stdio[3].write(JSON.stringify({ method: 'Browser.close', id: 100001 }) + '\0');
  await wait(500);
} finally {
  state.close();
  if (child.exitCode === null) child.kill();
  await wait(350);
  if (path.dirname(base) === os.tmpdir() && path.basename(base).startsWith('codex-embed-'))
    fs.rmSync(base, { recursive: true, force: true, maxRetries: 4 });
}
