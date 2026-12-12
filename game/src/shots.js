// Deterministic screenshot scenes (?shot=cover|depth|exit|win&seed=N).
// Each scene stages a real mid-run moment with the game's own systems —
// a seeded maze, explored map, gathered shards, a hunting Warden — then
// freezes the clock so the render is identical every time it is taken.

import { TUNING, VIEW } from './config.js';
import { isWall, floodDistances, findPath, hasLineOfSight } from './maze.js';
import { buildLevel, logEvent, showBanner, revealAround, exploredPercent, burst } from './world.js';
import { distance, clamp } from './random.js';

export const SHOT_NAMES = ['cover', 'depth', 'exit', 'win'];
export const SHOT_CLOCK = 12.34; // frozen animation time for every scene

function stageRun(run, depthIndex, { time, steps, score, oil, stamina, keys }) {
  buildLevel(run, depthIndex);
  run.phase = 'playing';
  run.time = time;
  run.steps = steps;
  run.score = score;
  run.oil = oil;
  run.stamina = stamina;
  run.keysHeld = keys;
  run.log = [];
  return run.level;
}

function placePlayer(level, cell) {
  const player = level.player;
  player.x = cell.x + 0.5;
  player.y = cell.y + 0.5;
  player.cellX = cell.x;
  player.cellY = cell.y;
  player.facing = 1;
  player.moving = true;
  player.walkPhase = 2.1;
  player.path = [];
}

// Reveal the map the way a real run would: the road from the entrance to
// the keeper, widened until roughly `target` percent is explored.
function revealExploration(run, targetPercent) {
  const level = run.level;
  const from = level.start;
  const to = { x: Math.floor(level.player.x), y: Math.floor(level.player.y) };
  const path = findPath(level.maze, from, to) ?? [from, to];
  for (const cell of path) revealAround(run, cell.x + 0.5, cell.y + 0.5, 1.7);
  const dist = floodDistances(level.maze, from);
  let guard = 0;
  while (exploredPercent(run) < targetPercent && guard++ < 40) {
    // Widen around the explored frontier point nearest the keeper.
    let best = null, bestScore = Infinity;
    for (let y = 0; y < level.maze.rows; y++) {
      for (let x = 0; x < level.maze.cols; x++) {
        if (isWall(level.maze, x, y)) continue;
        if (!level.explored[y * level.maze.cols + x]) continue;
        const d = dist[y * level.maze.cols + x];
        const score = Math.abs(d - guard * 2.2) + distance(x, y, to.x, to.y) * 0.15;
        if (score < bestScore) { bestScore = score; best = { x, y }; }
      }
    }
    if (!best) break;
    revealAround(run, best.x + 0.5, best.y + 0.5, 2.5);
  }
  revealAround(run, level.player.x, level.player.y, 5.4);
}

// A floor cell `minD..maxD` steps (through corridors) from `anchor`, with
// line of sight to it when asked — for staging keeper, Warden and treasure.
function cellNear(level, anchor, minD, maxD, { sight = false, avoid = [] } = {}) {
  const dist = floodDistances(level.maze, anchor);
  let best = null, bestScore = Infinity;
  for (let y = 1; y < level.maze.rows - 1; y++) {
    for (let x = 1; x < level.maze.cols - 1; x++) {
      if (isWall(level.maze, x, y)) continue;
      const d = dist[y * level.maze.cols + x];
      if (d < minD || d > maxD) continue;
      if (avoid.some((c) => c.x === x && c.y === y)) continue;
      if (sight && !hasLineOfSight(level.maze, x + 0.5, y + 0.5, anchor.x + 0.5, anchor.y + 0.5)) continue;
      const score = Math.abs(d - (minD + maxD) / 2) + Math.abs(x - anchor.x) * 0.05;
      if (score < bestScore) { bestScore = score; best = { x, y }; }
    }
  }
  return best;
}

// Screen position of a cell under the real camera rules (centred on the
// keeper, clamped to the maze), so staged scenes compose like a good frame
// of actual play instead of hugging a corner.
function screenPos(level, keeperCell, cell) {
  const t = VIEW.tile;
  const camX = clamp((keeperCell.x + 0.5) * t - VIEW.playWidth / 2, 0,
    Math.max(0, level.maze.cols * t - VIEW.playWidth));
  const camY = clamp((keeperCell.y + 0.5) * t - VIEW.height / 2, 0,
    Math.max(0, level.maze.rows * t - VIEW.height));
  return { x: (cell.x + 0.5) * t - camX, y: (cell.y + 0.5) * t - camY };
}

