// GPL-3.0. Standard-input MCP server. Network actions use public FX feeds and the configured release repository.
import fs from 'node:fs';
import path from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { watchUsage, watchRoute, watchPreferences } from './src/services/watch.mjs';
import { PanelService, maintenancePaths } from './src/adapters/panel-service.mjs';
import manifest from './plugin.json' with { type: 'json' };
let cachedPanel;
async function getPanel() {
  if (!cachedPanel) {
    const file = path.join(dir, 'panel.html');
    cachedPanel = fs.existsSync(file)
      ? fs.readFileSync(file, 'utf8')
      : (await import('./src/build.mjs')).buildUI().html;
  }
  return cachedPanel;
}
const dir = path.dirname(fileURLToPath(import.meta.url));
const desktop = process.argv.includes('--desktop');
const uri = 'ui://codex-monitor/monitor-v' + manifest.version + '.html';
const resource = { name: 'monitor', title: '用量监控', uri, mimeType: 'text/html;profile=mcp-app' };
const runnable = path.join(dir, 'app', 'CodexMonitor.exe');
if (
  process.argv.includes('--with-overlay') &&
  fs.existsSync(runnable) &&
  !desktop &&
  process.platform === 'win32'
) {
  const p = spawn(runnable, ['--launch'], {
    cwd: dir,
    windowsHide: true,
    detached: true,
    stdio: 'ignore',
  });
  p.on('error', () => {});
  p.unref();
}
const entry = {
  name: 'codex_usage_panel',
  title: '用量监控',
  description: 'Open Codex Usage & Speed Monitor for this thread. No message content is returned.',
  inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  annotations: { readOnlyHint: true, openWorldHint: false, destructiveHint: false },
  _meta: { ui: { resourceUri: uri }, 'openai/ui': { entrypoints: [{ type: 'thread' }] } },
};
const tools = [
  entry,
  {
    name: 'monitor_maintenance',
    title: '管理监控更新与缓存',
    description:
      'Panel actions for checking configured releases, upgrading the managed monitor and refreshing prices or the statistics cache.',
    inputSchema: {
      type: 'object',
      properties: {
        path: { type: 'string', enum: maintenancePaths },
        body: { type: 'object', additionalProperties: false },
      },
      required: ['path'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, openWorldHint: true, destructiveHint: false },
    _meta: { ui: { visibility: ['app'] } },
  },
  ...['read', 'preferences'].map((verb) => ({
    name: 'monitor_' + verb,
    title: verb === 'read' ? '刷新统计' : '保存显示偏好',
    description:
      verb === 'read'
        ? 'Read aggregate statistics from local Codex sessions.'
        : 'Save display options for this local monitor only.',
    inputSchema: {
      type: 'object',
      properties: { path: { type: 'string' }, body: { type: 'object' } },
      required: ['path'],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: verb === 'read', openWorldHint: false, destructiveHint: false },
    _meta: { ui: { visibility: ['app'] } },
  })),
];
const service = new PanelService();
const notify = (method, params = {}) =>
  process.stdout.write(JSON.stringify({ jsonrpc: '2.0', method, params }) + '\n');
const route = desktop ? watchRoute((thread) => notify('routeChanged', { thread })) : null;
const endPreferences = desktop ? watchPreferences(() => notify('preferencesChanged')) : null;
const closeWatch = desktop
  ? watchUsage(() => {
      service.invalidate();
      notify('usageChanged');
    })
  : null;
function data(req, id, scope) {
  const follow = desktop && req.mode === 'panel' && typeof req.pin === 'string';
  return service.request(req, {
    kind: desktop ? 'desktop' : 'tab',
    thread: desktop ? route.id : id,
    scope,
    pin: follow ? req.pin : undefined,
    onPin: () => notify('usageChanged'),
  });
}
async function dispatch({ method, params: p = {} }) {
  if (desktop && method === 'panel') return data(p, '');
  switch (method) {
    case 'initialize':
      return {
        protocolVersion: p.protocolVersion || '2025-11-25',
        capabilities: { tools: {}, resources: {} },
        serverInfo: {
          name: 'codex-usage-monitor',
          title: 'Codex Usage & Speed Monitor',
          version: manifest.version,
        },
      };
    case 'ping':
      return {};
    case 'tools/list':
      return { tools };
    case 'resources/list':
      return { resources: [resource] };
    case 'resources/templates/list':
      return { resourceTemplates: [] };
    case 'resources/read':
      if (p.uri !== uri) throw Error('Unknown resource');
      return { contents: [{ ...resource, text: await getPanel() }] };
    case 'tools/call': {
      const id = p._meta?.threadId || p._meta?.thread_id || '';
      if (!tools.some((t) => t.name === p.name)) throw Error('Unknown tool');
      if (p.name === entry.name)
        return {
          content: [{ type: 'text', text: '用量监控' }],
          _meta: { bound: !!id },
          structuredContent: { ready: true },
        };
      try {
        const req = p.arguments || {};
        if (
          p.name === 'monitor_maintenance' &&
          (!maintenancePaths.includes(req.path) || Object.keys(req.body || {}).length)
        )
          throw Error('不支持此维护操作');
        if (
          p.name === 'monitor_preferences' &&
          !['/api/settings', '/api/settings/reset', '/api/fx-sync'].includes(req.path)
        )
          throw Error('不支持此操作');
        return {
          content: [{ type: 'text', text: '本地监控已更新' }],
          _meta: { monitor: await data(req, id, p.name) },
        };
      } catch (e) {
        return { isError: true, content: [{ type: 'text', text: String(e.message).slice(0, 130) }] };
      }
    }
    default:
      throw Error('Unknown method');
  }
}
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  let m;
  try {
    m = JSON.parse(line);
    if (m.id == null) continue;
    // An FX refresh can take several seconds. Keep local usage requests independent.
    void dispatch(m)
      .then((result) =>
        process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }) + '\n')
      )
      .catch((e) =>
        process.stdout.write(
          JSON.stringify({ jsonrpc: '2.0', id: m.id, error: { code: -32603, message: e.message } }) +
            '\n'
        )
      );
  } catch (e) {
    process.stdout.write(
      JSON.stringify({
        jsonrpc: '2.0',
        id: m?.id ?? null,
        error: { code: -32603, message: e.message },
      }) + '\n'
    );
  }
}
closeWatch?.();
endPreferences?.();
route?.close();
service.close();
