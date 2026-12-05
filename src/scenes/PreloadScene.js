import { PETS } from '../data/pets.js';
import { ARENAS } from '../data/arenas.js';
import { generatePetTexture, petTextureKey, PET_TEX_SIZE } from '../art/petArt.js';
import { generateArenaTexture, arenaTextureKey, ARENA_TEX_SIZE } from '../art/arenaArt.js';
import { SFX_NAMES, MUSIC_IDS } from '../audio/sound.js';
import { layout, neonText, panel, neonButton, FONT, hex } from '../ui/widgets.js';
import { t } from '../i18n.js';

const TITLE = 'Nova Catchers'; // brand name, like pet names it is a proper noun and stays English
const FRAME_BUDGET_MS = 12; // generation work per frame, so the progress bar keeps moving
const RARITY_COLOR = { common: 0xb8c4d6, rare: 0x4fc3ff, epic: 0xc77dff, legendary: 0xffd23f };

const ENGINE_PCT = 8; // boot.js reported 0..8 % while the Bridge initialized and Phaser loaded
const AUDIO_WEIGHT = 0.3; // share of the bar for fetching the audio files (textures get the rest)

/**
 * Generates every procedural texture (arena backgrounds, then pets in small batches across frames) while the
 * audio files download, reporting combined progress to the platform, then routes:
 *   ?debug&gallery     -> visual QA grid of all pet textures + arena thumbnails (stays in this scene)
 *   ?debug&arena=<id>  -> 'Arena' scene with { arenaId } if registered
 *   otherwise          -> 'Home' if registered, else a simple "loading complete" placeholder.
 * The QA routes need ?debug, so a release build always goes through Home (which sends game_ready).
 * ?debug&audiodir=<path/> loads the audio files from another folder (QA fixtures).
 * Does NOT call platform.gameReady() — Home does that once it is interactive.
 */
export class PreloadScene extends Phaser.Scene {
  constructor() {
    super('Preload');
  }

  create() {
    this.platform = this.registry.get('platform');
    this.params = new URLSearchParams(window.location.search);
    this.debug = !!this.registry.get('debug');
    this.buildLoadingUi();

    // Audio downloads in parallel with texture generation; a missing file never blocks or breaks loading.
    const sound = this.registry.get('sound');
    this.audioP = 0;
    this.texP = 0;
    let audioDir;
    if (this.debug && this.params.get('audiodir')) audioDir = this.params.get('audiodir');
    const audioDone = sound?.load
      ? sound.load({ dir: audioDir, onProgress: (p) => { this.audioP = p; } }).catch(() => null)
      : Promise.resolve(null);
    audioDone.then(() => { this.audioP = 1; });

    const steps = ARENAS.map((a) => () => generateArenaTexture(this, a));
    const g = this.make.graphics({ x: 0, y: 0 }, false);
    for (let i = 0; i < PETS.length; i += 2) {
      steps.push(() => PETS.slice(i, i + 2).forEach((pet) => generatePetTexture(this, pet, g)));
    }

    const started = performance.now();
    let genMs = 0;
    let done = 0;
    const tick = () => {
      const frameStart = performance.now();
      while (done < steps.length && performance.now() - frameStart < FRAME_BUDGET_MS) steps[done++]();
      genMs += performance.now() - frameStart;
      this.texP = done / steps.length;
      this.setProgress();
      if (done < steps.length) {
        this.time.delayedCall(0, tick);
        return;
      }
      g.destroy();
      const totalMs = Math.round(performance.now() - started);
      this.registry.set('preloadMs', { total: totalMs, gen: Math.round(genMs) });
      if (this.debug) console.info(`[Preload] ${steps.length} steps, textures generated in ${Math.round(genMs)} ms (wall ${totalMs} ms)`);
      // Wait for the audio downloads (each has its own timeout), keeping the bar moving.
      const waitAudio = () => {
        this.setProgress();
        if (this.audioP < 1) this.time.delayedCall(50, waitAudio);
        else this.finish();
      };
      waitAudio();
    };
    this.setProgress();
    this.time.delayedCall(0, tick);
  }

  hasScene(key) {
    return !!this.scene.manager.keys[key];
  }

  buildLoadingUi() {
    this.loadTitle = neonText(this, 0, 0, TITLE, 40, 0x2bd4ff);
    this.loadLabel = neonText(this, 0, 0, t('loading'), 18, 0xb07bff);
    this.loadBar = this.add.graphics();
    this.progress = 0;
    this.placeLoadingUi = () => {
      const L = layout(this);
      this.loadTitle.setFontSize(Math.round(Math.max(28, L.unit * 9))).setPosition(L.cx, L.cy - L.unit * 12);
      this.loadLabel.setPosition(L.cx, L.cy + L.unit * 12);
      this.drawBar();
    };
    this.scale.on('resize', this.placeLoadingUi);
    this.events.once('shutdown', () => this.scale.off('resize', this.placeLoadingUi));
    this.placeLoadingUi();
  }

