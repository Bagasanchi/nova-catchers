import { TUNING } from '../data/tuning.js';
import { ARENAS } from '../data/arenas.js';
import { speciesCaughtIn } from './collection.js';

export function catchReward(pet, glitched, { isNew, stars }) {
  const r = TUNING.rewards;
  const gMul = glitched ? r.glitchedMul : 1;
  const coins = r.coins[pet.rarity] * gMul * (isNew ? r.newSpeciesCoinMul : 1);
  const points = Math.round(r.points[pet.rarity] * gMul * (1 + r.pointsPerExtraStar * (stars - 1)));
  return { coins, points };
}

export function upgradeCost(track, level) {
  const u = TUNING.upgrades;
  if (level >= u.maxLevel) return null;
  return Math.round(u.base[track] * Math.pow(u.growth, level));
}

export function canBuyUpgrade(save, track) {
  const cost = upgradeCost(track, save.upgrades[track]);
  return cost !== null && save.coins >= cost;
}

export function buyUpgrade(save, track) {
  if (!canBuyUpgrade(save, track)) return false;
  save.coins -= upgradeCost(track, save.upgrades[track]);
  save.upgrades[track] += 1;
  return true;
}

export function unlockRequirement(arenaIndex) {
  return TUNING.arenas.unlock[arenaIndex] ?? null;
}

export function canUnlockArena(save, arenaIndex) {
  const req = unlockRequirement(arenaIndex);
  if (!req || arenaIndex !== save.unlocked) return false;
  return save.coins >= req.coins && speciesCaughtIn(save, ARENAS[arenaIndex - 1].id) >= req.species;
}

export function unlockArena(save, arenaIndex) {
  if (!canUnlockArena(save, arenaIndex)) return false;
  save.coins -= unlockRequirement(arenaIndex).coins;
  save.unlocked = arenaIndex + 1;
  return true;
}
