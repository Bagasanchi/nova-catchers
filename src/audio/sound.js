// Synthesised audio (pure WebAudio, no files). No Phaser import so it stays testable in Node.
// Mute rules: platform audio off, platform paused, hidden tab -> context suspended;
// settings.music / settings.sfx gate music / sfx individually.

export const SFX_NAMES = [
  'throw', 'hit', 'miss', 'struggle_tick', 'catch', 'escape',
  'rare_spawn', 'legendary_spawn', 'star_up', 'click', 'unlock',
];
export const MUSIC_IDS = ['menu', 'ember', 'tide', 'storm', 'void'];

const MUSIC_LEVEL = 0.25;
const SFX_LEVEL = 0.5;
const LOOKAHEAD_S = 0.5;
const TICK_MS = 120;

export const isMusicAudible = ({ platformAudio, paused, musicSetting }) =>
  !!platformAudio && !paused && !!musicSetting;
export const isSfxAudible = ({ platformAudio, paused, sfxSetting }) =>
  !!platformAudio && !paused && !!sfxSetting;
export const isContextActive = ({ platformAudio, paused }) => !!platformAudio && !paused;

const midiToHz = (m) => 440 * 2 ** ((m - 69) / 12);

// ---- music definitions ------------------------------------------------------------------------
// chords: semitone offsets from root, one chord per bar (8 eighth-note steps). arp: per-step index
// into the chord (null = rest); indices >= length wrap up an octave.
const MUSIC = {
  menu: {
    root: 48, bpm: 76, padWave: 'triangle', padCut: 1100, padVol: 0.07, arpWave: 'sine', arpVol: 0.09, arpOct: 12,
    chords: [[0, 4, 7, 11], [-3, 0, 4, 9], [-7, -3, 0, 4], [-5, -1, 2, 7]],
    arp: [0, 2, 1, 3, 2, 4, 3, 1], delay: [0.3, 0.3, 0.3],
  },
  ember: { // warm, minor
    root: 45, bpm: 84, padWave: 'sawtooth', padCut: 650, padVol: 0.05, arpWave: 'triangle', arpVol: 0.1, arpOct: 12,
    chords: [[0, 7, 12, 15], [-4, 3, 8, 12], [3, 10, 15, 19], [-2, 5, 10, 14]],
    arp: [0, 1, 2, 1, 3, 2, 1, null], delay: [0.36, 0.3, 0.25],
  },
  tide: { // watery, filtered, sweeping
    root: 50, bpm: 72, padWave: 'sine', padCut: 900, padVol: 0.09, arpWave: 'sine', arpVol: 0.11, arpOct: 12, sweep: true,
    chords: [[0, 7, 10, 14], [-2, 5, 9, 14], [-5, 2, 7, 12], [-7, 0, 5, 10]],
    arp: [0, 2, 3, 2, 1, 3, 4, 2], delay: [0.42, 0.5, 0.4],
  },
  storm: { // tense, pulsing
    root: 40, bpm: 108, padWave: 'sawtooth', padCut: 800, padVol: 0.05, arpWave: 'square', arpVol: 0.045, arpOct: 12, pulse: true,
    chords: [[0, 7, 12, 15], [-4, 3, 8, 11], [-2, 5, 10, 13], [-1, 6, 9, 15]],
    arp: [0, 0, 1, 0, 2, 0, 1, 3], delay: [0.22, 0.25, 0.2],
  },
  void: { // spacey, wide, sparse
    root: 42, bpm: 62, padWave: 'sine', padCut: 1500, padVol: 0.075, arpWave: 'sine', arpVol: 0.08, arpOct: 24, wide: true,
    chords: [[0, 7, 11, 14], [2, 9, 14, 18], [-3, 4, 9, 14], [-5, 2, 7, 11]],
    arp: [0, null, 2, null, 3, null, 1, null], delay: [0.6, 0.55, 0.5],
  },
};

