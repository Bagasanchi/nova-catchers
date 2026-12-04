import test from 'node:test';
import assert from 'node:assert/strict';
import {
  petLifetimeMs, petSpeed, nextTurnMs, clampToBounds, createRoamer, stepRoamer,
  startLeaving, startFleeing, dodgeDirection, startDodge, DODGE_MS, TURN_JITTER,
} from '../src/logic/roam.js';
import { TUNING } from '../src/data/tuning.js';
import { createRng } from '../src/logic/rng.js';

const B = { left: 50, top: 100, right: 350, bottom: 600 };
const SCREEN = { w: 400, h: 800 };

test('lifetime: common 25 s, rare+ and glitched 18 s', () => {
  assert.equal(petLifetimeMs('common', false), 25000);
  assert.equal(petLifetimeMs('common', true), 18000);
  for (const r of ['rare', 'epic', 'legendary']) assert.equal(petLifetimeMs(r, false), 18000);
});

test('speed follows rarity and the glitched multiplier', () => {
  assert.equal(petSpeed('rare', false), TUNING.pet.speed.rare);
  assert.ok(Math.abs(petSpeed('epic', true) - TUNING.pet.speed.epic * TUNING.pet.glitchedSpeedMul) < 1e-9);
  assert.ok(petSpeed('legendary') > petSpeed('epic') && petSpeed('epic') > petSpeed('rare') && petSpeed('rare') > petSpeed('common'));
});

test('turn interval stays within the jitter band', () => {
  const base = TUNING.pet.turnEveryMs.rare;
  assert.equal(nextTurnMs('rare', () => 0), base * (1 - TURN_JITTER));
  assert.ok(Math.abs(nextTurnMs('rare', () => 0.999999) - base * (1 + TURN_JITTER)) < 1);
});

test('clampToBounds', () => {
  assert.deepEqual(clampToBounds({ x: 0, y: 900 }, B), { x: 50, y: 600 });
  assert.deepEqual(clampToBounds({ x: 200, y: 300 }, B), { x: 200, y: 300 });
});

test('a roaming pet never leaves the bounds over a long walk', () => {
  const rng = createRng(7);
  const p = createRoamer({ x: 200, y: 300, rarity: 'legendary', radius: 20, rng });
  p.lifeMs = Infinity;
  for (let i = 0; i < 5000; i++) {
    stepRoamer(p, 33, B, SCREEN, rng);
    assert.ok(p.x >= B.left && p.x <= B.right && p.y >= B.top && p.y <= B.bottom, `step ${i}: ${p.x},${p.y}`);
  }
});

test('dt 0 changes nothing (pause)', () => {
  const rng = createRng(1);
  const p = createRoamer({ x: 200, y: 300, rarity: 'common', radius: 20, rng });
  const before = { ...p };
  stepRoamer(p, 0, B, SCREEN, rng);
  assert.deepEqual(p, before);
});

test('netted pets neither move nor age', () => {
  const rng = createRng(2);
  const p = createRoamer({ x: 200, y: 300, rarity: 'common', radius: 20, rng });
  p.mode = 'netted';
  for (let i = 0; i < 2000; i++) assert.equal(stepRoamer(p, 50, B, SCREEN, rng), 'ok');
  assert.equal(p.x, 200);
  assert.equal(p.age, 0);
});

test('after its lifetime a pet walks off-screen and reports gone', () => {
  const rng = createRng(3);
  const p = createRoamer({ x: 200, y: 300, rarity: 'rare', radius: 20, rng });
  let t = 0;
  let res = 'ok';
  while (res === 'ok' && t < 40000) {
    res = stepRoamer(p, 50, B, SCREEN, rng);
    t += 50;
  }
  assert.equal(res, 'gone');
  assert.ok(t >= 18000 && t < 22000, `gone at ${t}`);
});

test('leaving heads for the nearest side; fleeing is faster', () => {
  const rng = createRng(4);
  const a = createRoamer({ x: 80, y: 300, rarity: 'common', radius: 20, rng });
  startLeaving(a, B);
  assert.equal(a.mode, 'leave');
  assert.ok(a.vx < 0);
  const b = createRoamer({ x: 300, y: 300, rarity: 'common', radius: 20, rng });
  startFleeing(b, B);
  assert.equal(b.mode, 'flee');
  assert.ok(b.vx > Math.abs(a.vx));
  // startLeaving does not override a non-roaming mode
  b.mode = 'netted';
  startLeaving(b, B);
  assert.equal(b.mode, 'netted');
});

test('dodge direction is perpendicular to the net and away from its line', () => {
  const d = dodgeDirection(100, 0, 0, 10); // net flying right, pet below its line
  assert.ok(Math.abs(d.x) < 1e-9 && d.y === 1);
  const u = dodgeDirection(100, 0, 0, -10);
  assert.ok(Math.abs(u.x) < 1e-9 && u.y === -1);
  const k = dodgeDirection(3, 4, 1, 1);
  assert.ok(Math.abs(k.x * 3 + k.y * 4) < 1e-9);
  assert.ok(Math.abs(Math.hypot(k.x, k.y) - 1) < 1e-9);
});

test('a dodge moves the pet sideways by the requested distance', () => {
  const rng = createRng(5);
  const p = createRoamer({ x: 200, y: 300, rarity: 'epic', radius: 20, rng });
  p.vx = 0;
  p.vy = 0;
  p.turnIn = 1e9;
  startDodge(p, 0, -500, 10, 0, 60); // net flying up, pet to its right
  for (let t = 0; t < DODGE_MS + 100; t += 20) stepRoamer(p, 20, B, SCREEN, rng);
  assert.ok(Math.abs(p.x - 260) < 1e-6, `x=${p.x}`);
  assert.ok(Math.abs(p.y - 300) < 1e-6);
});
