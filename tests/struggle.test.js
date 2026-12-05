import test from 'node:test';
import assert from 'node:assert/strict';
import { createStruggle, stepStruggle, applySecondChance } from '../src/logic/struggle.js';
import { TUNING } from '../src/data/tuning.js';

const never = () => 0.99;
const make = (o = {}) => createStruggle({ rarity: 'common', glitched: false, strengthLevel: 0, rng: never, ...o });
const snap = (s) => ({ ...s, rng: undefined });

test('createStruggle initial state', () => {
  const s = make();
  assert.equal(s.meter, TUNING.struggle.startMeter);
  assert.equal(s.marker, 0.5);
  assert.equal(s.zoneCenter, 0.5);
  assert.equal(s.zoneDir, 1);
  assert.equal(s.outcome, null);
  assert.equal(s.secondChanceUsed, false);
  assert.equal(s.rarity, 'common');
  assert.equal(s.glitched, false);
});

test('strength level 5 widens zone and cuts drain', () => {
  const s = make({ strengthLevel: 5 });
  assert.ok(Math.abs(s.zoneWidth - 0.34 * 1.2) < 1e-9);
  assert.ok(Math.abs(s.drain - 0.2 * 0.85) < 1e-9);
});

test('glitched shrinks zone and raises drain', () => {
  const s = make({ glitched: true, rarity: 'rare' });
  assert.ok(Math.abs(s.zoneWidth - 0.26 * 0.9) < 1e-9);
  assert.ok(Math.abs(s.drain - 0.28 * 1.1) < 1e-9);
});

test('marker pinned in zone catches within 2100 ms', () => {
  const s = make();
  let t = 0;
  while (!s.outcome && t < 5000) {
    s.marker = s.zoneCenter;
    stepStruggle(s, 50, false);
    t += 50;
  }
  assert.equal(s.outcome, 'caught');
  assert.ok(t <= 2100, `took ${t}`);
});

test('legendary never holding with zone forced away escapes', () => {
  const s = make({ rarity: 'legendary' });
  let n = 0;
  while (!s.outcome && n < 1000) {
    s.zoneCenter = 0.9;
    stepStruggle(s, 50, false);
    n++;
  }
  assert.equal(s.outcome, 'escaped');
});

test('zero dt leaves state unchanged and consumes no rng', () => {
  let calls = 0;
  const s = make({ rng: () => { calls++; return 0.5; } });
  stepStruggle(s, 50, true);
  const before = structuredClone(snap(s));
  const c = calls;
  stepStruggle(s, 0, true);
  stepStruggle(s, -10, true);
  assert.deepEqual(snap(s), before);
  assert.equal(calls, c);
});

test('finished struggle no longer changes or uses rng', () => {
  let calls = 0;
  const s = make({ rng: () => { calls++; return 0.99; } });
  s.outcome = 'caught';
  const before = structuredClone(snap(s));
  stepStruggle(s, 50, true);
  assert.deepEqual(snap(s), before);
  assert.equal(calls, 0);
});

test('time limit escapes at 12000 ms even with meter > 0', () => {
  const s = make();
  let t = 0;
  while (!s.outcome && t < 20000) {
    s.meter = 0.5;
    stepStruggle(s, 50, false);
    t += 50;
  }
  assert.equal(s.outcome, 'escaped');
  assert.equal(t, 12000);
  assert.ok(s.meter > 0);
});

test('applySecondChance works once', () => {
  const s = make();
  assert.equal(applySecondChance(s), false); // not escaped yet
  s.outcome = 'escaped';
  s.elapsedMs = 5000;
  assert.equal(applySecondChance(s), true);
  assert.equal(s.meter, TUNING.struggle.secondChanceMeter);
  assert.equal(s.elapsedMs, 0);
  assert.equal(s.outcome, null);
  assert.equal(s.secondChanceUsed, true);
  s.outcome = 'escaped';
  assert.equal(applySecondChance(s), false);
});

test('zone stays within [0,1] and marker too', () => {
  for (const r of ['common', 'legendary']) {
    let seed = 1;
    const rng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const s = make({ rarity: r, rng });
    for (let i = 0; i < 2000 && !s.outcome; i++) {
      s.meter = 0.5;
      stepStruggle(s, 16, i % 7 < 3);
      assert.ok(s.zoneCenter - s.zoneWidth / 2 >= -1e-9);
      assert.ok(s.zoneCenter + s.zoneWidth / 2 <= 1 + 1e-9);
      assert.ok(s.marker >= 0 && s.marker <= 1);
    }
  }
});
