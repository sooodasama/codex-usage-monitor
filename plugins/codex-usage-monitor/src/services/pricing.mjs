// USD per million text tokens. Standard API equivalent, not subscription charges.
// https://developers.openai.com/api/docs/pricing
// https://developers.openai.com/api/docs/guides/prompt-caching
import rates from '../../assets/prices.json' with { type: 'json' };
const standard = rates;
export function quote(label, prices = {}, catalog = standard) {
  const name = String(label || '').trim();
  const model = name
    .toLowerCase()
    .replace(/^openai\//, '')
    .replace(/-\d{4}-\d\d-\d\d$/, '');
  for (const key of [name, model, 'default']) {
    if (Object.hasOwn(prices, key)) return { model, rates: prices[key], source: 'custom', long: null };
  }
  const rates = Object.hasOwn(catalog, model) ? catalog[model] : null;
  if (!rates) return null;
  const [i, c, o] = rates;
  const long = ['gpt-5.4-mini', 'gpt-5.3-codex'].includes(model) ? null : [2 * i, 2 * c, 1.5 * o];
  return {
    model,
    rates,
    long,
    source: 'standard',
    writes: model.startsWith('gpt-6') || model.startsWith('gpt-5.6-'),
  };
}
export function price(step, settings, quotes, catalog) {
  const label = step.modelLabel;
  if (!quotes.has(label)) quotes.set(label, quote(label, settings.prices, catalog));
  const q = quotes.get(label);
  if (!q) return { ...step, costUsd: null, cacheSavingsUsd: null, unpriced: true, priced: false };
  const long = !!q.long && step.inputTokens + step.cacheReadTokens > 272000;
  const [i, c, o] = long ? q.long : q.rates;
  // inputTokens already excludes cache reads. Writes are a subset, not extra input.
  const writes = q.writes ? Math.min(step.inputTokens, step.cacheWriteTokens || 0) : 0;
  const extended = Math.min(writes, step.cacheWrite12hTokens || 0);
  const input = step.inputTokens - writes + (writes - extended) * 1.25 + extended * 2.5;
  return {
    ...step,
    costUsd: (input * i + step.cacheReadTokens * c + step.outputTokens * o) / 1e6,
    cacheSavingsUsd: (step.cacheReadTokens * (i - c)) / 1e6,
    unpriced: false,
    priced: true,
    priceSource: q.source,
    longContext: long,
  };
}
