import { PreloadScene } from './scenes/PreloadScene.js';
import { ArenaScene } from './scenes/ArenaScene.js';
import { StruggleScene } from './scenes/StruggleScene.js';
import { CatchResultScene } from './scenes/CatchResultScene.js';
import { HomeScene } from './scenes/HomeScene.js';
import { ArenaSelectScene } from './scenes/ArenaSelectScene.js';
import { UpgradeScene } from './scenes/UpgradeScene.js';
import { CollectionScene } from './scenes/CollectionScene.js';
import { LeaderboardScene } from './scenes/LeaderboardScene.js';
import { createPlatform } from './platform/platform.js';
import { setLang } from './i18n.js';
import { GameState } from './state/GameState.js';
import { createSound } from './audio/sound.js';

async function start() {
  // Never throws: falls back to an in-memory platform if the Bridge is missing or fails.
  const debug = new URLSearchParams(window.location.search).has('debug');
  const platform = await createPlatform(window.bridge ?? null, { debug });
  setLang(platform.language);
  const state = await GameState.load(platform);
  // Unlocks on the first pointer/key input; follows platform audio + pause state.
  const sound = createSound(platform, state.save);

  const game = new Phaser.Game({
    // ?canvas forces the Canvas renderer (QA: the art must not depend on WebGL).
    type: new URLSearchParams(window.location.search).has('canvas') ? Phaser.CANVAS : Phaser.AUTO,
    backgroundColor: '#07051a',
    scale: { mode: Phaser.Scale.RESIZE, parent: 'app', width: '100%', height: '100%' },
    scene: [
      PreloadScene, HomeScene, ArenaSelectScene, UpgradeScene, CollectionScene, LeaderboardScene,
      ArenaScene, StruggleScene, CatchResultScene,
    ], // overlays last: they draw on top
    callbacks: {
      // Runs before any scene, so scenes can rely on the registry entries.
      preBoot: (game) => {
        game.registry.set('platform', platform);
        game.registry.set('state', state);
        game.registry.set('sound', sound);
      },
    },
  });
  if (debug) { // QA only: hooks for headless verification of pause/mute etc.
    window.__game = game;
    window.__sound = sound;
    window.__platform = platform;
  }
}

start();
