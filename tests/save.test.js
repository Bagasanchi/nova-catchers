import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultSave, parseSave, serializeSave } from '../src/logic/save.js';
import { TUNING } from '../src/data/tuning.js';

test('null and bad JSON give defaults', () => {
  assert.deepEqual(parseSave(null), defaultSave());
  assert.deepEqual(parseSave('{not json'), defaultSave());
  assert.deepEqual(parseSave('[1,2]'), defaultSave());
  assert.deepEqual(parseSave('42'), defaultSave());
});

test('partial save merges defaults', () => {
  const s = parseSave('{"version":1,"coins":50}');
  assert.deepEqual(s, { ...defaultSave(), coins: 50 });
});

test('unknown pet ids dropped, bad counts sanitized', () => {
  const s = parseSave(JSON.stringify({ caught: { ember_01: { n: 3, gn: 1 }, fake_99: { n: 5, gn: 0 }, tide_01: { n: 'x' } } }));
  assert.deepEqual(s.caught, { ember_01: { n: 3, gn: 1 } });
});

test('negative / NaN coins become 0', () => {
  assert.equal(parseSave('{"coins":-5}').coins, 0);
  assert.equal(parseSave('{"coins":"abc"}').coins, 0);
  assert.equal(parseSave('{"coins":null}').coins, 0);
});

test('upgrades and unlocked are clamped', () => {
  const s = parseSave('{"upgrades":{"net":99,"strength":-2},"unlocked":9}');
  assert.equal(s.upgrades.net, TUNING.upgrades.maxLevel);
  assert.equal(s.upgrades.strength, 0);
  assert.equal(s.upgrades.lure, 0);
  assert.equal(s.unlocked, 4);
  assert.equal(parseSave('{"unlocked":0}').unlocked, 1);
});

test('round trip', () => {
  const s = defaultSave();
  s.coins = 120; s.points = 7; s.pendingPoints = 3; s.unlocked = 2;
  s.upgrades.lure = 2; s.caught.ember_01 = { n: 4, gn: 1 };
  s.settings.music = false; s.stats.throws = 9;
  assert.deepEqual(parseSave(serializeSave(s)), s);
});

test('an already-parsed save object is accepted (Bridge mock storage returns objects)', () => {
  const s = parseSave({ coins: 80, unlocked: 2, upgrades: { net: 1 }, caught: { ember_01: { n: 2, gn: 0 } } });
  assert.equal(s.coins, 80);
  assert.equal(s.unlocked, 2);
  assert.equal(s.upgrades.net, 1);
  assert.deepEqual(s.caught.ember_01, { n: 2, gn: 0 });
  assert.equal(parseSave([1, 2]).coins, 0);
  assert.equal(parseSave(42).coins, 0);
});
