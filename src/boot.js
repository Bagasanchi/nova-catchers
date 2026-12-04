import { PreloadScene } from './scenes/PreloadScene.js';

async function start() {
  try {
    await window.bridge?.initialize();
  } catch {
    // Bridge unavailable (ad blocker, offline dev): boot anyway.
  }

  new Phaser.Game({
    type: Phaser.AUTO,
    backgroundColor: '#07051a',
    scale: { mode: Phaser.Scale.RESIZE, parent: 'app', width: '100%', height: '100%' },
    scene: [PreloadScene],
  });
}

start();
