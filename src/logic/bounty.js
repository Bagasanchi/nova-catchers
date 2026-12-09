import { PETS } from '../data/pets.js';
import { ARENAS } from '../data/arenas.js';
import { TUNING } from '../data/tuning.js';

// Daily bounty: one featured pet per local calendar day pays extra coins on its first catch that day.
// The pick depends only on the day and how many arenas are unlocked, so it needs no network or saved roll.

/** Local calendar day as YYYY-MM-DD. */
export function dayKey(ms) {
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function hash(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Today's bounty pet, drawn from the bounty rarities of the unlocked arenas. */
export function bountyPet(day, unlocked) {
  const arenas = new Set(ARENAS.slice(0, Math.max(1, unlocked)).map((a) => a.id));
  const pool = PETS.filter((p) => arenas.has(p.arena) && TUNING.bounty.rarities.includes(p.rarity));
  return pool[hash(day) % pool.length];
}

/** { pet, claimed } for the save on the given day. */
export function bountyStatus(save, day) {
  return { pet: bountyPet(day, save.unlocked), claimed: save.bountyDay === day };
}

/** Coin multiplier for this catch, and marks the bounty claimed when it applies. Glitched catches count too. */
export function claimBounty(save, petId, day) {
  const { pet, claimed } = bountyStatus(save, day);
  if (claimed || pet.id !== petId) return 1;
  save.bountyDay = day;
  return TUNING.bounty.coinMul;
}
