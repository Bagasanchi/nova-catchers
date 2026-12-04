// Procedural neon pet art. Every pet is drawn with a Phaser Graphics object and baked into a
// 128x128 canvas texture: `pet_<id>` (normal) and `pet_<id>_g` (glitched).
// Glow = stacked translucent strokes around the silhouette (no preFX, so it works in Canvas and WebGL).
import { PETS } from '../data/pets.js';
import { ARENAS } from '../data/arenas.js';

export const PET_TEX_SIZE = 128;
const C = PET_TEX_SIZE / 2;

const GLITCH_A = 0xff2bd6; // magenta
const GLITCH_B = 0x2bfff0; // cyan
const GOLD = 0xffe27a;
const WHITE = 0xffffff;

export const petTextureKey = (id, glitched = false) => `pet_${id}${glitched ? '_g' : ''}`;

export function mix(a, b, t) {
  const ch = (c, s) => (c >> s) & 0xff;
  const m = (s) => Math.round(ch(a, s) + (ch(b, s) - ch(a, s)) * t);
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

// --- shape primitives -------------------------------------------------------------------------
const circle = (x, y, r) => ({ t: 'c', x, y, r });
const ellipse = (x, y, w, h) => ({ t: 'e', x, y, w, h });
const poly = (pts) => ({ t: 'p', pts: pts.map(([x, y]) => ({ x, y })) });
const mirror = (pts) => pts.map(([x, y]) => [2 * C - x, y]);

function fillPart(g, p) {
  if (p.t === 'c') g.fillCircle(p.x, p.y, p.r);
  else if (p.t === 'e') g.fillEllipse(p.x, p.y, p.w, p.h, 28);
  else g.fillPoints(p.pts, true, true);
}

function strokePart(g, p) {
  if (p.t === 'c') g.strokeCircle(p.x, p.y, p.r);
  else if (p.t === 'e') g.strokeEllipse(p.x, p.y, p.w, p.h, 28);
  else g.strokePoints(p.pts, true, true);
}

// --- body archetypes --------------------------------------------------------------------------
// Each returns { parts, core (index of the part that gets the inner glow), face {x, y, s}, top, detail(g, pal) }.
const BODIES = {
  orb: () => ({
    parts: [
      circle(64, 68, 27),
      poly([[40, 56], [26, 42], [44, 48]]),
      poly(mirror([[40, 56], [26, 42], [44, 48]])),
      poly([[56, 44], [64, 30], [72, 44]]),
    ],
    face: { x: 64, y: 66, s: 1 },
    top: 30,
    detail(g, pal) {
      // A tilted energy band orbiting the core, like a planet ring.
      g.save();
      g.translateCanvas(64, 79);
      g.rotateCanvas(-0.32);
      g.lineStyle(5, pal.secondary, 0.25);
      g.strokeEllipse(0, 0, 80, 16, 32);
      g.lineStyle(2, pal.secondary, 0.9);
      g.strokeEllipse(0, 0, 80, 16, 32);
      g.restore();
    },
  }),

  flame: () => ({
    parts: [
      poly([[64, 100], [46, 94], [36, 80], [36, 64], [42, 50], [48, 60], [52, 40], [60, 52], [66, 22],
        [72, 46], [80, 32], [84, 54], [90, 48], [94, 66], [92, 82], [82, 94]]),
    ],
    face: { x: 64, y: 74, s: 1 },
    top: 22,
    detail(g, pal) {
      g.fillStyle(pal.secondary, 0.35);
      g.fillPoints([[64, 94], [52, 86], [50, 72], [58, 62], [64, 50], [70, 62], [78, 72], [76, 86]].map(([x, y]) => ({ x, y })), true);
    },
  }),

  wisp: () => ({
    parts: [
      circle(64, 54, 22),
      poly([[43, 58], [46, 76], [54, 88], [64, 96], [80, 106], [74, 92], [80, 84], [86, 70], [85, 58]]),
    ],
    face: { x: 64, y: 54, s: 1 },
    top: 32,
    detail(g, pal) {
      g.fillStyle(pal.secondary, 0.9);
      g.fillCircle(36, 90, 3);
      g.fillCircle(96, 40, 2.5);
      g.fillCircle(30, 46, 2);
    },
  }),

  serpent: () => {
    const parts = [];
    for (let i = 0; i <= 9; i++) {
      const t = i / 9;
      parts.push(circle(30 + t * 52, 98 - t * 46 + Math.sin(t * Math.PI * 2) * 10, 5 + t * 9));
    }
    parts.push(poly([[70, 44], [100, 56], [88, 64], [74, 62]])); // jaw
    parts.push(poly([[74, 46], [72, 28], [84, 40]])); // horn
    return {
      parts,
      core: 9,
      face: { x: 80, y: 50, s: 0.8 },
      top: 30,
      detail(g, pal) {
        g.fillStyle(pal.secondary, 0.85);
        for (let i = 2; i <= 7; i++) {
          const t = i / 9;
          const x = 30 + t * 52;
          const y = 98 - t * 46 + Math.sin(t * Math.PI * 2) * 10;
          const r = 5 + t * 9;
          g.fillTriangle(x - 3, y - r + 2, x + 3, y - r + 2, x - 1, y - r - 6);
        }
      },
    };
  },

  critter: () => ({
    parts: [
      ellipse(64, 82, 54, 36),
      circle(64, 56, 20),
      poly([[48, 48], [42, 22], [60, 40]]),
      poly(mirror([[48, 48], [42, 22], [60, 40]])),
      poly([[86, 88], [106, 72], [100, 62], [112, 50], [96, 82]]),
    ],
    core: 1,
    face: { x: 64, y: 58, s: 1 },
    top: 22,
    detail(g, pal) {
      g.fillStyle(pal.secondary, 0.6);
      g.fillTriangle(47, 42, 45, 30, 54, 40);
      g.fillTriangle(81, 42, 83, 30, 74, 40);
      g.lineStyle(2, pal.secondary, 0.7);
      g.lineBetween(50, 92, 52, 98);
      g.lineBetween(78, 92, 76, 98);
    },
  }),

  bird: () => {
    const wing = [[54, 64], [14, 40], [24, 60], [12, 66], [30, 76], [52, 82]];
    return {
      parts: [
        ellipse(64, 74, 30, 42),
        circle(64, 50, 15),
        poly(wing),
        poly(mirror(wing)),
        poly([[56, 90], [64, 112], [72, 90]]),
        poly([[58, 38], [62, 22], [68, 37]]),
      ],
      core: 0,
      face: { x: 64, y: 48, s: 0.8 },
      top: 22,
      detail(g, pal) {
        g.fillStyle(pal.secondary, 1);
        g.fillTriangle(59, 56, 69, 56, 64, 66);
        g.lineStyle(2, pal.secondary, 0.6);
        g.lineBetween(22, 50, 46, 70);
        g.lineBetween(106, 50, 82, 70);
      },
    };
  },

  crystal: () => ({
    parts: [
      poly([[64, 20], [88, 44], [90, 82], [64, 106], [38, 82], [40, 44]]),
      poly([[38, 74], [20, 52], [40, 58]]),
      poly(mirror([[38, 74], [20, 52], [40, 58]])),
    ],
    face: { x: 64, y: 66, s: 1 },
    top: 20,
    detail(g, pal) {
      g.lineStyle(1.5, pal.secondary, 0.7);
      g.lineBetween(64, 22, 52, 50);
      g.lineBetween(64, 22, 76, 50);
      g.lineBetween(52, 50, 76, 50);
      g.lineBetween(52, 86, 64, 104);
      g.lineBetween(76, 86, 64, 104);
    },
  }),

  titan: () => {
    const horn = [[50, 36], [32, 14], [56, 28]];
    return {
      parts: [
        poly([[28, 62], [42, 46], [86, 46], [100, 62], [96, 92], [80, 104], [48, 104], [32, 92]]),
        poly([[48, 50], [50, 30], [64, 24], [78, 30], [80, 50]]),
        poly(horn),
        poly(mirror(horn)),
        circle(26, 86, 10),
        circle(102, 86, 10),
      ],
      core: 0,
      face: { x: 64, y: 40, s: 0.9 },
      top: 28, // crown sits on the head, between the horns
      detail(g, pal) {
        g.lineStyle(2, pal.secondary, 0.8);
        g.strokePoints([[52, 66], [64, 60], [76, 66], [64, 86]].map(([x, y]) => ({ x, y })), true, true);
        g.fillStyle(pal.secondary, 0.5);
        g.fillCircle(64, 70, 4);
      },
    };
  },
};

// --- pieces -----------------------------------------------------------------------------------
function drawGlow(g, parts, color, strength) {
  // 6 stacked strokes, widest and faintest first.
  for (let i = 0; i < 6; i++) {
    const width = 30 - i * 4.4;
    const alpha = Math.min(1, (0.035 + i * 0.03) * strength);
    g.lineStyle(width, color, alpha);
    for (const p of parts) strokePart(g, p);
  }
}

function drawEyes(g, face, color) {
  const { x, y, s } = face;
  const dx = 9 * s;
  const w = 6.5 * s;
  // Angular, inward-slanted slits: reads "fierce", not "cute".
  const left = [[x - dx - w, y - 3 * s], [x - dx + w, y + 1 * s], [x - dx + w * 0.5, y + 4 * s], [x - dx - w * 0.8, y + 1.5 * s]];
  const right = left.map(([px, py]) => [2 * x - px, py]);
  const pts = (a) => a.map(([px, py]) => ({ x: px, y: py }));
  g.lineStyle(5 * s, color, 0.35);
  g.strokePoints(pts(left), true, true);
  g.strokePoints(pts(right), true, true);
  g.fillStyle(mix(color, WHITE, 0.7), 1);
  g.fillPoints(pts(left), true, true);
  g.fillPoints(pts(right), true, true);
}

function drawSpark(g, x, y, r, color) {
  g.fillStyle(color, 0.25);
  g.fillCircle(x, y, r * 0.9);
  g.fillStyle(color, 1);
  g.fillPoints([{ x, y: y - r }, { x: x + r * 0.28, y }, { x, y: y + r }, { x: x - r * 0.28, y }], true);
  g.fillPoints([{ x: x - r, y }, { x, y: y - r * 0.28 }, { x: x + r, y }, { x, y: y + r * 0.28 }], true);
  g.fillStyle(WHITE, 1);
  g.fillCircle(x, y, r * 0.18);
}

function drawRing(g, color, strength) {
  for (let i = 0; i < 3; i++) {
    g.lineStyle(10 - i * 3.5, color, 0.08 * strength + i * 0.08);
    g.strokeCircle(C, C, 55);
  }
  g.lineStyle(1.5, mix(color, WHITE, 0.4), 0.9);
  g.strokeCircle(C, C, 55);
}

function drawRays(g, color) {
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + 0.13;
    const da = 0.11;
    g.fillStyle(color, 0.16);
    g.fillTriangle(C, C, C + Math.cos(a - da) * 61, C + Math.sin(a - da) * 61, C + Math.cos(a + da) * 61, C + Math.sin(a + da) * 61);
  }
  g.fillStyle(color, 0.1);
  g.fillCircle(C, C, 46);
}

