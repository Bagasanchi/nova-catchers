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

test('boot.js is the module entry and Phaser is not loaded statically', () => {
  const scripts = html.match(/<script\b[^>]*>/g);
  assert.equal(scripts.length, 2, 'only the Bridge and boot.js');
  assert.match(html, /<script[^>]*type="module"[^>]*src="src\/boot\.js"|<script[^>]*src="src\/boot\.js"[^>]*type="module"/);
  assert.doesNotMatch(html, /<script[^>]*phaser/i);
});

test('boot.js injects Phaser only after the Bridge initialized, then imports the game', () => {
  const boot = readFileSync(new URL('../src/boot.js', import.meta.url), 'utf8');
  const code = boot.replace(/\/\/.*$/gm, '');
  // No static import may pull in Phaser-dependent modules (scenes, ui) before the engine exists.
  for (const m of code.matchAll(/^import .* from '(.+)';$/gm)) assert.doesNotMatch(m[1], /scenes|ui\/|game\.js/);
  const init = code.indexOf('await createPlatform(');
  const phaser = code.indexOf('await loadScript(PHASER_SRC)');
  const game = code.indexOf("await import('./game.js')");
  assert.ok(init > -1 && phaser > init && game > phaser, 'createPlatform -> Phaser script -> game');
  assert.match(code, /PHASER_SRC = 'lib\/phaser\.min\.js'/);
  assert.match(code, /contextmenu/);
});

test('long press: no callout, no tap highlight, no selection', () => {
  const css = readFileSync(new URL('../style.css', import.meta.url), 'utf8');
  for (const rule of ['-webkit-touch-callout: none', '-webkit-tap-highlight-color: transparent', 'user-select: none']) {
    assert.ok(css.includes(rule), rule);
  }
  const game = readFileSync(new URL('../src/game.js', import.meta.url), 'utf8');
  assert.match(game, /disableContextMenu: true/);
  assert.match(game, /banner: false/);
});

test('no Escape key handling anywhere in src', async () => {
  const { readdirSync } = await import('node:fs');
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    (e.isDirectory() ? walk(new URL(`${e.name}/`, dir)) : [new URL(e.name, dir)]));
  for (const f of walk(new URL('../src/', import.meta.url))) {
    assert.doesNotMatch(readFileSync(f, 'utf8'), /['"]Escape['"]|KeyCodes\.ESC/, f.pathname);
  }
});

test('bridge config', () => {
  const ids = (a) => a.placements.map((p) => p.id);
  assert.deepEqual(ids(config.advertisement.rewarded), ['second_chance', 'lure_boost']);
  assert.deepEqual(ids(config.advertisement.interstitial), ['arena_switch']);
  assert.equal(config.leaderboards[0].id, 'catch_points');
  assert.ok(config.saas.leaderboards.platforms.includes('playgama'));
  assert.ok(config.saas.leaderboards.platforms.includes('qa_tool'));
});
