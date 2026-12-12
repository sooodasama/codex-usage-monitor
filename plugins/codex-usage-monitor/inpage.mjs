// In-page client for the Codex desktop UI started by launch.mjs.
// All UI code is local. No network connections, page-world bindings or shell calls.
import { gunzipSync } from 'node:zlib';
import fs from 'node:fs';
import path from 'node:path';
import { PanelService } from './src/adapters/panel-service.mjs';
import { watchUsage, watchRoute, watchPreferences } from './src/services/watch.mjs';

const allowed = (url) => typeof url === 'string' && url.startsWith('app://-/');
const world = 'CodexUsageMonitorUI';
const binding = 'codexMonitorLocal';
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const code = gunzipSync(fs.readFileSync(new URL('./embedded.bundle.gz', import.meta.url))).toString(
  'utf8'
);

export function connectMonitor(child, data, note) {
  const write = child.stdio[3],
    read = child.stdio[4];
  const lease = path.join(data, 'embedded.active');
  let rpcId = 0,
    buffer = '',
    closed = false,
    busy = false,
    timer,
    selected,
    online = false;
  const service = new PanelService();
  const calls = new Map();
  function call(method, params = {}, sessionId) {
    if (closed) return Promise.reject(Error('closed'));
    return new Promise((resolve, reject) => {
      const id = ++rpcId;
      const deadline = setTimeout(() => {
        calls.delete(id);
        reject(Error('no reply'));
      }, 6500);
      calls.set(id, { resolve, reject, deadline });
      write.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
    });
  }
  async function invoke(s, fn, args = []) {
    if (!s || s !== selected || !s.context) return;
    const r = await call(
      'Runtime.callFunctionOn',
      {
        executionContextId: s.context,
        functionDeclaration: fn,
        arguments: args.map((value) => ({ value })),
        returnByValue: true,
      },
      s.session
    );
    if (r.exceptionDetails) throw Error('view unavailable');
    return r.result?.value;
  }
  function telemetry(p) {
    if (!Number.isSafeInteger(p.id) || typeof p.path !== 'string' || p.path.length > 2048)
      throw Error('invalid request');
    return service.request(p, {
      kind: 'embedded',
      thread: uuid.test(p.thread || '') ? p.thread : route.id,
      pin: uuid.test(p.pin || '') ? p.pin : '',
    });
  }
  async function onRequest(s, params) {
    if (
      params.name !== binding ||
      params.executionContextId !== s.context ||
      params.payload.length > 300000
    )
      return;
    const p = JSON.parse(params.payload);
    let value, error;
    try {
      value = await telemetry(p);
    } catch {
      error = '未能读取本机会话';
    }
    await invoke(s, 'function(i,x,e){window.__usageResult(i,x,e)}', [
      p.id,
      value ?? null,
      error ?? null,
    ]);
  }
  function message(msg) {
    if (msg.id) {
      const request = calls.get(msg.id);
      if (!request) return;
      calls.delete(msg.id);
      clearTimeout(request.deadline);
      if (msg.error) request.reject(Error('unsupported'));
      else request.resolve(msg.result);
      return;
    }
    const s = selected;
    if (!s || s.session !== msg.sessionId) return;
    if (msg.method === 'Runtime.bindingCalled') void onRequest(s, msg.params).catch(() => {});
    if (
      msg.method === 'Runtime.executionContextsCleared' ||
      (msg.method === 'Runtime.executionContextDestroyed' && msg.params.executionContextId === s.context)
    )
      s.context = 0;
    if (msg.method === 'Inspector.detached') selected = null;
  }
  read.setEncoding('utf8');
  read.on('data', (chunk) => {
    buffer += chunk;
    let at;
    while ((at = buffer.indexOf('\0')) !== -1) {
      const packet = buffer.slice(0, at);
      buffer = buffer.slice(at + 1);
      try {
        message(JSON.parse(packet));
      } catch {}
    }
  });
  const route = watchRoute((thread) => {
    if (selected?.context)
      void invoke(selected, 'function(t){window.__codexRouteChanged?.(t)}', [thread]).catch(() => {});
  });
  const endPreferences = watchPreferences(() => {
    if (selected?.context) void invoke(selected, 'function(){window.__codexPulse?.()}').catch(() => {});
  });
  const endWatch = watchUsage(() => {
    service.invalidate();
    if (selected?.context) void invoke(selected, 'function(){window.__codexPulse?.()}').catch(() => {});
  });
  async function bind(s) {
    const tree = await call('Page.getFrameTree', {}, s.session);
    const frame = tree.frameTree.frame;
    if (!allowed(frame.url)) return false;
    const context = (
      await call('Page.createIsolatedWorld', { frameId: frame.id, worldName: world }, s.session)
    ).executionContextId;
    if (s !== selected) return false;
    const run = (expression) =>
      call('Runtime.evaluate', { expression, contextId: context, returnByValue: true }, s.session);
    // The UI is mounted only on the main Codex titlebar, never in an IAB or an app iframe.
    const check = await run(
      "!!document.querySelector('[data-app-shell-titlebar] [data-app-shell-header-slot=end]')"
    );
    if (!check.result?.value) return false;
    s.context = context;
    await call('Runtime.addBinding', { name: binding, executionContextId: context }, s.session);
    const init = await run('window.__savedRoute=' + JSON.stringify(route.id) + ';' + code);
    if (init.exceptionDetails) {
      s.context = 0;
      throw Error('UI failed to load');
    }
    return true;
  }
  async function tick() {
    if (closed || busy) return;
    busy = true;
    try {
      const list = (await call('Target.getTargets')).targetInfos.filter(
        (t) => t.type === 'page' && allowed(t.url) && !/[?&]window=(?!main(?:&|$))/.test(t.url)
      );
      let t = list.find((t) => t.targetId === selected?.id) || list[0];
      if (!t) {
        selected = null;
        return;
      }
      if (t.targetId !== selected?.id) {
        const r = await call('Target.attachToTarget', { targetId: t.targetId, flatten: true });
        selected = { id: t.targetId, session: r.sessionId, context: 0 };
        await call('Runtime.enable', {}, selected.session);
      }
      const s = selected;
      if (!s.context && !(await bind(s))) return;
      const attached = await invoke(s, 'function(){return Boolean(window.__codexAttached?.())}');
      if (attached) {
        fs.writeFileSync(lease, String(child.pid));
        if (!online) note('In-page titlebar mounted');
        online = true;
      } else online = false;
    } catch {
      online = false;
    } finally {
      busy = false;
    }
  }
  function close() {
    if (closed) return;
    closed = true;
    clearInterval(timer);
    endWatch();
    endPreferences();
    route.close();
    service.close();
    for (const c of calls.values()) {
      clearTimeout(c.deadline);
      c.reject(Error('closed'));
    }
    calls.clear();
    try {
      if (fs.readFileSync(lease, 'utf8') === String(child.pid)) fs.unlinkSync(lease);
    } catch {}
    note('In-page connection ended');
  }
  for (const stream of [read, write]) stream.on('error', close);
  child.once('exit', close);
  read.once('end', close);
  timer = setInterval(tick, 1250);
  void tick();
}