  drawBar() {
    const L = layout(this);
    const w = Math.min(L.w * 0.7, 420);
    const h = 10;
    const x = L.cx - w / 2;
    const y = L.cy;
    const g = this.loadBar;
    g.clear();
    g.lineStyle(2, 0x2bd4ff, 0.6);
    g.strokeRoundedRect(x - 4, y - h / 2 - 4, w + 8, h + 8, 9);
    const fw = Math.max(h, w * this.progress);
    for (let i = 0; i < 3; i++) {
      g.fillStyle(0x2bd4ff, 0.12 + i * 0.1);
      g.fillRoundedRect(x - 3 + i, y - h / 2 - 3 + i, fw + 6 - i * 2, h + 6 - i * 2, 7);
    }
    g.fillStyle(0xbff8ff, 1);
    g.fillRoundedRect(x, y - h / 2, fw, h, 5);
  }

  setProgress() {
    const p = this.texP * (1 - AUDIO_WEIGHT) + this.audioP * AUDIO_WEIGHT;
    if (p === this.progress) return;
    this.progress = p;
    this.drawBar();
    this.platform?.setLoadingProgress(Math.round(ENGINE_PCT + p * (100 - ENGINE_PCT)));
  }

  finish() {
    if (this.debug && this.params.has('gallery')) {
      this.clearLoadingUi();
      this.showGallery();
      return;
    }
    const arenaId = this.debug ? this.params.get('arena') : null;
    if (arenaId && ARENAS.some((a) => a.id === arenaId) && this.hasScene('Arena')) {
      this.scene.start('Arena', { arenaId });
      return;
    }
    if (this.hasScene('Home')) {
      this.scene.start('Home');
      return;
    }
    // Placeholder until the Home scene exists (ruling R4).
    this.loadBar.clear();
    this.loadLabel.setText(t('loading_complete'));
  }

  clearLoadingUi() {
    this.scale.off('resize', this.placeLoadingUi);
    this.loadTitle.destroy();
    this.loadLabel.destroy();
    this.loadBar.destroy();
  }

  // ---------------------------------------------------------------------------------------------
  // ?gallery — visual QA: every pet texture (normal + glitched) and every arena background.
  showGallery() {
    this.galleryRoot = this.add.container(0, 0);
    this.galleryScroll = 0;
    const cam = this.cameras.main;
    const clamp = () => {
      this.galleryScroll = Phaser.Math.Clamp(this.galleryScroll, 0, Math.max(0, this.galleryHeight - this.scale.height));
      cam.scrollY = this.galleryScroll;
    };
    this.input.on('wheel', (_p, _o, _dx, dy) => {
      this.galleryScroll += dy;
      clamp();
    });
    this.input.on('pointermove', (p) => {
      if (!p.isDown) return;
      this.galleryScroll -= p.y - p.prevPosition.y;
      clamp();
    });
    const rebuild = () => {
      this.galleryRoot.removeAll(true);
      this.galleryHeight = this.buildGallery(this.galleryRoot);
      clamp();
    };
    this.scale.on('resize', rebuild);
    this.events.once('shutdown', () => this.scale.off('resize', rebuild));
    rebuild();
  }

