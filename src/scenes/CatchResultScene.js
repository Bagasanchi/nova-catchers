import { canOfferShare, resultBadge, starSlots } from '../logic/struggleView.js';
import { getPet } from '../data/pets.js';
import { petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { layout, neonText, neonButton, panel, RARITY_COLOR, glowTexture } from '../ui/widgets.js';
import { t } from '../i18n.js';

const CARD_W = 360;
const MIN_SHOW_MS = 450; // ignore taps right after it appears (the player was just holding)
const GOLD = 0xffd23f;
const CONTINUE_W = 210;
const CONTINUE_H = 46;
const PINK = 0xff2bd6;

function starPoints(r) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr });
  }
  return pts;
}

function drawStar(g, r, filled) {
  const pts = starPoints(r);
  if (filled) {
    g.fillStyle(GOLD, 0.25);
    g.fillPoints(starPoints(r * 1.35), true);
    g.fillStyle(GOLD, 1);
    g.fillPoints(pts, true);
    g.lineStyle(1.5, 0xfff3b0, 1);
    g.strokePoints(pts, true);
  } else {
    g.fillStyle(0x07051a, 0.6);
    g.fillPoints(pts, true);
    g.lineStyle(1.5, 0x8a90b8, 0.7);
    g.strokePoints(pts, true);
  }
}

/**
 * The catch-result card, launched by Struggle above the Arena with { petId, glitched, arenaId, result },
 * where result is GameState.onCatch's { isNew, starsBefore, starsAfter, coins, points }. Closed by the Continue
 * button, a tap anywhere, or Space / Enter.
 */
export class CatchResultScene extends Phaser.Scene {
  constructor() {
    super('CatchResult');
  }

