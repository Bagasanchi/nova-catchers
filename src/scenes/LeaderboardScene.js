import { MenuScene, cardFrame, label, chip, PINK, GOLD } from '../ui/menu.js';
import { neonText, neonButton, FONT, hex } from '../ui/widgets.js';
import { leaderboardRows, leaderboardMode } from '../logic/menus.js';
import { t, getLang } from '../i18n.js';

const MAX_ROWS = 10;

/**
 * Leaderboard by platform type: in_game -> top entries list (spinner while loading); native_popup -> a
 * button opening the platform popup; native -> a line saying scores go to the platform board;
 * not_available -> t('no_leaderboard'). Pending points are flushed on open.
 */
export class LeaderboardScene extends MenuScene {
  constructor() {
    super('Leaderboard');
  }

  init_() {
    this.mode = leaderboardMode(this.platform?.leaderboardType);
    this.entries = null; // null = loading
    const flushed = this.state.flushLeaderboard();
    this.loadId = (this.loadId ?? 0) + 1; // a stale load from an earlier visit must not render into this one
    if (this.mode === 'in_game') this.loadEntries(flushed, this.loadId);
  }

  async loadEntries(flushed, id) {
    let rows = [];
    try {
      await flushed; // so the player's newest points are already on the board
      rows = leaderboardRows(await this.platform.getEntries(), MAX_ROWS);
    } catch {
      rows = [];
    }
    if (id !== this.loadId || !this.sys.isActive()) return;
    this.entries = rows;
    this.rebuild();
  }

  onBack() {
    this.go('Home');
  }

  build(L) {
    const pad = Math.max(10, L.unit * 2.5);
    const top = this.header(L, t('leaderboard'), { chipKind: 'points', chipValue: this.save.points, color: PINK });
    const W = Math.min(L.w - pad * 2, 560);
    const H = L.h - top - pad;

    if (this.mode === 'in_game') {
      this.buildList(L, top, W, H);
      return;
    }
    const pw = W;
    const ph = Math.min(H, 220);
    const y = top + H / 2 - ph * 0.1;
    const g = this.add.graphics();
    cardFrame(g, L.cx, y, pw, ph, PINK, { glow: 0.8 });
    this.put(g);
    const trophy = this.add.graphics({ x: L.cx, y: y - ph * 0.22 });
    drawTrophy(trophy, 26);
    this.put(trophy);
    if (this.mode === 'native_popup') {
      this.put(neonButton(this, L.cx, y + ph * 0.22, t('lb_open'), {
        color: GOLD, width: Math.min(300, pw - 40), height: 50,
        onClick: () => {
          this.sound_?.play('click');
          this.platform.showNativeLeaderboard();
        },
      }));
      return;
    }
    const msg = this.mode === 'native' ? t('lb_native') : t('no_leaderboard');
    this.put(label(this, L.cx, y + ph * 0.18, msg, 18, 0xe2e8ff, { wrap: pw - 40 }));
  }

  buildList(L, top, W, H) {
    const g = this.add.graphics();
    const rowH = Math.max(34, Math.min(46, (H - 30) / MAX_ROWS));
    const listH = this.entries?.length ? Math.min(H, this.entries.length * rowH + 28) : Math.min(H, 220);
    const cardTop = top + Math.max(0, (H - listH) * (this.entries?.length ? 0.25 : 0.4)); // short lists sit high
    const y = cardTop + listH / 2;
    cardFrame(g, L.cx, y, W, listH, PINK, { glow: 0.8 });
    this.put(g);

    if (this.entries === null) {
      // Loading spinner.
      const sp = this.add.graphics({ x: L.cx, y: y - 14 });
      sp.lineStyle(4, PINK, 1);
      sp.beginPath();
      sp.arc(0, 0, 20, 0, Math.PI * 1.4);
      sp.strokePath();
      this.put(sp);
      this.tweens.add({ targets: sp, angle: 360, duration: 900, repeat: -1 });
      this.put(neonText(this, L.cx, y + 30, '…', 22, PINK));
      return;
    }
    if (!this.entries.length) {
      const trophy = this.add.graphics({ x: L.cx, y: y - 30 });
      drawTrophy(trophy, 22);
      this.put(trophy);
      this.put(label(this, L.cx, y + 30, t('lb_empty'), 17, 0xe2e8ff, { wrap: W - 40 }));
      return;
    }
    const x0 = L.cx - W / 2;
    const medal = [GOLD, 0xd8def8, 0xff9a4d];
    this.entries.forEach((e, i) => {
      const ry = cardTop + 14 + rowH * (i + 0.5);
      if (i % 2 === 0) {
        const band = this.add.graphics();
        band.fillStyle(0xffffff, 0.04).fillRect(x0 + 6, ry - rowH / 2, W - 12, rowH);
        this.put(band);
      }
      const color = medal[e.rank - 1] ?? 0xb8c4d6;
      const style = (size, c) => ({ fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: hex(c) });
      const rank = this.add.text(x0 + 22, ry, `#${e.rank}`, style(17, color)).setOrigin(0, 0.5);
      const name = this.add.text(x0 + 82, ry, e.name, style(17, 0xeef2ff)).setOrigin(0, 0.5);
      const maxName = W - 82 - 120;
      if (name.width > maxName) {
        let s = e.name;
        while (s.length > 1 && name.width > maxName) {
          s = s.slice(0, -1);
          name.setText(`${s}…`);
        }
      }
      const score = chip(this, 0, ry, 'points', e.score.toLocaleString(getLang()));
      score.setScale(0.85);
      score.x = x0 + W - 16 - (score.chipW * 0.85) / 2;
      this.put(rank, name, score);
    });
  }
}

function drawTrophy(g, r) {
  g.fillStyle(GOLD, 0.2).fillCircle(0, 0, r * 1.7);
  g.fillStyle(GOLD, 1);
  g.fillRoundedRect(-r * 0.7, -r * 0.9, r * 1.4, r * 1.0, { tl: 2, tr: 2, bl: r * 0.6, br: r * 0.6 });
  g.lineStyle(r * 0.16, GOLD, 1);
  g.strokeCircle(-r * 0.75, -r * 0.5, r * 0.3);
  g.strokeCircle(r * 0.75, -r * 0.5, r * 0.3);
  g.fillRect(-r * 0.12, r * 0.05, r * 0.24, r * 0.45);
  g.fillRoundedRect(-r * 0.5, r * 0.5, r * 1.0, r * 0.25, 3);
}
