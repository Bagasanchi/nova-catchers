import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createSound, isMusicAudible, isSfxAudible, isContextActive, SFX_NAMES, MUSIC_IDS } from '../src/audio/sound.js';
import { AUDIO_MANIFEST, REQUIRED_AUDIO_FILES, audioUrls } from '../src/audio/manifest.js';

function fakeParam(log) {
  return {
    value: 0,
    setValueAtTime(v) { log?.push(['set', v]); }, linearRampToValueAtTime(v) { log?.push(['ramp', v]); },
    setTargetAtTime(v) { log?.push(['target', v]); }, cancelScheduledValues() {},
  };
}
function makeFakeCtor({ failDecode = false } = {}) {
  const instances = [];
  class FakeAudioContext {
    constructor() {
      this.state = 'suspended';
      this.currentTime = 0;
      this.destination = { kind: 'destination' };
      this.sources = [];
      this.gains = [];
      this.decodes = 0;
      instances.push(this);
    }
    resume() { this.state = 'running'; return Promise.resolve(); }
    suspend() { this.state = 'suspended'; return Promise.resolve(); }
    close() { this.state = 'closed'; return Promise.resolve(); }
    createGain() {
      const log = [];
      const g = { connect() {}, disconnect() {}, gain: fakeParam(log), log };
      this.gains.push(g);
      return g;
    }
    createBufferSource() {
      const s = { buffer: null, loop: false, started: false, stopped: false, connect() {}, start() { s.started = true; }, stop() { s.stopped = true; } };
      this.sources.push(s);
      return s;
    }
    decodeAudioData(buf) {
      this.decodes++;
      if (failDecode) return Promise.reject(new Error('bad data'));
      return Promise.resolve({ fromBytes: new TextDecoder().decode(buf) });
    }
  }
  return { FakeAudioContext, instances };
}
/** fetch that serves `files` (path -> text); anything else is a 404. */
function fakeFetch(files = {}) {
  const calls = [];
  const fn = async (url) => {
    calls.push(url);
    if (!(url in files)) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const data = new TextEncoder().encode(files[url]).buffer;
    return { ok: true, status: 200, arrayBuffer: async () => data };
  };
  fn.calls = calls;
  return fn;
}
const allFiles = () => Object.fromEntries(AUDIO_MANIFEST.map((e) => [`audio/${e.base}.mp3`, e.key]));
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
const flush = () => new Promise((r) => setTimeout(r, 0));
async function ready({ files = allFiles(), platform = makePlatform(), save = saveOf(), ctor } = {}) {
  const fc = ctor ?? makeFakeCtor();
  const s = createSound(platform, save, { AudioContextCtor: fc.FakeAudioContext, fetchFn: fakeFetch(files) });
  await s.load();
  s.unlock();
  await flush();
  return { s, ctx: fc.instances[0], platform, save };
}

test('pure mute helpers', () => {
  assert.equal(isMusicAudible({ platformAudio: true, paused: false, musicSetting: true }), true);
  assert.equal(isMusicAudible({ platformAudio: false, paused: false, musicSetting: true }), false);
  assert.equal(isMusicAudible({ platformAudio: true, paused: true, musicSetting: true }), false);
  assert.equal(isMusicAudible({ platformAudio: true, paused: false, musicSetting: false }), false);
  assert.equal(isSfxAudible({ platformAudio: true, paused: false, sfxSetting: true }), true);
  assert.equal(isSfxAudible({ platformAudio: false, paused: false, sfxSetting: true }), false);
  assert.equal(isSfxAudible({ platformAudio: true, paused: true, sfxSetting: true }), false);
  assert.equal(isSfxAudible({ platformAudio: true, paused: false, sfxSetting: false }), false);
  assert.equal(isContextActive({ platformAudio: true, paused: false }), true);
  assert.equal(isContextActive({ platformAudio: false, paused: false }), false);
  assert.equal(isContextActive({ platformAudio: true, paused: true }), false);
});

