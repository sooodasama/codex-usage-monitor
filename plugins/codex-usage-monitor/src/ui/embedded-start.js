// Runs only in our own small, isolated renderer world.
window.__insideCodex = true;
const routePattern =
  /^\/(?:local|thread)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?=$|[/?#&])/i;
window.__monitorRoute = () => {
  const route =
    location.pathname.match(routePattern)?.[1] || location.hash.slice(1).match(routePattern)?.[1];
  if (route) return route.toLowerCase();
  const current = document.querySelector(
    'a[aria-current="page"][href*="/local/"],a[aria-current="page"][href*="/thread/"]'
  );
  return (
    current?.getAttribute('href')?.match(routePattern)?.[1] ||
    window.__savedRoute ||
    ''
  ).toLowerCase();
};
window.__monitorDock = () => {
  const header = document.querySelector('[data-app-shell-titlebar]');
  if (!header) return null;
  const ends = header.querySelectorAll('[data-app-shell-header-slot="end"]');
  for (const end of ends) {
    if (end.closest('[inert],[aria-hidden="true"]') || !end.getClientRects().length) continue;
    const container =
      end.querySelector('.gap-toolbar-action') || end.querySelector('.inline-flex') || end;
    if (!/flex/.test(getComputedStyle(container).display)) continue;
    const titlebar = end.closest('[data-app-shell-main-titlebar]') || header;
    return { kind: 'flow', titlebar, targetContainer: container };
  }
  return null;
};
// In Codex the end slot can be the first or only child. Its own left edge
// moves when the capsule shrinks, so measuring from that edge causes a loop.
window.__monitorRoom = ({ titlebar, targetContainer: row }) => {
  const bounds = titlebar.getBoundingClientRect();
  const group = row.getBoundingClientRect();
  const style = getComputedStyle(row);
  const gap = parseFloat(style.columnGap) || 0;
  let buttons = 0;
  for (const el of row.children) {
    if (el.classList.contains('wm-capsule-host') || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0) buttons += r.width + gap;
  }
  let left = bounds.left + 8;
  for (const el of titlebar.querySelectorAll(
    'button,[role="button"],[role="menubar"],[data-app-shell-header-slot="center"]'
  )) {
    if (row.contains(el) || el.contains(row) || !el.getClientRects().length) continue;
    const r = el.getBoundingClientRect();
    if (r.right <= group.right - buttons && r.width < bounds.width * 0.8)
      left = Math.max(left, r.right + 8);
  }
  return Math.max(
    0,
    Math.min(group.right, bounds.right) - buttons - left - (parseFloat(style.paddingRight) || 0) - 4
  );
};
const pending = new Map();
let number = 0;
window.__usageResult = (id, value, err) => {
  const r = pending.get(id);
  if (!r) return;
  pending.delete(id);
  clearTimeout(r.timer);
  if (err) r.reject(Error(err));
  else r.resolve(value);
};
window.__readUsage = ({ path, body }) =>
  new Promise((resolve, reject) => {
    const id = ++number;
    const timer = setTimeout(
      () => {
        pending.delete(id);
        reject(Error('用量更新超时'));
      },
      path === '/api/plugin-update' ? 120000 : 20000
    );
    pending.set(id, { resolve, reject, timer });
    window.codexMonitorLocal(
      JSON.stringify({
        id,
        path,
        body,
        thread: window.__monitorRoute(),
        pin: window.monitorParts?.telemetryStore.getState().selectedConversationId || '',
      })
    );
  });
