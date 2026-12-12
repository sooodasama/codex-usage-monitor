// Transform the compiled upstream UI only. Fail before packaging if an anchor has changed.
export default function patch(core, read) {
  function change(anchor, replacement) {
    if (!core.includes(anchor))
      throw Error('Incompatible upstream context patch: ' + anchor.slice(0, 100));
    core = core.replace(anchor, replacement);
  }
  // Keep the original view modules intact. Disable host-specific actions in this distribution.
  // Use the same estimate prefix in the overview, capsule preview and both hover cards.
  change(
    'function buildCtxSegmentHoverContent(',
    "function formatContextAmount(ch,val,details){return (ch.key==='checkpoint'&&details?.[0]?.exact===false?'≈ ':'')+formatTokens(val)}\nfunction buildCtxSegmentHoverContent("
  );
  change(
    'patchText(entry.valEl,formatTokens(val));',
    'patchText(entry.valEl,formatContextAmount(entry.ch,val,ctx.channelDetails?.[entry.ch.key]));'
  );
  // A checkpoint is one estimate, not a list of injected tools.
  change(
    'const previewNames = details\n.slice(0,3)',
    "if(ch.key==='checkpoint'){nodes.push(h('div',{className:'ctx-tip-summary',text:details[0].name}));return nodes}\nconst previewNames = details\n.slice(0,3)"
  );
  change(
    'if(hasDetails){\ntitleNodes.push(',
    "if(hasDetails&&ch.key!=='checkpoint'){\ntitleNodes.push("
  );
  change(
    'const tokStr =\ntokNum > 0 ?',
    "const tokStr = ch.key==='checkpoint'?'≈ '+tokNum.toLocaleString():\ntokNum > 0 ?"
  );
  change(
    'const agPct = ag.context?.usedPct ?? 0;',
    'const agPct = +Number(ag.context?.usedPct ?? 0).toFixed(1);'
  );
  for (const header of ['function buildCtxSegmentHoverContent', 'function buildCtxLegendHoverContent']) {
    const start = core.indexOf(header),
      end = core.indexOf('formatTokens(val)', start);
    if (start < 0 || end < 0 || end - start > 1000) throw Error('incompatible context tooltip');
    core =
      core.slice(0, end) +
      'formatContextAmount(ch,val,details)' +
      core.slice(end + 'formatTokens(val)'.length);
  }
  change('const SHOW_ACCOUNT_TAB = true;', 'const SHOW_ACCOUNT_TAB = false;');
  change('void generalTab.refs.beginHostI18nVisit()', 'void 0');
  core = core
    .replaceAll("text: 'Antigravity'", "text: 'Codex'")
    .replaceAll("text: 'Carbon (High)'", "text: ''");

  return core;
}
