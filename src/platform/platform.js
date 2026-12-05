// Platform adapter: wraps the Playgama Bridge, or an in-memory fallback when it is unavailable.
const REWARDED_TIMEOUT_MS = 90000;
const SAVE_KEY = 'save';
const LEADERBOARD_ID = 'catch_points';

function normaliseLanguage(raw) {
  const m = typeof raw === 'string' ? raw.trim().toLowerCase().match(/^[a-z]{2}/) : null;
  return m ? m[0] : 'en';
}

export async function createPlatform(bridge, { debug = false, fakeAds = false } = {}) {
  let live = null;
  if (bridge) {
    try {
      await bridge.initialize();
      live = bridge;
    } catch (err) {
      console.warn('[platform] Bridge initialize failed, using fallback', err);
    }
  }

  const safe = (fn, fallback) => {
    try {
      return fn();
    } catch {
      return fallback;
    }
  };

  const ev = live?.EVENT_NAME ?? {};
  const ads = live?.advertisement;
  const lb = live?.leaderboards;
  const social = live?.social;

  const audioHandlers = [];
  const pauseHandlers = [];
  const memory = { save: null };

  const platform = {
    language: live ? normaliseLanguage(safe(() => live.platform.language, 'en')) : 'en',
    audioEnabled: live ? safe(() => live.platform.isAudioEnabled, true) !== false : true,
    paused: false,
    onAudioChange(fn) { audioHandlers.push(fn); },
    onPauseChange(fn) { pauseHandlers.push(fn); },

    async loadSave() {
      if (!live) return memory.save;
      try {
        const [value] = await live.storage.get([SAVE_KEY]);
        return value ?? null;
      } catch (err) {
        console.warn('[platform] loadSave failed', err);
        return null;
      }
    },
    async writeSave(json) {
      if (!live) {
        memory.save = json;
        return;
      }
      try {
        await live.storage.set([SAVE_KEY], [json]);
      } catch (err) {
        console.warn('[platform] writeSave failed', err);
      }
    },

    setLoadingProgress(pct) {
      if (live) safe(() => live.setGameLoadingProgress(pct));
    },
    gameReady() {
      if (debug) console.info(`[platform] game_ready at ${Math.round(performance.now())} ms${live ? '' : ' (fallback, not sent)'}`);
      if (live) safe(() => live.platform.sendMessage('game_ready'));
    },

    canRewarded: !!live && safe(() => ads.isRewardedSupported, false) === true,
    showRewarded(placement) {
      if (!platform.canRewarded) return Promise.resolve(false);
      return new Promise((resolve) => {
        if (pending) pending.finish(false);
        let rewarded = false;
        let timer = null;
        const finish = (value) => {
          if (pending !== entry) return;
          pending = null;
          clearTimeout(timer);
          resolve(value);
        };
        const entry = { finish, onState(state) {
          if (state === 'rewarded') rewarded = true;
          else if (state === 'closed') finish(rewarded);
          else if (state === 'failed') finish(false);
        } };
        pending = entry;
        timer = setTimeout(() => finish(false), REWARDED_TIMEOUT_MS);
        try {
          ads.showRewarded(placement);
        } catch (err) {
          console.warn('[platform] showRewarded failed', err);
          finish(false);
        }
      });
    },
    showInterstitial(placement) {
      if (!live || safe(() => ads.isInterstitialSupported, false) !== true) return;
      safe(() => ads.showInterstitial(placement));
    },

    leaderboardType: live ? safe(() => lb.type, 'not_available') ?? 'not_available' : 'not_available',
    async submitPoints(delta) {
      if (!live || platform.leaderboardType === 'not_available') return false;
      try {
        await lb.setScore(LEADERBOARD_ID, delta);
        return true;
      } catch (err) {
        console.warn('[platform] submitPoints failed', err);
        return false;
      }
    },
    async getEntries() {
      if (!live || platform.leaderboardType !== 'in_game') return [];
      try {
        const rows = await lb.getEntries(LEADERBOARD_ID);
        return (rows ?? []).map((r) => ({ name: r.name, score: r.score, rank: r.rank }));
      } catch (err) {
        console.warn('[platform] getEntries failed', err);
        return [];
      }
    },
    showNativeLeaderboard() {
      if (!live) return;
      safe(() => Promise.resolve(lb.showNativePopup(LEADERBOARD_ID)).catch(() => {}));
    },

    canShare: !!live && safe(() => social.isShareSupported, false) === true,
    share() {
      if (platform.canShare) safe(() => social.share('rare_catch'));
    },
  };

  let pending = null;

  // QA only (boot.js passes it for ?debug&fakeads): rewarded ads "play" for 600 ms and always reward,
  // so rewarded buttons can be laid out and exercised locally (mock Bridge or no Bridge).
  if (fakeAds) {
    platform.canRewarded = true;
    platform.showRewarded = () => new Promise((resolve) => setTimeout(() => resolve(true), 600));
  }

  if (live) {
    safe(() => live.platform.on(ev.AUDIO_STATE_CHANGED, (enabled) => {
      platform.audioEnabled = !!enabled;
      audioHandlers.forEach((fn) => safe(() => fn(platform.audioEnabled)));
    }));
    safe(() => live.platform.on(ev.PAUSE_STATE_CHANGED, (isPaused) => {
      platform.paused = !!isPaused;
      pauseHandlers.forEach((fn) => safe(() => fn(platform.paused)));
    }));
    if (platform.canRewarded) {
      safe(() => ads.on(ev.REWARDED_STATE_CHANGED, (state) => pending?.onState(state)));
    }
  }

  return platform;
}
