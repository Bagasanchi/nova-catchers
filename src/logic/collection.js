import { TUNING } from '../data/tuning.js';
import { petsInArena } from '../data/pets.js';

export function starsFor(count) {
  return TUNING.stars.thresholds.filter((t) => t <= count).length;
}

export function recordCatch(save, petId, glitched) {
  if (!save.caught[petId]) save.caught[petId] = { n: 0, gn: 0 };
  const entry = save.caught[petId];
  const isNew = entry.n === 0 && entry.gn === 0;
  const key = glitched ? 'gn' : 'n';
  const starsBefore = starsFor(entry[key]);
  entry[key] += 1;
  return { isNew, starsBefore, starsAfter: starsFor(entry[key]) };
}

export function speciesCaughtIn(save, arenaId) {
  return petsInArena(arenaId).filter((p) => {
    const e = save.caught[p.id];
    return e && (e.n > 0 || e.gn > 0);
  }).length;
}
