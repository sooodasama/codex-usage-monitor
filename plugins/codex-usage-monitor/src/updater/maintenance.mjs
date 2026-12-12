import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomUUID } from 'node:crypto';
import prices from '../../assets/prices.json' with { type: 'json' };
import channel from '../../assets/channel.json' with { type: 'json' };
import manifest from '../../plugin.json' with { type: 'json' };
import { settings, profile } from '../services/settings.mjs';
import { GitHub, sha256, validRepo, validatePrices, compare, versionPattern } from './github.mjs';

const hour = 3600000,
  cool = 300000;
const root = fileURLToPath(new URL('../../', import.meta.url));
const marker = path.join(root, '.monitor-owner');
const worker = path.join(root, 'src', 'updater', 'apply.ps1');
function readText(f) {
  try {
    return fs.readFileSync(f, 'utf8').trim();
  } catch {
    return '';
  }
}
function readJson(f) {
  try {
    return JSON.parse(readText(f));
  } catch {
    return {};
  }
}
function atomic(file, value) {
  const tmp = file + '.' + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(value), { flag: 'wx' });
  try {
    fs.renameSync(tmp, file);
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}
async function apply(bytes, target) {
  const dir = fs.mkdtempSync(path.join(profile, 'upgrade-'));
  const zip = path.join(dir, 'package.zip');
  try {
    fs.writeFileSync(zip, bytes, { flag: 'wx' });
    const shell = path.join(
      process.env.SystemRoot,
      'System32',
      'WindowsPowerShell',
      'v1.0',
      'powershell.exe'
    );
    await promisify(execFile)(
      shell,
      [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        worker,
        '-Archive',
        zip,
        '-Digest',
        sha256(bytes),
        '-Version',
        target,
      ],
      // Let Windows PowerShell discover its own modules, even when the host is PowerShell 7.
      {
        windowsHide: true,
        cwd: dir,
        env: Object.fromEntries(
          Object.entries(process.env).filter(([k]) => k.toLowerCase() !== 'psmodulepath')
        ),
      }
    );
  } catch {
    throw Error('安装未完成，请检查本地市场、脚本策略和运行环境，或使用完整包升级。');
  } finally {
    // Cleanup can be delayed by a Windows file scanner after a successful switch.
    try {
      fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
    } catch {}
  }
}
const isNewer = (v, base) => typeof v === 'string' && versionPattern.test(v) && compare(v, base) > 0;
export class Maintenance {
  constructor({
    dir = profile,
    source = channel,
    version = manifest.version,
    client,
    install,
    preferences = settings,
    now = Date.now,
    owner = readText(marker),
  } = {}) {
    this.version = version;
    this.preferences = preferences;
    this.now = now;
    this.client =
      client || (!process.env.CUM_DATA_DIR && validRepo(source.repository) ? new GitHub(source) : null);
    this.install =
      install ||
      (!process.env.CUM_DATA_DIR &&
      process.platform === 'win32' &&
      /^[a-f0-9]{32}$/.test(owner) &&
      fs.existsSync(worker)
        ? apply
        : null);
    this.owner = owner;
    const channelId = sha256(JSON.stringify([source.repository, source.preview, version])).slice(0, 16);
    this.dir = dir;
    this.file = path.join(dir, 'updates-' + channelId + '.json');
    this.lock = this.file + '.lock';
    this.state = {};
    this.cachedAt = -Infinity;
  }
  current() {
    const now = this.now();
    if (this.client && now - this.cachedAt >= 500) {
      this.cachedAt = now;
      const state = readJson(this.file);
      this.state = state && typeof state === 'object' ? state : {};
      if (this.state.prices) {
        try {
          validatePrices(this.state.prices);
        } catch {
          delete this.state.prices;
        }
      }
    }
    const s = this.state;
    const updated = this.owner && s.installedOwner === this.owner && isNewer(s.installed, this.version);
    const latest = isNewer(s.latest, this.version) ? s.latest : this.version;
    const running = !!s.started && now - s.started >= 0 && now - s.started < 10 * 60000;
    const table = s.prices ? { ...prices, ...s.prices } : prices;
    const cloudStatus = {
      configured: !!this.client,
      managed: !!this.install,
      installMode: this.install ? 'zip' : 'source',
      currentPluginVersion: this.version,
      latestPluginVersion: latest,
      updateAvailable: !updated && latest !== this.version,
      isSyncing: running && s.action === 'sync',
      isUpdating: running && s.action === 'install',
      pendingVersion: updated ? s.installed : null,
      source: s.prices ? 'remote' : 'local',
      modelCount: Object.keys(table).length,
      catalogVersion: s.priceHash || this.version,
      lastSyncedAtMs: s.pricesAt || 0,
      lastCheckedAtMs: s.checked || 0,
      lastSyncError: s.syncError || null,
      lastUpdateError: s.installError || null,
      lastUpdateResult: s.result || null,
      statusNote: !this.client
        ? '未配置发布仓库'
        : updated
          ? 'v' + s.installed + ' 已安装，完全退出并重新打开客户端后生效'
          : running
            ? s.action === 'install'
              ? '正在校验并安装…'
              : '正在检查…'
            : s.installError ||
              (!this.install ? '源码版 · 手动升级' : !s.checked && !s.syncError ? '尚未检查版本' : ''),
    };
    return { cloudStatus, table };
  }
  tick(mode) {
    if (!this.client || mode === 'off' || this.task) return;
    const { cloudStatus: c } = this.current();
    if (c.pendingVersion || c.isUpdating || c.isSyncing) return;
    const s = this.state;
    if (!this.due(s, mode)) return;
    void this.run('background').catch(() => {});
  }
  due(s, mode) {
    const now = this.now();
    const due = (time, delay) => !time || now < time || now - time >= delay;
    return (
      (due(s.attempt, cool) && (due(s.checked, 6 * hour) || due(s.pricesAt, 6 * hour))) ||
      (mode === 'auto' &&
        !s.syncError &&
        this.install &&
        isNewer(s.latest, this.version) &&
        s.autoAttempt !== s.latest)
    );
  }
  run(action) {
    if (!this.client)
      return Promise.resolve(
        this.response(false, '此构建尚未绑定发布仓库。请使用已配置发布源的发行包。')
      );
    if (this.task) return Promise.resolve(this.response(false, '已有更新操作正在进行，请稍后重试。'));
    this.task = this.execute(action)
      .catch((e) => this.response(false, e.message))
      .finally(() => {
        this.task = null;
      });
    return this.task;
  }
  response(ok, message) {
    const { cloudStatus } = this.current();
    if (!ok) cloudStatus.lastSyncError = message;
    return { ok, message, cloudStatus, restarting: false };
  }
  async execute(action) {
    fs.mkdirSync(this.dir, { recursive: true });
    // Share one lock across the tab, launcher and native overlay.
    let fd;
    try {
      fd = fs.openSync(this.lock, 'wx');
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      if (Date.now() - fs.statSync(this.lock).mtimeMs < 10 * 60000)
        return this.response(false, '另一个面板正在更新，请稍后重试。');
      fs.unlinkSync(this.lock);
      fd = fs.openSync(this.lock, 'wx');
    }
    try {
      this.cachedAt = -Infinity;
      const current = this.current().cloudStatus;
      const s = this.state;
      const save = () => {
        atomic(this.file, s);
        this.cachedAt = -Infinity;
      };
      const mode = this.preferences().pluginUpdateMode;
      const background = action === 'background';
      if (background && (mode === 'off' || !this.due(s, mode))) return this.response(true, '');
      if (current.pendingVersion && action !== 'prices') return this.response(true, current.statusNote);
      let ok = true,
        message = '';
      s.started = this.now();
      s.action = 'sync';
      save();
      try {
        if (action !== 'prices') {
          s.attempt = this.now();
          try {
            const release = await this.client.latest(this.version);
            s.latest = release.version;
            s.digest = release.digest;
            s.checked = this.now();
            s.syncError = null;
            if (s.latest !== s.autoAttempt) {
              s.installError = null;
              s.result = null;
            }
          } catch (e) {
            ok = false;
            s.syncError = message = '检查版本失败 · ' + e.message;
          }
        }
        if (action === 'prices' || background) {
          try {
            const fresh = validatePrices(await this.client.catalog());
            s.prices = fresh;
            s.priceHash = sha256(JSON.stringify(fresh));
            s.pricesAt = this.now();
          } catch (e) {
            if (!background) {
              ok = false;
              message = '价格表同步失败 · ' + e.message;
            }
          }
        }
        const auto = background && mode === 'auto' && this.install && s.autoAttempt !== s.latest;
        if (ok && action === 'install' && (!this.install || !isNewer(s.latest, this.version))) {
          ok = false;
          message = !this.install
            ? '源码安装由本地仓库管理，请更新源码后重新注册插件。'
            : '当前没有可安装的新版本。';
        }
        if (ok && (auto || action === 'install') && isNewer(s.latest, this.version)) {
          s.action = 'install';
          s.autoAttempt = s.latest;
          s.installError = null;
          save();
          try {
            const bytes = await this.client.archive({ version: s.latest, digest: s.digest });
            if (auto && this.preferences().pluginUpdateMode !== 'auto') {
              s.autoAttempt = null;
              message = '已取消自动更新。';
            } else {
              await this.install(bytes, s.latest);
              s.installedOwner = this.owner;
              s.installed = s.latest;
              message = 'v' + s.latest + ' 已安装，完全退出并重新打开客户端后生效。';
            }
          } catch (e) {
            ok = false;
            s.installError = message = e.message;
          }
          s.result = { ok, message, updatedAtMs: this.now() };
        }
      } finally {
        s.started = null;
        s.action = null;
        save();
      }
      return this.response(ok, message);
    } finally {
      fs.closeSync(fd);
      fs.rmSync(this.lock, { force: true });
    }
  }
}
export const maintenance = new Maintenance();
