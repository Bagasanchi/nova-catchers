// Creates the Phaser game. Imported dynamically by boot.js only after lib/phaser.min.js has loaded
// (the scene modules extend Phaser.Scene at import time).
import { PreloadScene } from './scenes/PreloadScene.js';
import { ArenaScene } from './scenes/ArenaScene.js';
import { StruggleScene } from './scenes/StruggleScene.js';
import { CatchResultScene } from './scenes/CatchResultScene.js';
import { HomeScene } from './scenes/HomeScene.js';
import { ArenaSelectScene } from './scenes/ArenaSelectScene.js';
import { UpgradeScene } from './scenes/UpgradeScene.js';
import { CollectionScene } from './scenes/CollectionScene.js';
import { LeaderboardScene } from './scenes/LeaderboardScene.js';

export function createGame({ platform, state, sound, params }) {
  return new Phaser.Game({
    // ?canvas forces the Canvas renderer (QA: the art must not depend on WebGL).
    type: params.has('canvas') ? Phaser.CANVAS : Phaser.AUTO,
    backgroundColor: '#07051a',
    banner: false,
    disableContextMenu: true,
    audio: { noAudio: true }, // src/audio/sound.js plays the audio files; Phaser's sound manager is unused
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
        game.registry.set('debug', params.has('debug'));
      },
    },
  });
}
