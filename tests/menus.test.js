import test from 'node:test';
import assert from 'node:assert/strict';
import {
  arenaCards, upgradeRows, collectionTabs, collectionGrid, leaderboardRows, leaderboardMode,
} from '../src/logic/menus.js';
import { defaultSave } from '../src/logic/save.js';
import { petsInArena } from '../src/data/pets.js';

const catchN = (save, arenaId, k) => petsInArena(arenaId).slice(0, k).forEach((p) => { save.caught[p.id] = { n: 1, gn: 0 }; });

test('arenaCards: fresh save has ember unlocked, tide next but not unlockable', () => {
  const cards = arenaCards(defaultSave());
  assert.equal(cards.length, 4);
  assert.equal(cards[0].unlocked, true);
  assert.equal(cards[0].req, null);
  assert.equal(cards[1].unlocked, false);
  assert.equal(cards[1].isNext, true);
  assert.equal(cards[1].canUnlock, false);
  assert.deepEqual(cards[1].req, { coins: 1500, species: 5 });
  assert.equal(cards[2].isNext, false);
});

test('arenaCards: tide becomes unlockable with 1500 coins and 5 ember species', () => {
  const save = defaultSave();
  save.coins = 1500;
  catchN(save, 'ember', 5);
  const cards = arenaCards(save);
  assert.equal(cards[0].species, 5);
  assert.equal(cards[1].canUnlock, true);
  assert.equal(cards[2].canUnlock, false);
});

test('upgradeRows: costs, max and affordability', () => {
  const save = defaultSave();
  save.coins = 120;
  save.upgrades.lure = 5;
  const [net, strength, lure] = upgradeRows(save);
  assert.deepEqual([net.track, net.level, net.cost, net.canBuy, net.isMax], ['net', 0, 100, true, false]);
  assert.equal(strength.canBuy, false);
  assert.equal(lure.isMax, true);
  assert.equal(lure.cost, null);
  assert.equal(lure.canBuy, false);
  assert.equal(net.max, 5);
});

test('collectionTabs flags locked arenas', () => {
  const save = defaultSave();
  save.unlocked = 2;
  assert.deepEqual(collectionTabs(save).map((t) => t.unlocked), [true, true, false, false]);
});

test('collectionGrid: normal and glitched tallies are separate', () => {
  const save = defaultSave();
  const [a, b] = petsInArena('ember');
  save.caught[a.id] = { n: 3, gn: 0 };
  save.caught[b.id] = { n: 0, gn: 1 };
  const normal = collectionGrid(save, 'ember');
  assert.equal(normal.length, 8);
  assert.deepEqual([normal[0].caught, normal[0].stars], [true, 2]);
  assert.equal(normal[1].caught, false);
  const g = collectionGrid(save, 'ember', true);
  assert.equal(g[0].caught, false);
  assert.equal(g[0].known, true); // caught normally, so the name shows in the glitched view
  assert.equal(g[2].known, false);
  assert.deepEqual([g[1].caught, g[1].stars, g[1].count], [true, 1, 1]);
});

test('leaderboardRows sorts, limits and cleans entries', () => {
  const rows = leaderboardRows([
    { name: 'b', score: 5, rank: 2 }, { name: '  ', score: '9', rank: 1 }, { name: 'x', score: 'nope', rank: 3 },
    null, { name: 'c', score: 1.7, rank: 4 },
  ], 2);
  assert.deepEqual(rows, [{ rank: 1, name: '—', score: 9 }, { rank: 2, name: 'b', score: 5 }]);
  assert.deepEqual(leaderboardRows(undefined), []);
});

test('leaderboardMode maps unknown types to not_available', () => {
  assert.equal(leaderboardMode('in_game'), 'in_game');
  assert.equal(leaderboardMode('native_popup'), 'native_popup');
  assert.equal(leaderboardMode('native'), 'native');
  assert.equal(leaderboardMode(undefined), 'not_available');
  assert.equal(leaderboardMode('weird'), 'not_available');
});
