import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import {
  GitHub,
  sha256,
  validatePrices,
  validRepo,
  download,
} from '../plugins/codex-usage-monitor/src/updater/github.mjs';
import { Maintenance } from '../plugins/codex-usage-monitor/src/updater/maintenance.mjs';
import { PanelService } from '../plugins/codex-usage-monitor/src/adapters/panel-service.mjs';
import { quote } from '../plugins/codex-usage-monitor/src/services/pricing.mjs';

const source = { repository: 'fixture/test', preview: false };
const payload = Buffer.from('synthetic archive');
const checksum = sha256(payload);
const fakeRelease = (v, extra = {}) => ({
  tag_name: 'v' + v,
  assets: [
    {
      name: 'codex-usage-monitor-' + v + '-win-x64.zip',
      digest: 'sha256:' + checksum,
      state: 'uploaded',
    },
    { name: 'SHA256SUMS.txt', state: 'uploaded' },
  ],
  ...extra,
});

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-updater-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const f = { mode: 'manual', time: Date.now(), checks: 0, prices: 0, installs: 0, downloads: 0 };
  const opts = {
    dir,
    source,
    version: '0.4.1',
    owner: 'fixture',
    now: () => f.time,
    preferences: () => ({ pluginUpdateMode: f.mode }),
    client: {
      latest: async () => {
        f.checks++;
        return { version: '0.4.2' };
      },
      archive: async () => {
        f.downloads++;
        return payload;
      },
      catalog: async () => {
        f.prices++;
        return { sample: [4, 2, 8] };
      },
    },
    install: async (b, v) => {
      assert.deepEqual(b, payload);
      assert.equal(v, '0.4.2');
      f.installs++;
    },
  };
  f.opts = opts;
  f.service = new Maintenance(opts);
  f.refresh = async () => {
    f.service.tick(f.mode);
    await f.service.task;
  };
  return f;
}
test('release selection uses numeric versions, channel and required attachments', async () => {
  const response = [
    fakeRelease('0.4.9'),
    fakeRelease('0.4.12'),
    fakeRelease('0.4.21', { draft: true }),
    fakeRelease('0.5.0', { prerelease: true }),
    fakeRelease('9.0.0', { assets: [] }),
    fakeRelease('../bad'),
  ];
  const read = async () => Buffer.from(JSON.stringify(response));
  assert.equal((await new GitHub(source, read).latest('0.4.1')).version, '0.4.12');
  assert.equal((await new GitHub({ ...source, preview: true }, read).latest('0.4.1')).version, '0.5.0');
  assert.equal((await new GitHub(source, read).latest('1.0.0')).version, '1.0.0');
  assert.equal(validRepo('owner/../../host'), false);
});
test('stable distribution ignores a newer preview even when it is the only update', async () => {
  const channel = JSON.parse(
    fs.readFileSync(
      new URL('../plugins/codex-usage-monitor/assets/channel.json', import.meta.url),
      'utf8'
    )
  );
  const feed = [fakeRelease('0.4.3', { prerelease: true }), fakeRelease('0.4.2')];
  const reader = new GitHub({ ...channel, repository: source.repository }, async () =>
    Buffer.from(JSON.stringify(feed))
  );
  assert.deepEqual(await reader.latest('0.4.2'), { version: '0.4.2', digest: null });
});

