// Pure view models for the menu scenes (no Phaser): what each card / row / cell should show.
import { ARENAS } from '../data/arenas.js';
import { petsInArena } from '../data/pets.js';
import { TUNING } from '../data/tuning.js';
import { starsFor, speciesCaughtIn } from './collection.js';
import { upgradeCost, canBuyUpgrade, unlockRequirement, canUnlockArena } from './economy.js';

export const UPGRADE_TRACKS = ['net', 'strength', 'lure'];

/** One card per arena: unlocked arenas are playable; the next locked one may be unlockable now. */
export function arenaCards(save) {
  return ARENAS.map((a, i) => {
    const unlocked = i < save.unlocked;
    const req = unlockRequirement(i);
    return {
      id: a.id,
      index: i,
      nameKey: a.nameKey,
      unlocked,
      species: speciesCaughtIn(save, a.id),
      speciesTotal: petsInArena(a.id).length,
      req: unlocked ? null : req,
      isNext: !unlocked && i === save.unlocked,
      canUnlock: !unlocked && canUnlockArena(save, i),
    };
  });
}

/** One row per upgrade track: level, pips filled, next cost (null at max) and whether it is affordable. */
export function upgradeRows(save) {
  const max = TUNING.upgrades.maxLevel;
  return UPGRADE_TRACKS.map((track) => {
    const level = save.upgrades[track] ?? 0;
    const cost = upgradeCost(track, level);
    return { track, level, max, cost, isMax: cost === null, canBuy: canBuyUpgrade(save, track) };
  });
}

/** Tabs for the collection: every arena, flagged unlocked or not. */
export function collectionTabs(save) {
  return ARENAS.map((a, i) => ({ id: a.id, nameKey: a.nameKey, unlocked: i < save.unlocked }));
}

/**
 * The 8-cell grid for one arena. With `glitched`, counts and stars come from the glitched tally (gn).
 * A cell is "caught" when that tally is above zero; "known" when either tally is (so the name can show).
 */
export function collectionGrid(save, arenaId, glitched = false) {
  return petsInArena(arenaId).map((p) => {
    const e = save.caught[p.id];
    const count = e ? (glitched ? e.gn : e.n) : 0;
    const known = !!e && (e.n > 0 || e.gn > 0);
    return { id: p.id, name: p.name, rarity: p.rarity, caught: count > 0, known, count, stars: starsFor(count) };
  });
}

/** How many leaderboard rows to show, and the entries normalised (rank sorted, names never empty). */
export function leaderboardRows(entries, limit = 10) {
  if (!Array.isArray(entries)) return [];
  return entries
    .filter((e) => e && Number.isFinite(Number(e.score)))
    .map((e, i) => ({
      rank: Number.isFinite(Number(e.rank)) ? Number(e.rank) : i + 1,
      name: typeof e.name === 'string' && e.name.trim() ? e.name.trim() : '—',
      score: Math.max(0, Math.floor(Number(e.score))),
    }))
    .sort((a, b) => a.rank - b.rank)
    .slice(0, limit);
}

/** What the Leaderboard screen shows for a platform leaderboard type. */
export function leaderboardMode(type) {
  if (type === 'in_game' || type === 'native_popup' || type === 'native') return type;
  return 'not_available';
}