  buildGallery(root) {
    const L = layout(this);
    const pad = Math.max(10, L.unit * 3);
    const innerW = L.w - pad * 2;
    let y = pad;
    const add = (o) => {
      root.add(o);
      return o;
    };
    const small = (x, yy, str, color, size, wrap = 0) =>
      add(this.add.text(x, yy, str, {
        fontFamily: FONT, fontSize: `${size}px`, fontStyle: 'bold', color: hex(color), align: 'center',
        wordWrap: wrap ? { width: wrap } : undefined,
      }).setOrigin(0.5, 0));

    const titleSize = Math.round(Math.max(24, L.unit * 6));
    add(neonText(this, L.cx, y + titleSize * 0.6, TITLE, titleSize, 0x2bd4ff));
    y += titleSize * 1.3;
    const ms = this.registry.get('preloadMs');
    const rendererName = this.game.renderer.type === Phaser.CANVAS ? 'Canvas' : 'WebGL';
    small(L.cx, y, `${PETS.length * 2} × ${PET_TEX_SIZE}px · ${ms?.gen ?? '?'} ms / ${ms?.total ?? '?'} ms · ${rendererName}`, 0x8a93b8, 13);
    y += 26;

    // Arena background thumbnails.
    const tCols = innerW < 560 ? 2 : 4;
    const gap = 10;
    const tw = Math.min(240, (innerW - gap * (tCols - 1)) / tCols);
    const tRowW = tw * tCols + gap * (tCols - 1);
    ARENAS.forEach((arena, i) => {
      const col = i % tCols;
      const row = Math.floor(i / tCols);
      const x = L.cx - tRowW / 2 + col * (tw + gap) + tw / 2;
      const yy = y + row * (tw + gap) + tw / 2;
      add(this.add.image(x, yy, arenaTextureKey(arena.id)).setDisplaySize(tw, tw));
      const frame = add(this.add.graphics());
      frame.lineStyle(2, arena.colors.primary, 0.9);
      frame.strokeRect(x - tw / 2, yy - tw / 2, tw, tw);
      add(neonText(this, x, yy + tw / 2 - 18, t(arena.nameKey), 15, arena.colors.primary));
    });
    y += Math.ceil(ARENAS.length / tCols) * (tw + gap) + gap;

    // Audio test buttons: one per sfx file, plus music (menu, each arena, stop). Missing files play nothing.
    const sound = this.registry.get('sound');
    const bw = Math.min(150, (innerW - gap * 2) / 3);
    const bh = 36;
    const perRow = Math.max(1, Math.floor((innerW + gap) / (bw + gap)));
    const buttons = [
      ...SFX_NAMES.map((n) => [n, 0x2bd4ff, () => sound?.play(n)]),
      ...MUSIC_IDS.map((id) => [`music: ${id}`, 0xffd23f, () => sound?.startMusic(id)]),
      ['music: stop', 0xff2bd6, () => sound?.stopMusic()],
    ];
    buttons.forEach(([label, color, onClick], i) => {
      const rowW = Math.min(perRow, buttons.length - Math.floor(i / perRow) * perRow) * (bw + gap) - gap;
      const x = L.cx - rowW / 2 + (i % perRow) * (bw + gap) + bw / 2;
      add(neonButton(this, x, y + Math.floor(i / perRow) * (bh + gap) + bh / 2, label, { color, width: bw, height: bh, onClick }));
    });
    y += Math.ceil(buttons.length / perRow) * (bh + gap) + gap;

    // One section per arena: 8 normal pets then their 8 glitched twins.
    const cols = Math.max(4, Math.floor(innerW / 118));
    const cell = innerW / cols;
    const img = Math.min(128, cell * 0.86);
    const labelSize = Math.max(10, Math.min(13, Math.round(cell * 0.12)));
    const cellH = img + labelSize * 4.2 + 8; // name + up to 2 wrapped rarity lines
    for (const arena of ARENAS) {
      const pets = PETS.filter((p) => p.arena === arena.id);
      const entries = [...pets.map((p) => [p, false]), ...pets.map((p) => [p, true])];
      const rows = Math.ceil(entries.length / cols);
      const headH = 34;
      const secH = headH + rows * cellH + 8;

      // Section backdrop = the arena texture, cover-scaled and cropped.
      const bg = add(this.add.image(pad, y, arenaTextureKey(arena.id)).setOrigin(0, 0));
      const s = Math.max(innerW / ARENA_TEX_SIZE, secH / ARENA_TEX_SIZE);
      bg.setScale(s).setCrop(0, 0, innerW / s, secH / s);
      add(panel(this, pad + innerW / 2, y + secH / 2, innerW, secH, arena.colors.primary)).setAlpha(0.55);
      add(neonText(this, L.cx, y + headH / 2 + 2, t(arena.nameKey), 20, arena.colors.primary));

      entries.forEach(([pet, glitched], i) => {
        const cx = pad + (i % cols) * cell + cell / 2;
        const top = y + headH + Math.floor(i / cols) * cellH;
        const key = petTextureKey(pet.id, glitched);
        const pic = add(this.add.image(cx, top + img / 2, key).setDisplaySize(img, img));
        pic.setInteractive().on('pointerup', (p) => p.getDistance() < 8 && this.zoomPet(key));
        small(cx, top + img + 2, pet.name, 0xe8ecff, labelSize);
        const rarity = t(`rarity_${pet.rarity}`) + (glitched ? ` · ${t('glitched')}` : '');
        small(cx, top + img + 2 + labelSize * 1.35, rarity, glitched ? 0xff2bd6 : RARITY_COLOR[pet.rarity], labelSize, cell - 6);
      });
      y += secH + gap;
    }
    return y + pad;
  }

  // Tap a pet in the gallery to inspect its texture at full-screen size; tap again to close.
  zoomPet(key) {
    const L = layout(this);
    const y = L.cy + this.cameras.main.scrollY;
    const size = Math.min(L.w, L.h) * 0.9;
    const shade = this.add.rectangle(L.cx, y, L.w, L.h, 0x020106, 0.92).setInteractive();
    const big = this.add.image(L.cx, y, key).setDisplaySize(size, size);
    shade.on('pointerup', () => {
      shade.destroy();
      big.destroy();
    });
  }
}
