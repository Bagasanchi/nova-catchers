import test from 'node:test';
import assert from 'node:assert/strict';
import { launchVelocity, netPosition, trajectoryPoints, netRadius, hitTest, shouldDodge } from '../src/logic/throw.js';

test('launchVelocity opposes drag, scales and clamps', () => {
  assert.deepEqual(launchVelocity(-160, 0), { vx: 1100, vy: 0 });
  assert.deepEqual(launchVelocity(-320, 0), { vx: 1100, vy: 0 });
  assert.deepEqual(launchVelocity(0, 0), { vx: 0, vy: 0 });
  assert.deepEqual(launchVelocity(80, 0), { vx: -550, vy: 0 });
});

test('netPosition applies gravity', () => {
  assert.deepEqual(netPosition({ x: 0, y: 0 }, { vx: 100, vy: 0 }, 1000), { x: 100, y: 450 });
});

test('trajectoryPoints returns count points', () => {
  const pts = trajectoryPoints({ x: 0, y: 0 }, { vx: 100, vy: 0 });
  assert.equal(pts.length, 12);
  assert.deepEqual(pts[1], netPosition({ x: 0, y: 0 }, { vx: 100, vy: 0 }, 80));
  assert.equal(trajectoryPoints({ x: 0, y: 0 }, { vx: 1, vy: 1 }, 3, 10).length, 3);
});

test('netRadius', () => {
  assert.equal(netRadius(0), 28);
  assert.equal(netRadius(5), 58);
});

test('hitTest', () => {
  const pet = { x: 100, y: 0, radius: 20 };
  assert.equal(hitTest({ x: 52, y: 0 }, 28, pet), true);
  assert.equal(hitTest({ x: 51, y: 0 }, 28, pet), false);
});

test('shouldDodge', () => {
  assert.equal(shouldDodge('common', false, () => 0), false);
  assert.equal(shouldDodge('legendary', false, () => 0.69), true);
  assert.equal(shouldDodge('legendary', false, () => 0.71), false);
  assert.equal(shouldDodge('common', true, () => 0.69), true);
});
