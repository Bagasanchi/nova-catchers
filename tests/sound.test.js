import test from 'node:test';
import assert from 'node:assert/strict';
import { createSound, isMusicAudible, isSfxAudible, isContextActive, SFX_NAMES, MUSIC_IDS } from '../src/audio/sound.js';

function fakeParam() {
  return {
    value: 0,
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    setTargetAtTime() {}, cancelScheduledValues() {},
  };
}
function fakeNode(ctx, kind) {
  const n = {
    kind, connect() { return n; }, disconnect() {}, start() { ctx.started++; }, stop() {},
    gain: fakeParam(), frequency: fakeParam(), detune: fakeParam(), Q: fakeParam(),
    delayTime: fakeParam(), threshold: fakeParam(), knee: fakeParam(), ratio: fakeParam(),
    attack: fakeParam(), release: fakeParam(), type: '', buffer: null, loop: false,
  };
  ctx.created[kind] = (ctx.created[kind] ?? 0) + 1;
  return n;
}
function makeFakeCtor() {
  const instances = [];
  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.sampleRate = 8000;
      this.destination = { kind: 'destination' };
      this.created = {};
      this.started = 0;
      this.resumeCalls = 0;
      this.suspendCalls = 0;
      instances.push(this);
    }
    resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve(); }
    suspend() { this.suspendCalls++; this.state = 'suspended'; return Promise.resolve(); }
    createOscillator() { return fakeNode(this, 'osc'); }
    createGain() { return fakeNode(this, 'gain'); }
    createBiquadFilter() { return fakeNode(this, 'filter'); }
    createBufferSource() { return fakeNode(this, 'bufsrc'); }
    createDelay() { return fakeNode(this, 'delay'); }
    createDynamicsCompressor() { return fakeNode(this, 'comp'); }
    createBuffer(_c, len) { return { getChannelData: () => new Float32Array(len) }; }
  }
  return { FakeAudioContext, instances };
}
function makePlatform(over = {}) {
  const handlers = { audio: [], pause: [] };
  return {
    audioEnabled: true, paused: false,
    onAudioChange: (fn) => handlers.audio.push(fn),
    onPauseChange: (fn) => handlers.pause.push(fn),
    handlers, ...over,
  };
}
const saveOf = (music = true, sfx = true) => ({ settings: { music, sfx } });

test('pure mute helpers', () => {
  assert.equal(isMusicAudible({ platformAudio: true, paused: false, musicSetting: true }), true);
  assert.equal(isMusicAudible({ platformAudio: false, paused: false, musicSetting: true }), false);
  assert.equal(isMusicAudible({ platformAudio: true, paused: true, musicSetting: true }), false);
  assert.equal(isMusicAudible({ platformAudio: true, paused: false, musicSetting: false }), false);
  assert.equal(isSfxAudible({ platformAudio: true, paused: false, sfxSetting: true }), true);
  assert.equal(isSfxAudible({ platformAudio: false, paused: false, sfxSetting: true }), false);
  assert.equal(isSfxAudible({ platformAudio: true, paused: true, sfxSetting: true }), false);
  assert.equal(isSfxAudible({ platformAudio: true, paused: false, sfxSetting: false }), false);
  // music and sfx settings are independent
  assert.equal(isSfxAudible({ platformAudio: true, paused: false, sfxSetting: true }), true);
  assert.equal(isContextActive({ platformAudio: true, paused: false }), true);
  assert.equal(isContextActive({ platformAudio: false, paused: false }), false);
  assert.equal(isContextActive({ platformAudio: true, paused: true }), false);
});

test('no AudioContext: every method is a safe no-op', () => {
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: undefined });
  for (const n of SFX_NAMES) assert.doesNotThrow(() => s.play(n));
  assert.doesNotThrow(() => s.play('nonsense'));
  for (const id of [...MUSIC_IDS, 'bogus']) assert.doesNotThrow(() => s.startMusic(id));
  assert.doesNotThrow(() => s.stopMusic());
  assert.doesNotThrow(() => s.refresh());
  assert.doesNotThrow(() => s.unlock());
  assert.doesNotThrow(() => s.dispose());
});

test('exposes all sfx names and music ids', () => {
  for (const n of ['throw', 'hit', 'miss', 'struggle_tick', 'catch', 'escape', 'rare_spawn', 'legendary_spawn', 'star_up', 'click', 'unlock']) {
    assert.ok(SFX_NAMES.includes(n), n);
  }
  for (const id of ['menu', 'ember', 'tide', 'storm', 'void']) assert.ok(MUSIC_IDS.includes(id), id);
});

