// Audio file manifest. The game ships recorded/produced audio files from the repo's audio/ folder
// (see audio/README.md); nothing is synthesised in code. No Phaser import, so Node tests and tools/pack.mjs use it.

export const SFX_NAMES = [
  'throw', 'hit', 'miss', 'struggle_tick', 'catch', 'escape',
  'rare_spawn', 'legendary_spawn', 'star_up', 'click', 'unlock',
];
export const MUSIC_IDS = ['menu', 'ember', 'tide', 'storm', 'void'];

export const AUDIO_DIR = 'audio/';
/** Tried in this order; .mp3 is required, .ogg is an optional alternative. */
export const AUDIO_EXTS = ['mp3', 'ogg'];

export const musicKey = (id) => `music_${id}`;

/** Every audio asset: { key, kind: 'music' | 'sfx', id, base } where base is the file name without extension. */
export const AUDIO_MANIFEST = [
  ...MUSIC_IDS.map((id) => ({ key: musicKey(id), kind: 'music', id, base: musicKey(id) })),
  ...SFX_NAMES.map((name) => ({ key: name, kind: 'sfx', id: name, base: name })),
];

/** Candidate URLs for one asset, in preference order. */
export const audioUrls = (entry, dir = AUDIO_DIR) => AUDIO_EXTS.map((ext) => `${dir}${entry.base}.${ext}`);

/** The file names that must exist in audio/ for a release (one .mp3 per asset). */
export const REQUIRED_AUDIO_FILES = AUDIO_MANIFEST.map((e) => `${e.base}.mp3`);
