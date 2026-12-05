// Entry point. Order (Playgama 1.1.2): the Bridge initializes first, then the game engine is loaded and created.
// Phaser is NOT in index.html: it is injected here only after createPlatform() (bridge.initialize) resolves.
import { createPlatform } from './platform/platform.js';
import { setLang } from './i18n.js';
import { GameState } from './state/GameState.js';
import { createSound } from './audio/sound.js';

const PHASER_SRC = 'lib/phaser.min.js';

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error(`failed to load ${src}`));
    document.head.appendChild(s);
  });
}

async function start() {
  const params = new URLSearchParams(window.location.search);
  const debug = params.has('debug');
  // Long press / right click never opens the browser menu (1.4.5).
  document.addEventListener('contextmenu', (e) => e.preventDefault());

  // Never throws: falls back to an in-memory platform if the Bridge is missing or fails.
  const platform = await createPlatform(window.bridge ?? null, { debug, fakeAds: debug && params.has('fakeads') });
  // Language comes from the platform; ?debug&lang=xx is a QA-only override.
  setLang(debug && params.get('lang') ? params.get('lang') : platform.language);
  platform.setLoadingProgress(2);
  const state = await GameState.load(platform);
  // Unlocks on the first pointer/key input; follows platform audio + pause state.
  const sound = createSound(platform, state.save, { debug });

  await loadScript(PHASER_SRC);
  platform.setLoadingProgress(8);
  const { createGame } = await import('./game.js');
  const game = createGame({ platform, state, sound, params });
  if (debug) { // QA only: hooks for headless verification of pause/mute etc.
    window.__game = game;
    window.__sound = sound;
    window.__platform = platform;
  }
}

start().catch((err) => console.error('[boot] failed to start', err));
