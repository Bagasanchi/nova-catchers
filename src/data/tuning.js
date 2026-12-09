export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const TUNING = {
  spawn: {
    maxOnScreen: 6,
    respawnDelayMs: 1500,
    weights: { common: 70, rare: 22, epic: 6.5, legendary: 1.5 },
    lurePerLevel: { common: 0, rare: 0.15, epic: 0.25, legendary: 0.35 }, // weight *= 1 + L*k
    boostMultiplier: 3,          // applied to rare/epic/legendary while lure boost active
    boostDurationMs: 180000,
    glitchedChance: 0.005,
    rareSurgeAfterMs: 90000,     // no rare+ spawned for this long -> force one
  },
  pet: {
    speed: { common: 60, rare: 95, epic: 135, legendary: 180 },       // px/s
    turnEveryMs: { common: 2500, rare: 1800, epic: 1200, legendary: 800 },
    dodgeChance: { common: 0, rare: 0.2, epic: 0.45, legendary: 0.7 },
    glitchedSpeedMul: 1.15,
  },
  net: {
    baseRadius: 28, radiusPerLevel: 6,   // px
    maxDragPx: 160, maxSpeed: 1100,      // drag length -> launch speed, linear, clamped
    gravity: 900, flightMaxMs: 1400,
  },
  struggle: {
    timeLimitMs: 12000, startMeter: 0.3, fillPerSec: 0.35,
    zoneWidth: { common: 0.34, rare: 0.26, epic: 0.2, legendary: 0.16 },   // fraction of bar
    zoneSpeed: { common: 0.25, rare: 0.4, epic: 0.55, legendary: 0.5 },   // bar widths/s
    zoneTurnChancePerSec: { common: 0.3, rare: 0.5, epic: 0.8, legendary: 0.65 },
    drainPerSec: { common: 0.2, rare: 0.28, epic: 0.36, legendary: 0.5 },
    glitchedZoneMul: 0.9, glitchedDrainMul: 1.1,
    strengthZonePerLevel: 0.04, strengthDrainPerLevel: 0.03,  // zone *= 1+0.04s, drain *= 1-0.03s (R12 balance)
    markerAccel: 3.2, markerMaxVel: 1.2,                      // bar widths/s^2, bar widths/s
    secondChanceMeter: 0.5,
  },
  rewards: {
    coins: { common: 10, rare: 30, epic: 90, legendary: 300 },
    points: { common: 1, rare: 4, epic: 15, legendary: 60 },
    glitchedMul: 5, newSpeciesCoinMul: 2, pointsPerExtraStar: 0.1,  // points *= 1 + 0.1*(stars-1)
  },
  stars: { thresholds: [1, 3, 8, 15, 30] },  // total catches needed for star 1..5
  upgrades: {
    maxLevel: 5, growth: 2.2,
    base: { net: 100, strength: 150, lure: 200 },  // cost(level L -> L+1) = round(base * growth^L)
  },
  arenas: { unlock: [null, { coins: 1500, species: 5 }, { coins: 6000, species: 5 }, { coins: 20000, species: 5 }] },
  leaderboard: { flushEveryMs: 60000 },
  bounty: { coinMul: 3, rarities: ['common', 'rare'] },  // daily featured pet: first catch of the day pays coins x3
};