function drawCrown(g, top, color) {
  const y = Math.max(20, top - 2); // keeps the crown's tallest point inside the texture
  const pts = [[48, y], [46, y - 12], [55, y - 6], [64, y - 16], [73, y - 6], [82, y - 12], [80, y]].map(([x, yy]) => ({ x, y: yy }));
  g.lineStyle(7, color, 0.35);
  g.strokePoints(pts, true, true);
  g.fillStyle(color, 1);
  g.fillPoints(pts, true, true);
  g.fillStyle(WHITE, 1);
  g.fillCircle(64, y - 15, 2);
  g.fillCircle(46, y - 11, 1.5);
  g.fillCircle(82, y - 11, 1.5);
}

const RARITY_LEVEL = { common: 0, rare: 1, epic: 2, legendary: 3 };

/** Draws one pet into `g` (cleared first). Pure drawing, no texture work. */
export function drawPet(g, pet, glitched = false) {
  const arena = ARENAS.find((a) => a.id === pet.arena);
  const body = (BODIES[pet.body] ?? BODIES.orb)();
  const lvl = RARITY_LEVEL[pet.rarity] ?? 0;
  const pal = glitched
    ? { primary: GLITCH_A, secondary: GLITCH_B }
    : { primary: arena.colors.primary, secondary: arena.colors.secondary };
  const legendary = lvl >= 3;
  const glowColor = legendary ? mix(pal.primary, WHITE, 0.25) : pal.primary;
  const glowStrength = legendary ? 1.9 : 1 + lvl * 0.15;
  const parts = body.parts;

  g.clear();

  if (legendary) drawRays(g, glitched ? GLITCH_B : GOLD);
  if (lvl >= 1) drawRing(g, pal.secondary, glowStrength);
  drawGlow(g, parts, glowColor, glowStrength);

  if (glitched) {
    // RGB split: cyan ghost 3 px left, magenta ghost 3 px right.
    g.save();
    g.translateCanvas(-3, 0);
    g.fillStyle(GLITCH_B, 0.75);
    for (const p of parts) fillPart(g, p);
    g.restore();
    g.save();
    g.translateCanvas(3, 0);
    g.fillStyle(GLITCH_A, 0.75);
    for (const p of parts) fillPart(g, p);
    g.restore();
  }

  // Rare+: a secondary-colored outline ring hugging the silhouette.
  if (lvl >= 1) {
    g.lineStyle(9, pal.secondary, 1);
    for (const p of parts) strokePart(g, p);
  }
  // Neon rim (outer half survives the fill below, so overlapping parts have no inner seams).
  g.lineStyle(5, mix(pal.primary, WHITE, 0.15), 1);
  for (const p of parts) strokePart(g, p);

  g.fillStyle(mix(pal.primary, 0x000000, glitched ? 0.72 : 0.62), 1);
  for (const p of parts) fillPart(g, p);

  // Inner energy core: nested, scaled copies of the main part.
  const core = parts[body.core ?? 0];
  const cx = core.t === 'p' ? core.pts.reduce((s, q) => s + q.x, 0) / core.pts.length : core.x;
  const cy = core.t === 'p' ? core.pts.reduce((s, q) => s + q.y, 0) / core.pts.length : core.y;
  [0.82, 0.6, 0.38].forEach((k, i) => {
    g.save();
    g.translateCanvas(cx * (1 - k), cy * (1 - k));
    g.scaleCanvas(k, k);
    g.fillStyle(mix(pal.primary, WHITE, i * 0.2), 0.22 + i * 0.06);
    fillPart(g, core);
    g.restore();
  });

  body.detail(g, pal);
  drawEyes(g, body.face, glitched ? GLITCH_B : pal.secondary);

  if (lvl >= 2) {
    const sparkColor = mix(pal.secondary, WHITE, 0.3);
    const angles = [-0.6, 0.55, 1.9, 2.75, 3.9];
    angles.forEach((a, i) => drawSpark(g, C + Math.cos(a) * 55, C + Math.sin(a) * 55, i % 2 ? 5 : 7, sparkColor));
  }
  if (legendary) drawCrown(g, body.top, glitched ? GLITCH_B : GOLD);

  if (glitched) {
    // Displaced scanline slices.
    const slices = [[18, 40, 30, 3], [70, 62, 26, 2], [24, 88, 22, 2], [82, 30, 18, 2]];
    slices.forEach(([x, y, w, h], i) => {
      g.fillStyle(i % 2 ? GLITCH_A : GLITCH_B, 0.85);
      g.fillRect(x, y, w, h);
    });
  }
}

function bake(scene, g, key) {
  const size = PET_TEX_SIZE;
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex.getContext();
  // Round joins keep the wide glow strokes from growing miter spikes at sharp corners.
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  g.generateTexture(key, size, size);
}

/** Generates both textures for one pet. */
export function generatePetTexture(scene, pet, g = null) {
  const gfx = g ?? scene.make.graphics({ x: 0, y: 0 }, false);
  for (const glitched of [false, true]) {
    drawPet(gfx, pet, glitched);
    bake(scene, gfx, petTextureKey(pet.id, glitched));
  }
  if (!g) gfx.destroy();
}

/** Generates `pet_<id>` and `pet_<id>_g` for every pet. */
export function generatePetTextures(scene, pets = PETS) {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  for (const pet of pets) generatePetTexture(scene, pet, g);
  g.destroy();
}
