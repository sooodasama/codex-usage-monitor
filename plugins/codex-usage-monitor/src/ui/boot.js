(() => {
  const { mountWindowOverlay, uiStore, telemetryStore, fetchTelemetry } = window.monitorParts;
  const send = window.monitorEvent;
  if (!window.__nativeOverlay) return; // The MCP tab uses the standard sidebar entry.
  const capsule = window.__capsule;
  const root = document.documentElement;
  root.classList.add(capsule ? 'capsule' : 'portal', 'dark');
  root.setAttribute('data-theme', 'dark');
  window.__availableWidth = 1280;
  const overlay = (window.localOverlay = mountWindowOverlay());
  const { panels, capsuleHost, capsuleShadow, portalShadow } = overlay;
  if (capsule) capsuleHost.toggleAttribute('data-native-idle', true);
  const { popoverEl, hoverTipEl, multiPanelEl } = panels.elements;
  const refresh = (window.refreshMonitor = () => fetchTelemetry({ force: true }));
  window.monitorRouteChanged = (thread) => {
    window.__boundThread = thread || '';
    const selected = telemetryStore.getState().selectedConversationId;
    // selectConversation invalidates pending requests from the previous chat.
    void window.monitorParts.selectConversation(selected, {
      hostRouteConversationId: window.__boundThread,
    });
  };
  window.monitorPulse = () => {
    if (capsule || ['panel', 'multi', 'peek'].includes(requested?.kind)) void fetchTelemetry();
  };
  const settings = () => telemetryStore.getState().telemetry?.settings;
  const stopNow = { immediate: true, skipRecordClosed: true };
  let previous = '',
    slot = '',
    requested = null;
  function metrics() {
    const s = settings();
    if (!s) return;
    const scale = { lg: 1.09, xl: 1.18 }[s.fontScale] || 1;
    if (capsule) {
      let width = Math.ceil(capsuleHost.getBoundingClientRect().width);
      if (!width) return;
      const message = {
        width,
        enabled: s.windowMountMode !== 'sidebar' && s.enableWindowOverlay !== false,
        panelWidth: s.popoverWidthMode === 'custom' ? s.popoverWidth : Math.round(540 * scale),
        hover: s.capsuleHoverMode,
        interactive: s.hoverInteractive !== false,
      };
      if (previous !== JSON.stringify(message)) {
        previous = JSON.stringify(message);
        send('resize', message);
      }
    } else if (requested?.kind === 'peek' || requested?.kind === 'multi') {
      const multi = panels.multiOpen,
        el = multi ? multiPanelEl : hoverTipEl;
      if (el.hidden || !el.offsetHeight) return;
      const width = multi
        ? el.classList.contains('is-empty')
          ? 256
          : 522
        : el.classList.contains('is-single-metric')
          ? 244
          : el.classList.contains('is-single-slot')
            ? 344
            : 522;
      const message = { height: el.offsetHeight, width: Math.round(width * scale) };
      if (previous !== JSON.stringify(message)) {
        previous = JSON.stringify(message);
        send('peekSize', message);
      }
    }
  }
  const ro = new ResizeObserver(metrics);
  window.monitorFontReady?.then(() => {
    overlay.updateResponsiveLayout();
    metrics();
  });
  for (const el of capsule ? [capsuleHost] : [multiPanelEl, hoverTipEl]) ro.observe(el);
  let previousChat;
  telemetryStore.subscribe(
    (s) => s.telemetry,
    (d) => {
      if (capsule && d?.codex && previousChat !== d.activeConversation?.cascadeId) {
        previousChat = d.activeConversation?.cascadeId;
        if (previousChat && previousChat === d.codex.routeId) send('following');
      }
      if (requested && !capsule && requested.waiting && settings()) show(requested);
      metrics();
      setTimeout(metrics, 60);
      requestAnimationFrame(metrics);
    }
  );
  window.setMonitorMode = (payload) => {
    if (capsule) {
      if (payload.kind === 'pointer') capsuleHost.toggleAttribute('data-native-idle', !payload.over);
      if (payload.kind === 'caption') root.style.setProperty('--caption-bg', payload.color);
      if (payload.kind === 'space' && payload.width !== window.__availableWidth) {
        window.__availableWidth = payload.width;
        overlay.updateResponsiveLayout();
        metrics();
      }
      return;
    }
    show(payload);
  };
  // Move the outer HWND with the same easing as the content. While retracting,
  // mirror the card opacity so that its opaque WebView background also fades.
  function syncWindow(payload, el) {
    const { sequence, kind, moving } = payload;
    if (sequence == null || (!moving && kind !== 'retract')) return;
    const closing = kind === 'retract';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ease = getComputedStyle(el).getPropertyValue('--ease-modern').trim() || 'ease-out';
    const clock = new Animation(
      new KeyframeEffect(null, [], { duration: closing ? 175 : 200, easing: ease, fill: 'both' })
    );
    clock.play();
    function frame() {
      if (requested !== payload) {
        clock.cancel();
        return;
      }
      const done = reduced || clock.playState === 'finished' || el.hidden;
      const progress = done
        ? 1
        : closing
          ? 1 - Number(getComputedStyle(el).opacity)
          : clock.effect.getComputedTiming().progress;
      send('hoverFrame', { sequence, progress });
      if (done || progress >= 1) clock.cancel();
      else requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function show(payload) {
    requested = payload;
    const { kind, view, slot: key } = payload;
    if (kind !== 'hide' && kind !== 'retract' && !settings()) {
      payload.waiting = true;
      return;
    }
    payload.waiting = false;
    if (kind === 'hide' || kind === 'retract') {
      const el = panels.multiOpen ? multiPanelEl : hoverTipEl;
      const options = kind === 'hide' ? stopNow : undefined;
      overlay.close();
      panels.setTooltipOpen(false, options);
      panels.setMultiOpen(false, options);
      if (kind === 'retract') syncWindow(payload, el);
      previous = '';
      return;
    }
    if (kind === 'panel') {
      panels.setTooltipOpen(false, stopNow);
      panels.setMultiOpen(false, stopNow);
      if (view) uiStore.setState({ activeView: view }, { sync: true });
      overlay.open();
    } else {
      if (overlay.isOpen()) overlay.close();
      // Let upstream transfer the current card to the next one. Closing the
      // previous surface first would discard its position and animation state.
      if (key === 'multi' || kind === 'multi') {
        const multi = capsuleShadow.querySelector('.wm-multi-btn');
        if (multi && payload.center != null) multi.monitorCenter = -payload.center;
        panels.setMultiOpen(true, { pinned: kind === 'multi' });
      } else {
        if (panels.multiPinned) panels.setMultiOpen(false, stopNow);
        const k = key || settings()?.topbarCapsuleSlots?.[0] || 'tps';
        const item = [...capsuleShadow.querySelectorAll('[data-metric]')].find(
          (el) => el.dataset.metric === k
        );
        if (item && payload.center != null) item.monitorCenter = -payload.center;
        panels.setHoveredSlot(k, item);
        panels.setTooltipOpen(true);
        panels.renderHoverWidgets();
      }
      overlay.renderCapsuleTelemetry();
      syncWindow(payload, panels.multiOpen ? multiPanelEl : hoverTipEl);
    }
    metrics();
    requestAnimationFrame(metrics);
    if (kind === 'peek') void fetchTelemetry();
    else void refresh();
  }
  if (!capsule) {
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') send('close');
    });
    new MutationObserver(() => {
      if (!popoverEl.hidden && requested?.kind !== 'panel')
        send('pop', { view: 'overview', force: true });
    }).observe(popoverEl, { attributes: true, attributeFilter: ['hidden'] });
    send('ready');
  } else {
    const getSlot = (e) =>
      e.target.closest?.('[data-metric]')?.dataset.metric ||
      (e.target.closest?.('.wm-multi-btn') ? 'multi' : '');
    function point(e) {
      const key = getSlot(e);
      if (!key || key === slot) return;
      const item = e.target.closest('[data-metric],.wm-multi-btn');
      const r = item.getBoundingClientRect();
      slot = key;
      send('slot', { slot, center: Math.round(innerWidth - r.left - r.width / 2) });
    }
    capsuleShadow.addEventListener('pointermove', point, true);
    capsuleShadow.addEventListener('pointerover', point, true);
    // Native window boundaries, not DOM mouseleave, control the other WebView.
    for (const key of ['mouseenter', 'mouseleave'])
      capsuleShadow.addEventListener(
        key,
        (e) => {
          point(e);
          e.stopPropagation();
        },
        true
      );
    capsuleShadow.addEventListener(
      'click',
      (e) => {
        if (e.target.closest?.('.wm-update-btn')) return;
        e.stopPropagation();
        point(e);
        if (slot === 'multi') {
          send('pop', { multi: true });
          return;
        }
        const action = settings()?.capsuleClickAction;
        if (action !== 'none')
          send('pop', {
            view: action === 'slot_target' ? overlay.resolveTargetViewForCapsuleSlot(slot) : null,
          });
      },
      true
    );
    capsuleShadow.addEventListener(
      'contextmenu',
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        send('reload');
      },
      true
    );
    window.addEventListener(
      'wheel',
      (e) => {
        if (e.ctrlKey) {
          e.preventDefault();
          send('shift', { dir: Math.sign(e.deltaY) });
        }
      },
      { passive: false }
    );
    document.addEventListener('pointerdown', (e) => {
      if (e.button === 1) send('menu');
    });
  }
  void refresh().finally(metrics);
})();
