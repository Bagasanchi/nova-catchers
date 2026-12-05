# Nova Catchers audio files

Playgama rule 3.3.2: sound must be recorded/produced with audio tools and shipped as compressed files.
Sound synthesized in code is not accepted, so the game plays **only** the files in this folder.
Until a file is here the game simply stays silent for that sound (no errors).

Drop the files below into this folder with exactly these names. Each one needs an `.mp3`
(required); an `.ogg` with the same name is optional and is used only if the `.mp3` is missing.

- Licence: you must be allowed to use them commercially (own work, a royalty-free pack with a
  commercial licence, or CC0). Keep the licence/receipt with the project.
- Encoding: 64-96 kbps (mono is fine for SFX), 44.1 kHz. Keep them short and small:
  SFX well under 2 s, music loops about 30-90 s.
- Normalise loudness roughly evenly; the game mixes music quieter than SFX.

## Music (seamless loops: the end must flow straight into the start)

| File | Where it plays | Mood |
|---|---|---|
| `music_menu.mp3` | Home, menus | calm, friendly synth |
| `music_ember.mp3` | Ember Fields arena | warm, upbeat |
| `music_tide.mp3` | Tide Pools arena | watery, floating |
| `music_storm.mp3` | Storm Peaks arena | tense, driving |
| `music_void.mp3` | Starlight Void arena | spacey, wide |

## Sound effects

| File | When |
|---|---|
| `throw.mp3` | the net is thrown (whoosh) |
| `hit.mp3` | the net lands on a pet |
| `miss.mp3` | the net misses |
| `struggle_tick.mp3` | very short tick while the catch meter fills (plays often) |
| `catch.mp3` | a pet is caught (happy jingle) |
| `escape.mp3` | a pet breaks free |
| `rare_spawn.mp3` | a rare or epic pet appears |
| `legendary_spawn.mp3` | a legendary or glitched pet appears (big) |
| `star_up.mp3` | a pet gains a star |
| `click.mp3` | button press |
| `unlock.mp3` | arena unlocked, upgrade bought, boost started |

`npm run pack` includes only `.mp3`/`.ogg` files from this folder and prints a warning listing any
required file that is still missing.

## Included files and credits

All 16 files are made from recordings published under **CC0 1.0** (public domain, commercial use
allowed, no attribution required — credited here anyway). They were converted to mp3 and
loudness-normalised (music 64 kbps stereo, SFX 96 kbps mono); `legendary_spawn` layers two of them.
Swap any file for one you like better — keep the same file name.

| File | Source | Author | Link |
|---|---|---|---|
| `music_menu.mp3` | "Vintage Menu" | iamoneabe | https://opengameart.org/content/vintage-menu |
| `music_ember.mp3` | "Space City" | MintoDog | https://opengameart.org/content/space-city |
| `music_tide.mp3` | "Lost in the Snow Wave" | hatmix | https://opengameart.org/content/lost-in-the-snow-wave |
| `music_storm.mp3` | "Synth Wave" | Pro Sensory | https://opengameart.org/content/synth-wave |
| `music_void.mp3` | "synthwave_type" (synth_type_1) | G_P | https://opengameart.org/content/synthwavetype |
| `throw.mp3` | Sci-Fi Sounds: laserRetro_000 | Kenney | https://opengameart.org/content/sci-fi-sounds |
| `hit.mp3` | Sci-Fi Sounds: impactMetal_004 | Kenney | (same) |
| `escape.mp3` | Sci-Fi Sounds: forceField_001 | Kenney | (same) |
| `unlock.mp3` | Sci-Fi Sounds: doorOpen_001 | Kenney | (same) |
| `legendary_spawn.mp3` | Interface Sounds: glass_004 + Sci-Fi Sounds: lowFrequency_explosion_001 | Kenney | (both) |
| `miss.mp3` | Interface Sounds: drop_002 | Kenney | https://opengameart.org/content/interface-sounds |
| `struggle_tick.mp3` | Interface Sounds: tick_004 | Kenney | (same) |
| `catch.mp3` | Interface Sounds: confirmation_004 | Kenney | (same) |
| `rare_spawn.mp3` | Interface Sounds: glass_004 | Kenney | (same) |
| `star_up.mp3` | Interface Sounds: maximize_004 | Kenney | (same) |
| `click.mp3` | Interface Sounds: click_001 | Kenney | (same) |
