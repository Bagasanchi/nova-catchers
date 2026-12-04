// 8 per arena: 4 common, 2 rare, 1 epic, 1 legendary. Names are original proper nouns (English in every language).
const P = (id, arena, rarity, name, body) => ({ id, arena, rarity, name, body });

export const PETS = [
  // Ember
  P('ember_01', 'ember', 'common', 'Cinderpup', 'critter'),
  P('ember_02', 'ember', 'common', 'Sparkit', 'orb'),
  P('ember_03', 'ember', 'common', 'Ashwing', 'bird'),
  P('ember_04', 'ember', 'common', 'Flickerling', 'wisp'),
  P('ember_05', 'ember', 'rare', 'Magmole', 'crystal'),
  P('ember_06', 'ember', 'rare', 'Scorchling', 'serpent'),
  P('ember_07', 'ember', 'epic', 'Blazehorn', 'flame'),
  P('ember_08', 'ember', 'legendary', 'Pyrokrown', 'titan'),
  // Tide
  P('tide_01', 'tide', 'common', 'Bubblet', 'orb'),
  P('tide_02', 'tide', 'common', 'Driftfin', 'critter'),
  P('tide_03', 'tide', 'common', 'Ripplepuff', 'wisp'),
  P('tide_04', 'tide', 'common', 'Shellby', 'crystal'),
  P('tide_05', 'tide', 'rare', 'Coralisk', 'serpent'),
  P('tide_06', 'tide', 'rare', 'Gullstream', 'bird'),
  P('tide_07', 'tide', 'epic', 'Abyssara', 'flame'),
  P('tide_08', 'tide', 'legendary', 'Leviathorn', 'titan'),
  // Storm
  P('storm_01', 'storm', 'common', 'Zapkin', 'critter'),
  P('storm_02', 'storm', 'common', 'Voltick', 'orb'),
  P('storm_03', 'storm', 'common', 'Nimbit', 'wisp'),
  P('storm_04', 'storm', 'common', 'Gustlet', 'bird'),
  P('storm_05', 'storm', 'rare', 'Thunderpaw', 'critter'),
  P('storm_06', 'storm', 'rare', 'Arcwyrm', 'serpent'),
  P('storm_07', 'storm', 'epic', 'Stormcrest', 'bird'),
  P('storm_08', 'storm', 'legendary', 'Tempestor', 'titan'),
  // Void
  P('void_01', 'void', 'common', 'Twinkle', 'orb'),
  P('void_02', 'void', 'common', 'Moonmoth', 'bird'),
  P('void_03', 'void', 'common', 'Stardrift', 'wisp'),
  P('void_04', 'void', 'common', 'Nebbit', 'critter'),
  P('void_05', 'void', 'rare', 'Prismoid', 'crystal'),
  P('void_06', 'void', 'rare', 'Cometail', 'serpent'),
  P('void_07', 'void', 'epic', 'Eclipsa', 'flame'),
  P('void_08', 'void', 'legendary', 'Cosmarch', 'titan'),
];

const BY_ID = new Map(PETS.map((p) => [p.id, p]));

export function getPet(id) {
  return BY_ID.get(id);
}

export function petsInArena(arenaId) {
  return PETS.filter((p) => p.arena === arenaId);
}
