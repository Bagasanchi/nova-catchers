// File-based audio player (WebAudio buffers decoded from the shipped audio/ files; nothing is synthesised).
// No Phaser import so it stays testable in Node.
// Mute rules: platform audio off, platform paused, hidden tab -> context suspended;
// settings.music / settings.sfx gate music / sfx individually. A missing file simply plays nothing.
import { AUDIO_MANIFEST, AUDIO_DIR, MUSIC_IDS, SFX_NAMES, audioUrls, musicKey } from './manifest.js';

export { SFX_NAMES, MUSIC_IDS };

const MUSIC_LEVEL = 0.45;
const SFX_LEVEL = 0.8;
const FADE_IN_S = 0.6;
const FADE_OUT_TC = 0.2; // setTargetAtTime time constant; ~5 tc to silence
const FETCH_TIMEOUT_MS = 15000;

export const isMusicAudible = ({ platformAudio, paused, musicSetting }) =>
  !!platformAudio && !paused && !!musicSetting;
export const isSfxAudible = ({ platformAudio, paused, sfxSetting }) =>
  !!platformAudio && !paused && !!sfxSetting;
export const isContextActive = ({ platformAudio, paused }) => !!platformAudio && !paused;

async function fetchBytes(fetchFn, url) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), FETCH_TIMEOUT_MS) : null;
  timer?.unref?.();
  try {
    const res = await fetchFn(url, ctrl ? { signal: ctrl.signal } : undefined);
    if (!res || !res.ok) return null;
    const buf = await res.arrayBuffer();
    return buf && buf.byteLength > 0 ? buf : null;
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function createSound(
  platform,
  save,
  {
    AudioContextCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext,
    fetchFn = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null,
    debug = false,
  } = {},
) {
  let ctx = null;
  let musicBus = null;
  let sfxBus = null;
  const bytes = new Map(); // key -> ArrayBuffer (compressed file, kept so music can be re-decoded)
  const buffers = new Map(); // key -> AudioBuffer (decoded)
  const decoding = new Map(); // key -> Promise
  let wanted = null; // music id the game asked for
  let track = null; // { id, src, gain }
  let disposed = false;

  const flags = () => ({
    platformAudio: platform?.audioEnabled !== false,
    paused: !!platform?.paused || globalThis.document?.hidden === true,
  });
  const musicOn = () => isMusicAudible({ ...flags(), musicSetting: save?.settings?.music !== false });
  const sfxOn = () => isSfxAudible({ ...flags(), sfxSetting: save?.settings?.sfx !== false });

  // ---- loading ----------------------------------------------------------------------------------
  /**
   * Fetches every manifest file (compressed bytes only; decoding waits for the AudioContext, which needs a
   * user gesture). Never rejects. onProgress(0..1) after each asset. Resolves { loaded, missing } (keys).
   */
  async function load({ dir = AUDIO_DIR, onProgress } = {}) {
    const loaded = [];
    const missing = [];
    let done = 0;
    const total = AUDIO_MANIFEST.length;
    await Promise.all(AUDIO_MANIFEST.map(async (entry) => {
      let buf = null;
      if (fetchFn) {
        for (const url of audioUrls(entry, dir)) {
          buf = await fetchBytes(fetchFn, url);
          if (buf) break;
        }
      }
      if (buf && !disposed) {
        bytes.set(entry.key, buf);
        loaded.push(entry.key);
      } else {
        missing.push(entry.key);
      }
      done += 1;
      try { onProgress?.(done / total); } catch { /* ignore */ }
    }));
    if (missing.length && debug) console.warn(`[sound] ${missing.length} audio file(s) missing, playing nothing for:`, missing.join(', '));
    if (ctx) decodeSfx();
    if (ctx && wanted) ensureTrack();
    return { loaded, missing };
  }

  function decode(key) {
    if (buffers.has(key)) return Promise.resolve(buffers.get(key));
    if (decoding.has(key)) return decoding.get(key);
    const src = bytes.get(key);
    if (!ctx || !src) return Promise.resolve(null);
    const p = new Promise((resolve) => {
      let settled = false;
      const ok = (b) => { if (!settled) { settled = true; resolve(b ?? null); } };
      const fail = () => ok(null);
      try {
        // slice: decodeAudioData detaches its input, and music may need decoding again later.
        const r = ctx.decodeAudioData(src.slice(0), ok, fail);
        r?.then?.(ok, fail);
      } catch {
        fail();
      }
    }).then((buf) => {
      decoding.delete(key);
      if (buf && ctx) buffers.set(key, buf);
      return buf;
    });
    decoding.set(key, p);
    return p;
  }

  function decodeSfx() {
    for (const name of SFX_NAMES) if (bytes.has(name)) decode(name);
  }

  // ---- context ----------------------------------------------------------------------------------
  function applyState() {
    if (!ctx) return;
    const now = ctx.currentTime;
    musicBus.gain.setTargetAtTime(musicOn() ? MUSIC_LEVEL : 0, now, 0.05);
    const { platformAudio, paused } = flags();
    try {
      const p = isContextActive({ platformAudio, paused }) ? ctx.resume?.() : ctx.suspend?.();
      p?.catch?.(() => {});
    } catch { /* ignore */ }
  }

  function unlock() {
    if (disposed || !AudioContextCtor) return;
    if (!ctx) {
      try {
        ctx = new AudioContextCtor();
        sfxBus = ctx.createGain();
        sfxBus.gain.value = SFX_LEVEL;
        sfxBus.connect(ctx.destination);
        musicBus = ctx.createGain();
        musicBus.gain.value = 0;
        musicBus.connect(ctx.destination);
      } catch (err) {
        if (debug) console.warn('[sound] AudioContext unavailable', err);
        ctx = null;
        return;
      }
      decodeSfx();
    }
    applyState();
    if (wanted) ensureTrack();
  }

  // ---- sfx --------------------------------------------------------------------------------------
  function play(name) {
    if (!ctx || !sfxOn()) return;
    const buf = buffers.get(name);
    if (!buf) return; // missing or not decoded yet: silence
    try {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.connect(sfxBus);
      src.start(ctx.currentTime);
    } catch { /* ignore */ }
  }

  // ---- music ------------------------------------------------------------------------------------
  function fadeOut(tr) {
    if (!tr || !ctx) return;
    try {
      tr.gain.gain.cancelScheduledValues?.(ctx.currentTime);
      tr.gain.gain.setTargetAtTime(0, ctx.currentTime, FADE_OUT_TC);
      tr.src.stop(ctx.currentTime + FADE_OUT_TC * 6);
    } catch { /* ignore */ }
  }

  // Starts the wanted track once its buffer is decoded. Only one track plays (old one fades out).
  function ensureTrack() {
    if (!ctx || !wanted || track?.id === wanted) return;
    const id = wanted;
    const key = musicKey(id);
    if (!buffers.has(key)) {
      decode(key).then((buf) => { if (buf && wanted === id) ensureTrack(); });
      return;
    }
    // Only the current track stays decoded (decoded music is large); others are re-decoded when needed.
    for (const other of MUSIC_IDS) if (other !== id) buffers.delete(musicKey(other));
    fadeOut(track);
    track = null;
    try {
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0, ctx.currentTime);
      gain.gain.linearRampToValueAtTime(1, ctx.currentTime + FADE_IN_S);
      gain.connect(musicBus);
      const src = ctx.createBufferSource();
      src.buffer = buffers.get(key);
      src.loop = true;
      src.connect(gain);
      src.start(ctx.currentTime);
      track = { id, src, gain };
    } catch { /* ignore */ }
  }

  function startMusic(id) {
    if (!MUSIC_IDS.includes(id)) return;
    wanted = id;
    ensureTrack();
  }

  function stopMusic() {
    wanted = null;
    fadeOut(track);
    track = null;
  }

  function refresh() {
    applyState();
  }

  function dispose() {
    disposed = true;
    stopMusic();
    removeListeners?.();
    try { ctx?.close?.()?.catch?.(() => {}); } catch { /* ignore */ }
    ctx = null;
  }

  // ---- wiring -----------------------------------------------------------------------------------
  platform?.onAudioChange?.(() => refresh());
  platform?.onPauseChange?.(() => refresh());

  let removeListeners = null;
  if (typeof window !== 'undefined' && window.addEventListener) {
    const first = () => unlock();
    const vis = () => refresh();
    window.addEventListener('pointerdown', first, true);
    window.addEventListener('keydown', first, true);
    window.addEventListener('touchend', first, true);
    globalThis.document?.addEventListener?.('visibilitychange', vis);
    removeListeners = () => {
      window.removeEventListener('pointerdown', first, true);
      window.removeEventListener('keydown', first, true);
      window.removeEventListener('touchend', first, true);
      globalThis.document?.removeEventListener?.('visibilitychange', vis);
    };
  }

  return {
    load, play, startMusic, stopMusic, refresh, unlock, dispose,
    // debug aids
    get state() { return ctx?.state ?? 'none'; },
    get debugInfo() {
      return { state: ctx?.state ?? 'none', loaded: [...bytes.keys()], decoded: [...buffers.keys()], track: track?.id ?? null };
    },
  };
}
