// Bannerfall: The Ashen Ford — static game data.
// Terrain table, unit classes and the three chapter maps live here so the
// engine and the renderer can stay free of balance numbers.
//
// Map legend (one character per tile):
//   .  meadow        ,  road          f  pine forest    h  hill
//   w  river         b  bridge        F  fort           v  village
//   m  mountain      r  ruins         s  sand / ash     S  snowfield
//   i  ice           c  castle floor  T  dead trees

export const COLS = 12;
export const ROWS = 9;

export const TERRAIN = {
  '.': { name: 'Meadow',    cost: 1,        def: 0, avoid: 0,  heal: 0, blurb: 'Open grass. No cover.' },
  ',': { name: 'Road',      cost: 1,        def: 0, avoid: 0,  heal: 0, blurb: 'A worn cart track.' },
  'f': { name: 'Pinewood',  cost: 2,        def: 1, avoid: 20, heal: 0, blurb: '+1 DEF, +20 avoid. Slow going.' },
  'h': { name: 'Hill',      cost: 2,        def: 1, avoid: 10, heal: 0, blurb: '+1 DEF, +10 avoid. Ranged units gain +1 range and +10 hit.' },
  'w': { name: 'River',     cost: Infinity, def: 0, avoid: 0,  heal: 0, blurb: 'Too deep to ford here.' },
  'b': { name: 'Bridge',    cost: 1,        def: 0, avoid: 0,  heal: 0, blurb: 'Old oak planks over the current.' },
  'F': { name: 'Fort',      cost: 2,        def: 2, avoid: 20, heal: 4, blurb: '+2 DEF, +20 avoid, restores 4 HP each turn.' },
  'v': { name: 'Village',   cost: 1,        def: 1, avoid: 10, heal: 3, blurb: '+1 DEF, +10 avoid, restores 3 HP each turn.' },
  'm': { name: 'Mountain',  cost: Infinity, def: 0, avoid: 0,  heal: 0, blurb: 'Sheer crags. Impassable.' },
  'r': { name: 'Ruins',     cost: 2,        def: 2, avoid: 15, heal: 0, blurb: '+2 DEF, +15 avoid among broken pillars.' },
  's': { name: 'Ashflat',   cost: 2,        def: 0, avoid: 5,  heal: 0, blurb: 'Drifting ash. +5 avoid, slow.' },
  'S': { name: 'Snowfield', cost: 2,        def: 0, avoid: 5,  heal: 0, blurb: 'Knee-deep snow. +5 avoid, slow.' },
  'i': { name: 'Frozen lake', cost: 1,      def: 0, avoid: 0,  heal: 0, blurb: 'Slick ice. No cover at all.' },
  'c': { name: 'Castle yard', cost: 1,     def: 1, avoid: 10, heal: 0, blurb: '+1 DEF, +10 avoid behind the wall.' },
  'T': { name: 'Deadwood',  cost: 2,        def: 1, avoid: 15, heal: 0, blurb: '+1 DEF, +15 avoid. The trees remember fire.' },
};

