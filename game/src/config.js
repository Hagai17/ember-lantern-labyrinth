// Ember Lantern Labyrinth — tuning, palettes and the three depths of the maze.
// Everything visual that changes between depths lives here so render.js stays
// a pure painter and world.js stays a pure simulation.

export const VIEW = {
  width: 1280,          // whole canvas, the screenshot size
  height: 480,
  playWidth: 884,       // maze viewport on the left
  panelX: 884,          // keeper's panel on the right
  tile: 44,             // one maze cell, in pixels
};

export const TUNING = {
  playerSpeed: 3.35,        // cells per second
  dashMultiplier: 2.15,
  staminaMax: 100,
  staminaDrain: 46,         // per second while dashing
  staminaRegen: 26,         // per second while not dashing
  oilMax: 100,
  oilDrainPerSecond: 0.55,  // a full lantern lasts about three minutes
  oilFlaskRefill: 42,
  wardenTouchOilLoss: 22,
  thornOilLoss: 7,
  invulnerableSeconds: 1.6,
  lightRadiusFull: 6.1,     // cells of clear sight with a full lantern
  lightRadiusEmpty: 2.1,    // cells of clear sight when the oil is gone
  wardenSightCells: 5.5,
  wardenPatrolSpeed: 1.15,
  wardenChaseSpeed: 2.55,   // slower than the keeper, faster than walking carelessly
  shardsPerDepth: 5,
  scorePerShard: 250,
  scorePerKey: 90,
  scorePerFlask: 40,
  scorePerExploredPercent: 6,
  depthClearBonus: 600,
};

// One palette per depth: a moss garden, an ember crypt, a moonlit frost hollow.
// Corridors must read at a glance, even shrunk to a contact sheet: floors are
// pale tinted flagstones, walls near-black raised blocks whose bright
// wallEdge rim catches the lantern light. accent is the signature glow.
export const DEPTHS = [
  {
    name: 'Depth I — The Moss Garden',
    shortName: 'MOSS GARDEN',
    cols: 23, rows: 15, wardens: 2, keys: 1, traps: 5, flasks: 3, braid: 0.16,
    objective: 'Gather 5 Sun Shards to unseal the gate.',
    palette: {
      floorA: '#b3c184', floorB: '#a3b374', floorLine: '#7d945c', speckle: '#8aa864',
      wallTop: '#35602c', wallFace: '#14260f', wallEdge: '#9fd166', wallShadow: '#0a1708',
      vine: '#8fbf5a', flower: '#e8b4d8', accent: '#ffd977', fog: '#0a120a',
      panel: '#1c2618', panelEdge: '#8a6d3b', sky: '#101a0e',
    },
  },
  {
    name: 'Depth II — The Ember Crypt',
    shortName: 'EMBER CRYPT',
    cols: 27, rows: 17, wardens: 3, keys: 2, traps: 8, flasks: 3, braid: 0.13,
    objective: 'The Wardens hunt by lantern-light. Keep moving.',
    palette: {
      floorA: '#cfa06e', floorB: '#c1905c', floorLine: '#9a6f47', speckle: '#a87c52',
      wallTop: '#54301a', wallFace: '#221008', wallEdge: '#f09a52', wallShadow: '#140a05',
      vine: '#d97e45', flower: '#ffb35c', accent: '#ffb35c', fog: '#120806',
      panel: '#261a14', panelEdge: '#a8763e', sky: '#180d08',
    },
  },
  {
    name: 'Depth III — The Frost Hollow',
    shortName: 'FROST HOLLOW',
    cols: 31, rows: 19, wardens: 4, keys: 2, traps: 11, flasks: 4, braid: 0.11,
    objective: 'Five last shards. Then the gate, and dawn.',
    palette: {
      floorA: '#bccfe0', floorB: '#a9c0d4', floorLine: '#7f9ab0', speckle: '#93aec4',
      wallTop: '#2e4a63', wallFace: '#111f2e', wallEdge: '#a5d8f5', wallShadow: '#08121c',
      vine: '#9fc4dd', flower: '#cfe9ff', accent: '#a8dcff', fog: '#060b12',
      panel: '#141e28', panelEdge: '#7d94a8', sky: '#0a121c',
    },
  },
];

export const GRADES = [
  { min: 8200, letter: 'S', title: 'Keeper of the Dawn' },
  { min: 6800, letter: 'A', title: 'Lantern Master' },
  { min: 5200, letter: 'B', title: 'Steady Flame' },
  { min: 3600, letter: 'C', title: 'Wandering Wick' },
  { min: 0, letter: 'D', title: 'Out by Luck' },
];

export function gradeForScore(score) {
  return GRADES.find((g) => score >= g.min) ?? GRADES[GRADES.length - 1];
}

export function formatClock(totalSeconds) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}
