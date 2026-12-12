import { generateBundle } from '../vendor/scripts/build-bundle.mjs';
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { Script } from 'node:vm';
import context from '../patches/context.mjs';
import layout from '../patches/layout.mjs';
import costs from '../patches/costs.mjs';
import maintenance from '../patches/maintenance.mjs';
import host from '../patches/host.mjs';
import manifest from '../plugin.json' with { type: 'json' };
const base = new URL('../', import.meta.url);
const read = (n) =>
  readFileSync(new URL(n, base), 'utf8')
    .replaceAll('__PLUGIN_VERSION__', manifest.version)
    .replaceAll('\r\n', '\n');
export function buildUI() {
  const fontBytes = readFileSync(new URL('assets/GoogleSansFlex-latin.woff2', base)).toString('base64');
  const fontCode = read('src/ui/font.js').replace('__FONT_BASE64__', fontBytes);
  const { jsBundle, cssBundle } = generateBundle(fileURLToPath(new URL('vendor/', base)));

  const core = [context, layout, costs, host, maintenance].reduce(
    (bundle, patch) => patch(bundle, read),
    jsBundle
  );
  const embeddedCore = core.replaceAll(
    'if(window.__nativeOverlay)return;',
    'if(window.__nativeOverlay&&!window.__insideCodex)return;'
  );
  // The embedded component lives in a shadow root. Only the standalone
  // WebView owns its outer viewport and can apply the desktop positioning.
  const theme = read('src/ui/codex.css');
  const settingsCss = read('src/ui/settings.css');
  const shadow = [cssBundle, theme.replace(':root', ':host'), settingsCss].join('\n');
  const standalone = [cssBundle, theme, read('src/ui/desktop.css'), settingsCss].join('\n');
  const embedded =
    '(()=>{if(window.__insideCodex)return;' +
    fontCode +
    read('src/ui/embedded-start.js') +
    '\nwindow.__overlayCss=' +
    JSON.stringify(shadow) +
    ';\n' +
    read('src/ui/bridge.js') +
    '\n' +
    read('src/ui/sessions.js') +
    '\n' +
    embeddedCore +
    '\n' +
    read('src/ui/embedded-end.js') +
    '\n})();';
  new Script(embedded);

  const script =
    fontCode +
    read('src/ui/bridge.js') +
    '\n' +
    read('src/ui/sessions.js') +
    '\n' +
    core +
    '\n' +
    read('src/ui/boot.js');
  new Script(script);
  const source = JSON.stringify([standalone, script]);
  const payload = gzipSync(source, { level: 8 }).toString('base64');
  const html =
    '<!doctype html><html lang="zh-CN"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>用量监控</title></head><body><div id="app-root"></div><script>' +
    '(async()=>{let compressed=Uint8Array.from(atob("' +
    payload +
    '"),x=>x.charCodeAt(0));' +
    'let [css,js]=await new Response(new Blob([compressed]).stream().pipeThrough(new DecompressionStream("gzip"))).json();' +
    'window.__overlayCss=css;let style=document.createElement("style");style.textContent=css;document.head.appendChild(style);' +
    'let script=document.createElement("script");script.textContent=js;document.body.appendChild(script)})().catch(e=>{document.body.textContent=e.message})</script></body></html>';
  return { html, embedded: gzipSync(embedded, { level: 8 }) };
}
