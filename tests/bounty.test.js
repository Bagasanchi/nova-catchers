import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bountyPet, bountyStatus, claimBounty, dayKey } from '../src/logic/bounty.js';
import { defaultSave, parseSave, serializeSave } from '../src/logic/save.js';
import { GameState } from '../src/state/GameState.js';
import { resultBadge } from '../src/logic/struggleView.js';
import { ARENAS } from '../src/data/arenas.js';
import { TUNING } from '../src/data/tuning.js';

const platform = () => ({
  canRewarded: false,
  leaderboardType: 'not_available',
  async loadSave() { return null; },
  async writeSave() {},
});
const NOON = new Date(2026, 11, 9, 12).getTime();

test('dayKey uses the local calendar day', () => {
  assert.equal(dayKey(NOON), '2026-12-09');
  assert.equal(dayKey(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
});

test('bounty pet is stable per day and only from unlocked arenas and bounty rarities', () => {
  assert.equal(bountyPet('2026-12-09', 1).id, bountyPet('2026-12-09', 1).id);
  const seen = new Set();
  for (let d = 1; d <= 28; d++) {
    const day = `2026-02-${String(d).padStart(2, '0')}`;
    const one = bountyPet(day, 1);
    assert.equal(one.arena, 'ember');
    assert.ok(TUNING.bounty.rarities.includes(one.rarity));
    seen.add(one.id);
    const all = bountyPet(day, ARENAS.length);
    assert.ok(ARENAS.some((a) => a.id === all.arena));
  }
  assert.ok(seen.size > 2, 'the bounty should rotate between days');
});

test('claimBounty pays once per day for the bounty pet only', () => {
  const save = defaultSave();
  const day = '2026-12-09';
  const pet = bountyPet(day, 1);
  const other = ['ember_01', 'ember_02'].find((id) => id !== pet.id);
  assert.equal(claimBounty(save, other, day), 1);
  assert.equal(bountyStatus(save, day).claimed, false);
  assert.equal(claimBounty(save, pet.id, day), TUNING.bounty.coinMul);
  assert.equal(bountyStatus(save, day).claimed, true);
  assert.equal(claimBounty(save, pet.id, day), 1);
  assert.equal(claimBounty(save, bountyPet('2026-12-10', 1).id, '2026-12-10'), TUNING.bounty.coinMul);
});

test('bountyDay survives a save round trip and bad values are dropped', () => {
  const save = defaultSave();
  save.bountyDay = '2026-12-09';
  assert.equal(parseSave(serializeSave(save)).bountyDay, '2026-12-09');
  assert.equal(parseSave({ bountyDay: 'yesterday' }).bountyDay, '');
  assert.equal(parseSave({ bountyDay: 5 }).bountyDay, '');
  assert.equal(parseSave({}).bountyDay, '');
});

test('GameState.onCatch triples coins for the first bounty catch of the day', async () => {
  const st = new GameState(platform(), defaultSave(), { now: () => NOON });
  const { pet } = st.bounty();
  const first = await st.onCatch(pet.id, false);
  assert.equal(first.bounty, true);
  const base = TUNING.rewards.coins[pet.rarity] * TUNING.rewards.newSpeciesCoinMul;
  assert.equal(first.coins, base * TUNING.bounty.coinMul);
  assert.equal(st.save.coins, first.coins);
  const second = await st.onCatch(pet.id, false);
  assert.equal(second.bounty, false);
  assert.equal(second.coins, TUNING.rewards.coins[pet.rarity]);
  assert.equal(st.bounty().claimed, true);
});

test('the result card leads with the bounty badge', () => {
  assert.equal(resultBadge({ bounty: true, isNew: true, starsBefore: 0, starsAfter: 1 }), 'bounty_claimed');
  assert.equal(resultBadge({ bounty: false, isNew: true, starsBefore: 0, starsAfter: 1 }), 'new_pet');
});
