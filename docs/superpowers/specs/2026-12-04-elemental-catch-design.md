# Game #4: Elemental pet-catching game (working title "Nova Catchers") — Design

Date: 2026-12-04
Status: draft, awaiting approval

## Intent and why

This is the fourth game for the Playgama catalog, after Orbit Hopper (a one-tap arcade game), Buuz Merge (a relaxing merge game) and Steppe Herd Daily (a daily puzzle). All three target broad, casual, mostly adult players. **The purpose of game #4 is to reach a different audience: teenagers aged 13–18.**

The reference point is the "catch a pet" games that are currently popular on Roblox. What hooks teens there: chasing rarities, showing off a collection, and steady upgrades that open new areas. This game brings that hook to a single-player browser game, with **skill** at the centre: rare pets are earned with your hands, not a timer.

The game is fully original: its own creatures, world, names and art. It copies no specific Roblox game (no names, characters, art or look).

## Goals

- A teenager understands the game and lands a first catch within ~30 seconds of loading.
- Catching feels skilful and tense. Rare catches feel earned and are worth bragging about.
- A reason to keep playing session after session: fill the collection, unlock arenas, climb the leaderboard.
- Ads that players opt into (rewarded) fit naturally into play.
- Passes Playgama's technical checks, using the same Bridge integration as the other three games.

## Non-goals

- No multiplayer, trading or chat (single-player browser game). The social side comes from the leaderboard and sharing.
- No real-money purchases in v1. Ads only, like the other games.
- No idle or auto-collect mechanics. Pets do not earn coins while you're away.
- No story or campaign.

## Anti-goals (a failure even if it works)

- **Feels like it's for little kids.** It must look "cool", not babyish. This is why the style is neon night rather than bright toon.
- **Grindy without skill.** If upgrades let you win without aiming or struggling well, the core idea is lost.
- **Long dead time.** In free roam with no timer, a player must never go long without something exciting happening.
- **Forced ads that break flow.** No interstitial in the middle of a catch.
- **Looks like a copy of a specific Roblox game.**

## Constraints

- Plays in a browser on Playgama and portals Playgama distributes to. It must work on **phones (touch, portrait and landscape) and desktop (mouse)**.
- Playgama Bridge SDK v2 (`https://bridge.playgama.com/v2/stable/playgama-bridge.js`) and a `playgama-bridge-config.json`, following the pattern in `steppe-herd-daily/`:
  - `bridge.initialize()`, `setGameLoadingProgress`, `platform.sendMessage('game_ready')`
  - Saving via `bridge.storage`
  - Language from `bridge.platform.language`
  - Mute on platform audio, pause and ad state events
  - `advertisement.showRewarded(placement)` / `showInterstitial(placement)`
  - `social.share` where it's supported
- Leaderboard through the Bridge. The leaderboard also has to be created in the Playgama console.
- Languages: **en, ru, es, pt, tr** (the same set as Steppe Herd Daily). English is the default.
- Keep the download small. Phaser is bundled as a local file (not loaded from a CDN), and art and audio are compressed.
- Ages 13+. No personal data collected. Nothing in the content inappropriate for teens.

## Approaches considered

