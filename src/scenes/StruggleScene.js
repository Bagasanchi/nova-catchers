import { createStruggle, stepStruggle } from '../logic/struggle.js';
import {
  isBreakingFree, markerInZone, shakeAmount, createTickThrottle, canOfferSecondChance, isFirstStruggle,
} from '../logic/struggleView.js';
import { getPet } from '../data/pets.js';
import { ARENAS } from '../data/arenas.js';
import { TUNING } from '../data/tuning.js';
import { petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { layout, neonText, neonButton, panel, RARITY_COLOR, glowTexture, mixWhite, hex } from '../ui/widgets.js';
import { t } from '../i18n.js';

const MAX_DT = 50; // ms, same cap as the Arena
const HOLD_COLOR = 0x9ff5ff;
const DANGER = 0xff3b6b;
const OUTRO_MS = 650;
const D = { dim: 0, pet: 10, ui: 20, offer: 30, offerUi: 31 };

const meterColor = (m) => (m < 0.25 ? DANGER : m < 0.6 ? 0xffd23f : 0x3dffb0);

/**
 * The struggle overlay, launched above the Arena with { petId, glitched, arenaId }.
 * Hold (any pointer or Space) pushes the marker right; release and it drifts left. Keeping it in the moving
 * zone fills the catch meter. This scene owns the outcome: it records it in GameState, plays the sounds,
 * launches 'CatchResult' on a catch, then emits 'struggle-done' { outcome } on its own events and stops.
 */
export class StruggleScene extends Phaser.Scene {
  constructor() {
    super('Struggle');
  }

  create(data) {
    this.platform = this.registry.get('platform');
    this.state = this.registry.get('state');
    this.sound_ = this.registry.get('sound');
    this.petDef = getPet(data?.petId);
    this.glitched = !!data?.glitched;
    this.arena = ARENAS.find((a) => a.id === data?.arenaId) ?? ARENAS[0];
    this.rarityKey = this.glitched ? 'glitched' : this.petDef.rarity;
    this.color = RARITY_COLOR[this.rarityKey];

    this.struggle = createStruggle({
      rarity: this.petDef.rarity,
      glitched: this.glitched,
      strengthLevel: this.state.save.upgrades?.strength ?? 0,
      rng: Math.random,
    });
    this.firstTime = isFirstStruggle(this.state.save.stats);
    this.tick = createTickThrottle();
    this.phase = 'play'; // play -> (offer -> ad -> play | done) | done
    this.clockMs = 0; // advances only while unpaused; drives pulses so they freeze too
    this.wasPaused = false;
    this.closed = false;
    this.offer = null;
    this.shake = { x: 0, y: 0 };

    this.buildDisplay();
    this.spaceKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

    this.scale.on('resize', this.onResize, this);
    this.onResize();

    // Intro: the overlay fades in and the netted pet pops up.
    this.dim.setAlpha(0);
    this.tweens.add({ targets: this.dim, alpha: 1, duration: 220 });
    this.petImg.setScale(this.petScale * 0.55);
    this.tweens.add({ targets: this.petImg, scale: this.petScale, duration: 320, ease: 'Back.easeOut' });

    this.events.once('shutdown', () => {
      this.closed = true;
      this.scale.off('resize', this.onResize, this);
      if (this.spaceKey) this.input.keyboard.removeKey(this.spaceKey);
      this.spaceKey = null;
      this.tweens.killAll();
      this.time.paused = false;
    });
  }

  // ---------------------------------------------------------------------------------------------
  buildDisplay() {
    const { primary } = this.arena.colors;
    this.dim = this.add.graphics().setDepth(D.dim);
    // Holding anywhere on the overlay counts; this zone also keeps taps from reaching the Arena below.
    this.hitZone = this.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive().setDepth(D.dim);

    this.glow = this.add.image(0, 0, glowTexture(this, this.color)).setDepth(D.pet - 1);
    this.arenaGlow = this.add.image(0, 0, glowTexture(this, primary)).setDepth(D.pet - 2).setAlpha(0.6);
    this.ringGfx = this.add.graphics().setDepth(D.pet - 1);
    this.petImg = this.add.image(0, 0, petTextureKey(this.petDef.id, this.glitched)).setDepth(D.pet);
    this.netImg = this.textures.exists('fx_net')
      ? this.add.image(0, 0, 'fx_net').setDepth(D.pet + 1).setAlpha(0.32)
      : null;

    const rarityLabel = this.glitched
      ? `${t('glitched')} · ${t(`rarity_${this.petDef.rarity}`)}`
      : t(`rarity_${this.petDef.rarity}`);
    this.rarityText = neonText(this, 0, 0, rarityLabel.toUpperCase(), 16, this.color).setDepth(D.ui);
    this.nameText = neonText(this, 0, 0, this.petDef.name, 30, this.color).setDepth(D.ui);
    this.barGfx = this.add.graphics().setDepth(D.ui);
    this.warnText = neonText(this, 0, 0, t('breaking_free'), 24, DANGER).setDepth(D.ui).setVisible(false);
    this.hintText = neonText(this, 0, 0, t('hold_to_pull'), 16, HOLD_COLOR).setDepth(D.ui).setAlpha(0.8);
    this.tutText = this.firstTime
      ? neonText(this, 0, 0, t('tutorial_struggle'), 18, 0xffd23f).setDepth(D.ui)
      : null;
    this.outcomeText = neonText(this, 0, 0, '', 40, 0xffffff).setDepth(D.offerUi).setVisible(false);
  }

  onResize() {
    const L = layout(this);
    this.L = L;
    this.dim.clear();
    this.dim.fillStyle(0x05031a, 0.8);
    this.dim.fillRect(0, 0, L.w, L.h);
    this.hitZone.setSize(L.w, L.h); // also resizes its hit area

    const petSize = Phaser.Math.Clamp(Math.min(L.w * 0.48, L.h * 0.28), 104, 230);
    const ringR = petSize * 0.66;
    const nameSize = Phaser.Math.Clamp(L.unit * 4.6, 22, 36);
    const smallSize = Phaser.Math.Clamp(L.unit * 2.9, 13, 18);
    const warnSize = Phaser.Math.Clamp(L.unit * 4.4, 20, 30);
    const barW = Math.min(L.w * 0.86, 580);
    const barH = Phaser.Math.Clamp(L.unit * 7, 30, 44);
    const tutSize = Phaser.Math.Clamp(L.unit * 3.6, 15, 21);

    this.nameText.setFontSize(Math.round(nameSize));
    this.rarityText.setFontSize(Math.round(smallSize));
    this.warnText.setFontSize(Math.round(warnSize));
    this.hintText.setFontSize(Math.round(smallSize));
    this.outcomeText.setFontSize(Math.round(nameSize * 1.4));
    if (this.tutText) {
      this.tutText.setFontSize(Math.round(tutSize));
      this.tutText.setWordWrapWidth(Math.min(L.w * 0.88, 560));
    }

    // Vertical stack, then centre it on screen.
    let y = 0;
    const rarityY = y + smallSize * 0.6;
    const nameY = rarityY + smallSize * 0.6 + nameSize * 0.85;
    const petY = nameY + nameSize * 0.6 + ringR + 16;
    const warnY = petY + ringR + warnSize * 1.15;
    const barY = warnY + warnSize * 0.75 + barH / 2 + 12;
    const timerY = barY + barH / 2 + 12;
    const hintY = timerY + smallSize * 1.4;
    y = hintY + smallSize * 0.7;
    let tutY = 0;
    if (this.tutText) {
      tutY = y + 10 + this.tutText.height / 2;
      y = tutY + this.tutText.height / 2;
    }
    const off = Math.max(8, (L.h - y) / 2);

    this.lay = {
      petSize, ringR, barW, barH,
      petX: L.cx, petY: petY + off, barX: L.cx - barW / 2, barY: barY + off, timerY: timerY + off,
    };
    this.rarityText.setPosition(L.cx, rarityY + off);
    this.nameText.setPosition(L.cx, nameY + off);
    this.warnText.setPosition(L.cx, warnY + off);
    this.hintText.setPosition(L.cx, hintY + off);
    this.tutText?.setPosition(L.cx, tutY + off);
    this.outcomeText.setPosition(L.cx, warnY + off);

    this.petScale = petSize / PET_TEX_SIZE;
    if (!this.tweens.isTweening(this.petImg)) this.petImg.setScale(this.petScale);
    this.glow.setDisplaySize(petSize * 2.3, petSize * 2.3);
    this.arenaGlow.setDisplaySize(petSize * 3.4, petSize * 3.4);
    this.netImg?.setDisplaySize(petSize * 1.5, petSize * 1.5);
    this.glow.setPosition(this.lay.petX, this.lay.petY);
    this.arenaGlow.setPosition(this.lay.petX, this.lay.petY);
    if (this.offer) this.layoutOffer();
    this.draw(false);
  }

  // ---------------------------------------------------------------------------------------------
  isPaused() {
    return !!this.platform?.paused || (typeof document !== 'undefined' && document.hidden) || !!this.game.isPaused;
  }

  isHolding() {
    if (this.spaceKey?.isDown) return true;
    return this.input.manager.pointers.some((p) => p && p.isDown);
  }

  update(_time, delta) {
    const paused = this.isPaused();
    if (paused !== this.wasPaused) {
      // Freeze everything time-based in this overlay: tweens, delayed calls and the struggle itself.
      this.wasPaused = paused;
      this.time.paused = paused;
      if (paused) this.tweens.pauseAll();
      else this.tweens.resumeAll();
    }
    const dt = paused ? 0 : Math.min(delta, MAX_DT); // dt = 0 while paused: meter and timer freeze
    const s = this.struggle;
    const holding = this.phase === 'play' && !paused && this.isHolding();

    if (this.phase === 'play' && dt > 0) {
      stepStruggle(s, dt, holding);
      this.clockMs += dt;
      if (this.tick(this.clockMs, markerInZone(s))) this.sound_?.play('struggle_tick');
      // Shake: fresh random offset each frame, stronger as the meter drops and for rarer pets.
      const amp = shakeAmount(s) * this.lay.petSize;
      this.shake.x = (Math.random() * 2 - 1) * amp;
      this.shake.y = (Math.random() * 2 - 1) * amp * 0.6;
      if (s.outcome) this.onOutcome();
    } else if (dt > 0) {
      this.clockMs += dt;
    }
    this.draw(holding);
  }

  draw(holding) {
    const s = this.struggle;
    const lay = this.lay;
    const g = this.barGfx;
    const { primary, secondary } = this.arena.colors;
    const pulse = Math.sin(this.clockMs * 0.011);

    // Pet, net and glow (left to the outro tweens once the struggle is decided).
    if (this.phase !== 'done') {
      const shaking = this.phase === 'play';
      const px = lay.petX + (shaking ? this.shake.x : 0);
      const py = lay.petY + (shaking ? this.shake.y : 0);
      this.petImg.setPosition(px, py);
      this.petImg.setRotation(shaking ? this.shake.x * 0.004 : 0);
      if (this.netImg) {
        this.netImg.setPosition(px, py - lay.petSize * 0.05);
        this.netImg.setRotation(this.clockMs * 0.0006);
      }
      this.glow.setAlpha(0.75 + 0.25 * pulse);
    }

    // Catch meter: a ring around the pet.
    const r = this.ringGfx;
    r.clear();
    const m = Math.max(0, Math.min(1, s.meter));
    const mc = meterColor(m);
    r.lineStyle(10, 0xffffff, 0.08);
    r.strokeCircle(lay.petX, lay.petY, lay.ringR);
    if (m > 0.002) {
      const a0 = -Math.PI / 2;
      const a1 = a0 + m * Math.PI * 2;
      for (const [w, a] of [[20, 0.14], [12, 0.3], [5, 1]]) {
        r.lineStyle(w, w === 5 ? mixWhite(mc, 0.35) : mc, a);
        r.beginPath();
        r.arc(lay.petX, lay.petY, lay.ringR, a0, a1, false);
        r.strokePath();
      }
    }

    // Bar, zone and marker.
    g.clear();
    const { barX: x0, barW: bw, barH: bh } = lay;
    const y0 = lay.barY - bh / 2;
    const inZone = markerInZone(s);
    for (let i = 0; i < 3; i++) {
      g.lineStyle(12 - i * 4, secondary, (holding ? 0.12 : 0.06) + i * 0.04);
      g.strokeRoundedRect(x0, y0, bw, bh, bh / 2);
    }
    g.fillStyle(0x0a0820, 0.94);
    g.fillRoundedRect(x0, y0, bw, bh, bh / 2);
    g.lineStyle(1, 0xffffff, 0.08);
    for (let i = 1; i < 10; i++) g.lineBetween(x0 + (bw * i) / 10, y0 + bh * 0.3, x0 + (bw * i) / 10, y0 + bh * 0.7);

    const zw = s.zoneWidth * bw;
    const zx = x0 + (s.zoneCenter - s.zoneWidth / 2) * bw;
    const zr = Math.min(10, bh / 2 - 3);
    g.fillStyle(primary, inZone ? 0.6 : 0.34);
    g.fillRoundedRect(zx, y0 + 3, zw, bh - 6, zr);
    g.lineStyle(9, primary, inZone ? 0.4 : 0.16);
    g.strokeRoundedRect(zx, y0 + 3, zw, bh - 6, zr);
    g.lineStyle(2, mixWhite(primary, 0.5), 1);
    g.strokeRoundedRect(zx, y0 + 3, zw, bh - 6, zr);

    g.lineStyle(2, secondary, holding ? 1 : 0.65);
    g.strokeRoundedRect(x0, y0, bw, bh, bh / 2);

    const mx = Phaser.Math.Clamp(x0 + s.marker * bw, x0 + 6, x0 + bw - 6);
    const markerCol = inZone ? 0xffffff : 0xdffcff;
    g.fillStyle(HOLD_COLOR, inZone ? 0.4 : 0.22);
    g.fillRoundedRect(mx - 9, y0 - 12, 18, bh + 24, 9);
    g.fillStyle(markerCol, 1);
    g.fillRoundedRect(mx - 3.5, y0 - 9, 7, bh + 18, 3.5);
    if (holding) {
      // Chevron: the marker is being pushed right.
      const cy = lay.barY;
      const cx = mx + 16;
      g.fillStyle(HOLD_COLOR, 0.9);
      g.fillTriangle(cx, cy - 7, cx, cy + 7, cx + 9, cy);
    }

    // Time left.
    const tf = Math.max(0, 1 - s.elapsedMs / TUNING.struggle.timeLimitMs);
    const late = (1 - tf) * TUNING.struggle.timeLimitMs > TUNING.struggle.timeLimitMs - 3000;
    const tx = x0 + bh / 2;
    const tw = bw - bh;
    g.fillStyle(0xffffff, 0.1);
    g.fillRoundedRect(tx, lay.timerY - 2, tw, 4, 2);
    if (tf > 0) {
      g.fillStyle(late ? DANGER : 0xffffff, late ? 0.9 : 0.55);
      g.fillRoundedRect(tx, lay.timerY - 2, Math.max(4, tw * tf), 4, 2);
    }

    // Warning and hint.
    const warn = this.phase === 'play' && isBreakingFree(s.meter);
    this.warnText.setVisible(warn);
    if (warn) {
      this.warnText.setAlpha(0.7 + 0.3 * pulse);
      this.warnText.setScale(1 + 0.06 * pulse);
    }
    this.hintText.setVisible(this.phase === 'play');
    this.hintText.setAlpha(holding ? 0.45 : 0.85);
  }

  // ---------------------------------------------------------------------------------------------
  // Outcome
  onOutcome() {
    const s = this.struggle;
    if (s.outcome === 'caught') this.finishCaught();
    else if (canOfferSecondChance(this.platform, s)) this.showOffer();
    else this.finishEscaped();
  }

  wait(ms) {
    // Uses the scene clock, so a pause during the outro also holds it.
    return new Promise((resolve) => this.time.delayedCall(ms, resolve));
  }

  async finishCaught() {
    this.phase = 'done';
    this.sound_?.play('catch');
    this.showOutcomeText(t('caught'), 0x3dffb0);
    this.tweens.add({ targets: this.petImg, scale: this.petScale * 1.15, duration: 160, yoyo: true, ease: 'Sine.easeOut' });
    this.tweens.add({ targets: this.glow, scale: this.glow.scale * 1.35, duration: 300, yoyo: true });
    const [result] = await Promise.all([
      this.state.onCatch(this.petDef.id, this.glitched).catch((err) => {
        console.warn('[struggle] onCatch failed', err);
        return null;
      }),
      this.wait(OUTRO_MS),
    ]);
    if (this.closed) return;
    if (result && this.scene.manager.keys.CatchResult) {
      this.scene.launch('CatchResult', {
        petId: this.petDef.id, glitched: this.glitched, arenaId: this.arena.id, result,
      });
    }
    this.done('caught');
  }

  async finishEscaped() {
    this.phase = 'done';
    const offered = !!this.offer || this.struggle.secondChanceUsed;
    this.hideOffer();
    if (!offered) this.sound_?.play('escape'); // the offer already played it
    this.showOutcomeText(t('escaped'), DANGER);
    this.tweens.add({
      targets: [this.petImg, this.glow],
      alpha: 0,
      y: this.lay.petY - this.lay.petSize * 0.6,
      duration: OUTRO_MS - 100,
      ease: 'Cubic.easeIn',
    });
    if (this.netImg) this.tweens.add({ targets: this.netImg, alpha: 0, scale: this.netImg.scale * 1.6, duration: 300 });
    await Promise.all([
      this.state.onEscape().catch((err) => console.warn('[struggle] onEscape failed', err)),
      this.wait(OUTRO_MS),
    ]);
    if (this.closed) return;
    this.done('escaped');
  }

  done(outcome) {
    if (this.closed) return;
    this.events.emit('struggle-done', { outcome });
    this.scene.stop();
  }

  showOutcomeText(str, color) {
    const txt = this.outcomeText;
    txt.setText(str).setVisible(true).setAlpha(1).setScale(0.6);
    txt.setColor(hex(mixWhite(color, 0.55)));
    txt.setShadow(0, 0, hex(color), 14, true, true);
    this.tweens.add({ targets: txt, scale: 1, duration: 240, ease: 'Back.easeOut' });
    this.warnText.setVisible(false);
    this.hintText.setVisible(false);
  }

  // ---------------------------------------------------------------------------------------------
  // Second chance (rewarded)
  showOffer() {
    this.phase = 'offer';
    this.sound_?.play('escape');
    const o = {};
    o.title = neonText(this, 0, 0, t('escaped'), 28, DANGER).setDepth(D.offerUi);
    o.chance = neonButton(this, 0, 0, t('second_chance'), {
      color: 0xffd23f, width: 270, height: 56, onClick: () => this.requestChance(),
    }).setDepth(D.offerUi);
    // Ad badge on the button: a play triangle in a rounded tag.
    const icon = this.add.graphics();
    icon.fillStyle(0xffd23f, 1);
    icon.fillRoundedRect(-15, -11, 30, 22, 6);
    icon.fillStyle(0x07051a, 1);
    icon.fillTriangle(-4, -6, -4, 6, 6, 0);
    icon.setPosition(-135 + 30, 0);
    o.chance.add(icon);
    o.chance.list[1].setX(16);
    o.caption = neonText(this, 0, 0, t('watch_ad'), 14, 0xffd23f).setDepth(D.offerUi).setAlpha(0.75);
    o.no = neonButton(this, 0, 0, t('no_thanks'), {
      color: 0x8a90b8, width: 200, height: 44, onClick: () => this.declineChance(),
    }).setDepth(D.offerUi);
    this.offer = o;
    this.layoutOffer();
    for (const obj of [o.title, o.chance, o.caption, o.no, o.panel]) obj.setAlpha(0);
    this.tweens.add({ targets: [o.title, o.chance, o.no, o.panel], alpha: 1, duration: 200 });
    this.tweens.add({ targets: o.caption, alpha: 0.75, duration: 200 });
    this.warnText.setVisible(false);
  }

  layoutOffer() {
    const o = this.offer;
    const L = this.L;
    const pw = Math.min(L.w * 0.9, 340);
    const ph = 250;
    const cy = Phaser.Math.Clamp(this.lay.barY + 20, ph / 2 + 8, L.h - ph / 2 - 8);
    o.panel?.destroy();
    o.panel = panel(this, L.cx, cy, pw, ph, DANGER).setDepth(D.offer);
    o.panel.fillStyle(0x07051a, 0.75); // more opaque than the shared glass so the frozen bar doesn't show through
    o.panel.fillRoundedRect(-pw / 2 + 2, -ph / 2 + 2, pw - 4, ph - 4, 14);
    o.title.setPosition(L.cx, cy - 82);
    o.chance.setPosition(L.cx, cy - 16);
    o.caption.setPosition(L.cx, cy + 28);
    o.no.setPosition(L.cx, cy + 78);
  }

  hideOffer() {
    const o = this.offer;
    if (!o) return;
    this.offer = null;
    for (const obj of [o.title, o.chance, o.caption, o.no, o.panel]) obj?.destroy();
  }

  async requestChance() {
    if (this.phase !== 'offer') return;
    this.phase = 'ad';
    this.sound_?.play('click');
    this.offer.chance.setEnabled(false);
    this.offer.no.setEnabled(false);
    let ok = false;
    try {
      ok = (await this.state.requestSecondChance(this.struggle)) === true;
    } catch {
      ok = false;
    }
    if (this.closed) return;
    if (ok) {
      // applySecondChance restored the meter and the clock; marker and zone resume where they were.
      this.hideOffer();
      this.outcomeText.setVisible(false);
      this.phase = 'play';
      this.tick = createTickThrottle();
    } else {
      this.finishEscaped();
    }
  }

  declineChance() {
    if (this.phase !== 'offer') return;
    this.sound_?.play('click');
    this.finishEscaped();
  }
}
