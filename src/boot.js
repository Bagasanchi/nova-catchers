import { PreloadScene } from './scenes/PreloadScene.js';
import { createPlatform } from './platform/platform.js';

async function start() {
  // Never throws: falls back to an in-memory platform if the Bridge is missing or fails.
  const platform = await createPlatform(window.bridge ?? null);

  const game = new Phaser.Game({
    type: Phaser.AUTO,
    backgroundColor: '#07051a',
    scale: { mode: Phaser.Scale.RESIZE, parent: 'app', width: '100%', height: '100%' },
    scene: [PreloadScene],
  });
  game.registry.set('platform', platform);
}

start();