test('manifest: every sfx and music id, mp3 required, Latin file names', () => {
  for (const n of ['throw', 'hit', 'miss', 'struggle_tick', 'catch', 'escape', 'rare_spawn', 'legendary_spawn', 'star_up', 'click', 'unlock']) {
    assert.ok(SFX_NAMES.includes(n), n);
  }
  for (const id of ['menu', 'ember', 'tide', 'storm', 'void']) assert.ok(MUSIC_IDS.includes(id), id);
  assert.equal(AUDIO_MANIFEST.length, 16);
  assert.equal(REQUIRED_AUDIO_FILES.length, 16);
  for (const f of REQUIRED_AUDIO_FILES) assert.match(f, /^[a-z_]+\.mp3$/);
  assert.ok(REQUIRED_AUDIO_FILES.includes('music_void.mp3'));
  assert.deepEqual(audioUrls(AUDIO_MANIFEST[0]), ['audio/music_menu.mp3', 'audio/music_menu.ogg']);
});

test('audio/README.md lists every required file', () => {
  const readme = readFileSync(new URL('../audio/README.md', import.meta.url), 'utf8');
  for (const f of REQUIRED_AUDIO_FILES) assert.ok(readme.includes(f), `${f} in README`);
});

test('the player contains no synthesis code', () => {
  const src = readFileSync(new URL('../src/audio/sound.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /createOscillator|createBiquadFilter|getChannelData|createBuffer\(/);
});

test('no AudioContext and no fetch: every method is a safe no-op', async () => {
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: undefined, fetchFn: null });
  const r = await s.load();
  assert.equal(r.missing.length, 16);
  for (const n of SFX_NAMES) assert.doesNotThrow(() => s.play(n));
  assert.doesNotThrow(() => s.play('nonsense'));
  for (const id of [...MUSIC_IDS, 'bogus']) assert.doesNotThrow(() => s.startMusic(id));
  assert.doesNotThrow(() => s.stopMusic());
  assert.doesNotThrow(() => s.refresh());
  assert.doesNotThrow(() => s.unlock());
  assert.doesNotThrow(() => s.dispose());
});

test('load reports progress, lists missing files and never rejects', async () => {
  const files = allFiles();
  delete files['audio/click.mp3'];
  delete files['audio/music_tide.mp3'];
  files['audio/music_tide.ogg'] = 'tide-ogg'; // ogg is the fallback
  const fetchFn = fakeFetch(files);
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: undefined, fetchFn });
  const seen = [];
  const r = await s.load({ onProgress: (p) => seen.push(p) });
  assert.deepEqual(r.missing, ['click']);
  assert.equal(r.loaded.length, 15);
  assert.equal(seen.length, 16);
  assert.equal(seen.at(-1), 1);
  assert.ok(fetchFn.calls.includes('audio/music_tide.ogg'));
  assert.ok(!fetchFn.calls.includes('audio/throw.ogg'), 'ogg only tried when mp3 is missing');

  const boom = createSound(makePlatform(), saveOf(), { AudioContextCtor: undefined, fetchFn: async () => { throw new Error('offline'); } });
  const r2 = await boom.load();
  assert.equal(r2.missing.length, 16);
});

test('custom dir is used for every url', async () => {
  const fetchFn = fakeFetch({});
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: undefined, fetchFn });
  await s.load({ dir: 'fixture/' });
  assert.ok(fetchFn.calls.every((u) => u.startsWith('fixture/')));
});

test('context is not created before unlock; play before unlock is a no-op', async () => {
  const { FakeAudioContext, instances } = makeFakeCtor();
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: FakeAudioContext, fetchFn: fakeFetch(allFiles()) });
  await s.load();
  s.play('click');
  s.startMusic('menu');
  assert.equal(instances.length, 0);
  s.unlock();
  assert.equal(instances.length, 1);
  assert.equal(instances[0].state, 'running');
  s.dispose();
});