test('context is not created before unlock; play before unlock is a no-op', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: FakeAudioContext });
  s.play('click');
  s.startMusic('menu');
  assert.equal(instances.length, 0);
  s.unlock();
  assert.equal(instances.length, 1);
  assert.equal(instances[0].state, 'running');
  s.dispose();
});

test('pending music starts after unlock and schedules notes', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: FakeAudioContext });
  s.startMusic('ember');
  s.unlock();
  assert.ok(instances[0].created.osc > 0, 'music oscillators scheduled');
  s.dispose();
});

test('every sfx and music id synthesises without throwing and makes sound', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: FakeAudioContext });
  s.unlock();
  const ctx = instances[0];
  for (const n of SFX_NAMES) {
    const before = (ctx.created.osc ?? 0) + (ctx.created.bufsrc ?? 0);
    s.play(n);
    assert.ok((ctx.created.osc ?? 0) + (ctx.created.bufsrc ?? 0) > before, `${n} produced sources`);
  }
  for (const id of MUSIC_IDS) {
    const before = ctx.created.osc;
    s.startMusic(id);
    assert.ok(ctx.created.osc > before, `${id} scheduled notes`);
  }
  s.stopMusic();
  s.dispose();
});

test('legendary_spawn is bigger than rare_spawn', () => {
  const count = (name) => {
    const { FakeAudioContext, instances } = makeFakeCtor();
    const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: FakeAudioContext });
    s.unlock();
    const c = instances[0];
    const b = (c.created.osc ?? 0) + (c.created.bufsrc ?? 0);
    s.play(name);
    const r = (c.created.osc ?? 0) + (c.created.bufsrc ?? 0) - b;
    s.dispose();
    return r;
  };
  assert.ok(count('legendary_spawn') > count('rare_spawn'));
});

test('sfx respects platform audio, pause and settings.sfx', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const platform = makePlatform();
  const save = saveOf();
  const s = createSound(platform, save, { AudioContextCtor: FakeAudioContext });
  s.unlock();
  const ctx = instances[0];
  const total = () => (ctx.created.osc ?? 0) + (ctx.created.bufsrc ?? 0);
  let b = total();
  s.play('click');
  assert.ok(total() > b);

  save.settings.sfx = false;
  b = total(); s.play('click'); assert.equal(total(), b, 'sfx setting off');
  save.settings.sfx = true;
  platform.audioEnabled = false;
  b = total(); s.play('click'); assert.equal(total(), b, 'platform audio off');
  platform.audioEnabled = true;
  platform.paused = true;
  b = total(); s.play('click'); assert.equal(total(), b, 'paused');
  s.dispose();
});

test('music does not schedule while settings.music is off', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const save = saveOf(false, true);
  const s = createSound(makePlatform(), save, { AudioContextCtor: FakeAudioContext });
  s.unlock();
  s.startMusic('tide');
  assert.equal(instances[0].created.osc ?? 0, 0);
  save.settings.music = true;
  s.refresh();
  s.startMusic('tide');
  assert.ok(instances[0].created.osc > 0);
  s.dispose();
});

test('context suspends on pause / platform mute and resumes when clear', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const platform = makePlatform();
  const s = createSound(platform, saveOf(), { AudioContextCtor: FakeAudioContext });
  s.unlock();
  const ctx = instances[0];
  assert.equal(ctx.state, 'running');

  platform.paused = true;
  platform.handlers.pause.forEach((fn) => fn(true));
  assert.equal(ctx.state, 'suspended');

  platform.audioEnabled = false;
  platform.handlers.audio.forEach((fn) => fn(false));
  platform.paused = false;
  platform.handlers.pause.forEach((fn) => fn(false));
  assert.equal(ctx.state, 'suspended', 'still muted by platform');

  platform.audioEnabled = true;
  platform.handlers.audio.forEach((fn) => fn(true));
  assert.equal(ctx.state, 'running');
  s.dispose();
});

test('starting while platform-muted leaves the context suspended', () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const s = createSound(makePlatform({ audioEnabled: false }), saveOf(), { AudioContextCtor: FakeAudioContext });
  s.unlock();
  assert.equal(instances[0].state, 'suspended');
  s.dispose();
});
