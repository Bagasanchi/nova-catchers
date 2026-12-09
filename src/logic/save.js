import { TUNING } from '../data/tuning.js';
import { PETS } from '../data/pets.js';
import { ARENAS } from '../data/arenas.js';

const SAVE_VERSION = 1;
const UPGRADE_KEYS = ['net', 'strength', 'lure'];
const STAT_KEYS = ['throws', 'catches', 'escapes'];
const PET_IDS = new Set(PETS.map((p) => p.id));

export function defaultSave() {
  return {
    version: SAVE_VERSION,
    coins: 0,
    points: 0,
    pendingPoints: 0,
    upgrades: { net: 0, strength: 0, lure: 0 },
    unlocked: 1,
    caught: {},
    settings: { music: true, sfx: true },
    stats: { throws: 0, catches: 0, escapes: 0 },
    bountyDay: '', // local day (YYYY-MM-DD) the daily bounty was last claimed
  };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function count(v, fallback = 0) {
  return typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : fallback;
}

function clampInt(v, min, max, fallback) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(v)));
}

// Never throws: corrupt, partial or old saves are merged onto defaults. Accepts the JSON string or an
// already-parsed object (the Bridge's local mock storage hands back parsed JSON).
export function parseSave(json) {
  const save = defaultSave();
  let raw;
  try {
    raw = typeof json === 'string' ? JSON.parse(json) : json;
  } catch {
    return save;
  }
  if (!isObj(raw)) return save;

  save.coins = count(raw.coins);
  save.points = count(raw.points);
  save.pendingPoints = count(raw.pendingPoints);
  save.unlocked = clampInt(raw.unlocked, 1, ARENAS.length, 1);

  if (isObj(raw.upgrades)) {
    for (const k of UPGRADE_KEYS) save.upgrades[k] = clampInt(raw.upgrades[k], 0, TUNING.upgrades.maxLevel, 0);
  }
  if (isObj(raw.caught)) {
    for (const [id, e] of Object.entries(raw.caught)) {
      if (!PET_IDS.has(id) || !isObj(e)) continue;
      const n = count(e.n, -1);
      if (n < 0) continue;
      save.caught[id] = { n, gn: count(e.gn) };
    }
  }
  if (isObj(raw.settings)) {
    if (typeof raw.settings.music === 'boolean') save.settings.music = raw.settings.music;
    if (typeof raw.settings.sfx === 'boolean') save.settings.sfx = raw.settings.sfx;
  }
  if (typeof raw.bountyDay === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.bountyDay)) save.bountyDay = raw.bountyDay;
  if (isObj(raw.stats)) {
    for (const k of STAT_KEYS) save.stats[k] = count(raw.stats[k]);
  }
  return save;
}

export function serializeSave(save) {
  return JSON.stringify(save);
}
