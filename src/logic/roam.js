// Pet movement on the arena floor: wandering, turning, lifetime, leaving, fleeing and dodging.
// Pure (no Phaser): the scene owns sprites and copies x/y from these plain "roamer" objects.
import { TUNING } from '../data/tuning.js';

const P = TUNING.pet;

// Ruling R9: pets wander off after a while so the spawner keeps rolling.
export const LIFETIME_MS = { common: 25000, other: 18000 };
export const TURN_JITTER = 0.3; // turn interval = base * (1 ± 0.3)
export const LEAVE_SPEED_MUL = 1.4;
export const FLEE_SPEED_MUL = 3;
export const DODGE_MS = 200;

export function petLifetimeMs(rarity, glitched) {
  return rarity === 'common' && !glitched ? LIFETIME_MS.common : LIFETIME_MS.other;
}

export function petSpeed(rarity, glitched) {
  return P.speed[rarity] * (glitched ? P.glitchedSpeedMul : 1);
}

export function nextTurnMs(rarity, rng) {
  return P.turnEveryMs[rarity] * (1 - TURN_JITTER + 2 * TURN_JITTER * rng());
}

/** bounds: { left, top, right, bottom } — the area the pet's centre may roam in. */
export function clampToBounds(p, b) {
  if (p.x < b.left) p.x = b.left;
  else if (p.x > b.right) p.x = b.right;
  if (p.y < b.top) p.y = b.top;
  else if (p.y > b.bottom) p.y = b.bottom;
  return p;
}

function setHeading(p, angle, speed) {
  p.vx = Math.cos(angle) * speed;
  p.vy = Math.sin(angle) * speed;
}

export function createRoamer({ x, y, rarity, glitched = false, radius, rng }) {
  const p = {
    x, y, vx: 0, vy: 0, radius, rarity, glitched,
    speed: petSpeed(rarity, glitched),
    mode: 'roam', // roam | leave | flee | netted
    age: 0,
    lifeMs: petLifetimeMs(rarity, glitched),
    turnIn: nextTurnMs(rarity, rng),
    dodgeMs: 0, dvx: 0, dvy: 0,
  };
  setHeading(p, rng() * Math.PI * 2, p.speed);
  return p;
}

// Head for the nearest side edge, faster than roaming. Used for lifetime expiry and escapes.
function exitTowardsSide(p, b, mul) {
  const goLeft = p.x - b.left < b.right - p.x;
  const s = p.speed * mul;
  p.vx = goLeft ? -s : s;
  p.vy = p.vy * 0.25;
}

export function startLeaving(p, b) {
  if (p.mode !== 'roam') return;
  p.mode = 'leave';
  exitTowardsSide(p, b, LEAVE_SPEED_MUL);
}

export function startFleeing(p, b) {
  p.mode = 'flee';
  p.dodgeMs = 0;
  exitTowardsSide(p, b, FLEE_SPEED_MUL);
}

/** Unit vector perpendicular to the net's flight, on the side away from the net's line. */
export function dodgeDirection(netVx, netVy, dx, dy) {
  const len = Math.hypot(netVx, netVy) || 1;
  let px = -netVy / len;
  let py = netVx / len;
  if (px * dx + py * dy < 0) {
    px = -px;
    py = -py;
  }
  return { x: px, y: py };
}

/** Sidestep `distance` px over DODGE_MS, perpendicular to the net's velocity. */
export function startDodge(p, netVx, netVy, dx, dy, distance) {
  const d = dodgeDirection(netVx, netVy, dx, dy);
  const v = distance / (DODGE_MS / 1000);
  p.dodgeMs = DODGE_MS;
  p.dvx = d.x * v;
  p.dvy = d.y * v;
}

/**
 * Advance one roamer by dtMs. `screen` = { w, h }. Returns 'gone' once a leaving/fleeing pet is
 * fully off-screen, else 'ok'. dt = 0 (paused) changes nothing. Netted pets never move or age.
 */
export function stepRoamer(p, dtMs, b, screen, rng) {
  if (dtMs <= 0 || p.mode === 'netted') return 'ok';
  const dt = dtMs / 1000;

  if (p.mode === 'roam') {
    p.age += dtMs;
    if (p.age >= p.lifeMs) {
      startLeaving(p, b);
    } else {
      p.turnIn -= dtMs;
      if (p.turnIn <= 0) {
        p.turnIn = nextTurnMs(p.rarity, rng);
        setHeading(p, rng() * Math.PI * 2, p.speed);
      }
    }
  }

  p.x += p.vx * dt;
  p.y += p.vy * dt;
  if (p.dodgeMs > 0) {
    const d = Math.min(dtMs, p.dodgeMs) / 1000;
    p.x += p.dvx * d;
    p.y += p.dvy * d;
    p.dodgeMs -= dtMs;
  }

  if (p.mode === 'roam') {
    // Bounce off the play bounds.
    if (p.x < b.left || p.x > b.right) p.vx = p.x < b.left ? Math.abs(p.vx) : -Math.abs(p.vx);
    if (p.y < b.top || p.y > b.bottom) p.vy = p.y < b.top ? Math.abs(p.vy) : -Math.abs(p.vy);
    clampToBounds(p, b);
    return 'ok';
  }

  // leave / flee: keep vertically inside the bounds, exit sideways.
  if (p.y < b.top) p.y = b.top;
  else if (p.y > b.bottom) p.y = b.bottom;
  const m = p.radius * 2;
  return p.x < -m || p.x > screen.w + m ? 'gone' : 'ok';
}
