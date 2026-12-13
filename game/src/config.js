// Bannerfall — Ashes of the Ninth Ford: static game data.
// Terrain, classes, the battlefield map and the two squads live here so the
// rules (world.js), the painter (render.js) and the shot staging (shots.js)
// all read from one source of truth.

export const VIEW_W = 1280;
export const VIEW_H = 800;
export const COLS = 13;
export const ROWS = 9;
export const TILE = 64;
export const BOARD_X = 24;
export const BOARD_Y = 70;

// Terrain keyed by the character used in MAP_ROWS.
// cost: movement points to enter (Infinity = impassable)
// def:  flat damage reduction for a defender standing here
// avo:  hit-chance penalty (percent) for an attacker shooting into it
export const TERRAIN = {
  '.': { id: 'plain',    name: 'Plain',    cost: 1,        def: 0, avo: 0,  blurb: 'Open grassland. No cover.' },
  'R': { id: 'road',     name: 'Road',     cost: 1,        def: 0, avo: 0,  blurb: 'A packed-earth road. Swift going.' },
  'B': { id: 'bridge',   name: 'Bridge',   cost: 1,        def: 0, avo: 0,  blurb: 'The old stone bridge over the ford.' },
  'F': { id: 'forest',   name: 'Forest',   cost: 2,        def: 2, avo: 10, blurb: 'Cost 2 to enter. +2 DEF, attackers -10% hit.' },
  'M': { id: 'mountain', name: 'Mountain', cost: 3,        def: 3, avo: 15, blurb: 'Cost 3 to enter. +3 DEF, attackers -15% hit.' },
  '~': { id: 'water',    name: 'River',    cost: Infinity, def: 0, avo: 0,  blurb: 'The Ninth Ford runs deep here. Impassable.' },
  'T': { id: 'fort',     name: 'Fort',     cost: 1,        def: 3, avo: 10, blurb: '+3 DEF, attackers -10% hit, heals 4 HP each turn.' },
};

// The battlefield: a river splits the field, crossed by the bridge on the
// central road and a shallow ford to the south. Player west, enemy east.
export const MAP_ROWS = [
  '..F.M.~.F.M..',
  '.F...F~..F.T.',
  '...F..~.M....',
  '.M..R.~..F.F.',
  'RRRRRRBRRR...',
  '.F..M.~.F..M.',
  '..F...~..M...',
  '.T.F.RFR.F...',
  '..M..F~.F..F.',
];

// Class table. rng is [min, max] Manhattan range. magic ignores terrain DEF.
export const CLASSES = {
  knight:  { label: 'Knight',   glyph: '♞', hp: 34, atk: 11, def: 6, mov: 4, rng: [1, 1], acc: 90, crit: 8,
             skill: 'Shield Wall', skillCd: 3,
             skillText: 'Adjacent allies gain +3 DEF until your next turn.' },
  archer:  { label: 'Archer',   glyph: '➶', hp: 24, atk: 10, def: 3, mov: 5, rng: [2, 3], acc: 86, crit: 12,
             skill: 'Piercing Shot', skillCd: 2,
             skillText: '+4 damage and ignores terrain DEF.' },
  mage:    { label: 'Mage',     glyph: '✦', hp: 22, atk: 12, def: 2, mov: 4, rng: [1, 2], acc: 90, crit: 10, magic: true,
             skill: 'Emberfall', skillCd: 3,
             skillText: 'Rain fire on a 3×3 area within range 3.' },
  cleric:  { label: 'Cleric',   glyph: '✚', hp: 24, atk: 7,  def: 3, mov: 5, rng: [1, 2], acc: 85, crit: 5, magic: true,
             skill: 'Mend', skillCd: 0,
             skillText: 'Restore 12 HP to an ally within range 2.' },
  lancer:  { label: 'Lancer',   glyph: '⚔', hp: 28, atk: 11, def: 4, mov: 6, rng: [1, 1], acc: 88, crit: 15,
             skill: 'Charge', skillCd: 2,
             skillText: '+2 damage, +4 more after moving 3+ tiles.' },
  brute:   { label: 'Brute',    glyph: '♟', hp: 36, atk: 12, def: 4, mov: 4, rng: [1, 1], acc: 82, crit: 8 },
  raider:  { label: 'Raider',   glyph: '♟', hp: 26, atk: 11, def: 3, mov: 6, rng: [1, 1], acc: 86, crit: 12 },
  bowfiend:{ label: 'Bowfiend', glyph: '➶', hp: 24, atk: 10, def: 3, mov: 5, rng: [2, 3], acc: 84, crit: 10 },
  hexer:   { label: 'Hexer',    glyph: '✦', hp: 22, atk: 12, def: 2, mov: 4, rng: [1, 2], acc: 88, crit: 8, magic: true },
  spearman:{ label: 'Spearman', glyph: '⚔', hp: 30, atk: 11, def: 5, mov: 4, rng: [1, 1], acc: 86, crit: 8 },
  warlord: { label: 'Warlord',  glyph: '♜', hp: 48, atk: 14, def: 7, mov: 4, rng: [1, 1], acc: 88, crit: 12, boss: true },
};

// Starting squads: [class, name, x, y].
export const PLAYER_SQUAD = [
  ['knight', 'Ser Aldric', 2, 4],
  ['archer', 'Lyra', 1, 2],
  ['mage', 'Ember', 1, 6],
  ['cleric', 'Mira', 2, 5],
  ['lancer', 'Rowan', 2, 3],
];

export const ENEMY_SQUAD = [
  ['brute', 'Ghor', 10, 3],
  ['raider', 'Vex', 10, 5],
  ['bowfiend', 'Sable', 11, 2],
  ['hexer', 'Morvain', 11, 6],
  ['spearman', 'Karg', 10, 4],
  ['warlord', 'Malachar', 11, 4],
];

// Palette: dusk over a river ford — deep teal night, parchment, ember gold.
export const PAL = {
  ink: '#101820',
  panel: 'rgba(16,24,32,0.88)',
  panelEdge: '#8a6d3b',
  parchment: '#f2e3c2',
  parchmentDim: '#c9b48a',
  gold: '#e8b64c',
  ember: '#e2703a',
  player: '#3f7fbf',
  playerLight: '#7db4e6',
  enemy: '#b03a3a',
  enemyLight: '#e07a6a',
  good: '#7fc46a',
  bad: '#e05a4e',
};

export const OBJECTIVE = 'Rout the warband: defeat all 6 enemies, Warlord Malachar included.';
