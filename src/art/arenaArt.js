// Procedural arena backgrounds, painted with the 2D canvas API into canvas textures `arena_<id>`.
// Canvas textures work in both the Canvas and WebGL renderers. Square, so scenes can "cover"-scale them.
import { ARENAS } from '../data/arenas.js';
import { createRng } from '../logic/rng.js';
import { mix } from './petArt.js';

export const ARENA_TEX_SIZE = 1024;
export const arenaTextureKey = (id) => `arena_${id}`;

const rgba = (c, a) => `rgba(${(c >> 16) & 0xff},${(c >> 8) & 0xff},${c & 0xff},${a})`;

function glowDot(ctx, x, y, r, color, a) {
  const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
  grad.addColorStop(0, rgba(color, a));
  grad.addColorStop(0.25, rgba(color, a * 0.5));
  grad.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = grad;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function stars(ctx, S, rng, n, color) {
  for (let i = 0; i < n; i++) {
    const x = rng() * S;
    const y = rng() * S * 0.85;
    const r = rng() < 0.9 ? 0.6 + rng() * 1.1 : 1.6 + rng() * 1.2;
    ctx.fillStyle = rgba(rng() < 0.7 ? 0xffffff : color, 0.25 + rng() * 0.6);
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

// A faint perspective grid on the floor: the "slight sci-fi edge".
function floorGrid(ctx, S, color) {
  const horizon = S * 0.7;
  ctx.save();
  ctx.lineWidth = 1.5;
  for (let i = -12; i <= 12; i++) {
    ctx.strokeStyle = rgba(color, 0.16);
    ctx.beginPath();
    ctx.moveTo(S / 2 + i * 18, horizon);
    ctx.lineTo(S / 2 + i * 150, S);
    ctx.stroke();
  }
  for (let j = 0; j < 8; j++) {
    const y = horizon + (S - horizon) * Math.pow(j / 8, 1.8);
    ctx.strokeStyle = rgba(color, 0.06 + j * 0.02);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(S, y);
    ctx.stroke();
  }
  const hz = ctx.createLinearGradient(0, horizon - 40, 0, horizon + 40);
  hz.addColorStop(0, rgba(color, 0));
  hz.addColorStop(0.5, rgba(color, 0.22));
  hz.addColorStop(1, rgba(color, 0));
  ctx.fillStyle = hz;
  ctx.fillRect(0, horizon - 40, S, 80);
  ctx.restore();
}

function bolt(ctx, rng, x, y, len, color) {
  const pts = [[x, y]];
  let cx = x;
  let cy = y;
  while (cy < y + len) {
    cx += (rng() - 0.5) * 70;
    cy += 20 + rng() * 40;
    pts.push([cx, cy]);
  }
  const path = () => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
  };
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  [[18, 0.06], [10, 0.12], [5, 0.3]].forEach(([w, a]) => {
    ctx.strokeStyle = rgba(color, a);
    ctx.lineWidth = w;
    path();
    ctx.stroke();
  });
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.8;
  path();
  ctx.stroke();
}

// A jagged silhouette ridge sitting on the horizon, with a glowing rim line.
function ridge(ctx, S, rng, { base, amp, step, color, fill }) {
  const pts = [];
  for (let x = -step; x <= S + step; x += step * (0.6 + rng() * 0.8)) pts.push([x, base - rng() * amp]);
  const path = () => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  };
  path();
  ctx.lineTo(S + step, S * 0.7 + 2);
  ctx.lineTo(-step, S * 0.7 + 2);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineJoin = 'round';
  [[10, 0.12], [4, 0.3], [1.6, 0.9]].forEach(([w, a]) => {
    ctx.strokeStyle = rgba(color, a);
    ctx.lineWidth = w;
    path();
    ctx.stroke();
  });
}

const MOTIFS = {
  ember(ctx, S, rng, { primary, secondary }) {
    // Volcanic ridge, lava glow along the bottom, rising embers.
    glowDot(ctx, S * 0.5, S * 0.7, S * 0.55, primary, 0.35);
    ridge(ctx, S, rng, { base: S * 0.7, amp: S * 0.12, step: 70, color: primary, fill: '#0c0403' });
    const lava = ctx.createLinearGradient(0, S * 0.7, 0, S);
    lava.addColorStop(0, rgba(primary, 0.3));
    lava.addColorStop(1, rgba(primary, 0.12));
    ctx.fillStyle = lava;
    ctx.fillRect(0, S * 0.7, S, S * 0.3);
    for (let i = 0; i < 110; i++) {
      const y = S * (0.1 + rng() * 0.85);
      const x = rng() * S;
      const c = rng() < 0.5 ? primary : secondary;
      glowDot(ctx, x, y, 5 + rng() * 12, c, 0.5 + rng() * 0.5);
      ctx.fillStyle = rgba(0xfff2c0, 0.9);
      ctx.fillRect(x - 1, y - 1, 2, 2);
    }
  },
  tide(ctx, S, rng, { primary, secondary }) {
    // Light shafts from the surface, caustic waves, bubbles.
    for (let i = 0; i < 6; i++) {
      const x = S * (0.1 + rng() * 0.8);
      const w = 40 + rng() * 80;
      const g = ctx.createLinearGradient(0, 0, 0, S * 0.7);
      g.addColorStop(0, rgba(primary, 0.16));
      g.addColorStop(1, rgba(primary, 0));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(x - w / 2, 0);
      ctx.lineTo(x + w / 2, 0);
      ctx.lineTo(x + w * 1.4 - 60, S * 0.7);
      ctx.lineTo(x - 60, S * 0.7);
      ctx.fill();
    }
    ridge(ctx, S, rng, { base: S * 0.7, amp: S * 0.05, step: 40, color: primary, fill: '#020a12' });
    ctx.lineWidth = 2;
    for (let k = 0; k < 7; k++) {
      const y0 = S * (0.08 + k * 0.09);
      ctx.strokeStyle = rgba(k % 2 ? secondary : primary, 0.1);
      ctx.beginPath();
      for (let x = 0; x <= S; x += 16) ctx.lineTo(x, y0 + Math.sin(x / 70 + k) * 14);
      ctx.stroke();
    }
    for (let i = 0; i < 55; i++) {
      const x = rng() * S;
      const y = rng() * S;
      const r = 4 + rng() * 16;
      glowDot(ctx, x, y, r * 1.6, primary, 0.12);
      ctx.strokeStyle = rgba(primary, 0.45 + rng() * 0.45);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath();
      ctx.arc(x - r * 0.4, y - r * 0.4, Math.max(1, r * 0.18), 0, Math.PI * 2);
      ctx.fill();
    }
  },
  storm(ctx, S, rng, { primary }) {
    // Dark cloud banks and forked lightning.
    for (let i = 0; i < 14; i++) {
      glowDot(ctx, rng() * S, S * (0.05 + rng() * 0.3), 120 + rng() * 120, 0x3a2a66, 0.35);
    }
    ridge(ctx, S, rng, { base: S * 0.7, amp: S * 0.2, step: 90, color: primary, fill: '#07051a' });
    bolt(ctx, rng, S * 0.18, S * 0.02, S * 0.45, primary);
    bolt(ctx, rng, S * 0.8, S * 0.05, S * 0.35, primary);
    bolt(ctx, rng, S * 0.55, S * 0.0, S * 0.2, primary);
  },
  void(ctx, S, rng, { primary, secondary }) {
    // Nebula clouds, a ringed planet, bright four-point stars.
    for (let i = 0; i < 10; i++) {
      glowDot(ctx, rng() * S, rng() * S * 0.8, 140 + rng() * 160, i % 2 ? secondary : 0x5a2bff, 0.22);
    }
    const px = S * 0.76;
    const py = S * 0.24;
    const pr = S * 0.09;
    glowDot(ctx, px, py, pr * 2.2, secondary, 0.25);
    const pg = ctx.createRadialGradient(px - pr * 0.4, py - pr * 0.4, pr * 0.1, px, py, pr);
    pg.addColorStop(0, rgba(primary, 1));
    pg.addColorStop(0.6, rgba(secondary, 0.9));
    pg.addColorStop(1, '#1a0630');
    ctx.fillStyle = pg;
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgba(primary, 0.8);
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(px, py, pr * 1.9, pr * 0.45, -0.35, 0, Math.PI * 2);
    ctx.stroke();
    for (let i = 0; i < 4; i++) glowDot(ctx, rng() * S, rng() * S * 0.7, 90 + rng() * 60, primary, 0.12);
    for (let i = 0; i < 14; i++) {
      const x = rng() * S;
      const y = rng() * S * 0.75;
      const r = 6 + rng() * 10;
      ctx.fillStyle = rgba(i % 2 ? primary : 0xffffff, 0.85);
      ctx.beginPath();
      ctx.moveTo(x, y - r);
      ctx.lineTo(x + r * 0.2, y);
      ctx.lineTo(x, y + r);
      ctx.lineTo(x - r * 0.2, y);
      ctx.moveTo(x - r, y);
      ctx.lineTo(x, y + r * 0.2);
      ctx.lineTo(x + r, y);
      ctx.lineTo(x, y - r * 0.2);
      ctx.fill();
    }
  },
};

/** Paints one arena background into canvas texture `arena_<id>`. */
export function generateArenaTexture(scene, arena, size = ARENA_TEX_SIZE) {
  const key = arenaTextureKey(arena.id);
  if (scene.textures.exists(key)) scene.textures.remove(key);
  const tex = scene.textures.createCanvas(key, size, size);
  const ctx = tex.getContext();
  const S = size;
  const rng = createRng(0x9e3779b1 ^ (arena.index + 1) * 7919);
  const { primary, bg } = arena.colors;

  // Radial gradient: arena bg in the middle to near-black at the edges.
  const grad = ctx.createRadialGradient(S / 2, S * 0.45, 0, S / 2, S * 0.45, S * 0.75);
  grad.addColorStop(0, rgba(mix(bg, primary, 0.18), 1));
  grad.addColorStop(0.45, rgba(bg, 1));
  grad.addColorStop(1, '#020106');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, S, S);

  stars(ctx, S, rng, arena.id === 'void' ? 320 : 170, primary);
  MOTIFS[arena.id]?.(ctx, S, rng, arena.colors);
  floorGrid(ctx, S, primary);

  // Vignette keeps the edges dark so the glowing pets pop.
  const vig = ctx.createRadialGradient(S / 2, S / 2, S * 0.35, S / 2, S / 2, S * 0.72);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.55)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, S, S);

  tex.refresh();
  return key;
}

/** Generates `arena_<id>` for every arena. */
export function generateArenaTextures(scene) {
  for (const arena of ARENAS) generateArenaTexture(scene, arena);
}
