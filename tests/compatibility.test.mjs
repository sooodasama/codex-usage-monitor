import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { loadLog } from '../plugins/codex-usage-monitor/src/telemetry/rollout.mjs';
import { ThreadIndex } from '../plugins/codex-usage-monitor/src/adapters/thread-index.mjs';
test('an empty profile remains untouched', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-no-db-'));
  try {
    assert.throws(() => new ThreadIndex(root), /state_5/);
    assert.deepEqual(fs.readdirSync(root), []);
  } finally {
    fs.rmdirSync(root);
  }
});
test('no agent table still returns threads, account identity is required', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-db-'));
  const db = new DatabaseSync(path.join(root, 'state_5.sqlite'));
  const idx = new ThreadIndex(root);
  try {
    db.exec("CREATE TABLE threads(id,rollout_path,archived);INSERT INTO threads VALUES('t','file',0)");
    assert.throws(() => idx.read(), /creator_account_id/);
    db.exec('ALTER TABLE threads ADD COLUMN creator_account_id');
    const { rows, parents } = idx.read();
    assert.equal(rows[0].id, 't');
    assert.equal(parents.size, 0);
    assert.throws(() => idx.db.exec('DELETE FROM threads'), /readonly/i);
  } finally {
    idx.close();
    db.close();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('an in-place rewrite cannot carry the previous model into a larger log', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'monitor-rewrite-'));
  const row = { rollout_path: path.join(root, 'session.jsonl') };
  const line = (model) => JSON.stringify({ type: 'turn_context', payload: { model } }) + '\n';
  try {
    fs.writeFileSync(row.rollout_path, line('first'));
    let state = loadLog(row);
    assert.equal(state.model, 'first');
    fs.appendFileSync(row.rollout_path, line('second').slice(0, -1));
    const partial = loadLog(row, state);
    assert.equal(partial, state);
    assert.equal(partial.model, 'first');
    fs.appendFileSync(row.rollout_path, '\n');
    state = loadLog(row, partial);
    assert.equal(state.model, 'second');
    const replacement = 'new-model-'.repeat(20);
    fs.writeFileSync(row.rollout_path, line(replacement));
    const newer = loadLog(row, state);
    assert.notEqual(newer, state);
    assert.equal(newer.model, replacement);
    assert.equal(newer.errors, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
