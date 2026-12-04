import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const config = JSON.parse(readFileSync(new URL('../playgama-bridge-config.json', import.meta.url), 'utf8'));

test('Bridge is the first script in head, not async/defer', () => {
  const head = html.match(/<head>([\s\S]*?)<\/head>/)[1];
  const first = head.match(/<script\b[^>]*>/)[0];
  assert.match(first, /src="https:\/\/bridge\.playgama\.com\/v2\/stable\/playgama-bridge\.js"/);
  assert.doesNotMatch(first, /\b(async|defer)\b/);
});

test('phaser loads before boot.js, boot.js is a module', () => {
  const phaser = html.indexOf('lib/phaser.min.js');
  const boot = html.indexOf('src/boot.js');
  assert.ok(phaser > -1 && boot > -1 && phaser < boot);
  assert.match(html, /<script[^>]*type="module"[^>]*src="src\/boot\.js"|<script[^>]*src="src\/boot\.js"[^>]*type="module"/);
});

test('bridge config', () => {
  const ids = (a) => a.placements.map((p) => p.id);
  assert.deepEqual(ids(config.advertisement.rewarded), ['second_chance', 'lure_boost']);
  assert.deepEqual(ids(config.advertisement.interstitial), ['arena_switch']);
  assert.equal(config.leaderboards[0].id, 'catch_points');
  assert.ok(config.saas.leaderboards.platforms.includes('playgama'));
  assert.ok(config.saas.leaderboards.platforms.includes('qa_tool'));
});