test('sfx plays the decoded file; a missing file plays nothing', async () => {
  const files = allFiles();
  delete files['audio/miss.mp3'];
  const { s, ctx } = await ready({ files });
  s.play('click');
  assert.equal(ctx.sources.length, 1);
  assert.equal(ctx.sources[0].buffer.fromBytes, 'click');
  assert.equal(ctx.sources[0].started, true);
  assert.doesNotThrow(() => s.play('miss'));
  assert.doesNotThrow(() => s.play('nonsense'));
  assert.equal(ctx.sources.length, 1);
  s.dispose();
});

test('a decode failure is silent', async () => {
  const { s, ctx } = await ready({ ctor: makeFakeCtor({ failDecode: true }) });
  assert.doesNotThrow(() => s.play('click'));
  s.startMusic('menu');
  await flush();
  assert.equal(ctx.sources.length, 0);
  s.dispose();
});

test('sfx respects platform audio, pause and settings.sfx', async () => {
  const { s, ctx, platform, save } = await ready();
  s.play('click');
  assert.equal(ctx.sources.length, 1);
  save.settings.sfx = false;
  s.play('click'); assert.equal(ctx.sources.length, 1, 'sfx setting off');
  save.settings.sfx = true;
  platform.audioEnabled = false;
  s.play('click'); assert.equal(ctx.sources.length, 1, 'platform audio off');
  platform.audioEnabled = true;
  platform.paused = true;
  s.play('click'); assert.equal(ctx.sources.length, 1, 'paused');
  s.dispose();
});

test('music requested before unlock starts after unlock, loops, and never stacks', async () => {
  const fc = makeFakeCtor();
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: fc.FakeAudioContext, fetchFn: fakeFetch(allFiles()) });
  await s.load();
  s.startMusic('ember');
  s.unlock();
  await flush();
  const ctx = fc.instances[0];
  const music = () => ctx.sources.filter((x) => x.loop);
  assert.equal(music().length, 1);
  assert.equal(music()[0].buffer.fromBytes, 'music_ember');
  s.startMusic('ember');
  await flush();
  assert.equal(music().length, 1, 'same id again does not restart');
  s.startMusic('tide');
  await flush();
  assert.equal(music().length, 2);
  assert.equal(music()[0].stopped, true, 'old track fades out and stops');
  assert.equal(music()[1].buffer.fromBytes, 'music_tide');
  assert.deepEqual(s.debugInfo.decoded.filter((k) => k.startsWith('music_')), ['music_tide'], 'only the current track stays decoded');
  s.stopMusic();
  assert.equal(music()[1].stopped, true);
  assert.equal(s.debugInfo.track, null);
  s.dispose();
});

test('music requested before files finish loading starts once they arrive', async () => {
  const fc = makeFakeCtor();
  const s = createSound(makePlatform(), saveOf(), { AudioContextCtor: fc.FakeAudioContext, fetchFn: fakeFetch(allFiles()) });
  s.unlock();
  s.startMusic('void');
  await s.load();
  await flush();
  assert.equal(fc.instances[0].sources.filter((x) => x.loop)[0]?.buffer.fromBytes, 'music_void');
  s.dispose();
});

test('a missing music file plays nothing', async () => {
  const files = allFiles();
  delete files['audio/music_storm.mp3'];
  const { s, ctx } = await ready({ files });
  s.startMusic('storm');
  await flush();
  assert.equal(ctx.sources.length, 0);
  s.dispose();
});

test('music bus is silent while settings.music is off', async () => {
  const { s, ctx, save } = await ready({ save: saveOf(false, true) });
  const bus = ctx.gains[1]; // [sfxBus, musicBus, ...]
  assert.deepEqual(bus.log.at(-1), ['target', 0]);
  save.settings.music = true;
  s.refresh();
  assert.ok(bus.log.at(-1)[1] > 0);
  s.dispose();
});

test('context suspends on pause / platform mute and resumes when clear', async () => {
  const { s, ctx, platform } = await ready();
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

test('starting while platform-muted leaves the context suspended', async () => {
  const { s, ctx } = await ready({ platform: makePlatform({ audioEnabled: false }) });
  assert.equal(ctx.state, 'suspended');
  s.dispose();
});