function pickKeeperCell(level, anchor, minD, maxD) {
  const dist = floodDistances(level.maze, anchor);
  let best = null, bestScore = Infinity;
  for (let y = 1; y < level.maze.rows - 1; y++) {
    for (let x = 1; x < level.maze.cols - 1; x++) {
      if (isWall(level.maze, x, y)) continue;
      const d = dist[y * level.maze.cols + x];
      if (d < minD || d > maxD) continue;
      const keeper = { x, y };
      const a = screenPos(level, keeper, anchor);
      const k = screenPos(level, keeper, keeper);
      // Anchor inside generous margins, keeper near centre, anchor not
      // hiding behind the keeper.
      const marginPenalty =
        Math.max(0, 110 - a.x) + Math.max(0, a.x - (VIEW.playWidth - 110)) +
        Math.max(0, 95 - a.y) + Math.max(0, a.y - (VIEW.height - 75));
      const score = marginPenalty * 3 +
        Math.abs(k.x - VIEW.playWidth * 0.46) * 0.35 +
        Math.abs(k.y - VIEW.height * 0.52) * 0.5 +
        Math.abs(d - (minD + maxD) / 2) * 6;
      if (score < bestScore) { bestScore = score; best = keeper; }
    }
  }
  return best;
}

function markShardsTaken(level, count, keepVisibleNear = null) {
  const sorted = level.shards.slice().sort((a, b) => {
    const da = keepVisibleNear ? distance(a.x, a.y, keepVisibleNear.x, keepVisibleNear.y) : 0;
    const db = keepVisibleNear ? distance(b.x, b.y, keepVisibleNear.x, keepVisibleNear.y) : 0;
    return db - da; // farthest shards are the ones already gathered
  });
  sorted.forEach((shard, i) => { shard.taken = i < count; });
}

function stageWarden(level, cell, state) {
  const warden = level.wardens[0];
  warden.x = cell.x + 0.5;
  warden.y = cell.y + 0.5;
  warden.state = state;
  warden.alert = state === 'chase' ? 1 : 0.2;
  warden.phase = 1.2;
  warden.facing = cell.x <= level.player.x ? 1 : -1;
  // Park the other Wardens far away so the scene stays readable.
  level.wardens.slice(1).forEach((other, i) => {
    other.x = other.home.x + 0.5;
    other.y = other.home.y + 0.5;
    other.state = 'patrol';
    other.phase = i * 2.3;
  });
}

// Cover: Depth II ember crypt, mid-hunt — lantern glow, 3 of 5 shards, a
// Warden closing in, the sealed gate's beam in frame, map 60% filled.
function shotCover(run) {
  const level = stageRun(run, 1, {
    time: 277, steps: 212, score: 1480, oil: 64, stamina: 72, keys: 1,
  });
  const keeperCell = pickKeeperCell(level, level.exit, 6, 9) ?? level.start;
  placePlayer(level, keeperCell);
  markShardsTaken(level, 3, keeperCell);
  // One ungathered shard glows within sight of the keeper.
  const loose = level.shards.find((s) => !s.taken);
  const shardCell = cellNear(level, keeperCell, 3, 4, { sight: true, avoid: [level.exit] });
  if (loose && shardCell) { loose.x = shardCell.x; loose.y = shardCell.y; }
  const wardenCell = cellNear(level, keeperCell, 3, 4, { sight: true, avoid: [level.exit, shardCell].filter(Boolean) });
  if (wardenCell) stageWarden(level, wardenCell, 'chase');
  revealExploration(run, 60);
  logEvent(run, 'Sun Shard 3 of 5 gathered.');
  logEvent(run, 'A brass key. Somewhere, a locked door waits.');
  logEvent(run, 'A Warden has seen your light!');
  burst(level, level.player.x, level.player.y + 0.2, '#ffb35c', 7, 0.9);
  for (const p of level.particles) p.age = p.life * 0.35;
}

