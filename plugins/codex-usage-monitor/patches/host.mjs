// Transform the compiled upstream UI only. Fail before packaging if an anchor has changed.
export default function patch(core, read) {
  function change(anchor, replacement) {
    if (!core.includes(anchor)) throw Error('Incompatible upstream host patch: ' + anchor.slice(0, 100));
    core = core.replace(anchor, replacement);
  }
  // Run the original titlebar + portal in separate native surfaces. The host handles
  // cross-window pointer tracking and placement. Keep upstream shadow DOM and layout.
  change(
    "const stylesCss = String(bridgeConfig?.stylesCss || '');",
    "const stylesCss = window.__overlayCss || String(bridgeConfig?.stylesCss || '');"
  );
  change(
    'const handle ={\nbundleVersion,',
    'const handle ={\nbundleVersion,panels,capsuleHost,capsuleShadow,portalHost,portalShadow,renderCapsuleTelemetry,updateResponsiveLayout,resolveTargetViewForCapsuleSlot,'
  );
  change(
    'const avail = measureAvailableTitlebarWidth(dockTarget);',
    'const avail = window.__availableWidth ?? measureAvailableTitlebarWidth(dockTarget);'
  );
  // The panel's copy of the title bar is hidden in its own WebView. Use the
  // real centers from the visible strip to preserve left/right slide direction.
  change(
    'function getElementCenterX(el){',
    'function getElementCenterX(el){if(window.__surface==="panel"&&Number.isFinite(el?.monitorCenter))return el.monitorCenter;'
  );
  for (const head of [
    'const onDocMouseLeave =(e)=>{',
    'const onWindowPointerMove =(e)=>{',
    'const onWindowBlur =()=>{',
  ]) {
    change(head, head + 'if(window.__nativeOverlay)return;');
  }
  // Embedded mode shares the same runtime components and telemetry but uses the
  // host's own titlebar, input handling and layout. No styles leak onto the page.
  change(
    'function resolveRuntimeDockTarget(){',
    'function resolveRuntimeDockTarget(){if(window.__insideCodex)return window.__monitorDock();'
  );
  change(
    'function measureAvailableTitlebarWidth(dockTarget){',
    'function measureAvailableTitlebarWidth(dockTarget){if(window.__insideCodex&&dockTarget?.kind==="flow")return window.__monitorRoom(dockTarget);'
  );
  change(
    'function resolveTopbarDockTarget(){',
    'function resolveTopbarDockTarget(){if(window.__insideCodex)return window.__monitorDock();'
  );
  core = core.replaceAll(
    'const avail = measureAvailableTitlebarWidth(entryDock);',
    'const avail = window.__availableWidth ?? measureAvailableTitlebarWidth(entryDock);'
  );

  return core;
}
