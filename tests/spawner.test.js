import test from 'node:test';
import assert from 'node:assert/strict';
import { rarityWeights, createSpawner } from '../src/logic/spawner.js';
import { TUNING } from '../src/data/tuning.js';
import { petsInArena, getPet } from '../src/data/pets.js';
import { createRng } from '../src/logic/rng.js';

test('rarityWeights base, lure and boost', () => {
  assert.deepEqual(rarityWeights(0, false), TUNING.spawn.weights);
  assert.ok(Math.abs(rarityWeights(5, false).legendary - 1.5 * 2.75) < 1e-9);
  const b = rarityWeights(0, true);
  assert.equal(b.rare, 66);
  assert.equal(b.common, 70);
});

test('distribution over 20000 rolls', () => {
  const sp = createSpawner({ arenaId: 'ember', rng: createRng(1) });
  const ids = new Set(petsInArena('ember').map((p) => p.id));
  let common = 0, glitched = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    // constant time so the rare surge never triggers
    const r = sp.roll(0, { lureLevel: 0, boostActive: false });
    assert.ok(ids.has(r.petId));
    if (getPet(r.petId).rarity === 'common') common++;
    if (r.glitched) glitched++;
  }
  assert.ok(common / N > 0.66 && common / N < 0.74, `common ${common / N}`);
  assert.ok(glitched / N > 0.003 && glitched / N < 0.007, `glitched ${glitched / N}`);
});

test('rare surge after 90s without rare+', () => {
  const sp = createSpawner({ arenaId: 'tide', rng: () => 0 });
  const o = { lureLevel: 0, boostActive: false };
  const a = sp.roll(0, o);
  assert.equal(getPet(a.petId).rarity, 'common');
  assert.ok(!a.surge);
  const b = sp.roll(90000, o);
  assert.notEqual(getPet(b.petId).rarity, 'common');
  assert.equal(b.surge, true);
  const c = sp.roll(90001, o);
  assert.equal(getPet(c.petId).rarity, 'common');
  assert.ok(!c.surge);
});
