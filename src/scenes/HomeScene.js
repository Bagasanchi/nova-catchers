import { MenuScene, chip, CYAN, PINK, GOLD, MINT, DIM } from '../ui/menu.js';
import { neonText, neonButton, glowTexture, RARITY_COLOR, musicIcon, speakerIcon } from '../ui/widgets.js';
import { petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { getPet } from '../data/pets.js';
import { t } from '../i18n.js';

// Showcase pets for the parade: one or two from every arena, a mix of rarities.
const PARADE = ['ember_07', 'tide_01', 'storm_06', 'void_08', 'ember_02', 'tide_07', 'storm_08', 'void_05', 'ember_08', 'tide_05'];
const TRIO = ['ember_07', 'void_08', 'tide_01']; // short landscape: a small static group beside the buttons
const PARADE_SPEED = 38; // px/s
const MIN_LOGO = 40; // px, "NOVA" letter size; below this the stacked layout is too cramped
const TOGGLE_H = 40;

let gameReadySent = false; // once per page load

/**
 * Title screen: logo, pets, the main buttons and music/sfx toggles. Sends game_ready once.
 * Tall screens stack logo + parade above the buttons; short landscape screens put the logo (and a small pet
 * group) beside the button column so the logo stays readable.
 */
export class HomeScene extends MenuScene {
  constructor() {
    super('Home');
  }

  create(data) {
    super.create(data);
    if (!gameReadySent) {
      gameReadySent = true;
      // After the first frame with the built, interactive UI has been rendered.
      this.game.events.once('postrender', () => this.platform?.gameReady());
    }
  }

  build(L) {
    const pad = Math.max(12, L.unit * 3);
    const lb = this.platform?.leaderboardType && this.platform.leaderboardType !== 'not_available';
    const rows = lb ? 3 : 2;
    this.parade = [];

    // Currency chips (top-right).
    const cy = pad + 17;
    const coins = chip(this, 0, cy, 'coins', this.save.coins);
    const points = chip(this, 0, cy, 'points', this.save.points);
    coins.x = L.w - pad - coins.chipW / 2;
    points.x = coins.x - coins.chipW / 2 - 8 - points.chipW / 2;
    const chipsBottom = cy + 17;

    // Stacked layout first; short landscape switches to side-by-side when the logo would be too small.
    const bh = Math.round(Math.max(48, Math.min(60, L.h * 0.075)));
    const gap = Math.round(bh * 0.28);
    const blockH = rows * bh + (rows - 1) * gap;
    const bottom = L.h - pad - TOGGLE_H - gap * 1.6;
    const top = bottom - blockH;
    const areaTop = chipsBottom + 6;
    const areaH = top - areaTop - gap;
    const stackedLogo = Math.min(L.w / 6.2, areaH * 0.22, 96);

    if (!L.portrait && stackedLogo < MIN_LOGO) {
      this.buildSide(L, pad, rows, lb, chipsBottom);
    } else {
      const bw = Math.min(L.w - pad * 2, L.portrait ? 340 : 380);
      this.buildButtons(L.cx, top, bw, bh, gap, lb);
      this.buildToggles(L.cx, L.h - pad - TOGGLE_H / 2, Math.min(352, L.w - pad * 2), TOGGLE_H);
      const withParade = stackedLogo >= 30 && areaH >= 150;
      const logoSize = Math.round(withParade ? Math.max(30, stackedLogo) : Math.min(L.w / 6.2, areaH * 0.4, 96));
      if (withParade) {
        const logoY = areaTop + areaH * 0.2;
        this.buildLogo(L.cx, logoY, logoSize);
        const petSize = Math.round(Math.min(areaH * 0.38, 150, L.w / 4));
        this.buildParade(L, logoY + logoSize * 0.95 + (areaH - logoSize * 1.2) * 0.5, petSize);
      } else {
        this.buildLogo(L.cx, areaTop + areaH / 2, logoSize);
      }
    }
    this.put(coins, points);
  }

  /** Short landscape: logo + pet trio on the left, buttons + toggles in a column on the right. */
  buildSide(L, pad, rows, lb, chipsBottom) {
    const bw = Math.min(340, L.w * 0.46);
    const colX = L.w - pad - bw / 2;
    const gap = 10;
    const availH = L.h - chipsBottom - 8 - pad;
    const bh = Math.round(Phaser.Math.Clamp((availH - rows * gap - TOGGLE_H) / (1 + 0.86 * (rows - 1)), 40, 56));
    const stackH = bh + (rows - 1) * (bh * 0.86 + gap) + gap + TOGGLE_H;
    const top = chipsBottom + 8 + Math.max(0, (availH - stackH) / 2);
    this.buildButtons(colX, top, bw, bh, gap, lb, true);
    this.buildToggles(colX, top + stackH - TOGGLE_H / 2, bw, TOGGLE_H);

    const leftW = L.w - bw - pad * 3;
    const lx = pad + leftW / 2;
    const logoSize = Math.round(Phaser.Math.Clamp(Math.min(leftW / 5.2, L.h * 0.19), MIN_LOGO, 96));
    const logoH = logoSize * 1.9;
    const petSize = Math.round(Math.min(L.h - pad * 2 - logoH - 20, leftW / 3.4, 120));
    const showPets = petSize >= 48;
    const blockH = logoH + (showPets ? petSize + 16 : 0);
    const y0 = Math.max(pad, (L.h - blockH) / 2);
    this.buildLogo(lx, y0 + logoH / 2, logoSize);
    if (showPets) {
      const py = y0 + logoH + 16 + petSize / 2;
      TRIO.forEach((id, i) => {
        const pet = getPet(id);
        const x = lx + (i - 1) * petSize * 1.1;
        const glow = this.add.image(x, py, glowTexture(this, RARITY_COLOR[pet.rarity])).setDisplaySize(petSize * 1.6, petSize * 1.6).setAlpha(0.75);
        const img = this.add.image(x, py, petTextureKey(pet.id)).setScale(petSize / PET_TEX_SIZE);
        this.put(glow, img);
        this.tweens.add({ targets: img, y: py - 7, duration: 1000 + i * 180, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      });
    }
  }

  /** Play (full width), Collection | Upgrades (half width), Leaderboard if supported. `top` = top of Play. */
  buildButtons(cx, top, bw, bh, gap, lb, compact = false) {
    const play = neonButton(this, cx, top + bh / 2, t('play'), {
      color: GOLD, width: bw, height: bh, onClick: () => this.go('ArenaSelect'),
    });
    this.put(play);
    this.tweens.add({ targets: play, scale: 1.035, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const half = (bw - gap) / 2;
    const sh = bh * 0.86;
    // Stacked layout keeps full-height row slots; the compact side column packs the smaller rows tightly.
    const y2 = compact ? top + bh + gap + sh / 2 : top + bh * 1.5 + gap;
    this.put(neonButton(this, cx - half / 2 - gap / 2, y2, t('collection'), {
      color: CYAN, width: half, height: sh, onClick: () => this.go('Collection'),
    }));
    this.put(neonButton(this, cx + half / 2 + gap / 2, y2, t('upgrades'), {
      color: MINT, width: half, height: sh, onClick: () => this.go('Upgrades'),
    }));
    if (lb) {
      const y3 = compact ? y2 + sh + gap : top + bh * 2.5 + gap * 2;
      this.put(neonButton(this, cx, y3, t('leaderboard'), {
        color: PINK, width: bw, height: sh, onClick: () => this.go('Leaderboard'),
      }));
    }
  }

  buildLogo(x, y, size) {
    const nova = neonText(this, x, y - size * 0.42, 'NOVA', size, CYAN);
    const catchers = neonText(this, x, y + size * 0.42, 'CATCHERS', size * 0.62, PINK);
    nova.setLetterSpacing?.(size * 0.08);
    catchers.setLetterSpacing?.(size * 0.08);
    this.put(nova, catchers);
    this.tweens.add({ targets: nova, alpha: 0.82, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: catchers, alpha: 0.86, duration: 1100, delay: 500, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
  }

  buildParade(L, y, size) {
    const spacing = size * 1.25;
    const count = Math.ceil(L.w / spacing) + 2;
    this.paradeWidth = count * spacing;
    this.parade = [];
    for (let i = 0; i < count; i++) {
      const pet = getPet(PARADE[i % PARADE.length]);
      const color = RARITY_COLOR[pet.rarity];
      const c = this.add.container(i * spacing, y);
      const glow = this.add.image(0, 0, glowTexture(this, color)).setDisplaySize(size * 1.7, size * 1.7).setAlpha(0.8);
      const img = this.add.image(0, 0, petTextureKey(pet.id)).setScale(size / PET_TEX_SIZE);
      c.add([glow, img]);
      c.phase = i * 0.9;
      c.baseY = y;
      this.put(c);
      this.parade.push(c);
    }
    this.paradeT = 0;
  }

  update(_time, delta) {
    if (!this.parade?.length || this.platform?.paused) return;
    this.paradeT += delta / 1000;
    const dx = (PARADE_SPEED * delta) / 1000;
    const spacing = this.paradeWidth / this.parade.length;
    for (const c of this.parade) {
      if (!c.active) continue;
      c.x -= dx;
      if (c.x < -spacing) c.x += this.paradeWidth;
      c.y = c.baseY + Math.sin(this.paradeT * 2.2 + c.phase) * 8;
    }
  }

  /** Music and Sound FX toggles side by side, centred on (cx, y), total width `total`. */
  buildToggles(cx, y, total, h) {
    const gap = 12;
    const w = Math.min(170, (total - gap) / 2);
    const make = (key, x) => {
      const on = this.save.settings[key] !== false;
      const icon = key === 'music' ? musicIcon : speakerIcon(!on);
      const b = neonButton(this, x, y, t(key), {
        color: on ? MINT : DIM, width: w, height: h, icon,
        onClick: async () => {
          await this.state.setSetting(key, !on);
          this.sound_?.refresh();
          if (!on) this.sound_?.play('click');
          if (this.sys.isActive()) this.rebuild();
        },
      });
      if (!on) {
        const g = this.add.graphics();
        g.lineStyle(3, 0xff4d6d, 0.9);
        g.lineBetween(-w / 2 + 14, h / 2 - 8, w / 2 - 14, -h / 2 + 8);
        b.add(g);
      }
      this.put(b);
    };
    make('music', cx - w / 2 - gap / 2);
    make('sfx', cx + w / 2 + gap / 2);
  }
}