// Unit classes. `range` is [min, max] in Manhattan tiles. `magic` attacks
// halve the defender's DEF. Every hero carries one signature ability with a
// cooldown measured in that unit's own turns.
export const CLASSES = {
  knight: {
    title: 'Banner Knight', hp: 32, atk: 11, def: 7, hit: 90, crit: 5, mov: 5,
    range: [1, 1], weapon: 'Oathblade', magic: false,
    ability: { id: 'bulwark', name: 'Bulwark', cooldown: 3, target: 'self',
      blurb: 'Raise the greatshield: +5 DEF and heal 6 HP until your next turn.' },
    growth: { hp: 3, atk: 2, def: 1 },
    colors: { main: '#3e6fb0', trim: '#d9b45b', cloth: '#274a75', skin: '#e8b48c', hair: '#4a3220' },
  },
  archer: {
    title: 'Ford Archer', hp: 23, atk: 10, def: 3, hit: 94, crit: 12, mov: 5,
    range: [2, 3], weapon: 'Yew Longbow', magic: false,
    ability: { id: 'longshot', name: 'Longshot', cooldown: 3, target: 'enemy', range: [2, 5],
      blurb: 'One perfect arrow at range 2-5. Always hits, +4 damage.' },
    growth: { hp: 2, atk: 2, def: 1 },
    colors: { main: '#4d7c4f', trim: '#c9a86a', cloth: '#33543a', skin: '#d99e6f', hair: '#2e2018' },
  },
  mage: {
    title: 'Ember Mage', hp: 21, atk: 13, def: 2, hit: 88, crit: 8, mov: 4,
    range: [1, 2], weapon: 'Cinder Tome', magic: true,
    ability: { id: 'firestorm', name: 'Firestorm', cooldown: 4, target: 'tile', range: [1, 3],
      blurb: 'Call fire onto a tile within 3: every enemy on or beside it takes 8 magic damage.' },
    growth: { hp: 2, atk: 3, def: 0 },
    colors: { main: '#8e3b46', trim: '#e0a458', cloth: '#5d2730', skin: '#f0c39a', hair: '#7a2e22' },
  },
  cleric: {
    title: 'Dawn Cleric', hp: 24, atk: 8, def: 4, hit: 90, crit: 4, mov: 5,
    range: [1, 2], weapon: 'Sun Mace', magic: true,
    ability: { id: 'mend', name: 'Mend', cooldown: 2, target: 'ally', range: [1, 3],
      blurb: 'Restore 14 HP to an ally within 3 tiles and cure poison.' },
    growth: { hp: 2, atk: 1, def: 1 },
    colors: { main: '#e6ddc8', trim: '#c9a227', cloth: '#b8ab8d', skin: '#c98a5e', hair: '#1f1a16' },
  },
  rogue: {
    title: 'Ash Rogue', hp: 25, atk: 9, def: 4, hit: 96, crit: 26, mov: 7,
    range: [1, 1], weapon: 'Twin Fangs', magic: false,
    ability: { id: 'venom', name: 'Venom Strike', cooldown: 3, target: 'enemy', range: [1, 1],
      blurb: 'A poisoned cut: normal damage, then 4 HP poison at the start of the victim\'s turns (3 turns).' },
    growth: { hp: 2, atk: 2, def: 1 },
    colors: { main: '#4a4458', trim: '#9ad1c8', cloth: '#2e2a3a', skin: '#e0aa80', hair: '#15121c' },
  },
  // ---- enemy classes ------------------------------------------------------
  raider: {
    title: 'Raider', hp: 26, atk: 10, def: 4, hit: 86, crit: 6, mov: 5,
    range: [1, 1], weapon: 'Notched Axe', magic: false,
    colors: { main: '#7a4a2e', trim: '#b0a08c', cloth: '#4e3423', skin: '#d99e6f', hair: '#241812' },
  },
  bowman: {
    title: 'Raider Bowman', hp: 21, atk: 9, def: 2, hit: 90, crit: 8, mov: 5,
    range: [2, 3], weapon: 'Short Bow', magic: false,
    colors: { main: '#6b5a33', trim: '#c9b458', cloth: '#463c22', skin: '#e8b48c', hair: '#3a2a18' },
  },
  hexer: {
    title: 'Ash Hexer', hp: 20, atk: 11, def: 2, hit: 84, crit: 6, mov: 4,
    range: [1, 2], weapon: 'Hex Brand', magic: true,
    colors: { main: '#3c2a4d', trim: '#a06fc0', cloth: '#271a33', skin: '#cdb4a0', hair: '#0f0b14' },
  },
  brute: {
    title: 'Ogre Brute', hp: 40, atk: 14, def: 6, hit: 78, crit: 10, mov: 4,
    range: [1, 1], weapon: 'Tree Trunk', magic: false,
    colors: { main: '#5d6b3a', trim: '#8a7a52', cloth: '#3e4826', skin: '#8fae6b', hair: '#22281a' },
  },
  warlord: {
    title: 'Warlord', hp: 44, atk: 15, def: 8, hit: 90, crit: 14, mov: 5,
    range: [1, 1], weapon: 'Bannerfall', magic: false,
    colors: { main: '#5e1f24', trim: '#d9b45b', cloth: '#3a1216', skin: '#e0aa80', hair: '#101010' },
  },
};

// The five heroes of the ford. Names, kit and colours are all ours.
export const HEROES = [
  { id: 'bram',  name: 'Bram',  cls: 'knight', quote: 'Hold the line. I am the line.' },
  { id: 'sella', name: 'Sella', cls: 'archer', quote: 'Count the wind, then loose.' },
  { id: 'ivo',   name: 'Ivo',   cls: 'mage',   quote: 'The ford burned once. It can burn again.' },
  { id: 'mira',  name: 'Mira',  cls: 'cleric', quote: 'Dawn comes for everyone. Even you.' },
  { id: 'fen',   name: 'Fen',   cls: 'rogue',  quote: 'You never saw me. That is the point.' },
];

