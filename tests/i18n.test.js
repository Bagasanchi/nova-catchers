import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STRINGS, setLang, getLang, t } from '../src/i18n.js';

const LANGS = ['en', 'ru', 'es', 'pt', 'tr'];
const REQUIRED = ['play', 'collection', 'upgrades', 'leaderboard', 'settings', 'music', 'sfx', 'back',
  'arena_ember', 'arena_tide', 'arena_storm', 'arena_void', 'locked', 'unlock', 'unlock_req', 'coins', 'points',
  'rarity_common', 'rarity_rare', 'rarity_epic', 'rarity_legendary', 'glitched', 'new_pet', 'star_up', 'caught',
  'escaped', 'breaking_free', 'second_chance', 'watch_ad', 'lure_boost', 'boost_active', 'rare_surge', 'upg_net',
  'upg_strength', 'upg_lure', 'max', 'share', 'drag_to_aim', 'hold_to_pull', 'no_leaderboard', 'tutorial_throw',
  'tutorial_struggle'];

test('all five languages exist', () => {
  assert.deepEqual(Object.keys(STRINGS).sort(), [...LANGS].sort());
});

test('en contains every required key', () => {
  for (const k of REQUIRED) assert.ok(k in STRINGS.en, `en missing ${k}`);
});

test('every language has exactly the key set of en', () => {
  const enKeys = Object.keys(STRINGS.en).sort();
  for (const l of LANGS) assert.deepEqual(Object.keys(STRINGS[l]).sort(), enKeys, `${l} key set differs`);
});

test('no value is empty', () => {
  for (const l of LANGS) {
    for (const [k, v] of Object.entries(STRINGS[l])) {
      assert.equal(typeof v, 'string', `${l}.${k}`);
      assert.ok(v.trim().length > 0, `${l}.${k} is empty`);
    }
  }
});

test('placeholders match en in every language', () => {
  const ph = (s) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
  for (const l of LANGS) {
    for (const k of Object.keys(STRINGS.en)) {
      assert.equal(ph(STRINGS[l][k]), ph(STRINGS.en[k]), `${l}.${k} placeholders`);
    }
  }
});

test('unlock_req substitutes variables', () => {
  setLang('en');
  const s = t('unlock_req', { coins: 1500, species: 5 });
  assert.ok(s.includes('1500') && s.includes('5'));
  assert.ok(!s.includes('{'));
  for (const l of LANGS) {
    setLang(l);
    const x = t('unlock_req', { coins: 1500, species: 5 });
    assert.ok(x.includes('1500') && x.includes('5'), l);
  }
});

test('missing var leaves the placeholder', () => {
  setLang('en');
  assert.ok(t('unlock_req', { coins: 10 }).includes('{species}'));
});

test('unsupported language falls back to en; getLang reports it', () => {
  setLang('xx');
  assert.equal(getLang(), 'en');
  assert.equal(t('play'), STRINGS.en.play);
  setLang('ru');
  assert.equal(getLang(), 'ru');
  assert.equal(t('play'), STRINGS.ru.play);
});

test('unknown key returns the key', () => {
  setLang('en');
  assert.equal(t('no_such_key_zzz'), 'no_such_key_zzz');
});
