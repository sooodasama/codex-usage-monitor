import { validRepo, validatePrices } from '../plugins/codex-usage-monitor/src/updater/github.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = (name) => JSON.parse(fs.readFileSync(path.join(root, name), 'utf8'));
const marketplace = read('.agents/plugins/marketplace.json');
const entry = marketplace.plugins[0];
const dir = 'plugins/codex-usage-monitor/';
const manifest = read(dir + 'plugin.json');
const channel = read(dir + 'assets/channel.json');
assert.ok(channel.repository === '' || validRepo(channel.repository), 'Invalid release repository');
assert.equal(typeof channel.preview, 'boolean');
validatePrices(read(dir + 'assets/prices.json'));
const compat = read(dir + '.codex-plugin/plugin.json');
assert.equal(marketplace.name, 'local-codex-monitor');
assert.equal(entry.source.path, './' + dir.slice(0, -1));
assert.equal(entry.name, manifest.name);
assert.equal(entry.name, 'codex-usage-monitor');
assert.match(manifest.version, /^\d+\.\d+\.\d+$/);
for (const k of ['name', 'version', 'description', 'author', 'license'])
  assert.deepEqual(compat[k], manifest[k], k);
assert.deepEqual(compat.interface, manifest.extensions['com.openai'].interface);
assert(Array.from(compat.interface.shortDescription).length <= 30);
for (const k of ['logo', 'composerIcon'])
  assert(fs.existsSync(path.join(root, dir, compat.interface[k])));
const mcp = read(dir + 'mcp.json').mcpServers.codex_usage_monitor;
const local = read(dir + compat.mcpServers).mcpServers.codex_usage_monitor;
assert.equal(mcp.command, local.command);
assert.deepEqual(
  mcp.args.map((arg) => arg.replace('${PLUGIN_ROOT}', '.')),
  local.args
);
assert(fs.existsSync(path.join(root, dir, 'server.mjs')));
if (process.env.GITHUB_REF_TYPE === 'tag')
  assert.equal(process.env.GITHUB_REF_NAME, 'v' + manifest.version);
const lock = read(dir + 'vendor.lock.json');
const vendor = path.join(root, dir, 'vendor');
const upstream = process.argv.indexOf('--upstream');
const all = fs
  .readdirSync(vendor, { recursive: true })
  .filter((f) => fs.statSync(path.join(vendor, f)).isFile());
assert.equal(all.length, Object.keys(lock.files).length, 'Unexpected vendor files');
for (const [rel, hash] of Object.entries(lock.files)) {
  for (const base of [
    vendor,
    ...(upstream < 0 ? [] : [path.resolve(process.argv[upstream + 1], lock.directory)]),
  ]) {
    const actual = createHash('sha256')
      .update(fs.readFileSync(path.join(base, rel)))
      .digest('hex');
    assert.equal(actual, hash, 'Upstream file changed: ' + rel);
  }
}
console.log(
  'Manifests and marketplace OK, version',
  manifest.version,
  'upstream',
  lock.version,
  'files',
  all.length
);
