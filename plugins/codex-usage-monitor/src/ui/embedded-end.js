const api = window.monitorParts;
const ov = api.mountWindowOverlay();
const host = ov.capsuleHost;
host.style.setProperty('-webkit-app-region', 'no-drag');
host.style.pointerEvents = 'auto';
window.monitorFontReady?.then(() => ov.updateResponsiveLayout());
let busy = false,
  dirty = false,
  route = window.__monitorRoute();
function syncRoute() {
  const next = window.__monitorRoute();
  if (route === next) return false;
  route = next;
  void api.selectConversation(api.telemetryStore.getState().selectedConversationId, {
    hostRouteConversationId: route,
  });
  return true;
}
async function pulse() {
  if (syncRoute()) return;
  if (busy) {
    dirty = true;
    return;
  }
  busy = true;
  try {
    await api.fetchTelemetry();
  } finally {
    busy = false;
    if (dirty) {
      dirty = false;
      setTimeout(pulse, 55);
    }
  }
}
function visible() {
  const s = api.telemetryStore.getState().telemetry?.settings;
  const dock = window.__monitorDock();
  const enabled =
    !!dock &&
    !!s &&
    s.windowMountMode !== 'sidebar' &&
    s.enableWindowOverlay !== false &&
    dock.targetContainer.contains(host);
  host.style.visibility = enabled ? 'visible' : 'hidden';
  if (!enabled) host.style.pointerEvents = 'none';
  else host.style.pointerEvents = 'auto';
  return enabled && host.getBoundingClientRect().width > 10;
}
window.__codexPulse = () => {
  void pulse();
};
window.__codexRouteChanged = (thread) => {
  window.__savedRoute = thread;
  syncRoute();
};
window.__codexAttached = () => {
  syncRoute();
  return visible();
};
const obs = new MutationObserver(syncRoute);
obs.observe(document.body, {
  childList: true,
  subtree: true,
  attributeFilter: ['aria-current', 'href'],
});
api.telemetryStore.subscribe(
  (s) => s.telemetry,
  () => visible()
);
window.addEventListener('popstate', pulse);
window.addEventListener('hashchange', syncRoute);
window.navigation?.addEventListener('currententrychange', syncRoute);
visible();
void pulse();
