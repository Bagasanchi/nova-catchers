import { MenuScene, cardFrame, label, drawLock, GOLD, MINT, DIM } from '../ui/menu.js';
import { neonText, neonButton, playIcon } from '../ui/widgets.js';
import { arenaTextureKey, ARENA_TEX_SIZE } from '../art/arenaArt.js';
import { ARENAS } from '../data/arenas.js';
import { arenaCards } from '../logic/menus.js';
import { t, getLang } from '../i18n.js';

/**
 * Arena picker: 4 cards (2x2 in portrait, a row in landscape). Unlocked cards enter the arena (interstitial
 * 'arena_switch' first); the next locked one has an Unlock button. The last-played arena (registry
 * 'lastArena') is highlighted. No interstitial on arrival: the Arena's Back already showed one.
 */
export class ArenaSelectScene extends MenuScene {
  constructor() {
    super('ArenaSelect');
  }

  init_() {
    this.busy = false; // an unlock still in flight from an earlier visit must not block this one
  }

  onBack() {
    this.go('Home', undefined, { interstitial: true });
  }

  enter(arenaId) {
    this.registry.set('lastArena', arenaId);
    this.go('Arena', { arenaId }, { interstitial: true });
  }

  async unlock(index) {
    if (this.busy) return;
    this.busy = true;
    const ok = await this.state.unlockArena(index);
    this.busy = false;
    if (!this.sys.isActive()) return;
    if (ok) {
      this.sound_?.play('unlock');
      this.justUnlocked = ARENAS[index].id;
      this.registry.set('lastArena', ARENAS[index].id);
    }
    this.rebuild();
  }

  build(L) {
    const cards = arenaCards(this.save);
    const last = this.registry.get('lastArena');
    const selected = cards.find((c) => c.id === last && c.unlocked)?.id ?? cards.filter((c) => c.unlocked).pop().id;

    const pad = Math.max(10, L.unit * 2.5);
    const top = this.header(L, t('choose_arena'), { chipKind: 'coins', chipValue: this.save.coins });
    const cols = L.portrait ? 2 : 4;
    const rows = Math.ceil(cards.length / cols);
    const gap = Math.max(10, L.unit * 2.2);
    const availW = L.w - pad * 2;
    const availH = L.h - top - pad;
    const cw = Math.min((availW - gap * (cols - 1)) / cols, 300);
    const ch = Math.min((availH - gap * (rows - 1)) / rows, cw * 1.75, 440);
    const gridW = cols * cw + (cols - 1) * gap;
    const gridH = rows * ch + (rows - 1) * gap;
    const x0 = L.cx - gridW / 2 + cw / 2;
    const y0 = top + Math.max(0, (availH - gridH) / 2) + ch / 2;

    // Focus order: selected card first, then the rest.
    const order = [...cards].sort((a, b) => (b.id === selected) - (a.id === selected));
    for (const card of order) {
      const i = card.index;
      this.buildCard(card, x0 + (i % cols) * (cw + gap), y0 + Math.floor(i / cols) * (ch + gap), cw, ch, card.id === selected);
    }
  }