1. **Plain JavaScript with a drawing canvas** (the Steppe Herd setup). Smallest download and the most code reuse, but every particle and movement effect is hand-written. *Not chosen.*
2. **Phaser game engine.** Built-in particles, tweens, scenes, input and cameras, so juicy effects are faster to make rich. It adds roughly 1 MB, and less of the Steppe Herd code carries over directly (its Bridge, save, sound and translation logic is ported into Phaser's structure). ***Chosen by the developer.***
3. **PixiJS.** The best true glow and bloom, but the game logic is still hand-written, it needs more setup, and it's riskier on old phones. *Not chosen.*

## What was decided (by the developer)

| Topic | Decision |
|---|---|
| Audience | Teens, 13–18 |
| Genre | Pet catching and collecting, inspired by Roblox catch-a-pet games |
| Catch mechanic | **Throw, then struggle**: aim and throw a net, then a struggle minigame |
| Session structure | **Free roam**: stay in an arena as long as you like while pets keep spawning, no timer |
| Visual style | **Neon night**: dark arenas, glowing creatures, a slight sci-fi edge |
| Creatures | **Cosmic elementals**: creatures made of fire, water, storm and starlight |
| Tech | **Phaser** |
| Endgame / leaderboard | **Endless catch points**: the leaderboard ranks uncapped catch points; duplicate catches level a species up with stars (★1–★5) |

## Game design

### Core loop

Pets roam the arena → **aim and throw** the net → on a hit, the **struggle** starts → win and you catch it (coins, plus a collection entry if it's new); lose and it escapes → spend coins on **upgrades** → unlock the **next arena** → repeat.

### 1. Throw

- Drag back from the player's launcher (slingshot style) to aim. A short dotted arc shows the trajectory, and you release to throw. This works the same for mouse and touch.
- Pets move around the arena. Commons wander slowly. Higher rarities move faster, change direction, and dodge when a net is in the air.
- A miss costs time only. There is no ammo or energy limit. *(My call: limits would add frustration and make players feel they need to pay.)*

### 2. Struggle

- When the net hits, play zooms in on the trapped pet. A horizontal bar has a **green zone that moves**, and the player controls a **marker** (hold to push it right, release and it drifts left; the same on touch and mouse).
- While the marker is inside the zone, the **catch meter** fills. Outside it, the meter drains. A full meter catches the pet. An empty meter, or running out of the time limit, means **it escapes**.
- Rarity raises difficulty: a smaller zone, faster and more erratic zone movement, and faster draining.
- On escape, a rewarded ad offers a **"Second chance"**: the struggle restarts with the meter half full.

### 3. Rarity

**Common → Rare → Epic → Legendary**, plus a very rare **Glitched** variant of any pet, with a visual distortion and a different glow. Higher rarities glow more intensely and get a special spawn effect and sound, so players notice them across the arena.

### 4. Arenas and pets

Four arenas, unlocked in order, each with its own element, glow colour and set of pets:

1. **Ember Fields** (fire, orange/red)
2. **Tide Pools** (water, cyan/blue)
3. **Storm Peaks** (lightning, violet/white)
4. **Starlight Void** (cosmic, gold/magenta)

Each arena has about **8 pet species** (roughly 4 Common, 2 Rare, 1 Epic, 1 Legendary), for about **32 species in total**, plus a Glitched variant of each, which counts separately in the collection. *(My call on the numbers. The builder can adjust them if art time is tight, but rarity tiers should stay present in every arena.)*

Unlocking an arena costs coins plus a minimum number of species caught in the current arena.

### 5. Spawning and dead time

- Each arena keeps several pets on screen and respawns them as they're caught or leave.
- A **"rare surge" guarantee**: if the player goes too long without seeing a Rare or better, one is forced to spawn, with an announcement. The goal is something exciting at least every 1–2 minutes.

### 6. Coins and upgrades

Catches earn coins (more for higher rarity, a bonus for a new species). Three upgrade tracks, each with several levels:

- **Net size:** a bigger hit area (helps the throw)
- **Net strength:** a wider struggle zone and slower draining (helps the struggle)
- **Lure:** higher odds of rare spawns

Upgrades make the game fairer but never remove the need for skill. Legendaries and Glitched pets stay hard even at max upgrades.

Rewarded ad **"Lure boost"**: strongly raised rare odds for a few minutes.

### 7. Collection

A collection screen per arena, showing caught species and silhouettes of uncaught ones, with rarity, the Glitched variant and each species' star level. A share button for your rarest catch uses `social.share` where it's supported.

### 7b. Endgame: catch points and stars (decided by the developer)

The game never "finishes". Two systems keep it going after the collection is complete:

- **Catch points (the leaderboard score).** Every successful catch earns catch points, more for higher rarity, the most for Glitched. Points are **cumulative and uncapped**, so there's always someone to overtake. The leaderboard ranks total catch points. Submit after catches, throttled or batched (the builder decides how often, within Bridge and platform limits). This is separate from coins: coins are spent, catch points only go up.
- **Star levels.** Catching a species you already own adds progress toward its next star, from ★1 (first catch) to ★5. Glitched variants have their own stars. Higher stars show on the collection card (a stronger glow or frame) and give a small catch-point bonus for that species. Max-star Legendaries and Glitched pets are the ultimate bragging item.
- Duplicate catches still pay coins, so coins stay useful while upgrades are unfinished. *(My call: once upgrades are maxed, coins have nothing left to buy in v1. That's acceptable, since catch points and stars carry the endgame.)*
- Out of scope for v1, but the save format should leave room for it: a later "reset with a permanent bonus" (prestige) mode.

### 8. Ads

| Placement | Type | When |
|---|---|---|
| `second_chance` | Rewarded | After a pet escapes (optional) |
| `lure_boost` | Rewarded | From the arena HUD (optional) |
| `arena_switch` | Interstitial | When moving between arenas or returning to the menu, **never during a catch** |

### 9. Screens

Loading → Home (play, collection, upgrades, settings, sound) → Arena (HUD: coins, collection progress, lure boost, back) → Struggle overlay → Catch result (new pet card) → Collection → Upgrades → Arena select.

### 10. Saving

Coins, total catch points, upgrade levels, unlocked arenas, caught species and Glitched variants with star progress per species, settings, and stats, all saved through `bridge.storage`. Include a save-format version number so later additions like prestige can migrate old saves. Save after each catch and purchase.

### 11. Audio

Music per arena, sounds for throw, hit, struggle tension, catch, escape and rare spawn. Respect platform mute, pause and ad events as Steppe Herd does.

## Left to the builder

- The working title "Nova Catchers" is a placeholder and **my call**. The developer can rename it.
- Phaser version (3.x latest stable or 4.x), scene structure, folder layout.
- Exact numbers: spawn rates, struggle tuning per rarity, coin values, catch-point values, duplicates needed per star, upgrade costs and levels, unlock requirements, rare-surge timing.
- Pet names and designs, within the element themes.
- How the art is produced (vector or code-drawn shapes with glow, or generated sprites), as long as it matches the neon night style.
- Where music and sound effects come from (must be licensed for commercial use).
- Layout details for portrait and landscape.
- Project location: a new folder next to `steppe-herd-daily/` in `D:\Claude Code\Playgama\`.
