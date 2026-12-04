# Nova Catchers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build "Nova Catchers", a Phaser browser game for Playgama where teens throw a net at glowing cosmic-elemental pets, win a struggle minigame, and collect, star up and climb an endless catch-points leaderboard.

**Architecture:** All game rules live in pure ES modules under `src/logic/` and `src/data/`, unit-tested with Node's built-in test runner. They know nothing about Phaser or the Bridge. A thin platform adapter (`src/platform/`) wraps the Playgama Bridge (it also works with no Bridge, for local dev and tests). A `GameState` service joins the rules, the save and the platform. Phaser scenes (`src/scenes/`) only draw and take input, and they call `GameState`. There is no build step: `index.html` loads the Bridge, then `lib/phaser.min.js`, then `src/boot.js` as an ES module.

**Tech Stack:** Phaser 3.90.0 (bundled locally at `lib/phaser.min.js`), vanilla ES modules, Playgama Bridge v2, Node 26 `node --test` for unit tests, WebAudio-synthesised sound (no audio files).

**Spec:** `docs/superpowers/specs/2026-12-04-elemental-catch-design.md`

## Global Constraints

- Project folder: `D:\Claude Code\Playgama\nova-catchers\`. It gets its own `git init` in Task 1, and every commit goes there.
- The Bridge script `<script src="https://bridge.playgama.com/v2/stable/playgama-bridge.js"></script>` is the **first script in `<head>`**, loaded normally (not async).
- Startup order: `await bridge.initialize()` → create the Phaser game and report `bridge.setGameLoadingProgress(0..100)` → `bridge.platform.sendMessage('game_ready')` once the Home scene is interactive. No SDK call before initialize resolves.
- Save **only** through `bridge.storage`. Never use `localStorage`, `sessionStorage`, IndexedDB or cookies directly. One `storage.get(['save'])` at startup; write after each catch, purchase, unlock and settings change. Never write per frame.
- Language from `bridge.platform.language`, read once. Supported: `en, ru, es, pt, tr`, with `en` as the fallback.
- Start muted if `platform.isAudioEnabled === false`. React to `AUDIO_STATE_CHANGED` and `PAUSE_STATE_CHANGED`. Pause also freezes gameplay.
- Grant rewarded-ad rewards **only** on the `rewarded` state.
- No custom interstitial cooldowns. Call `showInterstitial('arena_switch')` at natural pauses and let the Bridge throttle.
- Hide rewarded buttons when `!isRewardedSupported`, the leaderboard when `leaderboards.type === 'not_available'`, and Share when `!social.isShareSupported`.
- Ad placements: `second_chance` (rewarded), `lure_boost` (rewarded), `arena_switch` (interstitial). Leaderboard id: `catch_points` (SaaS, **Sum** mode: submit the points just earned, never the total).
- No interstitial during a throw or struggle.
- Pets, names and art are original. Nothing is named after or styled like a specific Roblox game.
- Works on touch and mouse, in portrait and landscape (Phaser `Scale.RESIZE`).
- No real-money purchases. No personal data collected.
- Pet names are proper nouns and stay English in every language *(planner's call: avoids 160 translations)*. All other UI text goes through `t()`.

## Review Focus

1. **The Bridge fails to load or initialize** (ad blocker, offline dev): the game still boots and plays with an in-memory save; ads, leaderboard and share are hidden; nothing throws. → test in Task 2.
2. **A save that is corrupt, partial or from an older version** (bad JSON, missing fields, unknown pet ids): the save loads with defaults merged and unknown ids dropped, and nothing crashes. → test in Task 3.
3. **A rewarded ad closed early, or failed:** no reward is granted, the pet escapes as normal, and gameplay and audio resume. → test in Task 8.
4. **The tab is hidden or the platform pauses mid-struggle:** the struggle timer and meter freeze, and resume exactly where they were. → test in Task 6 (the logic ignores a 0 dt; the scene passes 0 while paused).
5. **A leaderboard submit fails or the player is offline:** earned points stay pending, are saved, are retried later, and are never sent twice. → test in Task 8.

---

## File Structure

```
nova-catchers/
  index.html                    Bridge first, then Phaser, then src/boot.js (module)
  playgama-bridge-config.json   ad placements, leaderboard, saas block
  style.css                     body/canvas full-screen, no scroll
  package.json                  "type":"module", scripts: test, serve
  lib/phaser.min.js             copied from node_modules/phaser/dist (3.90.0)
  tools/serve.mjs               tiny static server for local play (port 8080)
  tools/pack.mjs                zips the release archive (excludes tests/tools/node_modules)
  src/
    boot.js                     startup order, creates Phaser.Game
    i18n.js                     strings for 5 languages, t(), setLang()
    platform/platform.js        Bridge adapter (or null-bridge fallback)
    data/tuning.js              every number from this plan
    data/arenas.js              4 arenas
    data/pets.js                32 species
    logic/rng.js                seedable RNG for tests
    logic/save.js               default/parse/serialize/migrate
    logic/collection.js         recordCatch, stars
    logic/economy.js            rewards, upgrade costs, unlocks
    logic/spawner.js            spawn rolls, lure, boost, glitched, rare surge
    logic/struggle.js           struggle minigame state machine
    logic/throw.js              aim → velocity, net flight, hit test, dodge
    state/GameState.js          joins save + rules + platform; leaderboard batching
    audio/sound.js              WebAudio sfx + ambient music, mute flags
    art/petArt.js               procedural glowing pet textures
    art/arenaArt.js             procedural arena backgrounds
    ui/widgets.js               neon button/panel/text helpers, layout helpers
    scenes/PreloadScene.js      generates textures, reports progress
    scenes/HomeScene.js
    scenes/ArenaSelectScene.js
    scenes/ArenaScene.js        roaming pets, aim/throw, HUD
    scenes/StruggleScene.js     overlay launched by ArenaScene
    scenes/CatchResultScene.js  overlay: new pet card / star up / escape
    scenes/CollectionScene.js
    scenes/UpgradeScene.js
    scenes/LeaderboardScene.js
  tests/                        *.test.js for every module in logic/, data/, state/, platform/, i18n
