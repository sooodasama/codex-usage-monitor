// Transform the compiled upstream UI only. Fail before packaging if an anchor has changed.
export default function patch(core, read) {
  function change(anchor, replacement) {
    if (!core.includes(anchor))
      throw Error('Incompatible upstream layout patch: ' + anchor.slice(0, 100));
    core = core.replace(anchor, replacement);
  }
  // The single-row editor supports real reorder operations without an inactive
  // composer drop target. The secondary host and safety-review feed are absent.
  change('onChangeMountLayout: commitMountLayout,', '');
  change(
    "nextMountMode === 'sidebar')\n){\nif(panels.popoverOpen)setPopoverOpen(false);",
    "nextMountMode === 'sidebar')\n){\nif(panels.popoverOpen&&window.__surface!=='panel')setPopoverOpen(false);"
  );
  change(
    "h('div',{className: 'settings-inline-row'},[\nstepSafetyReviewLabelEl,\nstepSafetyReviewToggle.el,\n]),\nstepSafetyReviewHintEl,",
    ''
  );
  change("'mock-preview-conv',", "mockData.activeConversation?.cascadeId || 'preview',");
  change(
    'hasSubagents: true,\nisMergedMultiAgents: true,\nshowStepTurnRail: draftShowStepTurnRail,',
    'hasSubagents: !!mockData.activeConversation?.hasSubagents,\nisMergedMultiAgents: !!mockData.activeConversation?.hasSubagents,\nshowStepTurnRail: draftShowStepTurnRail,'
  );
  const previewStart = core.indexOf('function buildStructurePreviewTelemetry(');
  const previewEnd = core.indexOf('return { buildStructurePreviewTelemetry };', previewStart);
  if (previewStart < 0 || previewEnd < 0) throw Error('preview adapter needs update');
  core = core.slice(0, previewStart) + read('src/ui/preview.js') + '\n' + core.slice(previewEnd);
  // Preserve existing slot keys and read Codex's two quota windows.
  change(
    'return CAPSULE_METRIC_KEYS.filter((key)=>{',
    "return CAPSULE_METRIC_KEYS.filter((key)=>{if(['argon_weekly','claude_5h','claude_weekly','cache_ttl'].includes(key))return false;"
  );
  change(
    'function resolveCapsuleQuotaSlotPct(quotas,slotKey){',
    'function resolveCapsuleQuotaSlotPct(quotas,slotKey){\n' +
      "if(slotKey==='gemini_5h'||slotKey==='gemini_weekly'){\n" +
      "const n=slotKey==='gemini_5h'?quotas?.activePool?.remainingPct:quotas?.activePool?.weeklyRemainingPct;\n" +
      'return Number.isFinite(n)?Math.round(n):null;\n}'
  );
  change("if(metricKey === 'gemini_5h')return 'G5h';", "if(metricKey === 'gemini_5h')return '5h';");
  core = core.replace(
    /if\(metricKey === 'gemini_weekly'\)return [^;]+;/,
    "if(metricKey === 'gemini_weekly')return wkCompact;"
  );
  core = core.replaceAll(
    "if(slotKey === 'gemini_5h' || slotKey === 'gemini_weekly')return 'gemini';",
    "if(slotKey === 'gemini_5h' || slotKey === 'gemini_weekly')return '';"
  );
  core = core.replace(/('capMetric\.gemini_(?:5h|weekly)':\s*')Gemini/g, '$1Codex');
  for (const [before, after] of [
    ["'settings.str.tabMount': '挂载胶囊'", "'settings.str.tabMount': '标题栏'"],
    ["'settings.str.mountSection': 'App / IDE 挂载胶囊'", "'settings.str.mountSection': 'Codex 标题栏'"],
    [
      "'settings.str.mountEnabledLabel': '启用主窗口挂载'",
      "'settings.str.mountEnabledLabel': '显示标题栏监控'",
    ],
    ["'settings.str.tabMount': 'Mount & Bar'", "'settings.str.tabMount': 'Title bar'"],
    [
      "'settings.str.mountSection': 'App / IDE Capsule'",
      "'settings.str.mountSection': 'Codex title bar'",
    ],
    [
      "'settings.str.mountEnabledLabel': 'Window Overlay Mount'",
      "'settings.str.mountEnabledLabel': 'Show title bar monitor'",
    ],
  ])
    change(before, after);
  core = core.replace(/'settings\.str\.previewMountSidebarHint': '[^'\n]*'/g, (line) =>
    line.includes('仅侧边栏')
      ? "'settings.str.previewMountSidebarHint': '标题栏已关闭，可在右侧用量监控标签页重新开启。'"
      : line.includes('Sidebar Only')
        ? "'settings.str.previewMountSidebarHint': 'The title bar is off. Enable it again from the usage tab.'"
        : line
  );
  change(
    "if(typeof window === 'undefined' || !isWindowOverlayMode())return '';",
    'if(window.__insideCodex)return window.__monitorRoute(); if(window.__boundThread)return window.__boundThread; if (!isWindowOverlayMode()) return "";'
  );
  change(
    'init();\n})();\n})();',
    'if(!window.__nativeOverlay&&!window.__insideCodex)init();\n})();\nwindow.monitorParts={mountWindowOverlay,applyAppearanceToRoot,telemetryStore,uiStore,saveSettingsPatch,setI18nLanguage,fetchTelemetry,selectConversation};\n})();'
  );
  // The Codex adapter owns selection. Do not run the Antigravity route watchdog
  // against the WebView's about:blank URL, or issue two competing switches.
  change(
    'function syncHostRouteIfChanged(){',
    'function syncHostRouteIfChanged(){if(window.__nativeOverlay||window.__insideCodex)return;'
  );
  core = core.replaceAll('Antigravity Usage & Speed Monitor', 'Codex Usage & Speed Monitor');
  change('void generalTab.refs.loadHostI18n?.(false)', 'void 0');

  return core;
}
