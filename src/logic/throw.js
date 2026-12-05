import { TUNING } from '../data/tuning.js';

const N = TUNING.net;

// Slingshot: net flies opposite to the drag vector.
export function launchVelocity(dragDx, dragDy) {
  const len = Math.hypot(dragDx, dragDy);
  if (len === 0) return { vx: 0, vy: 0 };
  const speed = (Math.min(len, N.maxDragPx) / N.maxDragPx) * N.maxSpeed;
  return { vx: (-dragDx / len) * speed + 0, vy: (-dragDy / len) * speed + 0 };
}

export function netPosition(origin, vel, tMs) {
  const t = tMs / 1000;
  return {
    x: origin.x + vel.vx * t,
    y: origin.y + vel.vy * t + 0.5 * N.gravity * t * t,
  };
}

export function trajectoryPoints(origin, vel, count = 12, stepMs = 80) {
  const pts = [];
  for (let i = 0; i < count; i++) pts.push(netPosition(origin, vel, i * stepMs));
  return pts;
}

export function netRadius(netLevel) {
  return N.baseRadius + N.radiusPerLevel * netLevel;
}

export function hitTest(netPos, radius, pet) {
  return Math.hypot(netPos.x - pet.x, netPos.y - pet.y) <= radius + pet.radius;
}

export function shouldDodge(rarity, glitched, rng) {
  const chance = TUNING.pet.dodgeChance[glitched ? 'legendary' : rarity];
  return rng() < chance;
}
