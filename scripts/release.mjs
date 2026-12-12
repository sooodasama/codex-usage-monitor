import { readFileSync, writeFileSync, mkdirSync, lstatSync, readdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import assert from 'node:assert/strict';
import { zipSync, unzipSync } from 'fflate';
import { buildUI } from '../plugins/codex-usage-monitor/src/build.mjs';
import manifest from '../plugins/codex-usage-monitor/plugin.json' with { type: 'json' };
import './verify.mjs';
import { validRepo } from '../plugins/codex-usage-monitor/src/updater/github.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const prefix = 'plugins/codex-usage-monitor/';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const entries = {};
const badPath =
  /(^|\/)(node-path\.txt|\.monitor-owner|monitor-options\.json|updates-.*\.json|preferences\.json|fx_rates_cache\.json|\.env.*|\.git|node_modules|obj|bin|[^/]+\.(?:pdb|log|sqlite.*|jsonl.*|xlsx|user))$/i;
function inspect(name, bytes) {
  assert(
    !badPath.test(name) && !name.includes('..') && !path.isAbsolute(name),
    'Private or invalid archive path: ' + name
  );
  // Decode narrow and wide strings separately. Dropping NULs would join
  // unrelated strings in DLL resource tables (for example neighboring locale IDs).
  const narrow = bytes.toString('latin1');
  const raw = narrow + '\n' + narrow.replace(/([\x20-\x7e])\x00/g, '$1');
  assert(
    !/(?:[A-Z]:[\\/]+Users[\\/]|[A-Z]:[\\/]+Program Files[\\/]|gh[pousr]_[\w]{32,}|sk-[\w-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/i.test(
      raw
    ),
    'Possible private data in ' + name
  );
}
function add(name, from = name) {
  const abspath = path.join(root, from);
  const info = lstatSync(abspath);
  assert(!info.isSymbolicLink(), 'Link in archive: ' + from);
  if (info.isDirectory()) {
    for (const file of readdirSync(abspath).sort()) {
      if (['bin', 'obj'].includes(file)) continue;
      add(name + '/' + file, from + '/' + file);
    }
    return;
  }
  const bytes = readFileSync(abspath);
  inspect(name, bytes);
  entries[name] = bytes;
}
const dist = path.join(root, 'dist');
mkdirSync(dist, { recursive: true });
const sums = [];
function save(kind) {
  const name = manifest.name + '-' + manifest.version + '-' + kind + '.zip';
  const archive = zipSync(entries, { level: 7, mtime: new Date(2000, 0, 1) });
  const unpacked = unzipSync(archive);
  assert.deepEqual(Object.keys(unpacked).sort(), Object.keys(entries).sort());
  for (const [file, bytes] of Object.entries(entries)) assert(bytes.equals(unpacked[file]), file);
  writeFileSync(path.join(dist, name), archive);
  sums.push(sha(archive) + '  ' + name);
  console.log(name, Object.keys(entries).length, 'files', archive.length, 'bytes');
}
for (const f of [
  '.agents/plugins/marketplace.json',
  '.gitattributes',
  '.gitignore',
  '.github',
  '.prettierrc.json',
  'scripts',
  'tests',
  'package.json',
  'package-lock.json',
  'docs',
  'README.md',
  'README.zh-CN.md',
  'LICENSE',
  'PRIVACY.md',
  'SECURITY.md',
  'CONTRIBUTING.md',
  'CHANGELOG.md',
  'THIRD_PARTY_NOTICES.md',
])
  add(f);
for (const f of [
  '.codex-plugin/plugin.json',
  '.mcp.json',
  'plugin.json',
  'mcp.json',
  'assets',
  'desktop',
  'patches',
  'src',
  'vendor',
  'vendor.lock.json',
  'LICENSE',
  'WebView2-LICENSE.txt',
  'WebView2-NOTICE.txt',
  'server.mjs',
  'inpage.mjs',
  'launch.mjs',
])
  add(prefix + f);
for (const name of ['Install.cmd', 'Uninstall.cmd']) add(name);
// A local checkout and the source release should offer the same files. In
// particular this catches both unpublished build inputs and stray tracked data.
if (existsSync(path.join(root, '.git'))) {
  const names = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
    windowsHide: true,
  })
    .split('\0')
    .filter(Boolean);
  assert.deepEqual(
    Object.keys(entries).sort(),
    [...new Set(names)].sort(),
    'Source package and Git inventory differ'
  );
}
for (const [doc, bytes] of Object.entries(entries)) {
  if (!doc.endsWith('.md') || doc.startsWith(prefix + 'vendor/')) continue;
  for (const link of bytes.toString('utf8').matchAll(/\]\(([^)]*)\)|<img src="([^"]+)"/g)) {
    const target = (link[1] || link[2]).split('#')[0];
    if (!target || target.includes('://')) continue;
    const file = path.posix.join(path.posix.dirname(doc), target);
    assert(
      Object.hasOwn(entries, file) ||
        Object.keys(entries).some((k) => k.startsWith(file.replace(/\/$/, '') + '/')),
      'Broken document link in ' + doc + ' to ' + target
    );
  }
}
// Only the distributor selects the repository. No preference or UI action
// can redirect the installed updater. A local unbound build stays offline.
const repo =
  process.env.CUM_RELEASE_REPOSITORY ||
  (process.env.GITHUB_ACTIONS === 'true' ? process.env.GITHUB_REPOSITORY : '');
if (repo) {
  assert(validRepo(repo), 'Expected a GitHub owner/repository');
  const name = prefix + 'assets/channel.json';
  const config = JSON.parse(entries[name]);
  entries[name] = Buffer.from(JSON.stringify({ ...config, repository: repo }, null, 2) + '\n');
}
save('source');
for (const f of ['embedded.bundle.gz', 'panel.html']) add(prefix + f);
const { html, embedded } = buildUI();
assert.equal(entries[prefix + 'panel.html'].toString(), html);
assert(entries[prefix + 'embedded.bundle.gz'].equals(embedded));
inspect('embedded.js', gunzipSync(embedded));
inspect('panel.js', gunzipSync(Buffer.from(html.match(/atob\("([^"]+)"/)[1], 'base64')));
const native = '.artifacts/native/';
for (const f of [
  'CodexMonitor.exe',
  'CodexMonitor.dll',
  'CodexMonitor.deps.json',
  'CodexMonitor.runtimeconfig.json',
  ...['Core', 'WinForms', 'Wpf'].map((k) => 'Microsoft.Web.WebView2.' + k + '.dll'),
  ...['x64', 'x86', 'arm64'].map((arch) => 'runtimes/win-' + arch + '/native/WebView2Loader.dll'),
]) {
  add(prefix + 'app/' + f, native + f);
}
assert.equal(process.arch, 'x64', 'Windows release requires x64 Node and .NET');
assert.equal(
  entries[prefix + 'app/CodexMonitor.exe'].readUInt16LE(
    entries[prefix + 'app/CodexMonitor.exe'].readUInt32LE(60) + 4
  ),
  0x8664
);
save('win-x64');
writeFileSync(path.join(dist, 'SHA256SUMS.txt'), sums.join('\n') + '\n');
