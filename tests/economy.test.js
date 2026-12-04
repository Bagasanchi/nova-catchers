import test from 'node:test';
import assert from 'node:assert/strict';
import { catchReward, upgradeCost, canBuyUpgrade, buyUpgrade, unlockRequirement, canUnlockArena, unlockArena } from '../src/logic/economy.js';
import { defaultSave } from '../src/logic/save.js';
import { petsInArena } from '../src/data/pets.js';

const pick = (rarity) => ({ id: 'x', rarity });

test('catchReward', () => {
  assert.deepEqual(catchReward(pick('common'), false, { isNew: true, stars: 1 }), { coins: 20, points: 1 });
  assert.deepEqual(catchReward(pick('legendary'), true, { isNew: false, stars: 5 }), { coins: 1500, points: 420 });
});

test('upgradeCost', () => {
  assert.equal(upgradeCost('net', 0), 100);
  assert.equal(upgradeCost('net', 1), 220);
  assert.equal(upgradeCost('lure', 2), 968);
  assert.equal(upgradeCost('net', 5), null);
});

test('buyUpgrade', () => {
  const save = defaultSave();
  save.coins = 99;
  assert.equal(canBuyUpgrade(save, 'net'), false);
  assert.equal(buyUpgrade(save, 'net'), false);
  assert.equal(save.coins, 99);
  save.coins = 150;
  assert.equal(buyUpgrade(save, 'net'), true);
  assert.equal(save.upgrades.net, 1);
  assert.equal(save.coins, 50);
  save.upgrades.net = 5;
  save.coins = 1e9;
  assert.equal(canBuyUpgrade(save, 'net'), false);
});

function caughtEmber(save, n) {
  for (const p of petsInArena('ember').slice(0, n)) save.caught[p.id] = { n: 1, gn: 0 };
}

test('arena unlock', () => {
  assert.equal(unlockRequirement(0), null);
  assert.deepEqual(unlockRequirement(1), { coins: 1500, species: 5 });
  const save = defaultSave();
  save.coins = 1500;
  caughtEmber(save, 4);
  assert.equal(canUnlockArena(save, 1), false);
  caughtEmber(save, 5);
  assert.equal(canUnlockArena(save, 1), true);
  assert.equal(unlockArena(save, 1), true);
  assert.equal(save.coins, 0);
  assert.equal(save.unlocked, 2);
  save.coins = 1e9;
  assert.equal(canUnlockArena(save, 3), false);
  assert.equal(unlockArena(save, 3), false);
});
