import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameState } from '../src/state/GameState.js';
import { parseSave } from '../src/logic/save.js';
import { createStruggle } from '../src/logic/struggle.js';
import { TUNING } from '../src/data/tuning.js';

function fakePlatform(over = {}) {
  const p = {
    canRewarded: true,
    leaderboardType: 'in_game',
    writes: [],
    rewardedCalls: [],
    submitCalls: [],
    rewardedResult: true,
    submitResult: true,
    stored: null,
    async loadSave() { return p.stored; },
    async writeSave(json) { p.writes.push(json); },
    async showRewarded(pl) { p.rewardedCalls.push(pl); return p.rewardedResult; },
    async submitPoints(d) { p.submitCalls.push(d); return p.submitResult; },
    ...over,
  };
  return p;
}

function escapedStruggle() {
  const s = createStruggle({ rarity: 'common', rng: () => 0.5 });
  s.outcome = 'escaped';
  s.meter = 0;
  return s;
}

test('load calls loadSave once and parses', async () => {
  let n = 0;
  const p = fakePlatform({ async loadSave() { n++; return null; } });
  const st = await GameState.load(p);
  assert.equal(n, 1);
  assert.equal(st.save.coins, 0);
});

test('onCatch rewards, accumulates and persists once', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  const r = await st.onCatch('ember_01', false);
  assert.equal(st.save.coins, 20);
  assert.equal(st.save.points, 1);
  assert.equal(st.save.pendingPoints, 1);
  assert.equal(st.save.stats.catches, 1);
  assert.equal(r.coins, 20);
  assert.equal(r.points, 1);
  assert.equal(r.isNew, true);
  assert.equal(p.writes.length, 1);
  assert.deepEqual(parseSave(p.writes[0]), st.save);
});

test('onEscape persists, onThrow does not', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  st.onThrow();
  assert.equal(p.writes.length, 0);
  await st.onEscape();
  assert.equal(p.writes.length, 1);
  assert.equal(st.save.stats.throws, 1);
  assert.equal(st.save.stats.escapes, 1);
});

test('buyUpgrade / unlockArena persist only on success; setSetting persists', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  assert.equal(await st.buyUpgrade('net'), false);
  assert.equal(await st.unlockArena(1), false);
  assert.equal(p.writes.length, 0);
  st.save.coins = 100000;
  assert.equal(await st.buyUpgrade('net'), true);
  assert.equal(st.save.upgrades.net, 1);
  assert.equal(p.writes.length, 1);
  await st.setSetting('music', false);
  assert.equal(st.save.settings.music, false);
  assert.equal(p.writes.length, 2);
});

test('second chance: rewarded false -> no reward, stays escaped', async () => {
  const p = fakePlatform({ rewardedResult: false });
  const st = await GameState.load(p);
  const s = escapedStruggle();
  assert.equal(await st.requestSecondChance(s), false);
  assert.equal(s.outcome, 'escaped');
});

test('second chance: rewarded true -> resumes at 0.5', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  const s = escapedStruggle();
  assert.equal(await st.requestSecondChance(s), true);
  assert.equal(s.outcome, null);
  assert.equal(s.meter, 0.5);
  assert.deepEqual(p.rewardedCalls, ['second_chance']);
});

test('canRewarded false -> showRewarded never called', async () => {
  const p = fakePlatform({ canRewarded: false });
  const st = await GameState.load(p);
  assert.equal(await st.requestSecondChance(escapedStruggle()), false);
  assert.equal(await st.requestLureBoost(() => 0), false);
  assert.equal(p.rewardedCalls.length, 0);
});

test('concurrent rewarded request returns false without calling showRewarded', async () => {
  let release;
  const p = fakePlatform({
    showRewarded(pl) { p.rewardedCalls.push(pl); return new Promise((r) => { release = r; }); },
  });
  const st = await GameState.load(p);
  const first = st.requestLureBoost(() => 0);
  assert.equal(await st.requestSecondChance(escapedStruggle()), false);
  assert.equal(p.rewardedCalls.length, 1);
  release(true);
  assert.equal(await first, true);
  p.showRewarded = async (pl) => { p.rewardedCalls.push(pl); return true; };
  assert.equal(await st.requestSecondChance(escapedStruggle()), true);
});

test('lure boost sets boostUntilMs only on reward', async () => {
  const p = fakePlatform({ rewardedResult: false });
  const st = await GameState.load(p);
  assert.equal(await st.requestLureBoost(() => 1000), false);
  assert.equal(st.isBoostActive(1000), false);
  p.rewardedResult = true;
  assert.equal(await st.requestLureBoost(() => 1000), true);
  assert.equal(st.boostUntilMs, 1000 + TUNING.spawn.boostDurationMs);
  assert.equal(st.isBoostActive(2000), true);
  assert.equal(st.isBoostActive(1000 + TUNING.spawn.boostDurationMs), false);
});

test('lure boost timer starts when the ad resolves, not when it was requested', async () => {
  let clock = 1000;
  let release;
  const p = fakePlatform({
    showRewarded(pl) { p.rewardedCalls.push(pl); return new Promise((r) => { release = r; }); },
  });
  const st = await GameState.load(p, { now: () => clock });
  const req = st.requestLureBoost();
  clock = 31000; // a 30 s ad
  release(true);
  assert.equal(await req, true);
  assert.equal(st.boostUntilMs, 31000 + TUNING.spawn.boostDurationMs);
});

test('setSettings patches several settings with one write', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  await st.setSettings({ music: false, sfx: false });
  assert.equal(p.writes.length, 1);
  assert.equal(st.save.settings.music, false);
  assert.equal(st.save.settings.sfx, false);
});

test('flush: failure keeps pending, later success clears', async () => {
  const p = fakePlatform({ submitResult: false });
  const st = await GameState.load(p);
  await st.onCatch('ember_01', false);
  await st.flushLeaderboard();
  assert.equal(st.save.pendingPoints, 1);
  p.submitResult = true;
  await st.flushLeaderboard();
  assert.equal(st.save.pendingPoints, 0);
  assert.deepEqual(p.submitCalls, [1, 1]);
  assert.equal(parseSave(p.writes.at(-1)).pendingPoints, 0);
});

test('flush: points earned in flight remain pending', async () => {
  let release;
  const p = fakePlatform({
    submitPoints(d) { p.submitCalls.push(d); return new Promise((r) => { release = r; }); },
  });
  const st = await GameState.load(p);
  await st.onCatch('ember_01', false);
  const f = st.flushLeaderboard();
  await st.onCatch('ember_01', false);
  release(true);
  await f;
  assert.equal(st.save.pendingPoints, 1);
});

test('flush: concurrent calls submit once', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  await st.onCatch('ember_01', false);
  await Promise.all([st.flushLeaderboard(), st.flushLeaderboard()]);
  assert.equal(p.submitCalls.length, 1);
});

test('flush: nothing pending, bad delta, or not_available -> no submit', async () => {
  const p = fakePlatform();
  const st = await GameState.load(p);
  await st.flushLeaderboard();
  st.save.pendingPoints = NaN;
  await st.flushLeaderboard();
  assert.equal(p.submitCalls.length, 0);
  const p2 = fakePlatform({ leaderboardType: 'not_available' });
  const st2 = await GameState.load(p2);
  await st2.onCatch('ember_01', false);
  await st2.flushLeaderboard();
  assert.equal(p2.submitCalls.length, 0);
  assert.equal(st2.save.pendingPoints, 1);
});
