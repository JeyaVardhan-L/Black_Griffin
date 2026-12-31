import assert from 'node:assert/strict';
import { test } from 'node:test';
import { BEHAVIOUR } from '../realism.js';
import { defaultConfig } from '../server/config.js';
import { Simulator, dailyFactor } from '../server/simulator.js';

/** Seeded generator (mulberry32), so every run sees the same traffic. */
export function seeded(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const START = new Date(2026, 5, 10, 14, 0, 0);

function setup(overrides = {}, options = {}) {
  const simulator = new Simulator({ config: { ...defaultConfig(), ...overrides }, rng: seeded(7), wallNow: START, ...options });
  let clock = (options.wallNow ?? START).getTime();
  const run = (seconds, onTick = () => {}) => {
    for (let i = 0; i < seconds * 5; i++) {
      clock += 200;
      onTick(simulator.tick(200, new Date(clock)));
    }
  };
  return { simulator, run, now: () => new Date(clock) };
}

for (const target of [30, 80, 150]) {
  test(`count hovers around a target of ${target} and keeps moving`, () => {
    const { simulator, run } = setup({ target });
    run(300);
    const counts = [];
    run(1800, () => counts.push(simulator.active.size));
    const expected = target * dailyFactor(START);
    const average = counts.reduce((a, b) => a + b) / counts.length;
    assert.ok(Math.abs(average - expected) < expected * 0.12, `average ${average}, expected about ${expected}`);
    assert.ok(Math.min(...counts) > expected * 0.6 && Math.max(...counts) < expected * 1.45, `${Math.min(...counts)} to ${Math.max(...counts)}`);
    assert.ok(new Set(counts).size > 5);
  });
}

test('arrivals are staggered from a cold start and at a raised target', () => {
  const { simulator, run } = setup({ target: 30 });
  let biggest = 0;
  const watch = (events) => { biggest = Math.max(biggest, events.filter((e) => e.type === 'arrive').length); };
  run(1, watch);
  assert.ok(simulator.active.size < 6);
  run(200, watch);
  simulator.config = { ...simulator.config, target: 150 };
  const before = simulator.active.size;
  run(2, watch);
  assert.ok(simulator.active.size - before < 20);
  assert.ok(biggest <= 6, `${biggest} in one tick`);
});

test('the shown count is calmer than the exact count and stays close to it', () => {
  const { simulator, run } = setup({ target: 150 });
  run(300);
  const exact = [];
  const shown = [];
  run(600, () => { exact.push(simulator.active.size); shown.push(simulator.shownCount); });
  const travel = (list) => list.slice(1).reduce((sum, value, i) => sum + Math.abs(value - list[i]), 0);
  const jump = (list) => Math.max(...list.slice(1).map((value, i) => Math.abs(value - list[i])));
  assert.ok(travel(shown) < travel(exact) / 2, `${travel(shown)} against ${travel(exact)}`);
  assert.ok(jump(shown) <= 1, `moved ${jump(shown)} in one tick`);
  const mean = (list) => list.reduce((a, b) => a + b) / list.length;
  assert.ok(Math.abs(mean(shown) - mean(exact)) < 1);
});

test('lowering the target drains without cutting visits short', () => {
  const { simulator, run } = setup({ target: 150 });
  run(400);
  simulator.config = { ...simulator.config, target: 30 };
  run(400, (events) => {
    for (const event of events) if (event.type === 'leave') assert.ok(simulator.simNow >= event.session.endSim);
  });
  assert.ok(simulator.active.size < 60);
});

test('visit lengths stay in range, and visits include browsing', () => {
  const { simulator, run } = setup({ target: 150, dwellMinSec: 20, dwellMaxSec: 90 });
  run(900);
  assert.ok(simulator.log.length > 500);
  for (const s of simulator.log) {
    const seconds = (s.endSim - s.startSim) / 1000;
    assert.ok(seconds >= 20 && seconds <= 90);
    assert.ok(s.scrolls >= 1);
    assert.equal(s.pages[0], s.landing);
    assert.equal(s.simulated, true);
    assert.match(s.ip, /^\d{1,3}(\.\d{1,3}){3}$/);
    assert.ok(!s.userAgent.includes('{v}'));
  }
  assert.ok(simulator.log.some((s) => s.pages.length > 1));
  assert.ok(new Set(simulator.log.map((s) => s.userAgent)).size > 10);
});

test('speed multiplies how fast visits pass', () => {
  const slow = setup({ target: 80, speed: 1 });
  const fast = setup({ target: 80, speed: 4 });
  slow.run(300); fast.run(300);
  const ratio = fast.simulator.log.length / slow.simulator.log.length;
  assert.ok(ratio > 3.2 && ratio < 6, `ratio ${ratio}`);
});

test('repeat IPs are rare, and come only from returning visitors', () => {
  const { simulator, run } = setup({ target: 300, speed: 4 });
  run(400);
  const sessions = [...simulator.log, ...simulator.active.values()];
  const firstTimers = sessions.filter((s) => !s.returning).map((s) => s.ip);
  assert.equal(new Set(firstTimers).size, firstTimers.length);
  const share = sessions.filter((s) => s.returning).length / sessions.length;
  assert.ok(share > 0 && share < BEHAVIOUR.returningShare * 2, `share ${share}`);
});

test('geo mix follows the weights, and zero means none', () => {
  const none = { northAmerica: 0, asia: 0, southAmerica: 0, middleEast: 0, africa: 0 };
  const { simulator, run } = setup({ target: 200, geoWeights: { ...none, europe: 75, oceania: 25 } });
  run(900);
  const regions = simulator.log.map((s) => s.region);
  assert.deepEqual([...new Set(regions)].sort(), ['europe', 'oceania']);
  const share = regions.filter((r) => r === 'europe').length / regions.length;
  assert.ok(Math.abs(share - 0.75) < 0.05, `share ${share}`);
});

test('restart resumes the total and whoever is still here', () => {
  const first = setup();
  first.run(300);
  const saved = JSON.parse(JSON.stringify(first.simulator.toJSON(first.now())));
  const wallNow = new Date(first.now().getTime() + 20_000);
  const second = new Simulator({ config: saved.config, rng: seeded(9), wallNow, saved, log: [...first.simulator.log] });
  assert.equal(second.total, first.simulator.total);
  assert.ok(second.active.size > 0 && second.missed.length > 0);
  assert.equal(second.active.size + second.missed.length, saved.active.length);
  for (const s of second.missed) assert.ok(new Date(s.endedAt) >= new Date(s.startedAt) && new Date(s.endedAt) <= wallNow);
});

test('total starts partway up the day, rises with arrivals and resets at midnight', () => {
  const wallNow = new Date(2026, 5, 10, 23, 58, 0);
  const { simulator, run } = setup({}, { wallNow });
  const start = simulator.total;
  assert.ok(start > 1000);
  let arrivals = 0;
  run(60, (events) => { arrivals += events.filter((e) => e.type === 'arrive').length; });
  assert.equal(simulator.total, start + arrivals);
  run(120);
  assert.ok(simulator.total >= simulator.active.size && simulator.total < start / 10);
});