```

## Tuning values (put verbatim in `src/data/tuning.js`, exported as `TUNING`)

```js
export const RARITIES = ['common', 'rare', 'epic', 'legendary'];
export const TUNING = {
  spawn: {
    maxOnScreen: 6,
    respawnDelayMs: 1500,
    weights: { common: 70, rare: 22, epic: 6.5, legendary: 1.5 },
    lurePerLevel: { common: 0, rare: 0.15, epic: 0.25, legendary: 0.35 }, // weight *= 1 + L*k
    boostMultiplier: 3,          // applied to rare/epic/legendary while lure boost active
    boostDurationMs: 180000,
    glitchedChance: 0.005,
    rareSurgeAfterMs: 90000,     // no rare+ spawned for this long -> force one
  },
  pet: {
    speed: { common: 60, rare: 95, epic: 135, legendary: 180 },       // px/s
    turnEveryMs: { common: 2500, rare: 1800, epic: 1200, legendary: 800 },
    dodgeChance: { common: 0, rare: 0.2, epic: 0.45, legendary: 0.7 },
    glitchedSpeedMul: 1.15,
  },
  net: {
    baseRadius: 28, radiusPerLevel: 6,   // px
    maxDragPx: 160, maxSpeed: 1100,      // drag length -> launch speed, linear, clamped
    gravity: 900, flightMaxMs: 1400,
  },
  struggle: {
    timeLimitMs: 12000, startMeter: 0.3, fillPerSec: 0.35,
    zoneWidth: { common: 0.34, rare: 0.26, epic: 0.2, legendary: 0.14 },   // fraction of bar
    zoneSpeed: { common: 0.25, rare: 0.4, epic: 0.55, legendary: 0.75 },   // bar widths/s
    zoneTurnChancePerSec: { common: 0.3, rare: 0.5, epic: 0.8, legendary: 1.2 },
    drainPerSec: { common: 0.2, rare: 0.28, epic: 0.36, legendary: 0.45 },
    glitchedZoneMul: 0.9, glitchedDrainMul: 1.1,
    strengthZonePerLevel: 0.08, strengthDrainPerLevel: 0.06,  // zone *= 1+0.08s, drain *= 1-0.06s
    markerAccel: 3.2, markerMaxVel: 1.2,                      // bar widths/s^2, bar widths/s
    secondChanceMeter: 0.5,
  },
  rewards: {
    coins: { common: 10, rare: 30, epic: 90, legendary: 300 },
    points: { common: 1, rare: 4, epic: 15, legendary: 60 },
    glitchedMul: 5, newSpeciesCoinMul: 2, pointsPerExtraStar: 0.1,  // points *= 1 + 0.1*(stars-1)
  },
  stars: { thresholds: [1, 3, 8, 15, 30] },  // total catches needed for star 1..5
  upgrades: {
    maxLevel: 5, growth: 2.2,
    base: { net: 100, strength: 150, lure: 200 },  // cost(level L -> L+1) = round(base * growth^L)
  },
  arenas: { unlock: [null, { coins: 1500, species: 5 }, { coins: 6000, species: 5 }, { coins: 20000, species: 5 }] },
  leaderboard: { flushEveryMs: 60000 },
};
```

*(These numbers are the planner's starting tuning. The spec leaves exact numbers to the builder. Change them only in this file.)*

---

### Task 1: Project scaffold that boots to a blank Phaser scene

**Files:**
- Create: `nova-catchers/package.json`, `index.html`, `style.css`, `playgama-bridge-config.json`, `tools/serve.mjs`, `src/boot.js`, `src/scenes/PreloadScene.js` (stub), `.gitignore` (`node_modules/`, `dist/`)
- Create: `lib/phaser.min.js` (copied)
- Test: `tests/smoke.test.js`

**Interfaces:**
- Produces: `npm test` runs `node --test tests/`; `npm run serve` serves the folder on `http://localhost:8080`.
- Produces: `boot.js` exports nothing; it runs `start()`: await platform init (Task 2 supplies `createPlatform`; until then, `await window.bridge?.initialize()` in a try/catch), then `new Phaser.Game({ type: Phaser.AUTO, backgroundColor: '#07051a', scale: { mode: Phaser.Scale.RESIZE, parent: 'app', width: '100%', height: '100%' }, scene: [PreloadScene] })`.