// Depth: Depth III frost hollow — locked vault door and brass key in frame,
// thorn beds, a dash trail, lantern running low.
function shotDepth(run) {
  const level = stageRun(run, 2, {
    time: 492, steps: 388, score: 2960, oil: 41, stamina: 34, keys: 0,
  });
  const door = level.doors[0];
  const anchor = door ?? level.exit;
  const keeperCell = pickKeeperCell(level, anchor, 4, 6) ?? level.start;
  placePlayer(level, keeperCell);
  level.player.dashing = true;
  markShardsTaken(level, 2, keeperCell);
  const key = level.keys.find((k) => !k.taken) ?? level.keys[0];
  const keyCell = cellNear(level, keeperCell, 2, 3, { sight: true, avoid: [anchor] });
  if (key && keyCell) { key.x = keyCell.x; key.y = keyCell.y; key.taken = false; }
  const trapCell = cellNear(level, keeperCell, 2, 4, { avoid: [anchor, keyCell].filter(Boolean) });
  if (level.traps[0] && trapCell) { level.traps[0].x = trapCell.x; level.traps[0].y = trapCell.y; }
  const flaskCell = cellNear(level, keeperCell, 4, 6, { sight: true });
  if (level.flasks[0] && flaskCell) { level.flasks[0].x = flaskCell.x; level.flasks[0].y = flaskCell.y; }
  const wardenCell = cellNear(level, keeperCell, 6, 8, { sight: true });
  if (wardenCell) stageWarden(level, wardenCell, 'patrol');
  revealExploration(run, 47);
  logEvent(run, 'Thorns! The lantern sputters (−7 oil).');
  logEvent(run, 'Locked fast. It wants a brass key.');
  logEvent(run, 'A brass key glints in the frost…');
  // Dash trail of ember sparks behind the keeper.
  for (let i = 0; i < 16; i++) {
    level.particles.push({
      x: level.player.x - 0.25 - i * 0.16,
      y: level.player.y + 0.28 + Math.sin(i * 1.7) * 0.12,
      vx: -0.4, vy: -0.2, life: 0.8, age: i * 0.035,
      color: i % 3 ? '#ffb35c' : '#a8dcff', size: 2.8 - i * 0.1,
    });
  }
}

// Exit: Depth I moss garden — fifth shard taken, gate blazing open, Warden
// in pursuit, map nearly complete, banner up.
function shotExit(run) {
  const level = stageRun(run, 0, {
    time: 363, steps: 301, score: 2210, oil: 57, stamina: 61, keys: 0,
  });
  const keeperCell = pickKeeperCell(level, level.exit, 4, 6) ?? level.start;
  placePlayer(level, keeperCell);
  markShardsTaken(level, TUNING.shardsPerDepth);
  level.gateOpen = true;
  const wardenCell = cellNear(level, keeperCell, 3, 4, { sight: true, avoid: [level.exit] });
  if (wardenCell) stageWarden(level, wardenCell, 'chase');
  revealExploration(run, 92);
  showBanner(run, 'THE EXIT GATE IS OPEN', 'Follow the beam of light — run!', 999);
  logEvent(run, 'Sun Shard 5 of 5 gathered.');
  logEvent(run, 'The seal breaks. The gate stands open!');
  logEvent(run, 'A Warden has seen your light!');
  burst(level, level.player.x, level.player.y, '#ffd977', 14, 1.8);
  for (const p of level.particles) p.age = p.life * 0.3;
}

// Win: dawn over the Frost Hollow — full run statistics and the grade medal.
function shotWin(run) {
  const level = stageRun(run, 2, {
    time: 708, steps: 642, score: 7450, oil: 38, stamina: 80, keys: 1,
  });
  placePlayer(level, level.exit);
  markShardsTaken(level, TUNING.shardsPerDepth);
  level.gateOpen = true;
  run.phase = 'won';
  run.stats = { shards: 15, keys: 4, flasks: 7, wardenHits: 2, thornHits: 3, exploredBest: 88 };
  level.wardens.forEach((warden) => {
    warden.x = warden.home.x + 0.5;
    warden.y = warden.home.y + 0.5;
    warden.state = 'patrol';
  });
  revealExploration(run, 88);
  logEvent(run, 'The seal breaks. The gate stands open!');
  logEvent(run, 'Dawn. The labyrinth lets you go.');
  burst(level, level.exit.x + 0.5, level.exit.y + 0.5, '#ffe9a8', 20, 2.2);
  for (const p of level.particles) p.age = p.life * 0.35;
}

export function applyShotScene(run, name) {
  if (name === 'cover') shotCover(run);
  else if (name === 'depth') shotDepth(run);
  else if (name === 'exit') shotExit(run);
  else if (name === 'win') shotWin(run);
  else return false;
  return true;
}