// Three chapters. `enemies` entries: [class, x, y, name?, boss?].
// `heroes` are deployment tiles in HEROES order. `par` is the turn count the
// victory grade is measured against.
export const CHAPTERS = [
  {
    id: 'ford',
    title: 'Chapter I — The Ashen Ford',
    place: 'The river crossing at Miller\'s Bend, first light',
    objective: 'Rout the raiding party',
    objectiveKind: 'rout',
    par: 8,
    palette: 'meadow',
    intro: [
      'Raiders burned the toll-house at dawn and hold the only bridge',
      'for ten miles. Bram\'s banner still flies on the west bank —',
      'five spears against a war-band. Cross the ford, break them,',
      'and take the bridge back before the river rises.',
    ],
    tiles: [
      '....f..w..f.',
      '.f....hw.f..',
      '....f.w..h..',
      '..v...w.f...',
      ',,,,,,b,,,,,',
      '....f.w...f.',
      '.h....w..v..',
      '....f.w.f...',
      '..f...w..h..',
    ],
    heroes: [[1, 4], [0, 3], [0, 5], [1, 6], [2, 4]],
    enemies: [
      ['raider', 8, 4, 'Ghor'],
      ['raider', 9, 3, 'Mada'],
      ['raider', 9, 5, 'Rusk'],
      ['bowman', 10, 2, 'Pell'],
      ['bowman', 10, 6, 'Sorn'],
      ['hexer', 11, 4, 'Vessa'],
      ['raider', 8, 1, 'Tarn'],
      ['brute', 11, 7, 'Ugg'],
    ],
  },
  {
    id: 'ruins',
    title: 'Chapter II — Cinders of the Old Court',
    place: 'The burned palace above the ford, dusk',
    objective: 'Rout the ash cult',
    objectiveKind: 'rout',
    par: 9,
    palette: 'ember',
    intro: [
      'The raiders were only the cult\'s hired hands. In the ruins of',
      'the Old Court, hexers feed the ember that never went out —',
      'the same fire that took the ford a generation ago. Scatter',
      'the rite before the whole valley learns to burn again.',
    ],
    tiles: [
      'T..r..s..r.T',
      '.s....T....s',
      '..r.s...s.r.',
      '.T...rr...T.',
      's..,....,..s',
      '.r..s..s..r.',
      '..T..FF..T..',
      '.s...FF...s.',
      'T..r.s..r..T',
    ],
    heroes: [[5, 8], [4, 7], [7, 8], [6, 7], [5, 6]],
    enemies: [
      ['hexer', 5, 1, 'Sister Pyre'],
      ['hexer', 7, 1, 'Brother Ash'],
      ['raider', 4, 2, 'Karg'],
      ['raider', 8, 2, 'Dunna'],
      ['bowman', 2, 1, 'Wick'],
      ['bowman', 10, 1, 'Cinder'],
      ['brute', 6, 3, 'Bellow'],
      ['raider', 1, 4, 'Hask'],
      ['raider', 11, 4, 'Vorn'],
      ['hexer', 6, 0, 'Mother Ember', true],
    ],
  },
  {
    id: 'keep',
    title: 'Chapter III — The Bannerfall',
    place: 'Kestrel Keep under first snow, night',
    objective: 'Defeat Warlord Kharvane',
    objectiveKind: 'boss',
    par: 10,
    palette: 'snow',
    intro: [
      'Warlord Kharvane has taken Kestrel Keep and raised a stolen',
      'banner over its gate — Bram\'s own colours, dyed in ash.',
      'Tonight the ford\'s five climb the frozen lake and take it',
      'back. Bring the banner down. End the burning season.',
    ],
    tiles: [
      'mm..cccc..mm',
      'mS..cFFc..Sm',
      'SS..cccc..SS',
      'S.SS....SS.S',
      '..S.iiii.S..',
      '.SS.iiii.SS.',
      'SS..iiii..SS',
      '.fS.SSSS.Sf.',
      '..f..SS..f..',
    ],
    heroes: [[5, 8], [4, 8], [7, 8], [6, 7], [3, 7]],
    enemies: [
      ['warlord', 6, 1, 'Kharvane', true],
      ['raider', 4, 2, 'Gate Captain'],
      ['raider', 8, 2, 'Wall Sergeant'],
      ['bowman', 3, 1, 'Tower Eye'],
      ['bowman', 9, 1, 'Roost Archer'],
      ['hexer', 6, 3, 'Court Hexer'],
      ['brute', 5, 4, 'Portcullis'],
      ['raider', 2, 5, 'Lake Runner'],
      ['raider', 10, 5, 'Ice Reaver'],
      ['bowman', 6, 5, 'Frost Bowman'],
    ],
  },
];

export const TIPS = [
  'Forests and forts blunt arrows: +avoid keeps your archer alive.',
  'A mage\'s fire halves enemy DEF. Point Ivo at brutes.',
  'Hills stretch a bowman\'s reach by one tile. So does yours.',
  'Mend cures poison. Fen\'s venom works the other way round.',
  'Check the forecast: a counterattack can end a brave unit.',
  'Forts and villages mend 3-4 HP at the start of your turn.',
  'Abilities cool down over turns — spend them where they matter.',
  'The boss only stirs when you come close. Choose the moment.',
];
