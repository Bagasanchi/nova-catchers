import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlatform } from '../src/platform/platform.js';

const EVENT_NAME = {
  AUDIO_STATE_CHANGED: 'audio_state_changed',
  PAUSE_STATE_CHANGED: 'pause_state_changed',
  REWARDED_STATE_CHANGED: 'rewarded_state_changed',
};

function registry() {
  const handlers = {};
  return {
    on(ev, fn) { (handlers[ev] ||= []).push(fn); },
    emit(ev, ...a) { (handlers[ev] || []).forEach((f) => f(...a)); },
  };
}

function fakeBridge(over = {}) {
  const plat = registry();
  const ads = registry();
  const store = {};
  const calls = { setScore: [], share: [], ready: 0 };
  const bridge = {
    EVENT_NAME,
    initialize: async () => {},
    setGameLoadingProgress() {},
    platform: Object.assign(plat, {
      language: 'en',
      isAudioEnabled: true,
      sendMessage(m) { if (m === 'game_ready') calls.ready++; },
    }),
    storage: {
      get: async (keys) => keys.map((k) => (k in store ? store[k] : null)),
      set: async (keys, vals) => { keys.forEach((k, i) => { store[k] = vals[i]; }); },
    },
    advertisement: Object.assign(ads, {
      isRewardedSupported: true,
      isInterstitialSupported: true,
      showRewarded() {},
      showInterstitial() {},
    }),
    leaderboards: {
      type: 'in_game',
      setScore: async (id, s) => { calls.setScore.push([id, s]); },
      getEntries: async () => [{ id: '1', name: 'A', photo: '', score: 5, rank: 1 }],
      showNativePopup: async () => {},
    },
    social: { isShareSupported: true, share(id) { calls.share.push(id); } },
    ...over,
  };
  return { bridge, plat, ads, calls };
}

test('null bridge falls back to in-memory platform', async () => {
  const p = await createPlatform(null);
  assert.equal(p.language, 'en');
  assert.equal(p.canRewarded, false);
  assert.equal(p.leaderboardType, 'not_available');
  assert.equal(p.canShare, false);
  assert.equal(p.audioEnabled, true);
  assert.equal(await p.loadSave(), null);
  await p.writeSave('x');
  assert.equal(await p.loadSave(), 'x');
  assert.equal(await p.showRewarded('second_chance'), false);
  assert.deepEqual(await p.getEntries(), []);
  assert.equal(await p.submitPoints(3), false);
  p.showInterstitial('arena_switch');
  p.share();
  p.gameReady();
  p.setLoadingProgress(50);
});

test('initialize rejection behaves like fallback', async () => {
  const { bridge } = fakeBridge({ initialize: async () => { throw new Error('blocked'); } });
  const p = await createPlatform(bridge);
  assert.equal(p.canRewarded, false);
  assert.equal(p.leaderboardType, 'not_available');
  assert.equal(p.canShare, false);
  await p.writeSave('y');
  assert.equal(await p.loadSave(), 'y');
});

test('language normalised to two lowercase letters', async () => {
  const { bridge } = fakeBridge();
  bridge.platform.language = 'PT-br';
  assert.equal((await createPlatform(bridge)).language, 'pt');
});

test('storage round trip via bridge; write never rejects', async () => {
  const { bridge } = fakeBridge();
  const p = await createPlatform(bridge);
  assert.equal(await p.loadSave(), null);
  await p.writeSave('{"a":1}');
  assert.equal(await p.loadSave(), '{"a":1}');
  bridge.storage.set = async () => { throw new Error('fail'); };
  await p.writeSave('z');
});

test('showRewarded resolves true only on rewarded before closed', async () => {
  const { bridge, ads } = fakeBridge();
  const p = await createPlatform(bridge);
  const E = EVENT_NAME.REWARDED_STATE_CHANGED;

  let r = p.showRewarded('second_chance');
  ads.emit(E, 'opened'); ads.emit(E, 'rewarded'); ads.emit(E, 'closed');
  assert.equal(await r, true);

  r = p.showRewarded('second_chance');
  ads.emit(E, 'opened'); ads.emit(E, 'closed');
  assert.equal(await r, false);

  r = p.showRewarded('lure_boost');
  ads.emit(E, 'failed');
  assert.equal(await r, false);

  ads.emit(E, 'rewarded'); // no pending request: ignored, no throw
});

test('showRewarded times out after 90s', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { bridge } = fakeBridge();
  const p = await createPlatform(bridge);
  const r = p.showRewarded('second_chance');
  t.mock.timers.tick(90000);
  assert.equal(await r, false);
});

test('submitPoints sends delta and reports failure', async () => {
  const { bridge, calls } = fakeBridge();
  const p = await createPlatform(bridge);
  assert.equal(await p.submitPoints(7), true);
  assert.deepEqual(calls.setScore, [['catch_points', 7]]);
  bridge.leaderboards.setScore = async () => { throw new Error('offline'); };
  assert.equal(await p.submitPoints(7), false);
});

test('getEntries only for in_game', async () => {
  const { bridge } = fakeBridge();
  const p = await createPlatform(bridge);
  assert.deepEqual(await p.getEntries(), [{ name: 'A', score: 5, rank: 1 }]);
  bridge.leaderboards.type = 'native';
  const p2 = await createPlatform(bridge);
  assert.deepEqual(await p2.getEntries(), []);
});

test('pause and audio events update state and notify', async () => {
  const { bridge, plat } = fakeBridge();
  const p = await createPlatform(bridge);
  const seen = [];
  p.onPauseChange((v) => seen.push(['pause', v]));
  p.onAudioChange((v) => seen.push(['audio', v]));
  plat.emit(EVENT_NAME.PAUSE_STATE_CHANGED, true);
  plat.emit(EVENT_NAME.AUDIO_STATE_CHANGED, false);
  assert.equal(p.paused, true);
  assert.equal(p.audioEnabled, false);
  assert.deepEqual(seen, [['pause', true], ['audio', false]]);
});

test('share and gameReady forward to bridge', async () => {
  const { bridge, calls } = fakeBridge();
  const p = await createPlatform(bridge);
  assert.equal(p.canShare, true);
  p.share();
  p.gameReady();
  assert.deepEqual(calls.share, ['rare_catch']);
  assert.equal(calls.ready, 1);
});

test('fakeAds (debug QA) forces rewarded support', async () => {
  const off = await createPlatform(null);
  assert.equal(off.canRewarded, false);
  const p = await createPlatform(null, { debug: true, fakeAds: true });
  assert.equal(p.canRewarded, true);
  assert.equal(await p.showRewarded('lure_boost'), true);
});
