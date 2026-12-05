// Shared base + helpers for the menu scenes (Home, ArenaSelect, Upgrades, Collection, Leaderboard).
import { arenaTextureKey, ARENA_TEX_SIZE } from '../art/arenaArt.js';
import { layout, neonText, neonButton, FONT, hex } from './widgets.js';
import { t } from '../i18n.js';

export const GOLD = 0xffd23f;
export const PINK = 0xff2bd6;
export const CYAN = 0x2bd4ff;
export const MINT = 0x3dffb0;
export const DIM = 0x5a6080;

const RESIZE_DEBOUNCE_MS = 80;

/**
 * A full-screen menu. Subclasses implement build(L) and add everything to this.root (via this.put),
 * which is destroyed and rebuilt on resize. Optional onBack() is bound to Escape.
 */
export class MenuScene extends Phaser.Scene {
  create(data) {
    this.platform = this.registry.get('platform');
    this.state = this.registry.get('state');
    this.sound_ = this.registry.get('sound');
    this.save = this.state.save;
    this.leaving = false;

    this.bg = this.add.image(0, 0, arenaTextureKey(this.bgArena ?? 'void'));
    this.bgShade = this.add.graphics();
    this.root = this.add.container(0, 0);
    this.init_?.(data);
    this.rebuild();

    let pending = null;
    this.onResize = () => {
      pending?.remove(false);
      pending = this.time.delayedCall(RESIZE_DEBOUNCE_MS, () => this.rebuild());
    };
    this.scale.on('resize', this.onResize);
    this.onKey = (e) => {
      if (e.key === 'Escape' && this.onBack) this.onBack();
    };
    this.input.keyboard?.on('keydown', this.onKey);
    this.sound_?.startMusic('menu');

    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize);
      this.input.keyboard?.off('keydown', this.onKey);
      this.tweens.killAll();
    });
  }

  rebuild() {
    this.tweens.killAll();
    this.root.removeAll(true);
    const L = layout(this);
    const s = Math.max(L.w / ARENA_TEX_SIZE, L.h / ARENA_TEX_SIZE);
    this.bg.setPosition(L.cx, L.cy).setScale(s);
    this.bgShade.clear().fillStyle(0x05031a, 0.45).fillRect(0, 0, L.w, L.h);
    this.backBtn = null;
    this.build(L);
    // Keyboard focus order: content first, the header's Back button last.
    const reg = this.__neonFocus;
    if (reg && this.backBtn) reg.buttons = [...reg.buttons.filter((b) => b !== this.backBtn), this.backBtn];
  }

  put(...objs) {
    this.root.add(objs);
    return objs[0];
  }

  /** Go to another scene once (ignores repeat clicks while leaving). */
  go(key, data, { interstitial = false } = {}) {
    if (this.leaving) return;
    this.leaving = true;
    this.sound_?.play('click');
    if (interstitial) this.platform?.showInterstitial('arena_switch');
    this.scene.start(key, data);
  }

  /** Back button (top-left), title (top-centre), optional chip (top-right). Returns the header's bottom y. */
  header(L, title, { chipKind, chipValue, color = CYAN } = {}) {
    const pad = Math.max(10, L.unit * 2.5);
    const bh = 40;
    const y = pad + bh / 2;
    let chipW = 0;
    if (chipKind) {
      const c = chip(this, 0, y, chipKind, chipValue);
      chipW = c.chipW;
      c.x = L.w - pad - chipW / 2;
      this.put(c);
    }
    const back = neonButton(this, pad + 56, y, `‹ ${t('back')}`, { color: CYAN, width: 112, height: bh, onClick: () => this.onBack() });
    this.put(back);
    this.backBtn = back;
    // Title sits between the back button and the chip; drop below them when the row is too narrow.
    const free = L.w - 2 * (pad + Math.max(112, chipW) + 10);
    const size = Math.round(Math.min(34, Math.max(22, L.unit * 5)));
    const title_ = this.put(neonText(this, L.cx, y, title, size, color));
    if (title_.width - size * 0.6 > free) {
      title_.setY(y + bh / 2 + size * 0.9);
      return y + bh / 2 + size * 1.7;
    }
    return pad + bh + Math.max(8, L.unit * 2);
  }
}

// ---------------------------------------------------------------------------------------------------
// Small drawing helpers.

export function drawCoin(g, r, color = GOLD) {
  g.fillStyle(color, 0.3);
  g.fillCircle(0, 0, r + 3);
  g.fillStyle(color, 1);
  g.fillCircle(0, 0, r);
  g.fillStyle(0xfff3b0, 1);
  g.fillCircle(-r * 0.25, -r * 0.25, r * 0.35);
}