test('only approved https downloads, bounded bodies and fixed archive hashes', async () => {
  const target = { version: '0.4.2', digest: 'sha256:' + checksum };
  const sum = Buffer.from(checksum + '  codex-usage-monitor-0.4.2-win-x64.zip\n');
  const api = new GitHub(source, async (url) => (url.endsWith('.txt') ? sum : payload));
  assert.deepEqual(await api.archive(target), payload);
  await assert.rejects(api.archive({ ...target, digest: 'sha256:' + sha256('bad') }), /清单/);
  api.read = async (url) => (url.endsWith('.txt') ? sum : Buffer.from('corrupt'));
  await assert.rejects(api.archive(target), /SHA-256/);
  await assert.rejects(
    download('https://api.github.com/', 10, 1000, async () =>
      Response.redirect('https://example.invalid/')
    ),
    /下载地址/
  );
  await assert.rejects(
    download('https://api.github.com/', 2, 1000, async () => new Response('large')),
    /过大/
  );
});
test('manual checks do not install, independent prices override bundled rates below custom prices', async (t) => {
  const f = fixture(t);
  const tab = new PanelService(f.service);
  const send = (scope, url) => tab.request({ path: url }, { kind: 'tab', scope });
  assert.throws(() => send('monitor_read', '/api/plugin-update'));
  assert.throws(() => send('monitor_preferences', '/api/plugin-update'));
  const result = await send('monitor_maintenance', '/api/cloud-sync');
  assert.equal(result.cloudStatus.updateAvailable, true);
  assert.equal(f.prices + f.downloads, 0);
  await send('monitor_maintenance', '/api/prices-sync');
  assert.equal(f.checks, 1);
  const { table, cloudStatus } = f.service.current();
  assert.equal(cloudStatus.source, 'remote');
  assert.deepEqual(quote('sample', {}, table).rates, [4, 2, 8]);
  assert.deepEqual(quote('sample', { sample: [3, 1, 9] }, table).rates, [3, 1, 9]);
  f.service.client.catalog = async () => ({ sample: [1, -2, 3] });
  assert.equal((await f.service.run('prices')).ok, false);
  assert.deepEqual(f.service.current().table.sample, [4, 2, 8]);
  assert.throws(() => validatePrices({ default: [0, 0, 0] }));
  assert.equal(
    (await send('monitor_maintenance', '/api/plugin-update')).cloudStatus.pendingVersion,
    '0.4.2'
  );
  assert.equal(f.installs, 1);
});
test('off suppresses background work, manual sync uses the six hour cache across processes', async (t) => {
  const f = fixture(t);
  f.mode = 'off';
  await f.refresh();
  assert.equal(f.checks + f.prices, 0);
  f.mode = 'manual';
  await f.refresh();
  f.service = new Maintenance(f.opts);
  f.time += 6 * 3600000 - 10;
  await f.refresh();
  assert.equal(f.checks, 1);
  f.time += 11;
  await f.refresh();
  assert.equal(f.checks, 2);
  assert.equal(f.installs, 0);
});
test('auto retries network failures after cooldown and never duplicates installation', async (t) => {
  const f = fixture(t);
  f.mode = 'auto';
  const latest = f.opts.client.latest;
  f.opts.client.latest = async () => {
    f.checks++;
    throw Error('offline');
  };
  await f.refresh();
  f.time += 299999;
  await f.refresh();
  assert.equal(f.checks, 1);
  f.opts.client.latest = latest;
  f.time += 2;
  await f.refresh();
  assert.equal(f.installs, 1);
  f.time += 24 * 3600000;
  f.service = new Maintenance(f.opts);
  await f.refresh();
  assert.equal(f.installs, 1);
  assert.equal(f.service.current().cloudStatus.updateAvailable, false);
});
test('auto failure is reported once per version and a manual retry is allowed', async (t) => {
  const f = fixture(t);
  f.mode = 'auto';
  const install = f.service.install;
  f.service.install = async () => {
    throw Error('failed switch');
  };
  await f.refresh();
  f.time += 7 * 3600000;
  await f.refresh();
  assert.equal(f.downloads, 1);
  assert.ok(f.service.current().cloudStatus.lastUpdateError);
  f.service.install = install;
  assert.equal((await f.service.run('install')).ok, true);
  assert.equal(f.installs, 1);
});
test('other panels share the update lock and cancelling automatic updates stops installation', async (t) => {
  const f = fixture(t);
  f.mode = 'auto';
  let unlock;
  const other = new Maintenance(f.opts);
  f.opts.client.archive = async () =>
    new Promise((resolve) => {
      unlock = resolve;
    });
  const running = f.refresh();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal((await other.run('install')).ok, false);
  f.mode = 'off';
  unlock(payload);
  await running;
  assert.equal(f.installs, 0);
});
test('no feed or unmanaged checkout never launches a local updater', async (t) => {
  const f = fixture(t);
  f.mode = 'auto';
  const unbound = new Maintenance({ ...f.opts, source: { repository: '' }, client: null });
  assert.equal((await unbound.run('check')).ok, false);
  f.service.install = null;
  await f.refresh();
  assert.equal(f.downloads, 0);
  assert.equal((await f.service.run('install')).ok, false);
  assert.equal(f.installs, 0);
});