  create(data) {
    this.platform = this.registry.get('platform');
    this.sound_ = this.registry.get('sound');
    this.petDef = getPet(data?.petId);
    this.glitched = !!data?.glitched;
    this.result = data?.result ?? { isNew: false, starsBefore: 0, starsAfter: 0, coins: 0, points: 0 };
    this.color = RARITY_COLOR[this.glitched ? 'glitched' : this.petDef.rarity];
    this.ageMs = 0;
    this.closing = false;
    this.wasPaused = false;
    this.pressed = false;

    this.dim = this.add.graphics();
    this.hitZone = this.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive();
    this.hitZone.on('pointerdown', () => { this.pressed = true; });
    this.hitZone.on('pointerup', () => {
      if (this.pressed) this.dismiss();
      this.pressed = false;
    });
    this.onKey = (e) => {
      if (e.repeat) return;
      // Enter dismisses too, unless the player tabbed to Share (then Enter presses Share).
      const focused = this.__neonFocus?.focused;
      if (e.key === 'Enter' && focused?.active && focused.visible) return;
      if (e.key === ' ' || e.key === 'Enter') this.dismiss();
    };
    this.input.keyboard?.on('keydown', this.onKey);

    this.buildCard();
    this.scale.on('resize', this.onResize, this);
    this.onResize();

    // Intro pop.
    this.dim.setAlpha(0);
    this.tweens.add({ targets: this.dim, alpha: 1, duration: 200 });
    this.card.setAlpha(0).setScale(this.cardScale * 0.7);
    this.tweens.add({ targets: this.card, alpha: 1, scale: this.cardScale, duration: 320, ease: 'Back.easeOut' });
    if (this.result.starsAfter > this.result.starsBefore) {
      this.time.delayedCall(360, () => this.sound_?.play('star_up'));
    }

    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.input.keyboard?.off('keydown', this.onKey);
      this.tweens.killAll();
      this.time.paused = false;
    });
  }

  buildCard() {
    const r = this.result;
    const share = canOfferShare(this.platform, this.petDef.rarity, this.glitched);
    const H = share ? 500 : 440;
    this.cardH = H;
    const top = -H / 2;
    const c = this.add.container(0, 0);
    this.card = c;

    const backing = this.add.graphics();
    backing.fillStyle(0x07051a, 0.7); // keeps the arena behind from showing through the glass
    backing.fillRoundedRect(-CARD_W / 2, -H / 2, CARD_W, H, 16);
    c.add([backing, panel(this, 0, 0, CARD_W, H, this.color)]);

    const badgeKey = resultBadge(r);
    const head = neonText(this, 0, top + 40, badgeKey ? t(badgeKey) : t('caught'), 30, badgeKey ? GOLD : 0x3dffb0);
    c.add(head);
    if (badgeKey) {
      this.tweens.add({ targets: head, scale: 1.08, duration: 650, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    const petY = top + 150;
    const glow = this.add.image(0, petY, glowTexture(this, this.color)).setDisplaySize(260, 260);
    const pet = this.add.image(0, petY, petTextureKey(this.petDef.id, this.glitched)).setScale(150 / PET_TEX_SIZE);
    c.add([glow, pet]);
    this.tweens.add({ targets: pet, y: petY - 6, duration: 1100, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    this.tweens.add({ targets: glow, alpha: 0.6, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });

    c.add(neonText(this, 0, top + 252, this.petDef.name, 32, this.color));
    const rarity = t(`rarity_${this.petDef.rarity}`);
    const label = this.glitched ? `${t('glitched')} · ${rarity}` : rarity;
    c.add(neonText(this, 0, top + 288, label.toUpperCase(), 15, this.color));

    // Stars: the newly earned one pops in.
    const slots = starSlots(r.starsAfter);
    const gained = r.starsAfter > r.starsBefore ? r.starsAfter - 1 : -1;
    const starY = top + 330;
    slots.forEach((filled, i) => {
      const x = (i - 2) * 38;
      const g = this.add.graphics({ x, y: starY });
      drawStar(g, 14, filled && i !== gained);
      c.add(g);
      if (i === gained) {
        const ng = this.add.graphics({ x, y: starY });
        drawStar(ng, 14, true);
        ng.setScale(0);
        c.add(ng);
        this.tweens.add({ targets: ng, scale: 1, delay: 360, duration: 420, ease: 'Back.easeOut' });
      }
    });

    // Rewards.
    const rewardY = top + 380;
    const coins = neonText(this, 0, rewardY, `+${r.coins} ${t('coins')}`, 22, GOLD);
    const points = neonText(this, 0, rewardY, `+${r.points} ${t('points')}`, 22, PINK);
    const gap = 22;
    const wc = coins.width - coins.padding.left - coins.padding.right; // visible width, without glow padding
    const wp = points.width - points.padding.left - points.padding.right;
    const total = wc + gap + wp;
    coins.setX(-total / 2 + wc / 2);
    points.setX(total / 2 - wp / 2);
    c.add([coins, points]);

    if (share) {
      this.shareBtn = neonButton(this, 0, top + 446, t('share'), {
        color: this.color, width: 200, height: 48, onClick: (b) => this.doShare(b),
      });
      c.add(this.shareBtn);
    }

    // Visible close control (1.6.5); a tap anywhere also closes.
    this.continueBtn = neonButton(this, 0, 0, t('continue_btn'), {
      color: 0x9ff5ff, width: CONTINUE_W, height: CONTINUE_H, onClick: () => this.dismiss(),
    });
  }

  onResize() {
    const L = layout(this);
    this.dim.clear();
    this.dim.fillStyle(0x05031a, 0.72);
    this.dim.fillRect(0, 0, L.w, L.h);
    this.hitZone.setSize(L.w, L.h);
    const btnScale = Math.min(1, (L.h * 0.12) / CONTINUE_H);
    const btnH = CONTINUE_H * btnScale;
    const gap = Math.max(6, L.h * 0.02);
    this.cardScale = Math.min(1.15, (L.w * 0.9) / CARD_W, (L.h * 0.94 - btnH - gap) / this.cardH);
    const cy = L.cy - (btnH + gap) / 2;
    this.card.setPosition(L.cx, cy);
    if (!this.tweens.isTweening(this.card)) this.card.setScale(this.cardScale);
    this.continueBtn.setScale(btnScale).setPosition(L.cx, cy + (this.cardH / 2) * this.cardScale + gap + btnH / 2);
  }

  update(_time, delta) {
    const paused = !!this.platform?.paused || this.game.isPaused;
    if (paused !== this.wasPaused) {
      this.wasPaused = paused;
      this.time.paused = paused;
      if (paused) this.tweens.pauseAll();
      else this.tweens.resumeAll();
    }
    if (!paused) this.ageMs += delta;
  }

  doShare(btn) {
    this.sound_?.play('click');
    this.platform?.share();
    btn.setEnabled(false);
  }

  dismiss() {
    if (this.closing || this.ageMs < MIN_SHOW_MS) return;
    this.closing = true;
    this.sound_?.play('click');
    this.tweens.killTweensOf(this.card);
    this.tweens.add({
      targets: [this.card, this.dim, this.continueBtn],
      alpha: 0,
      duration: 180,
      onComplete: () => this.scene.stop(),
    });
  }
}
