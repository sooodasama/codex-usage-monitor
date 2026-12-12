import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHash, randomUUID } from 'node:crypto';
import {
  createDefaultSettingsObject,
  normalizeFullSettings,
} from '../../vendor/backend/settings/schema.mjs';
import { FxRates } from './fx.mjs';
export const home = path.resolve(process.env.CODEX_HOME || path.join(os.homedir(), '.codex'));
export const profile =
  process.env.CUM_DATA_DIR ||
  path.join(
    process.env.LOCALAPPDATA || os.tmpdir(),
    'CodexUsageMonitor',
    createHash('sha256').update(home).digest('hex').slice(0, 12)
  );
const prefs = path.join(profile, 'preferences.json');
export const fx = new FxRates(profile, process.env.CUM_DATA_DIR ? { external: null } : {});
export async function refreshFx() {
  return {
    ok: true,
    fxStatus: process.env.CUM_DATA_DIR ? fx.current() : await fx.refresh(settings(), true),
  };
}
export function settings() {
  let raw = {};
  try {
    raw = JSON.parse(fs.readFileSync(prefs, 'utf8'));
  } catch {}
  const settings = normalizeFullSettings({
    ...createDefaultSettingsObject(),
    language: 'zh-CN',
    ...raw,
  });
  // Imported layouts may include unsupported composer positions and metrics.
  settings.capsuleItemZones = {};
  if (settings.windowMountMode === 'composer') settings.windowMountMode = 'dual';
  settings.showStepSafetyReview = false;
  settings.topbarCapsuleSlots = settings.topbarCapsuleSlots.filter(
    (k) => !['argon_weekly', 'claude_5h', 'claude_weekly', 'cache_ttl'].includes(k)
  );
  if (!settings.topbarCapsuleSlots.length) settings.topbarCapsuleSlots = ['tps', 'ttft', 'context'];
  const rates = {};
  for (const [k, v] of Object.entries(raw.prices || {})) {
    if (
      k !== '__proto__' &&
      /^[a-z0-9._/-]{1,100}$/i.test(k) &&
      Array.isArray(v) &&
      v.length === 3 &&
      v.every((x) => Number.isFinite(x) && x >= 0 && x < 1e5)
    )
      rates[k] = v;
  }
  return {
    ...settings,
    prices: rates,
    includeLegacy: raw.includeLegacy === true,
    autoConfigureLaunch: false,
    enableCliUsageHook: false,
    developerModeEnabled: false,
    enableRemoteSshTelemetry: false,
    experimentalQuotaReservation: false,
    riskyFeaturesEnabled: false,
    accountSwitchRiskAccepted: false,
    contextWindowMainEnabled: false,
    enableCliStatusLine: false,
  };
}
export function saveSettings(patch, reset = false) {
  const s = reset ? { language: 'zh-CN' } : settings();
  if (!reset) for (const k of Object.keys(s)) if (Object.hasOwn(patch, k)) s[k] = patch[k];
  const value = JSON.stringify(s);
  if (value.length > 256000) throw Error('设置体积过大');
  fs.mkdirSync(profile, { recursive: true });
  const tmp = prefs + '.' + randomUUID();
  fs.writeFileSync(tmp, value);
  fs.renameSync(tmp, prefs);
  return settings();
}
