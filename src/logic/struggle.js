import { TUNING } from '../data/tuning.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

export function createStruggle({ rarity, glitched = false, strengthLevel = 0, rng }) {
  const T = TUNING.struggle;
  const s = strengthLevel;
  return {
    rarity,
    glitched: !!glitched,
    rng,
    meter: T.startMeter,
    marker: 0.5,
    markerVel: 0,
    zoneCenter: 0.5,
    zoneWidth: T.zoneWidth[rarity] * (glitched ? T.glitchedZoneMul : 1) * (1 + T.strengthZonePerLevel * s),
    zoneDir: 1,
    drain: T.drainPerSec[rarity] * (glitched ? T.glitchedDrainMul : 1) * (1 - T.strengthDrainPerLevel * s),
    elapsedMs: 0,
    outcome: null,
    secondChanceUsed: false,
  };
}

export function stepStruggle(state, dtMs, holding) {
  if (!(dtMs > 0) || state.outcome) return state;
  const T = TUNING.struggle;
  const dt = dtMs / 1000;
  state.elapsedMs += dtMs;

  // Marker physics.
  state.markerVel += (holding ? T.markerAccel : -T.markerAccel) * dt;
  state.markerVel = clamp(state.markerVel, -T.markerMaxVel, T.markerMaxVel);
  state.marker += state.markerVel * dt;
  if (state.marker <= 0) { state.marker = 0; state.markerVel = 0; }
  else if (state.marker >= 1) { state.marker = 1; state.markerVel = 0; }

  // Zone movement, kept fully inside [0,1].
  if (state.rng() < T.zoneTurnChancePerSec[state.rarity] * dt) state.zoneDir *= -1;
  const half = state.zoneWidth / 2;
  const lo = half;
  const hi = 1 - half;
  state.zoneCenter += state.zoneDir * T.zoneSpeed[state.rarity] * dt;
  if (state.zoneCenter <= lo) { state.zoneCenter = lo; state.zoneDir = 1; }
  else if (state.zoneCenter >= hi) { state.zoneCenter = hi; state.zoneDir = -1; }

  // Meter.
  const inZone = Math.abs(state.marker - state.zoneCenter) <= half;
  state.meter += (inZone ? T.fillPerSec : -state.drain) * dt;
  if (state.meter >= 1) { state.meter = 1; state.outcome = 'caught'; }
  else if (state.meter <= 0 || state.elapsedMs >= T.timeLimitMs) {
    state.meter = Math.max(0, state.meter);
    state.outcome = 'escaped';
  }
  return state;
}

export function applySecondChance(state) {
  if (state.outcome !== 'escaped' || state.secondChanceUsed) return false;
  state.meter = TUNING.struggle.secondChanceMeter;
  state.elapsedMs = 0;
  state.outcome = null;
  state.secondChanceUsed = true;
  return true;
}
