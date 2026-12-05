import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNING, RARITIES } from '../src/data/tuning.js';
import { ARENAS } from '../src/data/arenas.js';
import { PETS, getPet, petsInArena } from '../src/data/pets.js';
import { createRng, defaultRng } from '../src/logic/rng.js';

const BODIES = ['orb', 'flame', 'wisp', 'serpent', 'critter', 'bird', 'crystal', 'titan'];

test('four arenas with expected ids and indexes', () => {
  assert.deepEqual(ARENAS.map((a) => a.id), ['ember', 'tide', 'storm', 'void']);
  ARENAS.forEach((a, i) => assert.equal(a.index, i));
  ARENAS.forEach((a) => assert.equal(a.nameKey, 'arena_' + a.id));
  assert.equal(ARENAS[0].colors.primary, 0xff6a2b);
  assert.equal(ARENAS[3].colors.secondary, 0xff3bd4);
});

test('32 pets, 8 per arena with rarity split', () => {
  assert.equal(PETS.length, 32);
  assert.equal(new Set(PETS.map((p) => p.id)).size, 32);
  for (const a of ARENAS) {
    const list = petsInArena(a.id);
    assert.equal(list.length, 8);
    const counts = Object.fromEntries(RARITIES.map((r) => [r, list.filter((p) => p.rarity === r).length]));
    assert.deepEqual(counts, { common: 4, rare: 2, epic: 1, legendary: 1 });
  }
  for (const p of PETS) {
    assert.ok(BODIES.includes(p.body), p.id);
    assert.ok(p.name.length > 0 && p.name.length <= 12, p.name);
  }
  assert.equal(new Set(PETS.map((p) => p.name)).size, 32);
  assert.equal(getPet('ember_01').arena, 'ember');
  assert.equal(getPet('nope'), undefined);
});

test('tuning thresholds', () => {
  assert.deepEqual(TUNING.stars.thresholds, [1, 3, 8, 15, 30]);
});

test('rng is seeded and in [0,1)', () => {
  const a = createRng(42), b = createRng(42);
  const xa = Array.from({ length: 5 }, a), xb = Array.from({ length: 5 }, b);
  assert.deepEqual(xa, xb);
  const r = createRng(7);
  for (let i = 0; i < 1000; i++) { const v = r(); assert.ok(v >= 0 && v < 1); }
  assert.equal(defaultRng, Math.random);
});