- [ ] **Step 1:** `mkdir nova-catchers && cd nova-catchers && git init && npm init -y`, set `"type": "module"` and scripts `{"test": "node --test tests/", "serve": "node tools/serve.mjs"}`. Run `npm i -D phaser@3.90.0`, then copy `node_modules/phaser/dist/phaser.min.js` to `lib/phaser.min.js`.
- [ ] **Step 2: Write the failing test** `tests/smoke.test.js`: read `index.html` and assert that (a) the first `<script` in `<head>` has src `https://bridge.playgama.com/v2/stable/playgama-bridge.js` and no `async`/`defer`; (b) `lib/phaser.min.js` is loaded before `src/boot.js`; (c) `src/boot.js` is `type="module"`. Also parse `playgama-bridge-config.json` and assert rewarded placements `['second_chance','lure_boost']`, interstitial placements `['arena_switch']`, `leaderboards[0].id === 'catch_points'`, and `saas.leaderboards.platforms` includes `'playgama'` and `'qa_tool'`.
- [ ] **Step 3: Run** `npm test`. Expected: FAIL (the files don't exist).
- [ ] **Step 4: Create the files.** Config: the `advertisement` blocks as above, `"leaderboards":[{"id":"catch_points","isMain":true}]`, `"saas":{"publicToken":"REPLACE_WITH_SAAS_PUBLIC_TOKEN","leaderboards":{"platforms":["playgama","qa_tool"]}}`, `"social":{"shares":[{"id":"rare_catch","text":"I caught a rare cosmic pet in Nova Catchers! Can you beat my catch points?"}]}`. `index.html`: viewport meta copied from `steppe-herd-daily/index.html`, `<div id="app">`. `serve.mjs`: `node:http` static server with correct MIME types for html/js/css/json. `PreloadScene` stub draws the text "Nova Catchers".
- [ ] **Step 5: Run** `npm test`, expect PASS. Then `npm run serve`, open `http://localhost:8080`, and confirm the "Nova Catchers" text on a dark background with no console errors.
- [ ] **Step 6: Commit** `git add -A && git commit -m "chore: scaffold Nova Catchers with Phaser 3.90 and Bridge config"`

### Task 2: Platform adapter (Bridge or fallback)

**Files:**
- Create: `src/platform/platform.js`, `tests/platform.test.js`
- Modify: `src/boot.js` (use `createPlatform`)

**Interfaces:**
- Produces `async function createPlatform(bridge /* window.bridge or null */) → Platform`, where `Platform` is:
  - `language: string` (two letters, lowercase; `'en'` if unknown)
  - `audioEnabled: boolean`, `paused: boolean`
  - `onAudioChange(fn(enabled))`, `onPauseChange(fn(paused))`
  - `loadSave(): Promise<string|null>` (key `'save'`), `writeSave(json: string): Promise<void>` (never rejects; logs)
  - `setLoadingProgress(pct: number)`, `gameReady()`
  - `canRewarded: boolean`, `showRewarded(placement): Promise<boolean>` resolves `true` only if the state reached `'rewarded'` before `'closed'`/`'failed'`; resolves `false` otherwise; also resolves `false` after 90 s with no terminal state
  - `showInterstitial(placement): void` (no-op if unsupported)
  - `leaderboardType: 'not_available'|'in_game'|'native'|'native_popup'`
  - `submitPoints(delta: number): Promise<boolean>` (`setScore('catch_points', delta)`; `true` on success)
  - `getEntries(): Promise<Array<{name,score,rank}>>` (`[]` if not `in_game` or on error), `showNativeLeaderboard()`
  - `canShare: boolean`, `share(): void` (`social.share('rare_catch')`)
- Fallback (`bridge` null, or `initialize()` rejects): in-memory save, `audioEnabled=true`, `canRewarded=false`, `leaderboardType='not_available'`, `canShare=false`, every method safe.

- [ ] **Step 1: Write failing tests** with a hand-written `fakeBridge()` (an object with `initialize`, `platform`, `storage`, `advertisement` with an `on(event, fn)` registry, `leaderboards`, `social`, `EVENT_NAME`):
  - `createPlatform(null)` → `language==='en'`, `canRewarded===false`, `leaderboardType==='not_available'`, `await loadSave()===null`; after `writeSave('x')`, `loadSave()` returns `'x'`.
  - A bridge whose `initialize` rejects → same as the fallback (Review Focus 1).
  - `language` `'PT-br'` → `'pt'`.
  - `showRewarded`: emit `opened`, `rewarded`, `closed` → `true`; emit `opened`, `closed` → `false`; emit `failed` → `false`.
  - `submitPoints(7)` calls `setScore('catch_points', 7)` and returns `true`; `setScore` rejects → `false`.
  - Pause event → `paused===true` and the registered `onPauseChange` handler is called with `true`.
- [ ] **Step 2: Run** `npm test` → FAIL.
- [ ] **Step 3: Implement** `src/platform/platform.js`. Bridge event names come from `bridge.EVENT_NAME.AUDIO_STATE_CHANGED`, `PAUSE_STATE_CHANGED`, `REWARDED_STATE_CHANGED`. Resolve each `showRewarded` promise on its own: subscribe once to rewarded state changes, track a single pending request, and ignore events when none is pending.
- [ ] **Step 4: Run** `npm test` → PASS.
- [ ] **Step 5:** Update `boot.js`: `const platform = await createPlatform(window.bridge ?? null)`, store it on `game.registry.set('platform', platform)`. Serve and confirm it still boots with the Bridge blocked (DevTools → block the request URL).
- [ ] **Step 6: Commit** `feat: platform adapter with Bridge fallback`

### Task 3: Data (tuning, arenas, pets), RNG and save format

**Files:**
- Create: `src/data/tuning.js` (verbatim from the section above), `src/data/arenas.js`, `src/data/pets.js`, `src/logic/rng.js`, `src/logic/save.js`
- Test: `tests/data.test.js`, `tests/save.test.js`

**Interfaces:**
- `ARENAS: Array<{ id: 'ember'|'tide'|'storm'|'void', index: 0..3, nameKey: string, colors: { primary: number, secondary: number, bg: number } }>`, with colors ember `0xff6a2b/0xffd23f`, tide `0x2bd4ff/0x3b6bff`, storm `0xb07bff/0xf2f2ff`, void `0xffd23f/0xff3bd4`.
- `PETS: Array<{ id: string, arena: ArenaId, rarity: Rarity, name: string, body: 'orb'|'flame'|'wisp'|'serpent'|'critter'|'bird'|'crystal'|'titan' }>`: exactly 8 per arena (4 common, 2 rare, 1 epic, 1 legendary), 32 in total, unique ids like `ember_01`. The builder writes original names fitting each element.
- `getPet(id) → Pet|undefined`, `petsInArena(arenaId) → Pet[]`.
- `createRng(seed: number) → () => number` (mulberry32, values in [0,1)); `defaultRng = Math.random`.
- Save shape v1:
  ```js
  { version: 1, coins: 0, points: 0, pendingPoints: 0,
    upgrades: { net: 0, strength: 0, lure: 0 },
    unlocked: 1,                              // number of arenas unlocked
    caught: { [petId]: { n: number, gn: number } },  // normal & glitched catch counts
    settings: { music: true, sfx: true },
    stats: { throws: 0, catches: 0, escapes: 0 } }
  ```
- `defaultSave() → Save`, `parseSave(json: string|null) → Save`, `serializeSave(save) → string`.

- [ ] **Step 1: Write failing tests.**
  - data: 32 pets, 8 per arena, rarity counts `{common:4, rare:2, epic:1, legendary:1}` per arena, ids unique, every `body` is in the allowed set, all four arena ids present, `TUNING.stars.thresholds` deep-equals `[1,3,8,15,30]`.
  - rng: `createRng(42)` gives the same first 5 values twice; all values are in [0,1).
  - save: `parseSave(null)` deep-equals `defaultSave()`; `parseSave('{not json')` → default; `parseSave('{"version":1,"coins":50}')` → coins 50, every other field default; an unknown pet id in `caught` is dropped; negative or NaN coins → 0; `upgrades.net: 99` is clamped to `TUNING.upgrades.maxLevel`; `unlocked` is clamped to 1..4; round-trip `parseSave(serializeSave(s))` deep-equals `s` (Review Focus 2).
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: game data, rng and versioned save format`

### Task 4: Collection, stars and economy rules

**Files:**
- Create: `src/logic/collection.js`, `src/logic/economy.js`
- Test: `tests/collection.test.js`, `tests/economy.test.js`

**Interfaces:**
- `starsFor(count: number) → 0..5` (count of `thresholds` ≤ count).
- `recordCatch(save, petId, glitched: boolean) → { isNew: boolean, starsBefore: number, starsAfter: number }`. Mutates `save.caught`.
- `speciesCaughtIn(save, arenaId) → number` (species with `n>0 || gn>0`).
- `catchReward(pet, glitched, { isNew, stars }) → { coins: number, points: number }`. `coins = base * (glitched?glitchedMul:1) * (isNew?newSpeciesCoinMul:1)`; `points = round(basePoints * (glitched?glitchedMul:1) * (1 + pointsPerExtraStar*(stars-1)))`, where `stars` is the star level after this catch.
- `upgradeCost(track: 'net'|'strength'|'lure', level: number) → number|null` (`null` at max).
- `canBuyUpgrade(save, track) → boolean`, `buyUpgrade(save, track) → boolean` (deducts coins).
- `unlockRequirement(arenaIndex) → {coins, species}|null`, `canUnlockArena(save, arenaIndex) → boolean` (needs `arenaIndex === save.unlocked`, enough coins, and `species` caught in arena `arenaIndex-1`), `unlockArena(save, arenaIndex) → boolean`.

- [ ] **Step 1: Write failing tests** with exact values:
  - `starsFor(0)=0, (1)=1, (2)=1, (3)=2, (8)=3, (15)=4, (29)=4, (30)=5, (500)=5`.
  - `recordCatch` first time → `isNew:true, starsBefore:0, starsAfter:1`; the third catch → `starsAfter:2`; a glitched catch counts in `gn` and does not change the stars of `n`.
  - common, new, not glitched, stars 1 → `{coins:20, points:1}`; legendary, glitched, not new, stars 5 → `{coins:1500, points:420}` (60·5·1.4).
  - `upgradeCost('net',0)=100`, `('net',1)=220`, `('lure',2)=968`, `('net',5)=null`.
  - `buyUpgrade` with too few coins → `false` and coins unchanged; with enough → level+1 and coins reduced by the exact cost.
  - `canUnlockArena(save,1)`: false with 1500 coins and 4 ember species; true with 1500 and 5; `unlockArena` deducts 1500 and sets `unlocked=2`; `canUnlockArena(save,3)` is false while `unlocked=2`.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: collection stars, rewards, upgrades and arena unlocks`

### Task 5: Spawner

**Files:**
- Create: `src/logic/spawner.js`; Test: `tests/spawner.test.js`

**Interfaces:**
- `rarityWeights(lureLevel: number, boostActive: boolean) → {common, rare, epic, legendary}` per the tuning formula.
- `createSpawner({ arenaId, rng }) → Spawner` with
  - `roll(nowMs, { lureLevel, boostActive }) → { petId, glitched }`: picks a rarity by weight (forcing rare-or-better, weighted among rare/epic/legendary, if `nowMs - lastRarePlusMs >= rareSurgeAfterMs`), a uniform species of that rarity in the arena, and glitched with `glitchedChance`. Updates `lastRarePlusMs` when the result is rare+. The surge result carries `surge: true`.
  - The spawner starts with `lastRarePlusMs = nowMs` of its first roll.

- [ ] **Step 1: Write failing tests:** `rarityWeights(0,false)` equals the base weights; `rarityWeights(5,false).legendary ≈ 1.5*2.75`; `rarityWeights(0,true).rare === 66` and `.common === 70`; across 20,000 rolls with seed 1 and lure 0, the common share is between 0.66 and 0.74 and the glitched share between 0.003 and 0.007; every `petId` belongs to the arena; with an rng that always returns 0 (always common), the roll at `t=0` is common and the roll at `t=90000` is rare+ with `surge:true`; the next roll at `t=90001` is common again.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: spawner with lure, boost, glitched and rare surge`

### Task 6: Struggle minigame logic

**Files:**
- Create: `src/logic/struggle.js`; Test: `tests/struggle.test.js`

**Interfaces:**
- `createStruggle({ rarity, glitched, strengthLevel, rng }) → StruggleState`:
  `{ meter, marker, markerVel, zoneCenter, zoneWidth, zoneDir, drain, elapsedMs, outcome: null|'caught'|'escaped', secondChanceUsed: false }`. Start `meter = startMeter`, `marker = 0.5`, `zoneCenter = 0.5`. `zoneWidth = zoneWidth[r] * (glitched?glitchedZoneMul:1) * (1 + strengthZonePerLevel*s)`. `drain = drainPerSec[r] * (glitched?glitchedDrainMul:1) * (1 - strengthDrainPerLevel*s)`.
- `stepStruggle(state, dtMs, holding: boolean) → state` (mutates and returns). Marker: accel `+markerAccel` when holding, `-markerAccel` when not, velocity clamped to ±`markerMaxVel`, position clamped to [0,1] with velocity zeroed at the edges. The zone moves at `zoneSpeed[r]` in `zoneDir`, reverses at the edges (zone kept fully inside [0,1]), and flips direction randomly with probability `zoneTurnChancePerSec*dt`. The meter goes `+fillPerSec*dt` when `|marker-zoneCenter| <= zoneWidth/2`, otherwise `-drain*dt`. `meter>=1` → `'caught'`; `meter<=0` or `elapsedMs>=timeLimitMs` → `'escaped'`. `dtMs <= 0`, or `outcome` already set → no change.
- `applySecondChance(state) → boolean`: only if `outcome==='escaped' && !secondChanceUsed`; sets `meter=secondChanceMeter`, `elapsedMs=0`, `outcome=null`, `secondChanceUsed=true`.

- [ ] **Step 1: Write failing tests:** a common struggle with the marker pinned in the zone (a test helper sets `zoneTurnChancePerSec` effects off via an rng returning 0.99, and a loop steps 50 ms while setting `state.marker = state.zoneCenter` each step) → `'caught'` in ≤ 2,100 ms; never holding on a legendary with the zone forced away → `'escaped'`; `stepStruggle(s, 0, true)` leaves the state deep-equal (Review Focus 4); the time limit gives `'escaped'` at 12,000 ms even if the meter > 0; strength level 5 gives `zoneWidth` 0.34·1.4 for common; `applySecondChance` works once and returns `false` on the second call; the zone always stays within [0,1].
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: struggle minigame logic`

### Task 7: Throw logic

**Files:**
- Create: `src/logic/throw.js`; Test: `tests/throw.test.js`

**Interfaces:**
- `launchVelocity(dragDx, dragDy) → { vx, vy }`: the net flies **opposite** to the drag (slingshot); speed = `min(len, maxDragPx)/maxDragPx * maxSpeed`; a zero-length drag → `{0,0}`.
- `netPosition(origin {x,y}, vel {vx,vy}, tMs) → {x,y}` with `gravity` added to y.
- `trajectoryPoints(origin, vel, count=12, stepMs=80) → Array<{x,y}>` for the aim preview.
- `netRadius(netLevel) → number`.
- `hitTest(netPos, netRadius, pet {x,y,radius}) → boolean` (circle overlap).
- `shouldDodge(rarity, glitched, rng) → boolean` (`dodgeChance`, `glitched` uses the legendary chance).

- [ ] **Step 1: Write failing tests:** `launchVelocity(-160,0)` → `{vx:1100, vy:0}`; `(-320,0)` clamps to 1100; `(0,0)` → 0; `(80,0)` → `vx:-550`; `netPosition({0,0},{vx:100,vy:0},1000)` → `{x:100,y:450}`; `netRadius(0)=28`, `(5)=58`; `hitTest` touching edge true, 1 px apart false; `shouldDodge('common',false,()=>0)` false; `('legendary',false,()=>0.69)` true; `(…,()=>0.71)` false; `('common',true,()=>0.69)` true.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: slingshot throw logic`

### Task 8: GameState service (save, rules, platform, leaderboard batching)

**Files:**
- Create: `src/state/GameState.js`; Test: `tests/gamestate.test.js`
- Modify: `src/boot.js` (load the save, create GameState, `registry.set('state', state)`)

**Interfaces:**
- `static async GameState.load(platform, { now = Date.now, rng = Math.random } = {}) → GameState` (calls `platform.loadSave()` once, then `parseSave`).
- Fields: `save`, `platform`, `boostUntilMs` (not saved).
- `async onCatch(petId, glitched) → { isNew, starsBefore, starsAfter, coins, points }`: recordCatch → catchReward → add to `coins`, `points`, `pendingPoints`, `stats.catches++`, then `persist()`.
- `async onEscape()`: `stats.escapes++`, persist. `onThrow()`: `stats.throws++` (no persist).
- `async buyUpgrade(track) → boolean`, `async unlockArena(index) → boolean`: wrap the economy functions and persist on success.
- `async setSetting(key, value)`: persist.
- `async requestSecondChance(struggle) → boolean`: if `!platform.canRewarded` → false; `await platform.showRewarded('second_chance')`; only on `true` → `applySecondChance(struggle)`.
- `async requestLureBoost(nowMs) → boolean`: on reward, `boostUntilMs = nowMs + boostDurationMs`. `isBoostActive(nowMs)`.
- `async flushLeaderboard() → void`: if `leaderboardType==='not_available'` or `pendingPoints===0` or a flush is already in flight → return. Snapshot `d = pendingPoints`; `ok = await platform.submitPoints(d)`; on `ok`, `pendingPoints -= d` (points earned during the flight stay) and persist; on failure leave it.
- `persist()`: `platform.writeSave(serializeSave(save))`.

- [ ] **Step 1: Write failing tests** using a fake Platform object (a plain object matching the Task 2 interface):
  - `onCatch('ember_01', false)` on a fresh save → coins 20, points 1, pendingPoints 1, and `writeSave` called once with JSON that parses back to the same save.
  - `requestSecondChance` when `showRewarded` resolves `false` → returns `false` and the struggle stays `'escaped'` (Review Focus 3); when `true` → `outcome===null`, meter 0.5.
  - `canRewarded=false` → `showRewarded` is never called.
  - flush: `submitPoints` resolves `false` → pendingPoints unchanged; a later flush with success → 0 (Review Focus 5). Points earned while a submit is in flight remain pending afterwards. Two concurrent `flushLeaderboard()` calls → `submitPoints` called once.
  - `leaderboardType='not_available'` → `submitPoints` never called, and pendingPoints still accumulate harmlessly.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: GameState service with persistence and leaderboard batching`

### Task 9: i18n

**Files:**
- Create: `src/i18n.js`; Test: `tests/i18n.test.js`

**Interfaces:**
- `STRINGS: { en: {...}, ru: {...}, es: {...}, pt: {...}, tr: {...} }`, `setLang(code)`, `t(key, vars?) → string` (`{name}` substitution; falls back to `en`, then to the key).
- Keys (the minimum; add more as the scenes need them, always in all 5 languages): `play, collection, upgrades, leaderboard, settings, music, sfx, back, arena_ember, arena_tide, arena_storm, arena_void, locked, unlock, unlock_req ("{coins} coins + {species} species"), coins, points, rarity_common, rarity_rare, rarity_epic, rarity_legendary, glitched, new_pet, star_up, caught, escaped, breaking_free, second_chance, watch_ad, lure_boost, boost_active, rare_surge, upg_net, upg_strength, upg_lure, max, share, drag_to_aim, hold_to_pull, no_leaderboard, tutorial_throw, tutorial_struggle`.

- [ ] **Step 1: Write failing tests:** every language has exactly the key set of `en`; no value is empty; `t('unlock_req',{coins:1500,species:5})` in en contains `1500` and `5`; `setLang('xx')` falls back to en; an unknown key returns the key.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement** (natural translations, no machine-literal awkwardness; keep strings short for mobile buttons). **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `feat: translations for en, ru, es, pt, tr`

### Task 10: Procedural art and the Preload scene

**Files:**
- Create: `src/art/petArt.js`, `src/art/arenaArt.js`, `src/ui/widgets.js`
- Modify: `src/scenes/PreloadScene.js`, `src/boot.js`

**Interfaces:**
- `generatePetTextures(scene)`: for every pet creates textures `pet_<id>` and `pet_<id>_g` (glitched), 128×128, by drawing with `Phaser.GameObjects.Graphics` and `generateTexture`. Body archetype = `pet.body`; color = the arena's `primary`/`secondary`. **Glow:** draw 6 concentric strokes/fills with decreasing alpha before the crisp shape (works in Canvas and WebGL, cheap on weak phones; do not depend on `preFX`). Rarity adds detail: rare = an extra outline ring, epic = orbiting sparks, legendary = a crown/halo plus a brighter glow. Glitched: magenta/cyan colors with a 3 px RGB-split double draw.
- `generateArenaTextures(scene)`: `arena_<id>` backgrounds (a radial gradient from `bg` to near-black, a star field, element motifs: embers, bubbles, lightning lines, nebula).
- `widgets.js`: `neonButton(scene, x, y, label, { color, width, onClick }) → Container` (handles pointer and keyboard Enter), `neonText(scene, x, y, str, size, color)`, `panel(scene, x, y, w, h, color)`, `layout(scene) → { w, h, portrait: boolean, cx, cy, unit }` where `unit = min(w,h)/100`.
- Preload: generates all textures and reports `platform.setLoadingProgress(p)` in steps; then starts `HomeScene`. Add the `?gallery` query flag → a GalleryScene-like view inside PreloadScene listing all 64 pet textures in a grid, for visual QA.

- [ ] **Step 1: Implement** the art modules and the Preload flow.
- [ ] **Step 2: Verify:** serve, open `http://localhost:8080/?gallery`. Check: 64 pets visible; the four arenas clearly differ in color; rarity is readable at a glance (legendary obviously brightest); glitched is clearly distinct; it looks "cool, not babyish" (spec anti-goal). Screenshot it at a 390×844 and a 1280×720 viewport.
- [ ] **Step 3: Commit** `feat: procedural neon pet and arena art`

### Task 11: Audio

**Files:**
- Create: `src/audio/sound.js`

**Interfaces:**
- `createSound(platform, save) → Sound` with `play(name)` for `throw, hit, miss, struggle_tick, catch, escape, rare_spawn, legendary_spawn, star_up, click, unlock`; `startMusic(arenaId|'menu')`, `stopMusic()`. Everything is synthesised with WebAudio (oscillators, noise, envelopes; an ambient pad plus an arpeggio per arena in a different key/timbre; no audio files, so no licensing).
- Muted when any of `!platform.audioEnabled`, `platform.paused`, or `!save.settings.music` (for music) / `!save.settings.sfx` (for sfx). The AudioContext is created or resumed on the first pointer input. It suspends on pause.

- [ ] **Step 1: Implement.** Hook it up in `boot.js` (`registry.set('sound', sound)`) and subscribe to `platform.onAudioChange` / `onPauseChange`.
- [ ] **Step 2: Verify:** in the browser, click → the menu music starts; toggling the tab hides the sound; the test buttons in `?gallery` play each sfx.
- [ ] **Step 3: Commit** `feat: synthesised sfx and music with platform mute`

### Task 12: Arena scene (roaming, aim and throw, spawning, HUD)

**Files:**
- Create: `src/scenes/ArenaScene.js`

**Interfaces:**
- Consumes: `GameState`, `createSpawner`, `launchVelocity`, `netPosition`, `trajectoryPoints`, `netRadius`, `hitTest`, `shouldDodge`, `TUNING.pet`, textures `pet_*`, `arena_*`, `Sound`.
- `scene.start('Arena', { arenaId })`. On a hit it pauses its own update and launches `'Struggle'` with `{ petId, glitched, arenaId }`, and listens for the `'struggle-done'` event `{ outcome }`.
- HUD: coins, catch points, `speciesCaughtIn/8`, the lure boost button (hidden if `!canRewarded`; shows the remaining time when active), the back button (→ ArenaSelect, with `showInterstitial('arena_switch')`).

- [ ] **Step 1: Implement:**
  - Pets wander within the play bounds at `speed[rarity]`, turning every `turnEveryMs` (±jitter). Glitched pets get `glitchedSpeedMul` and a flicker tween.
  - Keep `maxOnScreen` pets; respawn after `respawnDelayMs` via `spawner.roll`. A rare+ spawn plays `rare_spawn` and a ring pulse; legendary/glitched plays `legendary_spawn` and a banner (`t('rare_surge')` when `surge`).
  - The launcher sits at the bottom centre (portrait) or bottom left (landscape). Pointer down near the launcher → drag → a dotted `trajectoryPoints` preview → release throws. Only one net in the air at a time. While the net flies, each pet checks `shouldDodge` once and, if true, sidesteps perpendicular to the net's direction.
  - A hit → the pet stops, the net wraps it, Struggle launches. A miss after `flightMaxMs` or leaving the screen → `miss` sfx.
  - `this.game.events` reacts to pause: when `platform.paused`, skip updates (dt = 0).
  - Every `leaderboard.flushEveryMs` and on scene shutdown → `state.flushLeaderboard()`.
  - First-time tutorial: if `save.stats.throws === 0`, show `t('tutorial_throw')` with a hand-drag hint until the first throw.
- [ ] **Step 2: Verify in the browser** (mouse and touch emulation, portrait 390×844 and landscape 1280×720): pets roam; rare pets visibly faster; the aim preview tracks the drag; a throw arcs; a hit stops the pet; dodges happen on rare+; resizing mid-play keeps everything inside the bounds; the HUD is readable at both sizes; a first catch is possible within 30 s of load (spec goal).
- [ ] **Step 3: Commit** `feat: arena scene with roaming pets and slingshot throws`

### Task 13: Struggle and catch-result overlays

**Files:**
- Create: `src/scenes/StruggleScene.js`, `src/scenes/CatchResultScene.js`

**Interfaces:**
- Struggle: `createStruggle` / `stepStruggle` each frame (dt = 0 while paused). Holding = any pointer down or Space. It draws the bar, the moving zone (the arena color), the marker, the catch meter, a zoomed glowing pet that shakes harder as the meter drops, and `t('breaking_free')` when meter < 0.25.
- On `'escaped'`: if `platform.canRewarded && !secondChanceUsed`, show a `t('second_chance')` button with an ad icon and a "no thanks" button. Second chance → `state.requestSecondChance(struggle)`; `true` → continue; `false` → final escape.
- On final outcome: `'caught'` → `state.onCatch(...)` → launch CatchResult with the result; `'escaped'` → `state.onEscape()`. Then emit `'struggle-done'` to Arena and stop.
- CatchResult: a pet card with name, rarity color, stars (★ filled/empty), "+coins / +points", `t('new_pet')` or `t('star_up')`, and Share (if `platform.canShare`) for epic+ or glitched. Tap to dismiss.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify:** a common is catchable by a first-time player; a legendary is clearly hard at upgrade level 0 (try it ≥ 5 times: it should escape more often than not); with the Bridge blocked, the second-chance button is hidden; switching tabs during a struggle freezes the meter and timer; the result card shows correct coins and points (cross-check with the Task 4 numbers).
- [ ] **Step 3: Commit** `feat: struggle overlay, second chance and catch result card`

### Task 14: Menus (Home, Arena select, Upgrades, Collection, Leaderboard) and the game_ready signal

**Files:**
- Create: `src/scenes/HomeScene.js`, `ArenaSelectScene.js`, `UpgradeScene.js`, `CollectionScene.js`, `LeaderboardScene.js`
- Modify: `src/boot.js` (register all scenes; call `platform.gameReady()` from HomeScene's first `create` only)

**Interfaces:**
- Home: logo "Nova Catchers", a glowing pet parade, buttons Play (→ ArenaSelect), Collection, Upgrades, Leaderboard (hidden if `leaderboardType==='not_available'`), and music/sfx toggles (→ `state.setSetting`). Calls `platform.gameReady()` once.
- ArenaSelect: 4 cards; locked cards show `t('unlock_req', …)` and an Unlock button enabled when `canUnlockArena`; entering an arena → `showInterstitial('arena_switch')` then `scene.start('Arena', …)`. Returning to Home from here also shows `arena_switch`.
- Upgrades: 3 tracks with level pips 0–5, the next cost or `t('max')`, and a buy button.
- Collection: an arena tab row; a grid of 8 per arena, caught = texture + stars, uncaught = dark silhouette; a glitched toggle; total points shown.
- Leaderboard: `in_game` → `getEntries()` list (top entries: rank, name, score); `native_popup` → a button calling `showNativeLeaderboard()`; `native` → a text line saying scores are submitted to the platform board. Call `flushLeaderboard()` on open.

- [ ] **Step 1: Implement.**
- [ ] **Step 2: Verify the full loop in the browser:** fresh save → Home → Arena 1 → catch 5 species → earn 1,500 coins (temporarily edit the save in DevTools via the in-memory fallback if needed) → unlock Tide Pools → buy an upgrade → the Collection shows stars → reload the page → progress kept (with the Bridge loaded, its local mock storage). Both orientations. `game_ready` is sent only after Home is visible (log it in `platform.gameReady`).
- [ ] **Step 3: Commit** `feat: menus, upgrades, collection and leaderboard screens`

### Task 15: Release package and Playgama QA

**Files:**
- Create: `tools/pack.mjs` (zips `index.html, style.css, playgama-bridge-config.json, lib/, src/` into `dist/nova-catchers.zip` with `index.html` at the root)
- Modify: `package.json` (`"pack": "node tools/pack.mjs"`)

- [ ] **Step 1:** Run `npm test` (all pass) and `npm run pack`; check that the zip lists `index.html` at its root and contains no `tests/`, `tools/` or `node_modules/`.
- [ ] **Step 2: Developer step (human, in the Playgama console):** create the game "Nova Catchers", create the SaaS leaderboard `catch_points` with score mode **Sum** under Bridge SaaS → Leaderboards, and copy the public token into `saas.publicToken` in `playgama-bridge-config.json`. Re-run `npm run pack`. *(Sum mode can't be changed after the first score.)*
- [ ] **Step 3:** Use the Playgama QA tool (`get_local_game_qa_tool_link` / `get_archive_qa_tool_link`) and `get_game_checklist`; fix anything they flag. Confirm: Bridge initialization order, storage-only saves, pause/audio handling, an interstitial at the arena switch, rewarded rewards only on `rewarded`, and the leaderboard receiving deltas.
- [ ] **Step 4: Commit** `chore: release packaging`
