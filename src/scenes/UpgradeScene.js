import { MenuScene, cardFrame, label, GOLD, CYAN, MINT, PINK, DIM } from '../ui/menu.js';
import { neonText, neonButton } from '../ui/widgets.js';
import { upgradeRows } from '../logic/menus.js';
import { t, getLang } from '../i18n.js';

const TRACK_COLOR = { net: CYAN, strength: PINK, lure: GOLD };

// Icon glyphs per track, drawn at (0, 0) with radius r.
const ICONS = {
  net(g, r, c) {
    g.lineStyle(2.5, c, 1).strokeCircle(0, 0, r);
    g.lineStyle(1.4, c, 0.8);
    for (let i = -2; i <= 2; i++) {
      const d = (i * r) / 2.6;
      const k = Math.sqrt(Math.max(0, r * r - d * d));
      g.lineBetween(d, -k, d, k);
      g.lineBetween(-k, d, k, d);
    }
  },
  strength(g, r, c) {
    g.fillStyle(c, 1);
    g.fillPoints([
      { x: r * 0.15, y: -r }, { x: -r * 0.55, y: r * 0.12 }, { x: -r * 0.02, y: r * 0.12 },
      { x: -r * 0.2, y: r }, { x: r * 0.55, y: -r * 0.18 }, { x: r * 0.02, y: -r * 0.18 },
    ], true);
  },
  lure(g, r, c) {
    g.fillStyle(c, 1);
    g.fillPoints([{ x: 0, y: -r }, { x: r * 0.7, y: 0 }, { x: 0, y: r }, { x: -r * 0.7, y: 0 }], true);
    g.fillStyle(0xffffff, 0.7);
    g.fillPoints([{ x: 0, y: -r * 0.6 }, { x: r * 0.3, y: 0 }, { x: 0, y: r * 0.2 }, { x: -r * 0.3, y: 0 }], true);
  },
};

/** Three upgrade tracks: icon, name, one-line effect, level pips 0..max, and a Buy (cost) / MAX button. */
export class UpgradeScene extends MenuScene {
  constructor() {
    super('Upgrades');
  }

  init_() {
    this.busy = false; // a purchase still in flight from an earlier visit must not block this one
  }

  onBack() {
    this.go('Home');
  }

  async buy(track) {
    if (this.busy) return;
    this.busy = true;
    const ok = await this.state.buyUpgrade(track);
    this.busy = false;
    if (!this.sys.isActive()) return;
    if (ok) {
      this.sound_?.play('unlock');
      this.flash = track;
    }
    this.rebuild();
  }

  build(L) {
    const pad = Math.max(10, L.unit * 2.5);
    const top = this.header(L, t('upgrades'), { chipKind: 'coins', chipValue: this.save.coins, color: MINT });
    const rows = upgradeRows(this.save);
    const w = Math.min(L.w - pad * 2, 620);
    const gap = Math.max(10, L.unit * 2);
    const availH = L.h - top - pad;
    const h = Math.min(150, (availH - gap * (rows.length - 1)) / rows.length);
    const totalH = rows.length * h + (rows.length - 1) * gap;
    const y0 = top + Math.max(0, (availH - totalH) / 2) + h / 2;
    rows.forEach((row, i) => this.buildRow(row, L.cx, y0 + i * (h + gap), w, h));
  }

  buildRow(row, x, y, w, h) {
    const color = TRACK_COLOR[row.track];
    const c = this.add.container(x, y);
    this.put(c);
    const g = this.add.graphics();
    cardFrame(g, 0, 0, w, h, color, { glow: 0.8 });
    c.add(g);

    const ir = Math.min(26, h * 0.22);
    const iconX = -w / 2 + ir + 18;
    const icon = this.add.graphics({ x: iconX, y: 0 });
    icon.fillStyle(color, 0.14).fillCircle(0, 0, ir * 1.45);
    icon.lineStyle(1.5, color, 0.6).strokeCircle(0, 0, ir * 1.45);
    ICONS[row.track](icon, ir * 0.8, color);
    c.add(icon);

    const left = iconX + ir * 1.45 + 14;
    const btnW = Math.min(150, w * 0.36);
    const textW = w / 2 - btnW - 14 - 12 - left; // from the text's left edge to the button's left edge
    const nameSize = Math.round(Math.max(18, Math.min(24, h * 0.17)));
    const name = neonText(this, 0, 0, t(`upg_${row.track}`), nameSize, color).setOrigin(0, 0.5);
    c.add(name);
    const desc = label(this, 0, 0, t(`upg_${row.track}_desc`), Math.max(12, Math.round(nameSize * 0.62)), 0xc8d0f0, { wrap: textW });
    desc.setOrigin(0, 0).setAlign('left');
    c.add(desc);

    // Name, description (measured: it may wrap) and pips stack vertically, centred in the card; long
    // translations shrink the text until the stack fits, so the pips never overlap the description.
    const ph = 9;
    const gapY = 6;
    const nameH = () => name.height - name.padding.top - name.padding.bottom;
    const stackH = () => nameH() + gapY + desc.height + gapY + 2 + ph;
    for (let guard = 0; guard < 12 && stackH() > h - 14; guard++) {
      const ds = parseInt(desc.style.fontSize, 10);
      const ns = parseInt(name.style.fontSize, 10);
      if (ds > 11) desc.setFontSize(ds - 1);
      else if (ns > 14) name.setFontSize(ns - 1);
      else break;
    }
    const top = -stackH() / 2;
    name.setPosition(left - name.padding.left, top + nameH() / 2);
    desc.setPosition(left, top + nameH() + gapY);
    const pipsY = top + nameH() + gapY + desc.height + gapY + 2 + ph / 2;

    // Level pips.
    const pips = this.add.graphics();
    const pw = Math.min(26, (textW - 4 * 6) / row.max);
    for (let i = 0; i < row.max; i++) {
      const px = left + i * (pw + 6);
      const py = pipsY;
      if (i < row.level) {
        pips.fillStyle(color, 0.3).fillRoundedRect(px - 2, py - ph / 2 - 2, pw + 4, ph + 4, 5);
        pips.fillStyle(color, 1).fillRoundedRect(px, py - ph / 2, pw, ph, 4);
      } else {
        pips.fillStyle(0x07051a, 0.8).fillRoundedRect(px, py - ph / 2, pw, ph, 4);
        pips.lineStyle(1.2, DIM, 0.9).strokeRoundedRect(px, py - ph / 2, pw, ph, 4);
      }
    }
    c.add(pips);

    const bh = Math.round(Math.max(40, Math.min(50, h * 0.36)));
    const btnLabel = row.isMax ? t('max') : `${t('buy')} · ${row.cost.toLocaleString(getLang())}`;
    const btn = neonButton(this, w / 2 - btnW / 2 - 14, 0, btnLabel, {
      color: row.isMax ? MINT : GOLD, width: btnW, height: bh, onClick: () => this.buy(row.track),
    });
    btn.setEnabled(row.canBuy);
    if (row.isMax) btn.setAlpha(0.85);
    c.add(btn);

    if (this.flash === row.track) {
      this.flash = null;
      const fx = this.add.graphics();
      cardFrame(fx, 0, 0, w, h, 0xffffff, { glow: 2, fill: 0 });
      c.add(fx);
      this.tweens.add({ targets: fx, alpha: 0, duration: 500, ease: 'Quad.easeOut' });
      this.tweens.add({ targets: c, scale: { from: 1.03, to: 1 }, duration: 300, ease: 'Back.easeOut' });
    }
  }
}
