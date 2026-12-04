import { TUNING, RARITIES } from '../data/tuning.js';
import { petsInArena } from '../data/pets.js';

const RARE_PLUS = RARITIES.filter((r) => r !== 'common');

// weight = base * (1 + lureLevel * perLevel); boost multiplies rare/epic/legendary only.
export function rarityWeights(lureLevel, boostActive) {
  const { weights, lurePerLevel, boostMultiplier } = TUNING.spawn;
  const out = {};
  for (const r of RARITIES) {
    let w = weights[r] * (1 + lureLevel * lurePerLevel[r]);
    if (boostActive && r !== 'common') w *= boostMultiplier;
    out[r] = w;
  }
  return out;
}

function pickWeighted(keys, weights, u) {
  let total = 0;
  for (const k of keys) total += weights[k];
  let t = u * total;
  for (const k of keys) {
    t -= weights[k];
    if (t < 0) return k;
  }
  return keys[keys.length - 1];
}

export function createSpawner({ arenaId, rng }) {
  const pets = petsInArena(arenaId);
  let lastRarePlusMs = null;

  return {
    // rng draw order is fixed: 1) rarity, 2) species, 3) glitched.
    roll(nowMs, { lureLevel = 0, boostActive = false } = {}) {
      if (lastRarePlusMs === null) lastRarePlusMs = nowMs;
      const surge = nowMs - lastRarePlusMs >= TUNING.spawn.rareSurgeAfterMs;
      const w = rarityWeights(lureLevel, boostActive);
      const rarity = pickWeighted(surge ? RARE_PLUS : RARITIES, w, rng());
      const pool = pets.filter((p) => p.rarity === rarity);
      const pet = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
      const glitched = rng() < TUNING.spawn.glitchedChance;
      if (rarity !== 'common') lastRarePlusMs = nowMs;
      const result = { petId: pet.id, glitched };
      if (surge) result.surge = true;
      return result;
    },
  };
}
