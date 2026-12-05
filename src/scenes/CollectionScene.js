import { MenuScene, cardFrame, label, drawStar, drawLock, silhouetteTexture, PINK, DIM } from '../ui/menu.js';
import { neonButton, glowTexture, RARITY_COLOR, FONT, diamondIcon } from '../ui/widgets.js';
import { petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { ARENAS } from '../data/arenas.js';
import { TUNING } from '../data/tuning.js';
import { collectionTabs, collectionGrid } from '../logic/menus.js';
import { t } from '../i18n.js';

const STAR_SLOTS = TUNING.stars.thresholds.length;

/** Text sizes and the height the name + rarity + stars block needs in a cell of width w. */
function cellMetrics(w) {
  const nameSize = Math.round(Math.max(11, Math.min(17, w * 0.11)));
  const rarSize = Math.max(10, nameSize - 3);
  const sr = Math.max(4.5, Math.min(9, (w - 16) / (STAR_SLOTS * 2.6)));
  const text = 4 + nameSize * 1.3 + rarSize * 1.3 + 4 + sr * 2;
  return { nameSize, rarSize, sr, text, pad: 7 };
}
/** Pet image size that fits a w x h cell above the text block. */
function cellImg(w, h) {
  const m = cellMetrics(w);
  return Math.min(w * 0.8, h - m.text - m.pad * 2);
}

/**
 * The collection: an arena tab row (locked arenas dimmed, not selectable), a 4x2 grid of that arena's
 * pets (caught = art + stars, uncaught = dark silhouette + "???"), a glitched toggle, and total points.
 */
export class CollectionScene extends MenuScene {
  constructor() {
    super('Collection');
  }

  init_() {
    const last = this.registry.get('lastArena');
    const tabs = collectionTabs(this.save);
    this.tab = tabs.find((x) => x.id === last && x.unlocked)?.id ?? 'ember';
    this.glitched = false;
  }

  onBack() {
    this.go('Home');
  }

  select(tab, glitched = this.glitched) {
    this.sound_?.play('click');
    this.tab = tab;
    this.glitched = glitched;
    this.rebuild();
  }

  build(L) {
    const pad = Math.max(10, L.unit * 2.5);
    const top = this.header(L, t('collection'), { chipKind: 'points', chipValue: this.save.points });
    const W = Math.min(L.w - pad * 2, 900);

    // Tabs.
    const tabs = collectionTabs(this.save);
    const tgap = 8;
    const tw = (W - tgap * (tabs.length - 1)) / tabs.length;
    const th = tw < 130 ? 48 : 40;
    tabs.forEach((tab, i) => {
      const x = L.cx - W / 2 + tw / 2 + i * (tw + tgap);
      this.buildTab(tab, x, top + th / 2, tw, th);
    });

    // Glitched toggle + species line.
    const rowY = top + th + 14 + 20;
    const grid = collectionGrid(this.save, this.tab, this.glitched);
    const have = grid.filter((p) => p.caught).length;
    const toggle = neonButton(this, 0, rowY, t('glitched'), {
      color: this.glitched ? PINK : DIM, icon: diamondIcon(this.glitched), width: Math.min(170, W * 0.46), height: 38,
      onClick: () => this.select(this.tab, !this.glitched),
    });
    toggle.x = L.cx + W / 2 - toggle.width / 2;
    this.put(toggle);
    const count = label(this, 0, rowY, t('species_count', { n: have, total: grid.length }), 16, 0xd8def8);
    count.setOrigin(0, 0.5).setPosition(L.cx - W / 2 + 4, rowY);
    this.put(count);

    // Grid: 2, 4 or 8 columns, whichever shows the pets biggest; cells are never shorter than their text.
    const gTop = rowY + 19 + 14;
    const gap = Math.max(8, L.unit * 1.6);
    const availH = L.h - gTop - pad;
    let best = null;
    for (const cols of [2, 4, 8]) {
      const rows = Math.ceil(grid.length / cols);
      const cw0 = Math.min((W - gap * (cols - 1)) / cols, 210);
      const ch0 = (availH - gap * (rows - 1)) / rows;
      const cw = cw0;
      const ch = Math.min(ch0, cw * 0.8 + cellMetrics(cw).text + 14);
      const img = cellImg(cw, ch);
      if (!best || img > best.img) best = { cols, rows, cw, ch, img };
    }
    const { cols, rows, cw, ch } = best;
    const gw = cw * cols + gap * (cols - 1);
    const y0 = gTop + Math.max(0, (availH - (ch * rows + gap * (rows - 1))) / 2) + ch / 2;
    grid.forEach((pet, i) => {
      const x = L.cx - gw / 2 + cw / 2 + (i % cols) * (cw + gap);
      this.buildCell(pet, x, y0 + Math.floor(i / cols) * (ch + gap), cw, ch);
    });
  }

  buildTab(tab, x, y, w, h) {
    const arena = ARENAS.find((a) => a.id === tab.id);
    const active = tab.id === this.tab;
    if (!tab.unlocked) {
      const g = this.add.graphics();
      cardFrame(g, x, y, w, h, DIM, { glow: 0.3, fill: 0.6, radius: h / 2 });
      drawLock(g, x, y, 10, 0x6a7098);
      this.put(g);
      return;
    }
    const b = neonButton(this, x, y, t(arena.nameKey), {
      color: arena.colors.primary, width: w, height: h, onClick: () => active || this.select(tab.id),
    });
    // Long arena names: shrink and wrap the label to fit the tab.
    const txt = b.labelText;
    // Wrap at spaces only (never inside a word), then shrink until the label fits the pill both ways.
    txt.setFontSize(Math.round(Math.min(h * 0.38, 17))).setWordWrapWidth(w - 16, false).setLineSpacing(-4);
    const over = () => txt.height - txt.padding.top - txt.padding.bottom > h - 6
      || txt.width - txt.padding.left - txt.padding.right > w - 10;
    while (over() && parseInt(txt.style.fontSize, 10) > 9) {
      txt.setFontSize(parseInt(txt.style.fontSize, 10) - 1);
    }
    if (!active) b.setAlpha(0.6);
    if (active) {
      const u = this.add.graphics();
      u.fillStyle(arena.colors.primary, 1).fillRoundedRect(-w * 0.3, h / 2 + 4, w * 0.6, 3, 1.5);
      b.add(u);
    }
    this.put(b);
  }

  buildCell(pet, x, y, w, h) {
    const color = this.glitched ? RARITY_COLOR.glitched : RARITY_COLOR[pet.rarity];
    const c = this.add.container(x, y);
    this.put(c);
    const g = this.add.graphics();
    cardFrame(g, 0, 0, w, h, pet.caught ? color : DIM, { glow: pet.caught ? 0.7 : 0.25, radius: 12 });
    c.add(g);

    const m = cellMetrics(w);
    const img = Math.max(16, cellImg(w, h));
    const top = -h / 2 + m.pad + Math.max(0, (h - m.pad * 2 - img - m.text) / 2);
    const imgY = top + img / 2;
    const key = petTextureKey(pet.id, this.glitched);
    if (pet.caught) {
      c.add(this.add.image(0, imgY, glowTexture(this, color)).setDisplaySize(img * 1.5, img * 1.5).setAlpha(0.65));
      const pic = this.add.image(0, imgY, key).setScale(img / PET_TEX_SIZE);
      c.add(pic);
    } else {
      c.add(this.add.image(0, imgY, silhouetteTexture(this, key)).setScale(img / PET_TEX_SIZE).setAlpha(0.9));
    }

    const { nameSize, rarSize, sr } = m;
    const nameY = imgY + img / 2 + 4 + nameSize * 0.65;
    c.add(label(this, 0, nameY, pet.known ? pet.name : '???', nameSize, pet.caught ? 0xeef2ff : 0x6a7098));
    const rarY = nameY + nameSize * 0.65 + rarSize * 0.65;
    const rar = label(this, 0, rarY, t(`rarity_${pet.rarity}`), rarSize, pet.caught ? color : 0x5a6080);
    c.add(rar);

    // Stars: 5 slots, filled by catch count.
    const sy = rarY + rarSize * 0.65 + 4 + sr;
    const sg = this.add.graphics();
    for (let i = 0; i < STAR_SLOTS; i++) {
      const sx = (i - (STAR_SLOTS - 1) / 2) * sr * 2.5;
      drawStar(sg, sx, sy, sr, i < pet.stars);
    }
    c.add(sg);
    if (pet.caught) {
      const n = this.add.text(w / 2 - 7, -h / 2 + 6, `×${pet.count}`, {
        fontFamily: FONT, fontSize: `${Math.max(10, nameSize - 3)}px`, fontStyle: 'bold', color: '#c8d0f0',
      }).setOrigin(1, 0);
      c.add(n);
    }
  }
}