  buildCard(card, x, y, w, h, selected) {
    const arena = ARENAS[card.index];
    const color = arena.colors.primary;
    const c = this.add.container(x, y);
    this.put(c);

    // Arena art, cover-cropped to the top part of the card.
    const thumbH = h * 0.5;
    const s = Math.max(w / ARENA_TEX_SIZE, thumbH / ARENA_TEX_SIZE) * 1.15;
    const thumb = this.add.image(-w / 2, -h / 2, arenaTextureKey(arena.id)).setOrigin(0, 0).setScale(s);
    const cropW = w / s;
    const cropH = thumbH / s;
    thumb.setCrop((ARENA_TEX_SIZE - cropW) / 2, ARENA_TEX_SIZE * 0.32, cropW, cropH);
    thumb.setPosition(-w / 2 - ((ARENA_TEX_SIZE - cropW) / 2) * s, -h / 2 - ARENA_TEX_SIZE * 0.32 * s);
    const frame = this.add.graphics();
    const back = this.add.graphics();
    back.fillStyle(0x07051a, 0.9).fillRoundedRect(-w / 2, -h / 2, w, h, 14);
    cardFrame(frame, 0, 0, w, h, card.unlocked ? color : DIM, { glow: selected ? 1.8 : 0.8, fill: 0 });
    c.add([back, thumb, frame]);
    // Fade from the art into the card body.
    const fade = this.add.graphics();
    for (let i = 0; i < 12; i++) {
      fade.fillStyle(0x07051a, (i / 12) * 0.9);
      fade.fillRect(-w / 2 + 2, -h / 2 + thumbH * (0.55 + i * 0.0375), w - 4, thumbH * 0.04);
    }
    c.add(fade);
    if (selected) {
      this.tweens.add({ targets: frame, alpha: 0.55, duration: 800, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
    }

    const nameSize = Math.round(Math.max(15, Math.min(24, w * 0.085)));
    const nameY = -h / 2 + thumbH + nameSize * 0.5;
    const name = neonText(this, 0, nameY, t(arena.nameKey), nameSize, card.unlocked ? color : DIM);
    name.setWordWrapWidth(w - 12, true);
    c.add(name);
    const bh = Math.round(Math.max(38, Math.min(48, h * 0.13)));
    const btnY = h / 2 - bh / 2 - Math.max(10, h * 0.04);
    const small = Math.round(Math.max(12, Math.min(16, w * 0.06)));
    const infoY = (nameY + name.height / 2 + btnY - bh / 2) / 2;

    if (card.unlocked) {
      const bounty = this.state?.bounty?.();
      const hasBounty = bounty && bounty.pet.arena === arena.id;
      const speciesY = hasBounty ? infoY - small * 0.75 : infoY;
      c.add(label(this, 0, speciesY, t('species_count', { n: card.species, total: card.speciesTotal }), small, 0xd8def8));
      if (hasBounty) {
        const txt = bounty.claimed ? t('bounty_done') : t('bounty_card', { name: bounty.pet.name });
        c.add(label(this, 0, infoY + small * 0.75, txt, small, bounty.claimed ? 0x8a90b8 : GOLD, { wrap: w - 16 }));
      }
      const btn = neonButton(this, 0, btnY, t('play'), {
        color: selected ? GOLD : color, width: w * 0.78, height: bh, icon: playIcon, onClick: () => this.enter(card.id),
      });
      c.add(btn);
      // The whole card is a tap target too.
      back.setInteractive(new Phaser.Geom.Rectangle(-w / 2, -h / 2, w, h), Phaser.Geom.Rectangle.Contains);
      back.input.cursor = 'pointer';
      back.on('pointerup', () => this.enter(card.id));
      if (this.justUnlocked === card.id) {
        this.justUnlocked = null;
        c.setScale(0.85);
        this.tweens.add({ targets: c, scale: 1, duration: 420, ease: 'Back.easeOut' });
      }
    } else {
      thumb.setAlpha(0.35);
      const lock = this.add.graphics();
      drawLock(lock, 0, -h / 2 + thumbH * 0.45, Math.min(26, w * 0.1), card.isNext ? 0xd8def8 : 0x8a90b8);
      c.add(lock);
      const req = card.req;
      const reqTxt = req ? t('unlock_req', { coins: req.coins.toLocaleString(getLang()), species: req.species }) : t('locked');
      c.add(label(this, 0, infoY, reqTxt, small, card.isNext ? 0xd8def8 : 0x8a90b8, { wrap: w - 16 }));
      if (card.isNext) {
        const btn = neonButton(this, 0, btnY, t('unlock'), {
          color: MINT, width: w * 0.78, height: bh, onClick: () => this.unlock(card.index),
        });
        btn.setEnabled(card.canUnlock);
        c.add(btn);
      } else {
        c.add(label(this, 0, btnY, t('locked'), small, 0x6a7098));
      }
    }
  }
}
