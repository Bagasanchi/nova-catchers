import test from 'node:test';
import assert from 'node:assert/strict';
import { acceptsKeys } from '../src/logic/focus.js';

const ORDER = ['Preload', 'Home', 'Arena', 'Struggle', 'CatchResult'];
const activeSet = (...keys) => (k) => keys.includes(k);

test('the top running scene accepts keys', () => {
  assert.equal(acceptsKeys(ORDER, activeSet('Arena'), 'Arena'), true);
  assert.equal(acceptsKeys(ORDER, activeSet('Arena', 'CatchResult'), 'CatchResult'), true);
});

test('a scene under a running overlay ignores keys', () => {
  assert.equal(acceptsKeys(ORDER, activeSet('Arena', 'CatchResult'), 'Arena'), false);
  assert.equal(acceptsKeys(ORDER, activeSet('Arena', 'Struggle'), 'Arena'), false);
});

test('scenes below that are not running do not matter; unknown keys accept', () => {
  assert.equal(acceptsKeys(ORDER, activeSet('Home', 'Preload'), 'Home'), true);
  assert.equal(acceptsKeys(ORDER, activeSet('Arena'), 'Nope'), true);
});
