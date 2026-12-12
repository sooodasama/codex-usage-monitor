// Keep upstream update controls, feedback and transition handling. Each action
// is routed separately so checking a version never implies installing it.
export default function maintenance(core) {
  function change(from, to) {
    if (!core.includes(from)) throw Error('Unexpected maintenance UI: ' + from.slice(0, 65));
    core = core.replace(from, () => to);
  }
  change('hostI18nCard.el,\ncloudPanel,', 'cloudPanel,\nwindow.codexSettingsCard(),');
  change(
    'modelPanel,\nnetworkProxyCard.el,\nhostIntegrationPanel,\nexperimentalPanel,\nbaselinePanel,\nmaintPanel,',
    'modelPanel,\nmaintPanel,'
  );
  change('backupActionsWrap,\n]),\ndeveloperSection,', 'backupActionsWrap,\n]),');
  change(
    'const sessionsTab = SettingsSessionsTab({onLayoutChange: refreshScroll});',
    'const sessionsTab = window.codexSessionsTab(refreshScroll);'
  );
  change(
    'await saveSettingsPatch(parsed.patch);',
    'delete parsed.patch.pluginUpdateMode;delete parsed.patch.autoUpdatePlugin;await saveSettingsPatch(parsed.patch);'
  );
  change("'antigravity-usage-monitor-settings.json'", "'codex-monitor-layout.json'");
  change(
    '清空内存与磁盘步骤解析缓存并立即重扫全部会话',
    '清空监控的内存缓存，重新读取本机统计。不会修改聊天记录。'
  );
  change(
    "function postCloudSync(context){\nreturn callSidecarApiWithCompatibility('/api/cloud-sync',",
    "function postCloudSync(context,prices){\nreturn callSidecarApiWithCompatibility(prices?'/api/prices-sync':'/api/cloud-sync',"
  );
  change(
    'async function triggerCloudSync(){\nconst context = captureEndpointContext();\nconst res = await postCloudSync(context);',
    'async function triggerCloudSync(prices=false){\nconst context = captureEndpointContext();\nconst res = await postCloudSync(context,prices);'
  );
  change('const res = await triggerCloudSync();', 'const res = await triggerCloudSync(true);');
  change(
    "const modeTag = cs.installMode === 'git' ? 'Git' : 'ZIP';",
    "const modeTag = cs.installMode === 'source' ? 'Source' : 'ZIP';"
  );
  change(
    "if(!cs?.updateAvailable){\nconst curVer = cs?.currentPluginVersion || '1.4.4';",
    "if(cs?.updateAvailable){showCloudFeedback(t('settings.gen.upgradeToBtn',{ver:cs.latestPluginVersion}),4000);return}\nif(!cs?.updateAvailable){\nconst curVer = cs?.currentPluginVersion || '';"
  );
  change(
    'renderUpdateAlert();\n}\nfunction refreshLabels(){\npatchText(appearanceTitleEl',
    `
if(cs.statusNote && (!cs.updateAvailable || cs.isUpdating || cs.lastUpdateError))patchText(versionSub,cs.statusNote);
patchAttr(updatePluginBtn,'disabled',!!(cs.pendingVersion||cs.isUpdating||cs.isSyncing));
if(cs.pendingVersion)patchText(updatePluginBtnText,'重启客户端生效');
if(cs.isUpdating)patchText(updatePluginBtnText,t('capsule.updating'));
if(cs.statusNote)patchAttr(versionVal,'title',cs.statusNote);
renderUpdateAlert();
}
function refreshLabels(){
patchText(appearanceTitleEl`
  );
  change(
    'pCloud?.updateAvailable !== nCloud?.updateAvailable ||',
    'pCloud?.statusNote !== nCloud?.statusNote || pCloud?.pendingVersion !== nCloud?.pendingVersion || pCloud?.updateAvailable !== nCloud?.updateAvailable ||'
  );
  for (const [oldName, newName] of [
    ['精简代号 (如 argon-4-high)', '精简代号 (如 gpt-5.4)'],
    ['原始模型 ID (如 gemini-3.8-flash-n)', '原始模型 ID (含提供商和日期)'],
    ['去前缀原始 ID (如 3.8-flash-n / sonnet-4-6 / 5.4-mini)', '去前缀原始 ID (如 5.4-mini)'],
    ['Short Alias (e.g. argon-4-high)', 'Short ID (e.g. gpt-5.4)'],
    ['Raw Upstream ID (e.g. gemini-3.8-flash-n)', 'Full model ID including provider and date'],
    ['Trimmed Raw ID (hide gemini- / claude- / gpt-)', 'Trimmed ID (e.g. 5.4-mini)'],
  ])
    change(oldName, newName);
  change('networkProxyCard.refs.update({\nsettings,\nnetworkProxy: latestNetworkProxy,\n});', '');
  return core;
}
