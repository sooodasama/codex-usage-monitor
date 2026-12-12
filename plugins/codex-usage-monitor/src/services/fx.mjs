import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  SUPPORTED_CURRENCY_CODES,
  resolveEffectiveCurrency,
} from '../../vendor/shared/currency-catalog.mjs';
const day = 86400000;
const sources = [
  ['frankfurter', 'https://api.frankfurter.dev/v1/latest?base=USD'],
  ['er-api', 'https://open.er-api.com/v6/latest/USD'],
];
function valid(raw) {
  if (raw?.base !== 'USD' || !['frankfurter', 'er-api', 'mixed'].includes(raw.source)) return null;
  const date = raw.date;
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    !Number.isFinite(Date.parse(date)) ||
    Date.parse(date) > Date.now() + day
  )
    return null;
  const rates = {};
  for (const code of SUPPORTED_CURRENCY_CODES) {
    const n = raw.rates?.[code];
    if (code !== 'USD' && Number.isFinite(n) && n > 0 && n < 1e7) rates[code] = n;
  }
  if (!Object.keys(rates).length) return null;
  const t = Number(raw.fetchedAtMs);
  return {
    base: 'USD',
    date,
    source: raw.source,
    rates,
    fetchedAtMs: t > 0 && t <= Date.now() + 60000 ? t : 0,
  };
}
function read(file) {
  try {
    if (file && fs.statSync(file).size < 64000) return valid(JSON.parse(fs.readFileSync(file, 'utf8')));
  } catch {}
}
async function download([source, url]) {
  const res = await fetch(url, {
    redirect: 'error',
    credentials: 'omit',
    signal: AbortSignal.timeout(3500),
  });
  if (!res.ok) throw Error('FX unavailable');
  const data = await res.json();
  const date =
    source === 'er-api'
      ? new Date(data.time_last_update_unix * 1000).toISOString().slice(0, 10)
      : data.date;
  return valid({
    base: data.base || data.base_code,
    date,
    source,
    rates: data.rates,
    fetchedAtMs: Date.now(),
  });
}
// Read the original plugin's public FX cache without modifying it. Only fixed
// public USD endpoints receive requests. No session or model data is attached.
export class FxRates {
  constructor(
    profile,
    {
      external = path.join(
        os.homedir(),
        '.gemini',
        'antigravity',
        'sidecar_data',
        'usage-monitor',
        'panel',
        'data',
        'fx_rates_cache.json'
      ),
      load = download,
    } = {}
  ) {
    this.file = path.join(profile, 'fx_rates_cache.json');
    this.external = external;
    this.load = load;
    this.nextRead = 0;
    this.retry = 0;
  }
  current() {
    if (Date.now() >= this.nextRead) {
      this.nextRead = Date.now() + 2000;
      const best = [this.latest, read(this.file), read(this.external)]
        .filter(Boolean)
        .sort((a, b) => b.date.localeCompare(a.date) || b.fetchedAtMs - a.fetchedAtMs)[0];
      if (best) this.latest = best;
    }
    return this.latest || { source: 'builtin', rates: {}, fetchedAtMs: 0 };
  }
  refresh(settings, force = false) {
    const code = resolveEffectiveCurrency(settings.displayCurrency, settings.language);
    const prev = this.current();
    if (this.pending) return this.pending;
    if (
      code === 'USD' ||
      (!force && Date.now() < this.retry) ||
      (!force && prev.rates[code] && Date.now() - prev.fetchedAtMs < day)
    )
      return Promise.resolve(prev);
    this.retry = Date.now() + 300000;
    this.pending = (async () => {
      for (const api of sources) {
        try {
          const result = valid(await this.load(api));
          if (!result?.rates[code] || result.date < (this.latest?.date || '')) continue;
          this.latest = result;
          const tmp = this.file + '.' + randomUUID();
          fs.mkdirSync(path.dirname(this.file), { recursive: true });
          fs.writeFileSync(tmp, JSON.stringify(result));
          fs.renameSync(tmp, this.file);
          break;
        } catch {}
      }
      return this.current();
    })().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }
}
