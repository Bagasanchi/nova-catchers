// Draws a store cover at ?w=&h= using the game's own art: an arena background, the logo, and glowing pets.
import { ARENAS } from '../../src/data/arenas.js';
import { getPet } from '../../src/data/pets.js';
import { drawPet } from '../../src/art/petArt.js';
import { generateArenaTexture, arenaTextureKey } from '../../src/art/arenaArt.js';
import { neonText, glowTexture, RARITY_COLOR } from '../../src/ui/widgets.js';
import { CYAN, PINK } from '../../src/ui/menu.js';

const q = new URLSearchParams(location.search);
const W = Number(q.get('w')) || 1920;
const H = Number(q.get('h')) || 1080;

// Hero lineup: the four legendaries, an epic and a glitched epic for colour variety.
const HERO = [
  ['void_08', false], ['ember_08', false], ['tide_08', false], ['storm_08', false],
  ['ember_07', false], ['tide_07', true],
];

class Cover extends Phaser.Scene {
  constructor() { super('Cover'); }

  create() {
    const S = Math.max(W, H);
    generateArenaTexture(this, ARENAS.find((a) => a.id === 'void'), S);
    this.add.image(W / 2, H / 2, arenaTextureKey('void')).setDisplaySize(S, S);

    const portrait = H > W * 1.2;
    const square = !portrait && H > W * 0.8;
    const u = Math.min(W, H) / 100;

    let logoX, logoY, logoSize, slots;
    if (portrait) {
      logoX = W / 2; logoY = H * 0.2; logoSize = W * 0.2;
      slots = [
        [0.5, 0.52, 34], [0.22, 0.42, 20], [0.78, 0.42, 20],
        [0.25, 0.7, 22], [0.75, 0.7, 22], [0.5, 0.84, 18],
      ];
    } else if (square) {
      logoX = W / 2; logoY = H * 0.2; logoSize = W * 0.17;
      slots = [
        [0.5, 0.6, 30], [0.2, 0.55, 19], [0.8, 0.55, 19],
        [0.3, 0.84, 16], [0.7, 0.84, 16], [0.5, 0.88, 0],
      ];
    } else {
      logoX = W * 0.3; logoY = H * 0.42; logoSize = H * 0.2;
      slots = [
        [0.72, 0.45, 40], [0.55, 0.28, 20], [0.9, 0.25, 20],
        [0.56, 0.76, 22], [0.88, 0.75, 22], [0.3, 0.78, 18],
      ];
    }

    // Faint dotted net arc toward the hero pet.
    const hero = slots[0];
    const arc = this.add.graphics();
    for (let i = 0; i <= 18; i++) {
      const t = i / 18;
      const x0 = W * 0.08, y0 = H * 0.98;
      const x1 = W * hero[0], y1 = H * hero[1];
      const x = x0 + (x1 - x0) * t;
      const y = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * H * 0.18;
      arc.fillStyle(0xffffff, 0.25 + 0.5 * t);
      arc.fillCircle(x, y, u * (0.35 + 0.35 * t));
    }

    HERO.forEach(([id, glitched], i) => {
      const [fx, fy, sizeU] = slots[i];
      if (!sizeU) return;
      const pet = getPet(id);
      const size = sizeU * u;
      const x = W * fx, y = H * fy;
      const glowColor = glitched ? RARITY_COLOR.glitched : RARITY_COLOR[pet.rarity];
      this.add.image(x, y, glowTexture(this, glowColor)).setDisplaySize(size * 1.9, size * 1.9).setAlpha(0.85);
      const g = this.add.graphics();
      drawPet(g, pet, glitched);
      const s = size / 128;
      g.setScale(s).setPosition(x - 64 * s, y - 64 * s);
    });

    const nova = neonText(this, logoX, logoY - logoSize * 0.42, 'NOVA', logoSize, CYAN);
    const catchers = neonText(this, logoX, logoY + logoSize * 0.42, 'CATCHERS', logoSize * 0.62, PINK);
    nova.setLetterSpacing?.(logoSize * 0.08);
    catchers.setLetterSpacing?.(logoSize * 0.08);
    window.coverReady = true;
  }
}

new Phaser.Game({
  type: Phaser.WEBGL,
  width: W,
  height: H,
  parent: 'app',
  backgroundColor: '#07051a',
  banner: false,
  audio: { noAudio: true },
  preserveDrawingBuffer: true,
  scene: [Cover],
});
