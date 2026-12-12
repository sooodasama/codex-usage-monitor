// Transform the compiled upstream UI only. Fail before packaging if an anchor has changed.
export default function patch(core, read) {
  function change(anchor, replacement) {
    if (!core.includes(anchor))
      throw Error('Incompatible upstream costs patch: ' + anchor.slice(0, 100));
    core = core.replace(anchor, replacement);
  }
  // Share the same subtotal and missing-price semantics across visible totals
  // and Markdown exports. A known zero price is different from a missing price.
  change(
    "'use strict';",
    `'use strict';
function displayEstimate(row){
 const missing=row.unpricedCalls||0;
 if(missing&&missing>=row.calls)return '未计价';
 return (missing?'部分 ':'')+formatUsd(row.costUsd,{precise:row.costUsd>0&&row.costUsd<.01});
}
`
  );
  change(
    'patchText(heroCostUsd,formatUsd(costUsd));',
    "patchText(heroCostUsd,displayEstimate(acct));patchAttr(heroCostUsd,'title','按公开标准 API 单价或自定义单价估算，实际订阅扣费以账单为准。'+(acct.unpricedCalls?'其中 '+acct.unpricedCalls+' 次未计价。':''));"
  );
  change(
    'const heroSecondaryCost = formatSecondaryCostApprox(costUsd,{',
    "const heroSecondaryCost = acct.unpricedCalls&&acct.unpricedCalls>=acct.calls?'':formatSecondaryCostApprox(costUsd,{"
  );
  core = core.replace(
    /formatUsd\((acc|m|w|c|weekly|c5h|cWk|tot)\.costUsd \|\| 0\)/g,
    'displayEstimate($1)'
  );
  change(
    'const rateText = formatFxRateValue(info.rate,info.zeroDecimal);',
    'const rateText = info.isLive ? String(info.rate) : formatFxRateValue(info.rate,info.zeroDecimal);'
  );
  change(
    'const stepCost = Number.isFinite(Number(st.costUsd))',
    'const stepCost = st.costUsd!=null&&Number.isFinite(Number(st.costUsd))'
  );
  change('\ncliSection.el,', '');
  change("{value: 'composer',label: t('settings.str.mountComposer')},", '');
  const at = core.indexOf('// --- src/components/widgets/ContextWindowWidget.js');
  if (at < 0) throw Error('context widget not found');
  core =
    core.slice(0, at) +
    core
      .slice(at)
      .replace('if(!isVisibleFn())return;', 'if(props?.isVisibleFn && !props.isVisibleFn())return;');

  return core;
}
