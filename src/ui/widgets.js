// Shared neon UI widgets. Glow uses stacked translucent strokes, never preFX, so it works in Canvas mode too.
import { acceptsKeys } from '../logic/focus.js';

export const FONT = '"Segoe UI", "Trebuchet MS", system-ui, -apple-system, Roboto, sans-serif';

export const hex = (c) => `#${(c >>> 0).toString(16).padStart(6, '0').slice(-6)}`;

/** Neon colour per rarity key (plus 'glitched'). */
export const RARITY_COLOR = { common: 0xb8c4d6, rare: 0x4fc3ff, epic: 0xc77dff, legendary: 0xffd23f, glitched: 0xff2bd6 };

/**
 * A soft radial glow texture in one colour (canvas 2D, so it also works in the Canvas renderer, which has
 * no tint). Returns the texture key; the texture is 128x128 and created once.
 */
export function glowTexture(scene, color) {
  const key = `fx_glow_${hex(color).slice(1)}`;
  if (scene.textures.exists(key)) return key;
  const S = 128;
  const tex = scene.textures.createCanvas(key, S, S);
  const ctx = tex.getContext();
  const rgba = (a) => `rgba(${(color >> 16) & 255},${(color >> 8) & 255},${color & 255},${a})`;
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, rgba(0.55));
  g.addColorStop(0.35, rgba(0.3));
  g.addColorStop(0.7, rgba(0.1));
  g.addColorStop(1, rgba(0));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  tex.refresh();
  return key;
}

/** Screen metrics. unit = min(w, h) / 100, so sizes scale with the short side. */
export function layout(scene) {
  const w = scene.scale.width;
  const h = scene.scale.height;
  return { w, h, portrait: h >= w, cx: w / 2, cy: h / 2, unit: Math.min(w, h) / 100 };
}

/** Glowing text, centered on (x, y). `size` in px, `color` a 0xRRGGBB number. */
export function neonText(scene, x, y, str, size = 24, color = 0x9ff5ff) {
  const txt = scene.add.text(x, y, str, {
    fontFamily: FONT,
    fontSize: `${Math.round(size)}px`,
    fontStyle: 'bold',
    color: hex(mixWhite(color, 0.55)),
    align: 'center',
  });
  txt.setOrigin(0.5);
  txt.setShadow(0, 0, hex(color), Math.max(4, size * 0.35), true, true);
  txt.setPadding(Math.ceil(size * 0.3));
  return txt;
}

export function mixWhite(c, t) {
  const m = (s) => {
    const v = (c >> s) & 0xff;
    return Math.round(v + (255 - v) * t);
  };
  return (m(16) << 16) | (m(8) << 8) | m(0);
}

function drawNeonRect(g, w, h, color, { fillAlpha = 0.82, glow = 1, radius = 12 } = {}) {
  g.clear();
  for (let i = 0; i < 4; i++) {
    g.lineStyle(14 - i * 3.5, color, (0.05 + i * 0.05) * glow);
    g.strokeRoundedRect(-w / 2, -h / 2, w, h, radius);
  }
  g.fillStyle(0x07051a, fillAlpha);
  g.fillRoundedRect(-w / 2, -h / 2, w, h, radius);
  g.fillStyle(color, 0.12);
  const sheen = Math.min(h / 2 - 3, 22);
  const r = Math.min(radius - 3, sheen);
  g.fillRoundedRect(-w / 2 + 3, -h / 2 + 3, w - 6, sheen, { tl: r, tr: r, bl: 0, br: 0 });
  g.lineStyle(2.5, color, 1);
  g.strokeRoundedRect(-w / 2, -h / 2, w, h, radius);
}

/** A dark glass panel with a neon border, centered on (x, y). Returns the Graphics. */
export function panel(scene, x, y, w, h, color = 0x2bd4ff) {
  const g = scene.add.graphics({ x, y });
  drawNeonRect(g, w, h, color, { fillAlpha: 0.72, glow: 0.8, radius: 16 });
  return g;
}