export function createSound(
  platform,
  save,
  { AudioContextCtor = globalThis.AudioContext ?? globalThis.webkitAudioContext } = {},
) {
  let ctx = null;
  let master = null;
  let musicBus = null; // gain: music level + mute
  let musicIn = null; // inputs of per-track buses
  let sfxBus = null;
  let delayNode = null;
  let delayFb = null;
  let delayWet = null;
  let noiseBuf = null;
  let wanted = null; // track id the game asked for
  let track = null; // { id, def, bus, step, nextTime }
  let timer = null;
  let disposed = false;

  const flags = () => ({
    platformAudio: platform?.audioEnabled !== false,
    paused: !!platform?.paused || globalThis.document?.hidden === true,
  });
  const musicOn = () => isMusicAudible({ ...flags(), musicSetting: save?.settings?.music !== false });
  const sfxOn = () => isSfxAudible({ ...flags(), sfxSetting: save?.settings?.sfx !== false });

  // ---- graph ------------------------------------------------------------------------------------
  function build() {
    master = ctx.createGain();
    master.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 24;
    comp.ratio.value = 6;
    master.connect(comp);
    comp.connect(ctx.destination);

    sfxBus = ctx.createGain();
    sfxBus.gain.value = SFX_LEVEL;
    sfxBus.connect(master);

    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    musicBus.connect(master);
    musicIn = ctx.createGain();
    musicIn.connect(musicBus);
    delayNode = ctx.createDelay(2);
    delayFb = ctx.createGain();
    delayWet = ctx.createGain();
    delayNode.delayTime.value = 0.35;
    delayFb.gain.value = 0.3;
    delayWet.gain.value = 0.3;
    musicIn.connect(delayNode);
    delayNode.connect(delayFb);
    delayFb.connect(delayNode);
    delayNode.connect(delayWet);
    delayWet.connect(musicBus);

    const len = Math.max(1, Math.floor(ctx.sampleRate));
    noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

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
        build();
      } catch (err) {
        console.warn('[sound] AudioContext unavailable', err);
        ctx = null;
        return;
      }
    }
    applyState();
    if (wanted && !track) beginTrack(wanted);
  }

  // ---- synth helpers ----------------------------------------------------------------------------
  // One enveloped oscillator. freq2 slides the pitch over the note.
  function tone(dest, { type = 'sine', freq, freq2, t, dur, vol = 0.3, attack = 0.005, detune = 0 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (freq2) o.frequency.exponentialRampToValueAtTime(freq2, t + dur);
    if (detune) o.detune.value = detune;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g);
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.05);
    return o;
  }
  function noise(dest, { t, dur, vol = 0.2, f1 = 1000, f2 = f1, q = 1, kind = 'bandpass', attack = 0.005 }) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = kind;
    f.Q.value = q;
    f.frequency.setValueAtTime(f1, t);
    if (f2 !== f1) f.frequency.exponentialRampToValueAtTime(f2, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f);
    f.connect(g);
    g.connect(dest);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  const SFX = {
    throw(d, t) {
      noise(d, { t, dur: 0.22, vol: 0.28, f1: 500, f2: 2600, q: 1.5 });
      tone(d, { type: 'triangle', freq: 280, freq2: 640, t, dur: 0.2, vol: 0.14 });
    },
    hit(d, t) {
      tone(d, { type: 'sine', freq: 240, freq2: 60, t, dur: 0.18, vol: 0.5 });
      noise(d, { t, dur: 0.06, vol: 0.3, f1: 3000, kind: 'highpass' });
    },
    miss(d, t) {
      tone(d, { type: 'triangle', freq: 360, freq2: 130, t, dur: 0.28, vol: 0.18 });
      noise(d, { t, dur: 0.2, vol: 0.06, f1: 1200, f2: 300, q: 0.8 });
    },
    struggle_tick(d, t) {
      tone(d, { type: 'square', freq: 1100, t, dur: 0.03, vol: 0.035, attack: 0.002 });
    },
    catch(d, t) {
      [72, 76, 79, 84].forEach((m, i) => {
        tone(d, { type: 'triangle', freq: midiToHz(m), t: t + i * 0.07, dur: 0.35, vol: 0.22 });
        tone(d, { type: 'sine', freq: midiToHz(m + 12), t: t + i * 0.07, dur: 0.3, vol: 0.07 });
      });
      noise(d, { t: t + 0.25, dur: 0.3, vol: 0.05, f1: 6000, kind: 'highpass' });
    },
    escape(d, t) {
      tone(d, { type: 'sawtooth', freq: 620, freq2: 90, t, dur: 0.5, vol: 0.14 });
      noise(d, { t, dur: 0.45, vol: 0.12, f1: 2400, f2: 200, q: 1 });
    },
    rare_spawn(d, t) {
      [76, 80, 83].forEach((m, i) => {
        tone(d, { type: 'sine', freq: midiToHz(m), t: t + i * 0.09, dur: 0.5, vol: 0.2 });
        tone(d, { type: 'sine', freq: midiToHz(m + 12), t: t + i * 0.09, dur: 0.4, vol: 0.06 });
      });
    },
    legendary_spawn(d, t) {
      tone(d, { type: 'sine', freq: 70, freq2: 40, t, dur: 0.9, vol: 0.55 });
      tone(d, { type: 'sawtooth', freq: 180, freq2: 1500, t, dur: 0.55, vol: 0.1 });
      noise(d, { t, dur: 0.6, vol: 0.2, f1: 400, f2: 7000, q: 1.2 });
      const at = t + 0.5;
      [60, 64, 67, 72, 76, 79].forEach((m, i) => {
        tone(d, { type: 'square', freq: midiToHz(m), t: at + i * 0.06, dur: 1.1, vol: 0.07 });
        tone(d, { type: 'sine', freq: midiToHz(m + 12), t: at + i * 0.06, dur: 1.3, vol: 0.12 });
      });
      noise(d, { t: at, dur: 1.2, vol: 0.08, f1: 7000, kind: 'highpass' });
    },
    star_up(d, t) {
      [72, 76, 79, 83, 88].forEach((m, i) => {
        tone(d, { type: 'triangle', freq: midiToHz(m), t: t + i * 0.08, dur: 0.3, vol: 0.2 });
      });
    },
    click(d, t) {
      tone(d, { type: 'sine', freq: 900, freq2: 600, t, dur: 0.06, vol: 0.2, attack: 0.002 });
    },
    unlock(d, t) {
      tone(d, { type: 'sine', freq: midiToHz(79), t, dur: 0.6, vol: 0.2 });
      tone(d, { type: 'sine', freq: midiToHz(86), t: t + 0.12, dur: 0.8, vol: 0.22 });
      tone(d, { type: 'sine', freq: midiToHz(98), t: t + 0.12, dur: 0.5, vol: 0.05 });
    },
  };

  function play(name) {
    if (!ctx || !SFX[name] || !sfxOn()) return;
    try {
      SFX[name](sfxBus, ctx.currentTime + 0.005);
    } catch (err) {
      console.warn('[sound] sfx failed', name, err);
    }
  }

  // ---- music ------------------------------------------------------------------------------------
  function scheduleStep(tr, step, t) {
    const def = tr.def;
    const stepDur = 60 / def.bpm / 2;
    const barLen = stepDur * 8;
    const inBar = step % 8;
    const chord = def.chords[Math.floor(step / 8) % def.chords.length];
    if (inBar === 0) {
      chord.slice(0, 3).forEach((semi, i) => {
        const hz = midiToHz(def.root + semi);
        const env = ctx.createGain();
        const filt = ctx.createBiquadFilter();
        filt.type = 'lowpass';
        filt.Q.value = 0.7;
        filt.frequency.setValueAtTime(def.padCut, t);
        if (def.sweep) {
          filt.frequency.linearRampToValueAtTime(def.padCut * 0.45, t + barLen * 0.5);
          filt.frequency.linearRampToValueAtTime(def.padCut, t + barLen);
        }
        const len = barLen + 0.6;
        env.gain.setValueAtTime(0.0001, t);
        env.gain.linearRampToValueAtTime(def.padVol, t + Math.min(0.9, barLen * 0.35));
        env.gain.setValueAtTime(def.padVol, t + barLen);
        env.gain.linearRampToValueAtTime(0.0001, t + len);
        const spread = def.wide ? 14 : 7;
        [-spread, spread].forEach((det) => {
          const o = ctx.createOscillator();
          o.type = def.padWave;
          o.frequency.value = hz;
          o.detune.value = det + i * 2;
          o.connect(env);
          o.start(t);
          o.stop(t + len + 0.05);
        });
        env.connect(filt);
        if (def.pulse) { // tense tremolo
          const trem = ctx.createGain();
          trem.gain.value = 0.7;
          const lfo = ctx.createOscillator();
          const lfoAmt = ctx.createGain();
          lfo.frequency.value = def.bpm / 60 * 2;
          lfoAmt.gain.value = 0.3;
          lfo.connect(lfoAmt);
          lfoAmt.connect(trem.gain);
          lfo.start(t);
          lfo.stop(t + len + 0.05);
          filt.connect(trem);
          trem.connect(tr.bus);
        } else {
          filt.connect(tr.bus);
        }
      });
      // Low root note anchors each bar.
      tone(tr.bus, { type: 'sine', freq: midiToHz(def.root + chord[0] - 12), t, dur: barLen * 0.9, vol: def.padVol * 0.9, attack: 0.15 });
    }
    const idx = def.arp[inBar];
    if (idx !== null && idx !== undefined) {
      const semi = chord[idx % chord.length] + Math.floor(idx / chord.length) * 12 + def.arpOct;
      tone(tr.bus, { type: def.arpWave, freq: midiToHz(def.root + semi), t, dur: stepDur * 2.2, vol: def.arpVol, attack: 0.01 });
    }
  }

  function pump() {
    if (!ctx || !track) return;
    if (!musicOn()) { // keep the clock current so music restarts cleanly, schedule nothing
      track.nextTime = ctx.currentTime + 0.05;
      return;
    }
    const stepDur = 60 / track.def.bpm / 2;
    // Never let the clock fall behind (e.g. after a suspend), which would burst-schedule old steps.
    if (track.nextTime < ctx.currentTime) track.nextTime = ctx.currentTime + 0.02;
    while (track.nextTime < ctx.currentTime + LOOKAHEAD_S) {
      scheduleStep(track, track.step, track.nextTime);
      track.step += 1;
      track.nextTime += stepDur;
    }
  }

  function fadeOut(tr) {
    if (!tr) return;
    tr.bus.gain.setTargetAtTime(0, ctx.currentTime, 0.15);
    setTimeout(() => { try { tr.bus.disconnect(); } catch { /* ignore */ } }, 1500).unref?.();
  }

  function beginTrack(id) {
    const def = MUSIC[id];
    if (!ctx || !def) return;
    fadeOut(track);
    const bus = ctx.createGain();
    bus.gain.value = 1;
    bus.connect(musicIn);
    const [dt, fb, wet] = def.delay;
    delayNode.delayTime.setTargetAtTime(dt, ctx.currentTime, 0.1);
    delayFb.gain.setTargetAtTime(fb, ctx.currentTime, 0.1);
    delayWet.gain.setTargetAtTime(wet, ctx.currentTime, 0.1);
    track = { id, def, bus, step: 0, nextTime: ctx.currentTime + 0.05 };
    if (!timer) {
      timer = setInterval(pump, TICK_MS);
      timer.unref?.();
    }
    pump();
  }

  function startMusic(id) {
    if (!MUSIC[id]) return;
    if (wanted === id && track) return;
    wanted = id;
    if (ctx) beginTrack(id);
  }

  function stopMusic() {
    wanted = null;
    if (ctx && track) fadeOut(track);
    track = null;
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  function refresh() {
    applyState();
    if (ctx && track && musicOn()) pump();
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
    play, startMusic, stopMusic, refresh, unlock, dispose,
    get state() { return ctx?.state ?? 'none'; }, // debug aid
  };
}
