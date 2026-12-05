import { createSpawner } from '../logic/spawner.js';
import { launchVelocity, netPosition, trajectoryPoints, netRadius, hitTest, shouldDodge } from '../logic/throw.js';
import { createRoamer, stepRoamer, clampToBounds, startDodge, startFleeing } from '../logic/roam.js';
import { speciesCaughtIn } from '../logic/collection.js';
import { getPet, petsInArena } from '../data/pets.js';
import { ARENAS } from '../data/arenas.js';
import { TUNING } from '../data/tuning.js';
import { petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { arenaTextureKey, ARENA_TEX_SIZE } from '../art/arenaArt.js';
import { layout, neonText, neonButton, FONT, hex, RARITY_COLOR } from '../ui/widgets.js';
import { t } from '../i18n.js';

const NET_COLOR = 0x9ff5ff;
const MAX_DT = 50; // ms; a long frame never teleports pets or the net
const MIN_DRAG = 18; // px; shorter drags cancel the throw
const PREVIEW_DOTS = 18;
const PREVIEW_STEP_MS = 55;
const DODGE_RANGE = 210; // px beyond contact distance at which a pet notices an approaching net
const HIT_TO_STRUGGLE_MS = 340;
const D = { pets: 100, net: 800, aim: 850, hud: 1000, banner: 1100 };

const mmss = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/**
 * The catching arena: free roam, no timer. Pets wander, the player drags back from the launcher like a
 * slingshot and releases to throw one net at a time. A hit freezes the arena simulation and hands off to
 * the 'Struggle' scene (Task 13), which reports back with 'struggle-done' { outcome }.
 * Start with scene.start('Arena', { arenaId }).
 */
export class ArenaScene extends Phaser.Scene {
  constructor() {
    super('Arena');
  }

  create(data) {
    this.arena = ARENAS.find((a) => a.id === data?.arenaId) ?? ARENAS[0];
    this.arenaId = this.arena.id;
    this.registry.set('lastArena', this.arenaId); // ArenaSelect highlights it (not saved)
    this.platform = this.registry.get('platform');
    this.state = this.registry.get('state');
    this.sound_ = this.registry.get('sound');
    this.save = this.state.save;
    this.rng = Math.random;
    this.spawner = createSpawner({ arenaId: this.arenaId, rng: this.rng });
    this.speciesTotal = petsInArena(this.arenaId).length;

    this.simMs = 0; // gameplay clock: stops while paused or during a struggle
    this.pets = [];
    this.spawnTimers = Array.from({ length: TUNING.spawn.maxOnScreen }, (_, i) => (i < 3 ? 0 : (i - 2) * 350));
    this.net = null; // the net in flight
    this.aim = null; // the drag in progress
    this.struggling = false; // a pet is netted; the simulation is frozen
    this.throwId = 0;
    this.boostPending = false;
    this.leavingScene = false;
    this.hidden = false;
    this.gamePaused = false;
    this.wasPaused = false;
    this.hudCache = {};

    this.ensureFxTextures();
    this.bg = this.add.image(0, 0, arenaTextureKey(this.arenaId)).setDepth(0);
    this.floorShade = this.add.graphics().setDepth(1);
    this.launcherGfx = this.add.graphics().setDepth(D.pets - 1);
    this.loadedNet = this.add.image(0, 0, 'fx_net').setDepth(D.aim + 1);
    this.aimGfx = this.add.graphics().setDepth(D.aim);
    this.netImg = this.add.image(0, 0, 'fx_net').setDepth(D.net).setVisible(false);
    this.aimHint = neonText(this, 0, 0, t('drag_to_aim'), 14, NET_COLOR).setDepth(D.hud).setAlpha(0.7);

    this.buildHud();
    this.buildTutorial();
    this.aimHint.setVisible(!this.tutorial && this.save.stats.throws < 3);
    this.bindInput();
    this.bindPause();

    this.scale.on('resize', this.onResize, this);
    this.onResize();

    this.flushTimer = this.time.addEvent({
      delay: TUNING.leaderboard.flushEveryMs,
      loop: true,
      callback: () => this.state.flushLeaderboard(),
    });
    this.sound_?.startMusic(this.arenaId);

    this.events.once('shutdown', () => {
      this.scale.off('resize', this.onResize, this);
      this.unbindPause();
      this.tweens.killAll();
      this.state.flushLeaderboard();
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Procedural FX textures (canvas 2D, so they work in WebGL and Canvas renderers).
  ensureFxTextures() {
    const make = (key, w, h, paint) => {
      if (this.textures.exists(key)) return;
      const tex = this.textures.createCanvas(key, w, h);
      paint(tex.getContext(), w, h);
      tex.refresh();
    };
    const rgba = (c, a) => `rgba(${(c >> 16) & 255},${(c >> 8) & 255},${c & 255},${a})`;

    make('fx_net', 96, 96, (ctx, w) => {
      const c = w / 2;
      const R = 30;
      const glow = ctx.createRadialGradient(c, c, R * 0.6, c, c, c);
      glow.addColorStop(0, rgba(NET_COLOR, 0.25));
      glow.addColorStop(0.55, rgba(NET_COLOR, 0.12));
      glow.addColorStop(1, rgba(NET_COLOR, 0));
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, w);
      ctx.save();
      ctx.beginPath();
      ctx.arc(c, c, R, 0, Math.PI * 2);
      ctx.clip();
      ctx.strokeStyle = rgba(0xdffcff, 0.85);
      ctx.lineWidth = 1.6;
      for (let i = -3; i <= 3; i++) {
        ctx.beginPath();
        ctx.moveTo(c + i * 9 - 40, c - 40);
        ctx.lineTo(c + i * 9 + 40, c + 40);
        ctx.moveTo(c + i * 9 + 40, c - 40);
        ctx.lineTo(c + i * 9 - 40, c + 40);
        ctx.stroke();
      }
      ctx.restore();
      ctx.lineWidth = 6;
      ctx.strokeStyle = rgba(NET_COLOR, 0.35);
      ctx.beginPath();
      ctx.arc(c, c, R, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#ffffff';
      ctx.stroke();
    });
    make('fx_shadow', 64, 24, (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, 'rgba(0,0,0,0.55)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.setTransform(1, 0, 0, h / w, 0, h / 2 - (h / w) * (w / 2) + 0);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    make('fx_spark', 16, 16, (ctx, w) => {
      const g = ctx.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.4, rgba(NET_COLOR, 0.8));
      g.addColorStop(1, rgba(NET_COLOR, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, w);
    });
    for (const [name, color] of Object.entries(RARITY_COLOR)) {
      make(`fx_ring_${name}`, 128, 128, (ctx, w) => {
        const c = w / 2;
        for (const [lw, a] of [[14, 0.15], [8, 0.3], [3, 1]]) {
          ctx.lineWidth = lw;
          ctx.strokeStyle = rgba(color, a);
          ctx.beginPath();
          ctx.arc(c, c, c - 9, 0, Math.PI * 2);
          ctx.stroke();
        }
      });
      // Floor aura under rare+ pets: a flat glowing ellipse in the rarity colour.
      make(`fx_aura_${name}`, 96, 36, (ctx, w, h) => {
        ctx.setTransform(1, 0, 0, h / w, 0, 0);
        const g = ctx.createRadialGradient(w / 2, w / 2, w * 0.18, w / 2, w / 2, w / 2);
        g.addColorStop(0, rgba(color, 0.0));
        g.addColorStop(0.55, rgba(color, 0.55));
        g.addColorStop(0.75, rgba(color, 0.25));
        g.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, w);
      });
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Layout
  onResize() {
    const L = layout(this);
    this.L = L;
    const cover = Math.max(L.w / ARENA_TEX_SIZE, L.h / ARENA_TEX_SIZE);
    this.bg.setPosition(L.cx, L.cy).setScale(cover);

    this.petSize = Phaser.Math.Clamp(L.unit * 15, 58, 104);
    this.petRadius = this.petSize * 0.34;
    const s = Phaser.Math.Clamp(L.unit / 5, 0.8, 1.3);
    this.launcherScale = s;
    this.launcher = L.portrait
      ? { x: L.cx, y: L.h - Phaser.Math.Clamp(L.h * 0.2, 130, 190) }
      : { x: Phaser.Math.Clamp(L.w * 0.12, 90, 170), y: L.h - Phaser.Math.Clamp(L.h * 0.2, 110, 160) };
    this.grabRadius = Math.max(80, L.unit * 20);

    const hudBottom = this.layoutHud(L);
    const m = this.petSize * 0.55;
    const top = hudBottom + this.petSize * 0.55;
    let bottom = L.portrait ? this.launcher.y - 70 * s - this.petSize * 0.3 : L.h - m - 10;
    if (bottom < top + 40) bottom = top + 40;
    this.bounds = { left: m, right: L.w - m, top, bottom };
    this.screen = { w: L.w, h: L.h };

    for (const p of this.pets) {
      p.radius = this.petRadius;
      p.baseScale = this.petSize / PET_TEX_SIZE;
      if (!p.spawning) p.img.setScale(p.baseScale);
      p.shadow.setDisplaySize(this.petSize * 0.8, this.petSize * 0.26);
      p.aura?.setDisplaySize(this.petSize * 1.25, this.petSize * 0.45);
      if (p.mode === 'roam' || p.mode === 'netted') clampToBounds(p, this.bounds);
    }
    if (this.struggling && this.nettedPet) this.wrapNetOn(this.nettedPet, false);

    this.drawFloorShade(L);
    this.drawLauncher();
    this.loadedNet.setPosition(this.launcher.x, this.launcher.y).setDisplaySize(26 * s * 1.6, 26 * s * 1.6);
    this.aimHint.setPosition(this.launcher.x, this.launcher.y + 62 * s);
    if (this.aim) this.drawAim();
    this.layoutTutorial(L);
  }

  drawFloorShade(L) {
    const g = this.floorShade;
    g.clear();
    const bandH = L.h - this.launcher.y + 90;
    for (let i = 0; i < 6; i++) {
      g.fillStyle(0x020106, 0.07);
      g.fillRect(0, L.h - bandH * (1 - i / 6), L.w, bandH * (1 - i / 6));
    }
  }

  launcherTips() {
    const { x, y } = this.launcher;
    const s = this.launcherScale;
    return { lx: x - 30 * s, ly: y - 26 * s, rx: x + 30 * s, ry: y - 26 * s };
  }

  drawLauncher() {
    const g = this.launcherGfx;
    const { x, y } = this.launcher;
    const s = this.launcherScale;
    const { primary, secondary } = this.arena.colors;
    const tip = this.launcherTips();
    g.clear();
    // Glowing pad.
    for (let i = 0; i < 4; i++) {
      g.fillStyle(primary, 0.06 + i * 0.03);
      g.fillEllipse(x, y + 44 * s, (110 - i * 18) * s, (30 - i * 5) * s);
    }
    g.lineStyle(2, primary, 0.8);
    g.strokeEllipse(x, y + 44 * s, 110 * s, 30 * s);
    // Fork: glow passes then a bright core.
    const fork = (w, c, a) => {
      g.lineStyle(w, c, a);
      g.beginPath();
      g.moveTo(x, y + 44 * s);
      g.lineTo(x, y + 8 * s);
      g.lineTo(tip.lx, tip.ly);
      g.moveTo(x, y + 8 * s);
      g.lineTo(tip.rx, tip.ry);
      g.strokePath();
    };
    fork(16 * s, primary, 0.15);
    fork(9 * s, primary, 0.35);
    fork(4 * s, secondary, 1);
    for (const [px, py] of [[tip.lx, tip.ly], [tip.rx, tip.ry]]) {
      g.fillStyle(primary, 0.3);
      g.fillCircle(px, py, 8 * s);
      g.fillStyle(0xffffff, 1);
      g.fillCircle(px, py, 3.5 * s);
    }
    if (!this.aim) this.drawIdleBand();
  }

  drawIdleBand() {
    const g = this.aimGfx;
    const tip = this.launcherTips();
    g.clear();
    g.lineStyle(2, NET_COLOR, 0.55);
    g.lineBetween(tip.lx, tip.ly, this.launcher.x, this.launcher.y);
    g.lineBetween(this.launcher.x, this.launcher.y, tip.rx, tip.ry);
  }

  // ---------------------------------------------------------------------------------------------
  // HUD
  buildHud() {
    this.backBtn = neonButton(this, 0, 0, `‹ ${t('back')}`, {
      color: 0x2bd4ff, width: 116, height: 40, onClick: () => this.goBack(),
    }).setDepth(D.hud);
    this.boostBtn = neonButton(this, 0, 0, t('lure_boost'), {
      color: 0xffd23f, width: 184, height: 40, onClick: () => this.requestBoost(),
    }).setDepth(D.hud);
    this.boostBtn.setVisible(!!this.platform?.canRewarded);
    this.boostLabel = t('lure_boost');

    const chip = (color, icon) => {
      const c = this.add.container(0, 0).setDepth(D.hud);
      const g = this.add.graphics();
      const ic = this.add.graphics();
      const txt = this.add.text(0, 0, '', {
        fontFamily: FONT, fontSize: '15px', fontStyle: 'bold', color: '#eef6ff',
      }).setOrigin(0, 0.5);
      txt.setShadow(0, 0, hex(color), 6, true, true);
      c.add([g, ic, txt]);
      c.chipColor = color;
      c.bg = g;
      c.icon = ic;
      c.txt = txt;
      c.drawIcon = icon;
      return c;
    };
    const coin = (g, r, color) => {
      g.fillStyle(color, 0.3);
      g.fillCircle(0, 0, r + 3);
      g.fillStyle(color, 1);
      g.fillCircle(0, 0, r);
      g.fillStyle(0xfff3b0, 1);
      g.fillCircle(-r * 0.25, -r * 0.25, r * 0.35);
    };
    const star = (g, r, color) => {
      const pts = [];
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const rr = i % 2 ? r * 0.45 : r * 1.1;
        pts.push({ x: Math.cos(a) * rr, y: Math.sin(a) * rr });
      }
      g.fillStyle(color, 1);
      g.fillPoints(pts, true);
    };
    const paw = (g, r, color) => {
      g.fillStyle(color, 1);
      g.fillEllipse(0, r * 0.35, r * 1.2, r * 0.95);
      for (const [x, y] of [[-r * 0.7, -r * 0.2], [-r * 0.25, -r * 0.65], [r * 0.25, -r * 0.65], [r * 0.7, -r * 0.2]]) {
        g.fillCircle(x, y, r * 0.27);
      }
    };
    this.chips = {
      coins: chip(0xffd23f, coin),
      points: chip(0xff2bd6, star),
      species: chip(0x2bd4ff, paw),
    };
  }

  layoutHud(L) {
    const pad = Math.max(8, L.unit * 2.2);
    const chipH = 32;
    const chipW = 160;
    const order = ['coins', 'points', 'species'];
    order.forEach((k) => {
      const c = this.chips[k];
      c.bg.clear();
      c.bg.fillStyle(0x07051a, 0.78);
      c.bg.fillRoundedRect(-chipW / 2, -chipH / 2, chipW, chipH, chipH / 2);
      c.bg.lineStyle(4, c.chipColor, 0.22);
      c.bg.strokeRoundedRect(-chipW / 2, -chipH / 2, chipW, chipH, chipH / 2);
      c.bg.lineStyle(1.5, c.chipColor, 0.95);
      c.bg.strokeRoundedRect(-chipW / 2, -chipH / 2, chipW, chipH, chipH / 2);
      c.icon.clear();
      c.icon.setPosition(-chipW / 2 + 18, 0);
      c.drawIcon(c.icon, 7, c.chipColor);
      c.txt.setPosition(-chipW / 2 + 34, 0);
    });
    const btnH = 40;
    let hudBottom;
    if (L.portrait) {
      order.forEach((k, i) => this.chips[k].setPosition(L.w - pad - chipW / 2, pad + chipH / 2 + i * (chipH + 6)));
      this.backBtn.setPosition(pad + 58, pad + btnH / 2);
      this.boostBtn.setPosition(pad + 92, pad + btnH * 1.5 + 8);
      hudBottom = pad + 3 * chipH + 12;
      if (this.boostBtn.visible) hudBottom = Math.max(hudBottom, pad + btnH * 2 + 8);
    } else {
      order.forEach((k, i) => this.chips[k].setPosition(L.w - pad - chipW / 2 - (2 - i) * (chipW + 8), pad + chipH / 2 + 4));
      this.backBtn.setPosition(pad + 58, pad + btnH / 2);
      this.boostBtn.setPosition(L.w - pad - 92, L.h - pad - btnH / 2);
      hudBottom = pad + btnH;
    }
    this.hudBottom = hudBottom;
    return hudBottom;
  }

  updateHud() {
    const s = this.save;
    const c = this.hudCache;
    if (c.coins !== s.coins) {
      c.coins = s.coins;
      this.chips.coins.txt.setText(`${t('coins')}  ${s.coins}`);
    }
    if (c.points !== s.points) {
      c.points = s.points;
      this.chips.points.txt.setText(`${t('points')}  ${s.points}`);
    }
    if (c.catches !== s.stats.catches) {
      c.catches = s.stats.catches;
      const n = speciesCaughtIn(s, this.arenaId);
      this.chips.species.txt.setText(t('species_count', { n, total: this.speciesTotal }));
    }

    const busy = !!this.net || this.struggling || this.leavingScene;
    const canLeave = !busy && !this.boostPending && !this.isPaused();
    if (c.backEnabled !== canLeave) {
      c.backEnabled = canLeave;
      this.backBtn.setEnabled(canLeave);
    }
    if (this.boostBtn.visible) {
      const now = Date.now();
      const active = this.state.isBoostActive(now);
      const label = active ? `${t('boost_active')} ${mmss(this.state.boostUntilMs - now)}` : t('lure_boost');
      if (label !== this.boostLabel) {
        this.boostLabel = label;
        this.boostBtn.setLabel(label);
      }
      const enabled = !active && !this.boostPending && !busy;
      const key = (enabled ? 1 : 0) + (active ? 2 : 0);
      if (c.boostKey !== key) {
        c.boostKey = key;
        this.boostBtn.setEnabled(enabled);
        if (active) this.boostBtn.setAlpha(0.9); // active: readable countdown, not greyed out
      }
    }
  }

  async requestBoost() {
    if (this.boostPending || this.state.isBoostActive(Date.now())) return;
    this.boostPending = true;
    this.sound_?.play('click');
    let ok = false;
    try {
      ok = await this.state.requestLureBoost(Date.now());
    } finally {
      this.boostPending = false;
    }
    if (ok && this.sys.isActive()) {
      this.sound_?.play('unlock');
      this.showBanner(t('boost_active'), 0xffd23f);
    }
  }

  goBack() {
    // Not mid-throw/struggle, not while paused, and not while a boost ad request is still pending.
    if (this.net || this.struggling || this.leavingScene || this.boostPending || this.isPaused()) return;
    if (this.scene.isActive('Struggle') || this.scene.isActive('CatchResult')) return; // an overlay is still open
    this.leavingScene = true;
    this.sound_?.play('click');
    this.platform?.showInterstitial('arena_switch'); // natural pause: no net in flight, no struggle
    const keys = this.scene.manager.keys;
    this.scene.start(keys.ArenaSelect ? 'ArenaSelect' : keys.Home ? 'Home' : 'Preload');
  }

  // ---------------------------------------------------------------------------------------------
  // Tutorial: shown until the first throw ever.
  buildTutorial() {
    this.tutorial = null;
    if (this.save.stats.throws > 0) return;
    const text = neonText(this, 0, 0, t('tutorial_throw'), 20, 0xffd23f).setDepth(D.banner);
    const hand = this.add.graphics().setDepth(D.banner);
    hand.fillStyle(0xffffff, 0.25);
    hand.fillCircle(0, 0, 22);
    hand.fillStyle(0xffffff, 0.9);
    hand.fillCircle(0, 0, 12);
    hand.lineStyle(3, 0xffd23f, 1);
    hand.strokeCircle(0, 0, 22);
    const trail = this.add.graphics().setDepth(D.banner - 1);
    this.tutorial = { text, hand, trail, tween: null };
  }

  layoutTutorial(L) {
    const tut = this.tutorial;
    if (!tut) return;
    tut.text.setWordWrapWidth(Math.min(L.w * 0.86, 520));
    tut.text.setFontSize(Math.round(Phaser.Math.Clamp(L.unit * 5, 17, 26)));
    const ty = L.portrait ? this.launcher.y - 150 : L.cy;
    tut.text.setPosition(L.portrait ? L.cx : Math.min(L.cx, this.launcher.x + L.w * 0.32), ty);
    // Drag back = down (portrait) or down-left (landscape); the net then flies up into the field.
    const from = { x: this.launcher.x, y: this.launcher.y };
    const to = L.portrait ? { x: from.x + 10, y: from.y + 105 } : { x: from.x - 55, y: from.y + 95 };
    tut.trail.clear();
    for (let i = 0; i <= 6; i++) {
      tut.trail.fillStyle(0xffd23f, 0.25 + i * 0.08);
      tut.trail.fillCircle(from.x + ((to.x - from.x) * i) / 6, from.y + ((to.y - from.y) * i) / 6, 3);
    }
    tut.tween?.remove();
    tut.hand.setPosition(from.x, from.y).setAlpha(1);
    tut.tween = this.tweens.add({
      targets: tut.hand,
      x: to.x,
      y: to.y,
      duration: 900,
      ease: 'Sine.easeInOut',
      hold: 250,
      repeatDelay: 450,
      repeat: -1,
      onRepeat: () => tut.hand.setPosition(from.x, from.y),
    });
  }

  hideTutorial() {
    const tut = this.tutorial;
    if (!tut) return;
    this.tutorial = null;
    tut.tween?.remove();
    this.tweens.add({
      targets: [tut.text, tut.hand, tut.trail],
      alpha: 0,
      duration: 300,
      onComplete: () => [tut.text, tut.hand, tut.trail].forEach((o) => o.destroy()),
    });
  }

  // ---------------------------------------------------------------------------------------------
  // Pause: platform pause, hidden tab or game.pause() -> dt = 0 for the whole simulation.
  bindPause() {
    const ge = this.game.events;
    this.pauseHandlers = {
      hidden: () => { this.hidden = true; },
      visible: () => { this.hidden = false; },
      pause: () => { this.gamePaused = true; },
      resume: () => { this.gamePaused = false; },
    };
    for (const [ev, fn] of Object.entries(this.pauseHandlers)) ge.on(ev, fn);
  }

  unbindPause() {
    for (const [ev, fn] of Object.entries(this.pauseHandlers)) this.game.events.off(ev, fn);
  }

  isPaused() {
    return !!this.platform?.paused || this.hidden || this.gamePaused;
  }

  // ---------------------------------------------------------------------------------------------
  // Aim and throw
  bindInput() {
    this.input.on('pointerdown', (p, over) => {
      if (over.length || this.aim || this.net || this.struggling || this.leavingScene || this.isPaused()) return;
      if (Math.hypot(p.x - this.launcher.x, p.y - this.launcher.y) > this.grabRadius) return;
      this.aim = { id: p.id, sx: p.x, sy: p.y, dx: 0, dy: 0 };
      this.aimHint.setVisible(false);
      this.loadedNet.setVisible(false);
      this.setTutorialHandVisible(false); // the real aim preview replaces the demo hand
      this.drawAim();
    });
    this.input.on('pointermove', (p) => {
      if (!this.aim || p.id !== this.aim.id) return;
      this.aim.dx = p.x - this.aim.sx;
      this.aim.dy = p.y - this.aim.sy;
      this.drawAim();
    });
    const release = (p) => {
      if (!this.aim || p.id !== this.aim.id) return;
      const { dx, dy } = this.aim;
      const throwing = Math.hypot(dx, dy) >= MIN_DRAG;
      if (throwing) this.hideTutorial(); // before cancelAim, so the demo hand doesn't reappear
      this.cancelAim();
      if (throwing) this.throwNet(dx, dy);
    };
    this.input.on('pointerup', release);
    this.input.on('pointerupoutside', release);
  }

  cancelAim() {
    this.aim = null;
    this.drawIdleBand();
    const idle = !this.net && !this.struggling;
    this.loadedNet.setVisible(idle);
    this.aimHint.setVisible(idle && this.save.stats.throws < 3 && !this.tutorial);
    this.setTutorialHandVisible(true); // aim cancelled without a throw: bring the demo back
  }

  setTutorialHandVisible(on) {
    const tut = this.tutorial;
    if (!tut) return;
    tut.hand.setVisible(on);
    tut.trail.setVisible(on);
  }

  drawAim() {
    const g = this.aimGfx;
    const { dx, dy } = this.aim;
    const len = Math.hypot(dx, dy);
    const max = TUNING.net.maxDragPx;
    const k = len > max ? max / len : 1;
    const px = this.launcher.x + dx * k;
    const py = this.launcher.y + dy * k;
    const power = Math.min(len, max) / max;
    const tip = this.launcherTips();
    g.clear();

    // Elastic bands to the pouch.
    g.lineStyle(6, NET_COLOR, 0.2);
    g.lineBetween(tip.lx, tip.ly, px, py);
    g.lineBetween(tip.rx, tip.ry, px, py);
    g.lineStyle(2.5, 0xdffcff, 1);
    g.lineBetween(tip.lx, tip.ly, px, py);
    g.lineBetween(tip.rx, tip.ry, px, py);
    // Pouch with the loaded net.
    g.fillStyle(NET_COLOR, 0.25);
    g.fillCircle(px, py, 18);
    g.lineStyle(2.5, 0xffffff, 1);
    g.strokeCircle(px, py, 12);

    if (len < MIN_DRAG) return;
    // Dotted trajectory preview: colour warms with power, dots shrink and fade along the arc.
    const vel = launchVelocity(dx, dy);
    const pts = trajectoryPoints(this.launcher, vel, PREVIEW_DOTS, PREVIEW_STEP_MS);
    const color = power > 0.85 ? 0xff2bd6 : power > 0.5 ? 0xffd23f : NET_COLOR;
    for (let i = 1; i < pts.length; i++) {
      const pt = pts[i];
      if (pt.y > this.screen.h || pt.x < 0 || pt.x > this.screen.w) break;
      const f = 1 - i / pts.length;
      // Dark halo for contrast on bright arena art, then a coloured glow and a white core.
      g.fillStyle(0x05031a, 0.45);
      g.fillCircle(pt.x, pt.y, 4.2 * f + 4.5);
      g.fillStyle(color, 0.35 + 0.35 * f);
      g.fillCircle(pt.x, pt.y, 7 * f + 5);
      g.fillStyle(0xffffff, 0.85 + 0.15 * f);
      g.fillCircle(pt.x, pt.y, 3.4 * f + 2.6);
    }
    // Landing ring at the end of the preview shows the net size.
    const last = pts[pts.length - 1];
    const r = netRadius(this.save.upgrades.net);
    g.lineStyle(6, color, 0.25);
    g.strokeCircle(last.x, last.y, r);
    g.lineStyle(2.5, color, 0.9);
    g.strokeCircle(last.x, last.y, r);
  }

  throwNet(dx, dy) {
    const vel = launchVelocity(dx, dy);
    const r = netRadius(this.save.upgrades.net);
    this.net = { ox: this.launcher.x, oy: this.launcher.y, vx: vel.vx, vy: vel.vy, t: 0, x: this.launcher.x, y: this.launcher.y, r, id: ++this.throwId };
    this.netOrigin = { x: this.launcher.x, y: this.launcher.y };
    this.netVel = vel;
    this.netImg.setVisible(true).setAlpha(1).setPosition(this.launcher.x, this.launcher.y).setDisplaySize(r * 3.2, r * 3.2);
    this.loadedNet.setVisible(false);
    this.aimHint.setVisible(false);
    this.state.onThrow();
    this.sound_?.play('throw');
    this.hideTutorial();
  }

  updateNet(dt) {
    const n = this.net;
    n.t += dt;
    const pos = netPosition(this.netOrigin, this.netVel, n.t);
    n.x = pos.x;
    n.y = pos.y;
    this.netImg.setPosition(n.x, n.y);
    this.netImg.rotation += dt * 0.009;
    const vyNow = n.vy + TUNING.net.gravity * (n.t / 1000);

    for (let i = 0; i < this.pets.length; i++) {
      const p = this.pets[i];
      if (p.mode !== 'roam' && p.mode !== 'leave') continue;
      if (hitTest(n, n.r, p)) {
        this.onHit(p);
        return;
      }
      if (p.dodgeThrow === n.id) continue;
      const ddx = p.x - n.x;
      const ddy = p.y - n.y;
      const dist = Math.hypot(ddx, ddy);
      // Each pet decides once per throw, when the net is close and still approaching.
      if (dist < n.r + p.radius + DODGE_RANGE && ddx * n.vx + ddy * vyNow > 0) {
        p.dodgeThrow = n.id;
        if (shouldDodge(p.rarity, p.glitched, this.rng)) {
          startDodge(p, n.vx, vyNow, ddx, ddy, n.r + p.radius + 45);
          this.afterimage(p);
        }
      }
    }

    const { w, h } = this.screen;
    if (n.t >= TUNING.net.flightMaxMs || n.x < -n.r || n.x > w + n.r || n.y > h + n.r) this.onMiss();
  }

  onMiss() {
    const { x, y } = this.net;
    this.net = null;
    this.sound_?.play('miss');
    this.tweens.add({
      targets: this.netImg,
      alpha: 0,
      scale: this.netImg.scale * 0.6,
      duration: 250,
      onComplete: () => this.netImg.setVisible(false),
    });
    this.sparks(x, y, 5, 30);
    this.cancelAim();
  }

  onHit(p) {
    this.net = null;
    this.struggling = true;
    this.nettedPet = p;
    p.mode = 'netted';
    p.dodgeMs = 0;
    this.sound_?.play('hit');
    this.cameras.main.shake(90, 0.004);
    this.sparks(p.x, p.y, 8, 50);
    this.wrapNetOn(p, true);
    this.time.delayedCall(HIT_TO_STRUGGLE_MS, () => this.startStruggle(p));
  }

  wrapNetOn(p, animate) {
    const size = this.petSize * 1.25;
    const scale = size / 60; // the mesh circle is 60 px wide inside the 96 px texture
    const y = p.y - this.petSize * 0.1;
    this.tweens.killTweensOf(this.netImg);
    if (!animate) {
      this.netImg.setPosition(p.x, y).setScale(scale).setAlpha(1);
      return;
    }
    this.tweens.add({ targets: this.netImg, x: p.x, y, scale, rotation: this.netImg.rotation + 1.2, duration: 160, ease: 'Back.easeOut' });
    this.tweens.add({ targets: p.img, scaleX: p.baseScale * 0.88, scaleY: p.baseScale * 1.08, duration: 110, yoyo: true, repeat: 2 });
  }

  // ---------------------------------------------------------------------------------------------
  // Struggle handoff
  startStruggle(p) {
    if (!this.sys.isActive() || this.nettedPet !== p) return;
    if (this.isPaused()) {
      // Never open the struggle during a platform pause / hidden tab; try again once play resumes.
      this.time.delayedCall(100, () => this.startStruggle(p));
      return;
    }
    if (!this.scene.manager.keys.Struggle) {
      this.fallbackCatch(p); // until Task 13
      return;
    }
    const st = this.scene.get('Struggle');
    let done = false;
    const finish = (outcome) => {
      if (done) return;
      done = true;
      st.events.off('struggle-done', onDone);
      st.events.off('shutdown', onShutdown);
      if (this.sys.isActive()) this.endStruggle(p, outcome);
    };
    const onDone = (res) => finish(res?.outcome === 'caught' ? 'caught' : 'escaped');
    // Safety net: if the overlay closes without reporting, release the pet rather than freeze the arena.
    const onShutdown = () => this.time.delayedCall(0, () => finish('escaped'));
    st.events.once('struggle-done', onDone);
    st.events.once('shutdown', onShutdown);
    this.scene.launch('Struggle', { petId: p.id, glitched: p.glitched, arenaId: this.arenaId });
  }

  // until Task 13: no Struggle scene yet, so a hit is an instant catch.
  fallbackCatch(p) {
    this.sound_?.play('catch');
    const { x, y } = p;
    this.state.onCatch(p.id, p.glitched).then((res) => {
      if (!this.sys.isActive()) return;
      this.floatText(x, y - this.petSize * 0.6, `+${res.coins} ${t('coins')}`, 0xffd23f);
      if (res.isNew) this.showBanner(`${t('new_pet')} ${p.def.name}`, RARITY_COLOR[p.rarity]);
      if (res.starsAfter > res.starsBefore) this.sound_?.play('star_up');
    });
    this.endStruggle(p, 'caught');
  }

  endStruggle(p, outcome) {
    this.struggling = false;
    this.nettedPet = null;
    const net = this.netImg;
    this.tweens.killTweensOf(net);
    if (outcome === 'caught') {
      this.ring(p.x, p.y, p.glitched ? 'glitched' : p.rarity, 1.4);
      this.sparks(p.x, p.y, 14, 90);
      this.tweens.add({ targets: net, scale: net.scale * 0.2, alpha: 0, duration: 260, onComplete: () => net.setVisible(false) });
      this.tweens.add({
        targets: p.img,
        scale: p.baseScale * 0.2,
        alpha: 0,
        duration: 260,
        ease: 'Back.easeIn',
        onComplete: () => this.removePet(p),
      });
      p.mode = 'gone';
    } else {
      // Breaks free with a burst and flees fast.
      this.sparks(p.x, p.y, 16, 110);
      this.ring(p.x, p.y, 'glitched', 1.2);
      this.tweens.add({ targets: net, scale: net.scale * 1.8, alpha: 0, duration: 300, onComplete: () => net.setVisible(false) });
      p.mode = 'roam';
      startFleeing(p, this.bounds);
    }
    this.cancelAim();
  }

  // ---------------------------------------------------------------------------------------------
  // Spawning
  spawnPet() {
    const boostActive = this.state.isBoostActive(Date.now());
    const roll = this.spawner.roll(this.simMs, { lureLevel: this.save.upgrades.lure, boostActive });
    const def = getPet(roll.petId);
    const b = this.bounds;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 10; tries++) {
      x = b.left + this.rng() * (b.right - b.left);
      y = b.top + this.rng() * (b.bottom - b.top);
      const clearOfLauncher = Math.hypot(x - this.launcher.x, y - this.launcher.y) > this.grabRadius + this.petSize;
      const clearOfPets = this.pets.every((o) => Math.hypot(o.x - x, o.y - y) > this.petSize);
      if (clearOfLauncher && clearOfPets) break;
    }
    const p = createRoamer({ x, y, rarity: def.rarity, glitched: roll.glitched, radius: this.petRadius, rng: this.rng });
    p.def = def;
    p.id = def.id;
    p.phase = this.rng() * Math.PI * 2;
    p.dodgeThrow = -1;
    p.baseScale = this.petSize / PET_TEX_SIZE;
    const rareKey = roll.glitched ? 'glitched' : def.rarity;
    p.shadow = this.add.image(x, y, 'fx_shadow').setDisplaySize(this.petSize * 0.8, this.petSize * 0.26);
    p.aura = rareKey !== 'common'
      ? this.add.image(x, y, `fx_aura_${rareKey}`).setDisplaySize(this.petSize * 1.25, this.petSize * 0.45)
      : null;
    p.img = this.add.image(x, y, petTextureKey(def.id, roll.glitched)).setScale(0);
    p.spawning = true;
    this.tweens.add({
      targets: p.img,
      scale: p.baseScale,
      duration: 340,
      ease: 'Back.easeOut',
      onComplete: () => { p.spawning = false; },
    });
    if (roll.glitched) {
      p.flicker = this.tweens.add({
        targets: p.img, alpha: 0.45, duration: 70, yoyo: true, repeat: -1, repeatDelay: 500 + this.rng() * 700,
      });
    }
    this.pets.push(p);
    this.syncPet(p, 0);

    if (rareKey !== 'common') this.ring(x, y, rareKey, def.rarity === 'legendary' || roll.glitched ? 2.2 : 1.6);
    const big = def.rarity === 'legendary' || roll.glitched;
    if (big) {
      this.sound_?.play('legendary_spawn');
      this.time.delayedCall(220, () => this.sys.isActive() && this.ring(p.x, p.y, rareKey, 2.6));
    } else if (rareKey !== 'common') {
      this.sound_?.play('rare_spawn');
    }
    if (roll.surge) {
      this.showBanner(t('rare_surge'), RARITY_COLOR[rareKey]);
    } else if (big) {
      const tag = roll.glitched ? t('glitched') : t('rarity_legendary');
      this.showBanner(`${tag}! ${def.name}`, RARITY_COLOR[rareKey]);
    }
  }

  removePet(p) {
    const i = this.pets.indexOf(p);
    if (i < 0) return;
    this.pets.splice(i, 1);
    this.tweens.killTweensOf(p.img);
    p.img.destroy();
    p.shadow.destroy();
    p.aura?.destroy();
    this.spawnTimers.push(TUNING.spawn.respawnDelayMs);
  }

  // ---------------------------------------------------------------------------------------------
  // Frame
  update(_time, delta) {
    const paused = this.isPaused();
    if (paused !== this.wasPaused) {
      this.wasPaused = paused;
      this.time.paused = paused; // scene clock too: the hit -> struggle handoff waits for resume
      if (paused) {
        this.tweens.pauseAll();
        if (this.aim) this.cancelAim();
      } else {
        this.tweens.resumeAll();
      }
    }
    this.updateHud();
    if (paused || this.struggling) return; // dt = 0: nothing in the arena advances
    const dt = Math.min(delta, MAX_DT);
    this.simMs += dt;

    for (let i = this.spawnTimers.length - 1; i >= 0; i--) {
      this.spawnTimers[i] -= dt;
      if (this.spawnTimers[i] <= 0) {
        this.spawnTimers.splice(i, 1);
        this.spawnPet();
      }
    }

    for (let i = this.pets.length - 1; i >= 0; i--) {
      const p = this.pets[i];
      if (p.mode === 'gone') continue;
      if (stepRoamer(p, dt, this.bounds, this.screen, this.rng) === 'gone') {
        this.removePet(p);
        continue;
      }
      this.syncPet(p, dt);
    }

    if (this.net) this.updateNet(dt);
  }

  syncPet(p, dt) {
    const size = this.petSize;
    p.phase += dt * 0.004 * (1 + p.speed / 90);
    const bob = Math.sin(p.phase) * size * 0.05;
    let jx = 0;
    if (p.glitched && Math.floor(this.simMs / 70) % 23 === 0) jx = 4; // glitch twitch
    p.img.setPosition(p.x + jx, p.y - size * 0.12 + bob);
    if (p.vx < -1) p.img.setFlipX(true);
    else if (p.vx > 1) p.img.setFlipX(false);
    p.shadow.setPosition(p.x, p.y + size * 0.36);
    p.aura?.setPosition(p.x, p.y + size * 0.36);
    const depth = D.pets + p.y / 100;
    p.img.setDepth(depth);
    p.shadow.setDepth(depth - 0.002);
    p.aura?.setDepth(depth - 0.001);
  }

  // ---------------------------------------------------------------------------------------------
  // FX helpers
  ring(x, y, rarityKey, size = 1.6) {
    const img = this.add.image(x, y, `fx_ring_${rarityKey}`).setDepth(D.net - 1).setScale(0.25);
    this.tweens.add({
      targets: img,
      scale: (size * this.petSize) / 128,
      alpha: 0,
      duration: 650,
      ease: 'Cubic.easeOut',
      onComplete: () => img.destroy(),
    });
  }

  sparks(x, y, count, dist) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + this.rng() * 0.5;
      const d = dist * (0.6 + this.rng() * 0.6);
      const s = this.add.image(x, y, 'fx_spark').setDepth(D.net + 1).setScale(0.8 + this.rng());
      this.tweens.add({
        targets: s,
        x: x + Math.cos(a) * d,
        y: y + Math.sin(a) * d,
        alpha: 0,
        scale: 0.2,
        duration: 420 + this.rng() * 200,
        ease: 'Cubic.easeOut',
        onComplete: () => s.destroy(),
      });
    }
  }

  afterimage(p) {
    const ghost = this.add.image(p.img.x, p.img.y, p.img.texture.key)
      .setScale(p.img.scaleX, p.img.scaleY).setFlipX(p.img.flipX).setAlpha(0.5).setDepth(p.img.depth - 0.01);
    this.tweens.add({ targets: ghost, alpha: 0, duration: 280, onComplete: () => ghost.destroy() });
  }

  floatText(x, y, str, color) {
    const txt = neonText(this, x, y, str, 20, color).setDepth(D.banner);
    this.tweens.add({ targets: txt, y: y - 60, alpha: 0, duration: 1100, ease: 'Cubic.easeOut', onComplete: () => txt.destroy() });
  }

  showBanner(str, color) {
    const L = this.L;
    if (this.banner) {
      this.tweens.killTweensOf(this.banner);
      this.banner.destroy();
    }
    const size = Phaser.Math.Clamp(L.unit * 5.5, 20, 34);
    const txt = neonText(this, L.cx, this.hudBottom + size * 1.4, str, size, color).setDepth(D.banner);
    txt.setWordWrapWidth(L.w * 0.9);
    txt.setScale(0.6);
    this.banner = txt;
    this.tweens.add({ targets: txt, scale: 1, duration: 260, ease: 'Back.easeOut' });
    this.tweens.add({
      targets: txt,
      alpha: 0,
      delay: 2400,
      duration: 450,
      onComplete: () => {
        if (this.banner === txt) this.banner = null;
        txt.destroy();
      },
    });
  }
}
