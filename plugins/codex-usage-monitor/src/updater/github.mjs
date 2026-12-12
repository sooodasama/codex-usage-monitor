import { createHash } from 'node:crypto';

const hosts = new Set([
  'api.github.com',
  'raw.githubusercontent.com',
  'github.com',
  'release-assets.githubusercontent.com',
  'objects.githubusercontent.com',
]);
export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const validRepo = (s) =>
  typeof s === 'string' &&
  /^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9._-]{0,99}$/i.test(s) &&
  !s.includes('..');
export const versionPattern = /^(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})\.(?:0|[1-9]\d{0,7})$/;
export function compare(a, b) {
  const lhs = a.split('.'),
    rhs = b.split('.');
  for (let i = 0; i < 3; i++) {
    const d = Number(lhs[i]) - Number(rhs[i]);
    if (d) return d;
  }
  return 0;
}
export async function download(url, maxBytes, timeout = 10000, send = fetch) {
  const signal = AbortSignal.timeout(timeout);
  for (let i = 0; i < 5; i++) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || u.port || u.username || u.password || !hosts.has(u.hostname))
      throw Error('不受信任的下载地址');
    const res = await send(u, {
      redirect: 'manual',
      signal,
      credentials: 'omit',
      headers: { 'User-Agent': 'codex-usage-monitor', 'Cache-Control': 'no-cache' },
    });
    if ([301, 302, 303, 307, 308].includes(res.status) && res.headers.has('location')) {
      await res.body?.cancel();
      url = new URL(res.headers.get('location'), u);
      continue;
    }
    if (!res.ok) {
      await res.body?.cancel();
      throw Error('GitHub HTTP ' + res.status);
    }
    if (Number(res.headers.get('content-length')) > maxBytes) {
      await res.body?.cancel();
      throw Error('文件过大');
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of res.body) {
      total += chunk.length;
      if (total > maxBytes) throw Error('文件过大');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  throw Error('下载重定向过多');
}
export function validatePrices(raw) {
  const values = raw && typeof raw === 'object' && !Array.isArray(raw) ? Object.entries(raw) : [];
  if (
    !values.length ||
    values.length > 2000 ||
    !values.every(
      ([k, v]) =>
        /^[a-z0-9][a-z0-9._/-]{0,99}$/.test(k) &&
        !['constructor', 'prototype', 'default'].includes(k) &&
        Array.isArray(v) &&
        v.length === 3 &&
        v.every((n) => Number.isFinite(n) && n >= 0 && n < 100000)
    )
  )
    throw Error('价格表格式不正确，保留上次有效价格');
  return raw;
}
export class GitHub {
  constructor(channel, read = download) {
    if (!validRepo(channel.repository)) throw Error('未配置 GitHub 仓库');
    this.repository = channel.repository;
    this.preview = channel.preview === true;
    this.read = read;
  }
  async catalog() {
    const raw = await this.read(
      'https://raw.githubusercontent.com/' +
        this.repository +
        '/main/plugins/codex-usage-monitor/assets/prices.json',
      256000
    );
    return validatePrices(JSON.parse(raw.toString()));
  }
  async latest(current) {
    const raw = await this.read(
      'https://api.github.com/repos/' + this.repository + '/releases?per_page=30',
      4 * 1024 * 1024
    );
    const releases = JSON.parse(raw.toString());
    if (!Array.isArray(releases)) throw Error('无法识别 GitHub 发布清单');
    let version = current,
      digest = null;
    for (const item of releases) {
      if (
        !item ||
        item.draft ||
        (!this.preview && item.prerelease) ||
        !/^v/.test(item.tag_name) ||
        !Array.isArray(item.assets)
      )
        continue;
      const v = item.tag_name.slice(1);
      if (!versionPattern.test(v) || compare(v, version) <= 0) continue;
      const zip = item.assets.find((a) => a.name === this.name(v) && a.state === 'uploaded');
      if (!zip || !item.assets.some((a) => a.name === 'SHA256SUMS.txt' && a.state === 'uploaded'))
        continue;
      if (zip.digest != null && !/^sha256:[a-f0-9]{64}$/.test(zip.digest)) continue;
      version = v;
      digest = zip.digest || null;
    }
    return { version, digest };
  }
  name(v) {
    return 'codex-usage-monitor-' + v + '-win-x64.zip';
  }
  async archive({ version, digest }) {
    if (!versionPattern.test(version)) throw Error('版本号不正确');
    // Construct the URLs ourselves. Release text, external links and caller-provided paths are never executed.
    const base = 'https://github.com/' + this.repository + '/releases/download/v' + version + '/';
    const name = this.name(version);
    const sums = (await this.read(base + 'SHA256SUMS.txt', 16384))
      .toString()
      .split(/\r?\n/)
      .map((x) => x.split(/\s+/))
      .filter((a) => a.length === 2 && a[1] === name);
    if (
      sums.length !== 1 ||
      !/^[a-f0-9]{64}$/.test(sums[0][0]) ||
      (digest && digest !== 'sha256:' + sums[0][0])
    )
      throw Error('发布包校验清单不匹配');
    const bytes = await this.read(base + name, 64 * 1024 * 1024, 60000);
    if (sha256(bytes) !== sums[0][0]) throw Error('更新包 SHA-256 不匹配，已停止安装');
    return bytes;
  }
}
