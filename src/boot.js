import { PreloadScene } from './scenes/PreloadScene.js';
import { createPlatform } from './platform/platform.js';
import { setLang } from './i18n.js';
import { GameState } from './state/GameState.js';

async function start() {
  // Never throws: falls back to an in-memory platform if the Bridge is missing or fails.
  const platform = await createPlatform(window.bridge ?? null);
  setLang(platform.language);
  const state = await GameState.load(platform);

  new Phaser.Game({
    // ?canvas forces the Canvas renderer (QA: the art must not depend on WebGL).
    type: new URLSearchParams(window.location.search).has('canvas') ? Phaser.CANVAS : Phaser.AUTO,
    backgroundColor: '#07051a',
    scale: { mode: Phaser.Scale.RESIZE, parent: 'app', width: '100%', height: '100%' },
    scene: [PreloadScene],
    callbacks: {
      // Runs before any scene, so scenes can rely on the registry entries.
      preBoot: (game) => {
        game.registry.set('platform', platform);
        game.registry.set('state', state);
      },
    },
  });
}

start();
