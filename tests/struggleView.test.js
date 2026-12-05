import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isBreakingFree, markerInZone, shakeAmount, createTickThrottle, canOfferSecondChance, canOfferShare,
  isFirstStruggle, resultBadge, starSlots,
} from '../src/logic/struggleView.js';
import { createStruggle, stepStruggle } from '../src/logic/struggle.js';
import { createRng } from '../src/logic/rng.js';
import { TUNING } from '../src/data/tuning.js';

test('breaking free shows only below a quarter meter', () => {
  assert.equal(isBreakingFree(0.24), true);
  assert.equal(isBreakingFree(0.25), false);
  assert.equal(isBreakingFree(0.9), false);
});

test('markerInZone matches the zone half-width', () => {
  assert.equal(markerInZone({ marker: 0.5, zoneCenter: 0.6, zoneWidth: 0.2 }), true);
  assert.equal(markerInZone({ marker: 0.39, zoneCenter: 0.6, zoneWidth: 0.2 }), false);
});

test('shake grows as the meter drops and is stronger for rarer pets', () => {
  const base = { rarity: 'common', glitched: false, outcome: null };
  assert.ok(shakeAmount({ ...base, meter: 0.1 }) > shakeAmount({ ...base, meter: 0.8 }));
  assert.ok(shakeAmount({ ...base, rarity: 'legendary', meter: 0.5 }) > shakeAmount({ ...base, meter: 0.5 }));
  assert.ok(shakeAmount({ ...base, glitched: true, meter: 0.5 }) > shakeAmount({ ...base, meter: 0.5 }));
  assert.equal(shakeAmount({ ...base, meter: 0.5, outcome: 'caught' }), 0);
});

test('tick throttle fires at most once per interval and only in the zone', () => {
  const tick = createTickThrottle(250);
  assert.equal(tick(0, false), false);
  assert.equal(tick(10, true), true);
  assert.equal(tick(100, true), false);
  assert.equal(tick(259, true), false);
  assert.equal(tick(260, true), true);
  assert.equal(tick(900, false), false);
});

test('second chance needs rewarded support, an escape, and no earlier use', () => {
  const s = { outcome: 'escaped', secondChanceUsed: false };
  assert.equal(canOfferSecondChance({ canRewarded: true }, s), true);
  assert.equal(canOfferSecondChance({ canRewarded: false }, s), false);
  assert.equal(canOfferSecondChance(null, s), false);
  assert.equal(canOfferSecondChance({ canRewarded: true }, { ...s, secondChanceUsed: true }), false);
  assert.equal(canOfferSecondChance({ canRewarded: true }, { ...s, outcome: 'caught' }), false);
});

test('share is offered for epic+, or glitched, when supported', () => {
  const p = { canShare: true };
  assert.equal(canOfferShare(p, 'common', false), false);
  assert.equal(canOfferShare(p, 'rare', false), false);
  assert.equal(canOfferShare(p, 'epic', false), true);
  assert.equal(canOfferShare(p, 'legendary', false), true);
  assert.equal(canOfferShare(p, 'common', true), true);
  assert.equal(canOfferShare({ canShare: false }, 'legendary', true), false);
});

test('first struggle = no catches and no escapes', () => {
  assert.equal(isFirstStruggle({ catches: 0, escapes: 0 }), true);
  assert.equal(isFirstStruggle({ catches: 1, escapes: 0 }), false);
  assert.equal(isFirstStruggle({ catches: 0, escapes: 2 }), false);
  assert.equal(isFirstStruggle(undefined), true);
});

test('result badge prefers new pet over star up', () => {
  assert.equal(resultBadge({ isNew: true, starsBefore: 0, starsAfter: 1 }), 'new_pet');
  assert.equal(resultBadge({ isNew: false, starsBefore: 1, starsAfter: 2 }), 'star_up');
  assert.equal(resultBadge({ isNew: false, starsBefore: 2, starsAfter: 2 }), null);
});

test('star slots', () => {
  assert.deepEqual(starSlots(2), [true, true, false, false, false]);
  assert.deepEqual(starSlots(9), [true, true, true, true, true]);
  assert.deepEqual(starSlots(undefined), [false, false, false, false, false]);
});

// Balance guard for the Task 13 brief: a player who anticipates with ~120 ms reaction lag
// catches a common almost always, while a legendary at strength 0 escapes more often than not.
function botCatchRate(rarity, { strengthLevel = 0, reactionMs = 120, runs = 60 } = {}) {
  const A = TUNING.struggle.markerAccel;
  const step = 16;
  const lagSteps = Math.round(reactionMs / step);
  let caught = 0;
  for (let i = 0; i < runs; i++) {
    const s = createStruggle({ rarity, strengthLevel, rng: createRng(1000 + i) });
    const seen = [];
    while (!s.outcome) {
      seen.push({ m: s.marker, v: s.markerVel, z: s.zoneCenter, d: s.zoneDir });
      const o = seen[Math.max(0, seen.length - 1 - lagSteps)];
      const lag = reactionMs / 1000;
      const m = o.m + o.v * lag;
      const z = o.z + o.d * TUNING.struggle.zoneSpeed[rarity] * lag;
      const stop = m + (o.v > 0 ? 1 : -1) * ((o.v * o.v) / (2 * A));
      stepStruggle(s, step, stop < z + o.d * 0.05);
    }
    if (s.outcome === 'caught') caught++;
  }
  return caught / runs;
}

test('balance: commons are catchable, legendaries usually escape at strength 0', () => {
  assert.ok(botCatchRate('common') >= 0.9, 'common catch rate');
  assert.ok(botCatchRate('legendary') < 0.5, 'legendary catch rate');
});
