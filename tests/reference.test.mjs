import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { parseBuffer } from '../plugins/codex-usage-monitor/src/index.mjs';
import { price, quote } from '../plugins/codex-usage-monitor/src/services/pricing.mjs';
import { FxRates } from '../plugins/codex-usage-monitor/src/services/fx.mjs';

function estimate(input, prices = {}, model = 'gpt-6.3-astra') {
  const usage = {
    input_tokens: input,
    cached_input_tokens: 100000,
    cache_write_input_tokens: 9000,
    input_tokens_details: { cache_write_tokens_details: { ttl_12h_tokens: 1000 } },
    output_tokens: 2000,
    reasoning_output_tokens: 1400,
    total_tokens: input + 2000,
  };
  const row = { type: 'token_usage_record', payload: { model, usage } };
  const step = parseBuffer(null, Buffer.from(JSON.stringify(row) + '\n')).steps[0];
  return price(step, { prices }, new Map());
}
test('cache reads, writes and reasoning counted once at the short and long boundary', () => {
  const small = estimate(272000),
    big = estimate(272001);
  assert.equal(small.costUsd, (163000 * 8 + 100000 * 0.4 + 8000 * 10 + 1000 * 20 + 2000 * 40) / 1e6);
  assert.equal(big.costUsd, (163001 * 16 + 100000 * 0.8 + 8000 * 20 + 1000 * 40 + 2000 * 60) / 1e6);
  assert.equal(big.cacheSavingsUsd, (100000 * (16 - 0.8)) / 1e6);
  assert.equal(big.totalTokens, 274001);
  assert.equal(estimate(272001, {}, 'gpt-6.2-sol').costUsd, big.costUsd / 4);
  assert.deepEqual(quote('openai/gpt-5.4-2026-03-05').rates, [2.5, 0.25, 15]);
});
test('manual precedence, zero pricing and unknown model distinction', () => {
  assert.equal(
    estimate(272001, { 'gpt-6.3-astra': [1, 0, 0], default: [2, 1, 2] }).costUsd,
    172001 / 1e6
  );
  assert.equal(estimate(272001, { default: [0, 0, 0] }).costUsd, 0);
  assert.equal(estimate(272001, {}, 'unknown').costUsd, null);
  assert.equal(estimate(272001, {}, 'constructor').costUsd, null);
});
test('read-only cache import, refresh cooldown, daily rate reuse and offline fallback', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-rate-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const external = path.join(tmp, 'external.json'),
    config = { displayCurrency: 'auto', language: 'zh-CN' };
  const initial = {
    source: 'frankfurter',
    base: 'USD',
    date: '2026-01-01',
    fetchedAtMs: 1,
    rates: { CNY: 6.7, invalid: 12, EUR: -1 },
  };
  fs.writeFileSync(external, JSON.stringify(initial));
  let count = 0;
  const fx = new FxRates(tmp, {
    external,
    load: async ([source]) => {
      count++;
      if (source === 'frankfurter') throw Error('offline');
      return { ...initial, source, date: '2026-01-02', rates: { CNY: 6.6806 }, fetchedAtMs: Date.now() };
    },
  });
  assert.deepEqual(fx.current().rates, { CNY: 6.7 });
  await Promise.all([fx.refresh(config), fx.refresh(config)]);
  assert.equal(count, 2);
  assert.equal(fx.current().rates.CNY, 6.6806);
  assert.equal(fs.readFileSync(external, 'utf8'), JSON.stringify(initial));
  const offline = new FxRates(tmp, {
    external: null,
    load: async () => {
      count++;
      throw Error('offline');
    },
  });
  assert.equal((await offline.refresh(config)).rates.CNY, 6.6806);
  assert.equal(count, 2);
  offline.latest.fetchedAtMs = 1;
  assert.equal((await offline.refresh(config)).rates.CNY, 6.6806);
  await offline.refresh(config);
  assert.equal(count, 4);
});