// --- keyboard focus: Tab / arrow keys move focus between a scene's enabled buttons, Enter/Space presses it.
function focusRegistry(scene) {
  if (scene.__neonFocus) return scene.__neonFocus;
  const reg = { buttons: [], index: -1 };
  scene.__neonFocus = reg;
  const kb = scene.input.keyboard;
  if (!kb) return reg;
  const live = () => reg.buttons.filter((b) => b.active && b.visible && b.enabled);
  const move = (dir) => {
    const list = live();
    if (!list.length) return;
    const cur = list.indexOf(reg.focused);
    const next = list[(cur + dir + list.length) % list.length];
    reg.buttons.forEach((b) => b.setFocused(b === next));
  };
  const press = (e) => {
    const b = reg.focused;
    if (b && b.active && b.visible && b.enabled) {
      e?.preventDefault?.();
      b.trigger();
    } else {
      // Nothing focused yet: the first Enter focuses the scene's first enabled button (a second Enter presses it).
      const first = live()[0];
      if (first) reg.buttons.forEach((x) => x.setFocused(x === first));
    }
  };
  // Ignore keys while an overlay scene above this one is running (e.g. Struggle / CatchResult over Arena).
  const topmost = () => {
    const mgr = scene.scene.manager;
    const order = mgr.scenes.map((s) => s.sys.settings.key);
    return acceptsKeys(order, (k) => !!mgr.getScene(k)?.sys.isActive(), scene.sys.settings.key);
  };
  const onKey = (e) => {
    if (!topmost()) return;
    if (e.key === 'Tab') {
      e.preventDefault?.();
      move(e.shiftKey ? -1 : 1);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowRight') move(1);
    else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') move(-1);
    else if (e.key === 'Enter') press(e);
  };
  kb.on('keydown', onKey);
  scene.events.once('shutdown', () => {
    kb.off('keydown', onKey);
    scene.__neonFocus = null;
  });
  return reg;
}

/**
 * A glowing pill button centered on (x, y). Returns a Container with extra methods:
 * setLabel(text), setEnabled(bool), trigger(), setIcon(icon). Pointer click or keyboard Enter (when focused)
 * calls onClick. `icon` is an optional Graphics-drawn icon placed before the label: a function
 * (g, size, color) drawing centred on (0, 0) in a size x (size * icon.aspect) box (see ICONS below).
 */
export function neonButton(scene, x, y, label, { color = 0x2bd4ff, width = 220, height, onClick, icon } = {}) {
  const h = height ?? Math.max(44, Math.round(width * 0.24));
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const baseSize = Math.round(h * 0.4);
  const txt = neonText(scene, 0, 0, label, baseSize, color);
  const iconG = scene.add.graphics();
  const iconSize = Math.round(h * 0.46);
  const ICON_GAP = 8;
  const iconW = () => (icon ? iconSize * (icon.aspect ?? 1) : 0);
  const visW = () => (txt.text ? txt.width - txt.padding.left - txt.padding.right : 0);
  // Long (translated) labels shrink to fit inside the pill instead of overflowing it; icon + label stay centred.
  const fit = () => {
    const avail = width - h * 0.5 - (icon ? iconW() + ICON_GAP : 0);
    let size = baseSize;
    txt.setFontSize(size);
    while (size > 10 && visW() > avail) {
      size -= 1;
      txt.setFontSize(size);
    }
    const iw = iconW();
    const tw = visW();
    const total = iw + (icon && tw ? ICON_GAP : 0) + tw;
    const left = -total / 2;
    iconG.clear();
    if (icon) {
      iconG.setPosition(left + iw / 2, 0);
      icon(iconG, iconSize, mixWhite(color, 0.35));
    }
    txt.setX(left + total - tw / 2);
  };
  fit();
  c.add([g, iconG, txt]);
  c.labelText = txt;
  c.setSize(width, h);
  c.enabled = true;
  c.focused = false;

  const redraw = (hover = false) => {
    drawNeonRect(g, width, h, color, { glow: hover || c.focused ? 1.8 : 1, radius: h / 2 });
    if (c.focused) {
      g.lineStyle(2, 0xffffff, 0.9);
      g.strokeRoundedRect(-width / 2 - 5, -h / 2 - 5, width + 10, h + 10, h / 2 + 5);
    }
  };
  redraw();

  c.setInteractive({ useHandCursor: true });
  let pressed = false;
  c.on('pointerover', () => c.enabled && redraw(true));
  c.on('pointerout', () => {
    pressed = false;
    c.setScale(1);
    redraw(false);
  });
  c.on('pointerdown', () => {
    if (!c.enabled) return;
    pressed = true;
    c.setScale(0.96);
  });
  c.on('pointerup', () => {
    c.setScale(1);
    if (pressed && c.enabled) c.trigger();
    pressed = false;
  });

  c.trigger = () => {
    if (!c.enabled) return;
    onClick?.(c);
  };
  c.setLabel = (text) => {
    txt.setText(text);
    fit();
    return c;
  };
  c.setIcon = (next) => {
    icon = next;
    fit();
    return c;
  };
  c.setEnabled = (on) => {
    c.enabled = !!on;
    c.setAlpha(on ? 1 : 0.4);
    if (c.input) c.input.cursor = on ? 'pointer' : 'default';
    if (!on && c.focused) c.setFocused(false);
    return c;
  };
  const reg = focusRegistry(scene);
  c.setFocused = (on) => {
    c.focused = !!on;
    if (on) reg.focused = c;
    else if (reg.focused === c) reg.focused = null;
    redraw(false);
    return c;
  };
  reg.buttons.push(c);
  c.once('destroy', () => {
    reg.buttons = reg.buttons.filter((b) => b !== c);
    if (reg.focused === c) reg.focused = null;
  });
  return c;
}

// --- Graphics-drawn icons for neonButton({ icon }) (no font glyphs or emoji). Each draws centred on (0, 0).

/** The rewarded-ad badge: a play triangle in a rounded tag. Shared by every "watch ad" button. */
export function adBadgeIcon(g, s, color) {
  const w = s * 1.4;
  g.fillStyle(color, 1);
  g.fillRoundedRect(-w / 2, -s / 2, w, s, s * 0.28);
  g.fillStyle(0x07051a, 1);
  g.fillTriangle(-s * 0.18, -s * 0.27, -s * 0.18, s * 0.27, s * 0.3, 0);
}
adBadgeIcon.aspect = 1.4;

export function playIcon(g, s, color) {
  g.fillStyle(color, 1);
  g.fillTriangle(-s * 0.32, -s * 0.4, -s * 0.32, s * 0.4, s * 0.4, 0);
}

export function musicIcon(g, s, color) {
  g.fillStyle(color, 1);
  g.fillEllipse(-s * 0.18, s * 0.28, s * 0.42, s * 0.32);
  g.fillRect(-s * 0.02, -s * 0.46, s * 0.1, s * 0.74);
  g.fillTriangle(s * 0.08, -s * 0.46, s * 0.38, -s * 0.2, s * 0.08, -s * 0.1);
}

/** A speaker; `muted` adds a cross instead of the sound waves. */
export function speakerIcon(muted = false) {
  const draw = (g, s, color) => {
    g.fillStyle(color, 1);
    g.fillRect(-s * 0.46, -s * 0.16, s * 0.2, s * 0.32);
    g.fillTriangle(-s * 0.28, -s * 0.16, s * 0.02, -s * 0.42, s * 0.02, s * 0.42);
    g.fillTriangle(-s * 0.28, -s * 0.16, -s * 0.28, s * 0.16, s * 0.02, s * 0.42);
    if (muted) {
      g.lineStyle(Math.max(2, s * 0.1), 0xff4d6d, 1);
      g.lineBetween(s * 0.16, -s * 0.18, s * 0.46, s * 0.18);
      g.lineBetween(s * 0.16, s * 0.18, s * 0.46, -s * 0.18);
    } else {
      g.lineStyle(Math.max(1.5, s * 0.08), color, 1);
      g.beginPath();
      g.arc(s * 0.02, 0, s * 0.24, -0.8, 0.8, false);
      g.strokePath();
      g.beginPath();
      g.arc(s * 0.02, 0, s * 0.42, -0.85, 0.85, false);
      g.strokePath();
    }
  };
  return draw;
}

/** A diamond, filled (on) or outlined (off). */
export function diamondIcon(filled) {
  return (g, s, color) => {
    const pts = [{ x: 0, y: -s * 0.45 }, { x: s * 0.36, y: 0 }, { x: 0, y: s * 0.45 }, { x: -s * 0.36, y: 0 }];
    if (filled) {
      g.fillStyle(color, 1);
      g.fillPoints(pts, true);
    } else {
      g.lineStyle(Math.max(1.5, s * 0.1), color, 1);
      g.strokePoints(pts, true);
    }
  };
}