export function starPoints(r, x = 0, y = 0) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr });
  }
  return pts;
}

export function drawStar(g, x, y, r, filled, color = GOLD) {
  const pts = starPoints(r, x, y);
  if (filled) {
    g.fillStyle(color, 0.25);
    g.fillPoints(starPoints(r * 1.4, x, y), true);
    g.fillStyle(color, 1);
    g.fillPoints(pts, true);
  } else {
    g.fillStyle(0x07051a, 0.6);
    g.fillPoints(pts, true);
    g.lineStyle(1.2, 0x8a90b8, 0.6);
    g.strokePoints(pts, true);
  }
}

/** A pill chip with an icon ('coins' or 'points') and a number. chip.setValue(v) updates it. */
export function chip(scene, x, y, kind, value) {
  const color = kind === 'coins' ? GOLD : PINK;
  const c = scene.add.container(x, y);
  const g = scene.add.graphics();
  const ic = scene.add.graphics({ x: 0, y: 0 });
  const txt = scene.add.text(0, 0, '', { fontFamily: FONT, fontSize: '17px', fontStyle: 'bold', color: '#eef6ff' }).setOrigin(0, 0.5);
  txt.setShadow(0, 0, hex(color), 6, true, true);
  c.add([g, ic, txt]);
  const h = 34;
  c.setValue = (v) => {
    txt.setText(String(v));
    const w = Math.max(84, Math.ceil(txt.width) + 50);
    c.chipW = w;
    g.clear();
    g.fillStyle(0x07051a, 0.8).fillRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.lineStyle(4, color, 0.22).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.lineStyle(1.5, color, 0.95).strokeRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    ic.clear().setPosition(-w / 2 + 19, 0);
    if (kind === 'coins') drawCoin(ic, 8, color);
    else drawStar(ic, 0, 0, 9, true, color);
    txt.setPosition(-w / 2 + 36, 0);
    return c;
  };
  return c.setValue(value);
}

/** A neon card frame (rounded rect, glow, dark glass) drawn into g, centred on (x, y). */
export function cardFrame(g, x, y, w, h, color, { glow = 1, fill = 0.78, radius = 14 } = {}) {
  for (let i = 0; i < 4; i++) {
    g.lineStyle(14 - i * 3.5, color, (0.04 + i * 0.045) * glow);
    g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  }
  g.fillStyle(0x07051a, fill);
  g.fillRoundedRect(x - w / 2, y - h / 2, w, h, radius);
  g.lineStyle(2, color, Math.min(1, 0.55 + 0.45 * glow));
  g.strokeRoundedRect(x - w / 2, y - h / 2, w, h, radius);
}

/** Plain (non-glowing) small text, centred. */
export function label(scene, x, y, str, size, color = 0xc8d0f0, { wrap = 0, originY = 0.5 } = {}) {
  return scene.add.text(x, y, str, {
    fontFamily: FONT, fontSize: `${Math.round(size)}px`, fontStyle: 'bold', color: hex(color), align: 'center',
    wordWrap: wrap ? { width: wrap, useAdvancedWrap: true } : undefined,
  }).setOrigin(0.5, originY);
}

/** A dark silhouette of a texture (canvas 2D, so it works without tint in the Canvas renderer). */
export function silhouetteTexture(scene, key, color = 0x241c58) {
  const sKey = `${key}_sil`;
  if (scene.textures.exists(sKey)) return sKey;
  const src = scene.textures.get(key).getSourceImage();
  const tex = scene.textures.createCanvas(sKey, src.width, src.height);
  const ctx = tex.getContext();
  ctx.drawImage(src, 0, 0);
  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = hex(color);
  ctx.fillRect(0, 0, src.width, src.height);
  tex.refresh();
  return sKey;
}

/** A padlock glyph drawn into g at (x, y), size r. */
export function drawLock(g, x, y, r, color = 0x8a90b8) {
  g.lineStyle(r * 0.28, color, 1);
  g.beginPath();
  g.arc(x, y - r * 0.35, r * 0.48, Math.PI, 0, false);
  g.strokePath();
  g.fillStyle(color, 1);
  g.fillRoundedRect(x - r * 0.75, y - r * 0.35, r * 1.5, r * 1.15, r * 0.2);
  g.fillStyle(0x07051a, 1);
  g.fillCircle(x, y + r * 0.15, r * 0.17);
}
