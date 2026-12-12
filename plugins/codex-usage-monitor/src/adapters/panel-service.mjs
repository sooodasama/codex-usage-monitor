import { maintenance } from '../updater/maintenance.mjs';
import { Monitor } from '../core/monitor.mjs';
import { refreshFx, settings, saveSettings } from '../services/settings.mjs';

// Each transport owns its Monitor, so changing a panel pin cannot switch a different process.
export const maintenancePaths = [
  '/api/cache/rebuild',
  '/api/cloud-sync',
  '/api/prices-sync',
  '/api/plugin-update',
];
export class PanelService {
  constructor(updates = maintenance) {
    this.updates = updates;
  }
  invalidate() {
    if (this.monitor) this.monitor.dirty = true;
  }
  close() {
    this.monitor?.close();
    this.monitor = null;
  }
  request(req, { kind, thread, scope, pin, onPin }) {
    const url = new URL(req.path, 'https://monitor.invalid');
    if (url.pathname === '/api/telemetry') {
      if (kind === 'tab' && !thread) throw Error('当前标签页未提供会话 ID，请从本机聊天中重新打开。');
      const m = (this.monitor ??= new Monitor(undefined, this.updates));
      if (kind !== 'tab') {
        url.searchParams.delete('conversationId');
        if (pin !== undefined && pin !== m.pin) {
          m.pin = pin;
          onPin?.();
        }
      }
      const d = m.snapshot(url.searchParams, thread, kind === 'desktop' && req.mode === 'capsule');
      this.updates.tick(d.settings.pluginUpdateMode);
      if (kind === 'desktop') d.codex.routeId = thread;
      if (kind === 'tab' && d.codex.missing) throw Error('当前会话没有本地统计，暂不显示其他聊天。');
      // The bridge reconstructs the two projections from a single copy per agent.
      if (d.activeConversation?.agents?.length) {
        delete d.activeConversation.recentSteps;
        delete d.activeConversation.aggregated.recentSteps;
        d.codex.packedSteps = true;
      }
      return d;
    }
    if (scope === 'monitor_read') throw Error('只允许读取统计');
    if (maintenancePaths.includes(req.path)) {
      if (kind === 'tab' && scope !== 'monitor_maintenance') throw Error('需要面板维护权限');
      if (req.path === '/api/cache/rebuild') {
        this.close();
        return { ok: true };
      }
      return this.updates.run(
        req.path === '/api/plugin-update'
          ? 'install'
          : req.path === '/api/prices-sync'
            ? 'prices'
            : 'check'
      );
    }
    if (req.path === '/api/fx-sync' || (req.path === '/api/settings' && req.body?.__fxAction === 'sync'))
      return refreshFx();
    if (req.path === '/api/settings' || req.path === '/api/settings/reset') {
      if (
        (kind === 'embedded' && !req.body) ||
        Object.keys(req.body || {}).some((k) => k.startsWith('__'))
      )
        return { ok: true, settings: settings() };
      return { ok: true, settings: saveSettings(req.body || {}, req.path.endsWith('/reset')) };
    }
    throw Error('当前版本不支持此操作');
  }
}
