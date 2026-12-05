import { MenuScene, chip, CYAN, PINK, GOLD, MINT, DIM } from '../ui/menu.js';
import { neonText, neonButton, glowTexture, RARITY_COLOR } from '../ui/widgets.js';
import { petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { getPet } from '../data/pets.js';
import { t } from '../i18n.js';

// Showcase pets for the parade: one or two from every arena, a mix of rarities.
const PARADE = ['ember_07', 'tide_01', 'storm_06', 'void_08', 'ember_02', 'tide_07', 'storm_08', 'void_05', 'ember_08', 'tide_05'];
const PARADE_SPEED = 38; // px/s

let gameReadySent = false; // once per page load

/** Title screen: logo, a glowing pet parade, the main buttons and music/sfx toggles. Sends game_ready once. */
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

    // Buttons first, so keyboard focus order starts at Play.
    const bw = Math.min(L.w - pad * 2, L.portrait ? 340 : 380);
    const bh = Math.round(Math.max(48, Math.min(60, L.h * 0.075)));
    const gap = Math.round(bh * 0.28);
    const rows = lb ? 3 : 2;
    const toggleH = 40;
    const blockH = rows * bh + (rows - 1) * gap;
    const bottom = L.h - pad - toggleH - gap * 1.6;
    const top = bottom - blockH;
    const play = neonButton(this, L.cx, top + bh / 2, t('play'), {
      color: GOLD, width: bw, height: bh, onClick: () => this.go('ArenaSelect'),
    });
    this.put(play);
    this.tweens.add({ targets: play, scale: 1.035, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    const half = (bw - gap) / 2;
    const y2 = top + bh * 1.5 + gap;
    this.put(neonButton(this, L.cx - half / 2 - gap / 2, y2, t('collection'), {
      color: CYAN, width: half, height: bh * 0.86, onClick: () => this.go('Collection'),
    }));
    this.put(neonButton(this, L.cx + half / 2 + gap / 2, y2, t('upgrades'), {
      color: MINT, width: half, height: bh * 0.86, onClick: () => this.go('Upgrades'),
    }));
    if (lb) {
      this.put(neonButton(this, L.cx, top + bh * 2.5 + gap * 2, t('leaderboard'), {
        color: PINK, width: bw, height: bh * 0.86, onClick: () => this.go('Leaderboard'),
      }));
    }
    this.buildToggles(L, pad, toggleH);

    // Currency chips (top-right).
    const cy = pad + 17;
    const coins = chip(this, 0, cy, 'coins', this.save.coins);
    const points = chip(this, 0, cy, 'points', this.save.points);
    coins.x = L.w - pad - coins.chipW / 2;
    points.x = coins.x - coins.chipW / 2 - 8 - points.chipW / 2;
    this.put(coins, points);

    // Logo + parade fill the space above the buttons.
    const areaTop = pad + 40;
    const areaH = top - areaTop - gap;
    const logoSize = Math.round(Math.min(L.w / 6.2, areaH * 0.2, 96));
    const logoY = areaTop + areaH * 0.2;
    this.buildLogo(L, logoY, logoSize);
    const petSize = Math.round(Math.min(areaH * 0.38, 150, L.w / 4));
    this.buildParade(L, logoY + logoSize * 0.95 + (areaH - logoSize * 1.2) * 0.5, petSize);
  }

  buildLogo(L, y, size) {
    const nova = neonText(this, L.cx, y - size * 0.42, 'NOVA', size, CYAN);
    const catchers = neonText(this, L.cx, y + size * 0.42, 'CATCHERS', size * 0.62, PINK);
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

  buildToggles(L, pad, h) {
    const y = L.h - pad - h / 2;
    const w = Math.min(170, (L.w - pad * 2 - 12) / 2);
    const make = (key, x) => {
      const on = this.save.settings[key] !== false;
      const b = neonButton(this, x, y, `${key === 'music' ? '♪' : '♫'} ${t(key)}`, {
        color: on ? MINT : DIM, width: w, height: h,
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
    make('music', L.cx - w / 2 - 6);
    make('sfx', L.cx + w / 2 + 6);
  }
}
