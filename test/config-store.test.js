import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { defaultConfig, mergeConfig } from '../server/config.js';
import { Store } from '../server/store.js';

test('settings: accepts partial changes and leaves the original alone', () => {
  const current = defaultConfig();
  const { config } = mergeConfig(current, { target: 120, geoWeights: { europe: 90 } });
  assert.equal(config.target, 120);
  assert.equal(config.geoWeights.europe, 90);
  assert.equal(config.geoWeights.asia, current.geoWeights.asia);
  assert.deepEqual(current, defaultConfig());
});

test('settings: rejects bad values with the field at fault', () => {
  const zeros = Object.fromEntries(Object.keys(defaultConfig().geoWeights).map((key) => [key, 0]));
  const cases = [
    [{ target: 0 }, 'target'], [{ target: '80' }, 'target'], [{ target: null }, 'target'], [{ speed: 99 }, 'speed'],
    [{ dwellMinSec: 300 }, 'dwellMaxSec'], [{ geoWeights: { mars: 1 } }, 'geoWeights'],
    [{ geoWeights: { europe: -1 } }, 'geoWeights'], [{ geoWeights: zeros }, 'geoWeights'], [null, undefined],
  ];
  for (const [patch, field] of cases) {
    const result = mergeConfig(defaultConfig(), patch);
    assert.ok(result.error, JSON.stringify(patch));
    assert.equal(result.field, field);
  }
});

test('store: rolls the log, survives a cut-off line and a broken state file', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'visitor-sim-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));

  const store = new Store(dir, 10);
  const log = [];
  for (let id = 0; id < 25; id++) {
    log.push({ id });
    if (log.length > 10) log.shift();
    store.append([{ id }], log);
  }
  assert.ok(fs.readFileSync(store.logFile, 'utf8').trim().split('\n').length <= 20);

  fs.appendFileSync(store.logFile, '{"id": 99, "ci');
  const reopened = new Store(dir, 10);
  assert.equal(reopened.loadLog().at(-1).id, 24);
  reopened.append([{ id: 25 }], log);
  assert.equal(new Store(dir, 10).loadLog().at(-1).id, 25);

  fs.writeFileSync(store.stateFile, '{oops');
  t.mock.method(console, 'warn', () => {});
  assert.equal(reopened.loadState(), null);
  assert.ok(fs.existsSync(`${store.stateFile}.unreadable`));
});
