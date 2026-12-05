import test from 'node:test';
import assert from 'node:assert/strict';
import { starsFor, recordCatch, speciesCaughtIn } from '../src/logic/collection.js';
import { defaultSave } from '../src/logic/save.js';
import { petsInArena } from '../src/data/pets.js';

test('starsFor thresholds', () => {
  const exp = [[0, 0], [1, 1], [2, 1], [3, 2], [8, 3], [15, 4], [29, 4], [30, 5], [500, 5]];
  for (const [c, s] of exp) assert.equal(starsFor(c), s, `count ${c}`);
});

test('recordCatch tracks stars and glitched separately', () => {
  const save = defaultSave();
  const id = petsInArena('ember')[0].id;
  assert.deepEqual(recordCatch(save, id, false), { isNew: true, starsBefore: 0, starsAfter: 1 });
  recordCatch(save, id, false);
  assert.equal(recordCatch(save, id, false).starsAfter, 2);
  const g = recordCatch(save, id, true);
  assert.equal(g.isNew, false);
  assert.equal(save.caught[id].n, 3);
  assert.equal(save.caught[id].gn, 1);
  assert.deepEqual([g.starsBefore, g.starsAfter], [0, 1]);
});

test('speciesCaughtIn counts species with n or gn', () => {
  const save = defaultSave();
  const [a, b, c] = petsInArena('ember');
  recordCatch(save, a.id, false);
  recordCatch(save, b.id, true);
  save.caught[c.id] = { n: 0, gn: 0 };
  assert.equal(speciesCaughtIn(save, 'ember'), 2);
  assert.equal(speciesCaughtIn(save, 'tide'), 0);
});
