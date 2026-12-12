// The living labyrinth: level setup (shards in dead ends, brass keys, locked
// doors guarding alcoves, thorn beds, oil flasks, patrolling Wardens) and the
// per-frame simulation — keeper movement with wall collision, dash stamina,
// lantern oil, Warden hunting, pickups, exploration memory and scoring.

import { DEPTHS, TUNING } from './config.js';
import { generateMaze, isWall, floorCells, deadEnds, floodDistances, findPath, hasLineOfSight } from './maze.js';
import { makeRng, clamp, distance } from './random.js';

export function createRun(seed) {
  return {
    seed,
    depthIndex: 0,
    phase: 'title',           // title | playing | paused | depthClear | won | caught
    time: 0,                  // seconds on the run clock
    steps: 0,                 // cells entered, counted across the whole run
    score: 0,
    shardsTotal: 0,
    keysHeld: 0,
    oil: TUNING.oilMax,
    stamina: TUNING.staminaMax,
    log: [],
    banner: null,             // { text, sub, until }
    shake: 0,
    level: null,
    stats: { shards: 0, keys: 0, flasks: 0, wardenHits: 0, thornHits: 0, exploredBest: 0 },
  };
}

export function logEvent(run, text) {
  run.log.push(text);
  if (run.log.length > 5) run.log.shift();
}

export function showBanner(run, text, sub, seconds = 2.6) {
  run.banner = { text, sub, until: run.time + seconds };
}

// Grow one depth and stock it. Treasure prefers dead ends and far corners so
// the map fills as you hunt; a locked door always guards an alcove whose key
// lies outside it, so a depth can never be unsolvable.
export function buildLevel(run, depthIndex) {
  const depth = DEPTHS[depthIndex];
  const rng = makeRng(`${run.seed}-depth-${depthIndex}`);
  const maze = generateMaze(depth.cols, depth.rows, rng, depth.braid);
  const start = { x: 1, y: 1 };
  const dist = floodDistances(maze, start);
  const distAt = (c) => dist[c.y * maze.cols + c.x];
  const floors = floorCells(maze).filter((c) => distAt(c) > 4);
  const far = floors.slice().sort((a, b) => distAt(b) - distAt(a));
  const exit = far[0];
  const taken = new Set([`${start.x},${start.y}`, `${exit.x},${exit.y}`]);
  const claim = (c) => { taken.add(`${c.x},${c.y}`); return c; };
  const free = (c) => !taken.has(`${c.x},${c.y}`);
  const spread = (cells, count, minGap) => {
    const chosen = [];
    for (const c of rng.shuffle(cells)) {
      if (!free(c)) continue;
      if (chosen.some((o) => distance(o.x, o.y, c.x, c.y) < minGap)) continue;
      chosen.push(claim(c));
      if (chosen.length >= count) break;
    }
    return chosen;
  };

  // Locked alcoves first: a dead end becomes a vault, its only entrance a
  // brass-locked door, a Sun Shard inside, the key somewhere reachable.
  const doors = [];
  const vaultShards = [];
  const ends = rng.shuffle(deadEnds(maze).filter((c) => free(c) && distAt(c) > 8));
  for (const end of ends) {
    if (doors.length >= depth.keys) break;
    const mouth = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([dx, dy]) => ({ x: end.x + dx, y: end.y + dy }))
      .find((c) => !isWall(maze, c.x, c.y) && free(c));
    if (!mouth) continue;
    // The mouth must not be the only road to the exit.
    const without = floodDistances(maze, start, (x, y) => x === mouth.x && y === mouth.y);
    if (without[exit.y * maze.cols + exit.x] === -1) continue;
    claim(end); claim(mouth);
    doors.push({ x: mouth.x, y: mouth.y, open: false, vault: end });
    vaultShards.push({ x: end.x, y: end.y, taken: false, inVault: true });
  }
  const keys = spread(floors.filter((c) => distAt(c) > 6), doors.length, 6)
    .map((c) => ({ ...c, taken: false }));
  const openShards = spread(
    [...deadEnds(maze), ...far.slice(0, 40)].filter(free),
    TUNING.shardsPerDepth - vaultShards.length, 5,
  ).map((c) => ({ ...c, taken: false, inVault: false }));
  const shards = [...vaultShards, ...openShards];
  const flasks = spread(floors, depth.flasks, 7).map((c) => ({ ...c, taken: false }));
  const traps = spread(floors.filter((c) => distAt(c) > 5), depth.traps, 4)
    .map((c) => ({ ...c, sprungAt: -9 }));
  const wardens = spread(far.slice(0, 60), depth.wardens, 8).map((c, i) => ({
    x: c.x + 0.5, y: c.y + 0.5, home: c, path: [], pathAt: 0,
    state: 'patrol', phase: rng.range(0, Math.PI * 2), seed: i * 7 + depthIndex,
    alert: 0, facing: 1,
  }));

  const level = {
    depth, depthIndex, maze, start, exit, doors, keys, shards, flasks, traps, wardens,
    explored: new Uint8Array(maze.cols * maze.rows),
    exploredCount: 0,
    floorTotal: floorCells(maze).length,
    player: {
      x: start.x + 0.5, y: start.y + 0.5, vx: 0, vy: 0, facing: 1,
      walkPhase: 0, moving: false, dashing: false, invulnerableUntil: 0,
      cellX: start.x, cellY: start.y, path: [], pathTarget: null,
    },
    particles: [],
    breadcrumbs: [],
    gateOpen: false,
    rng,
  };
  run.level = level;
  run.depthIndex = depthIndex;
  revealAround(run, level.player.x, level.player.y, 4.5);
  return level;
}

export function doorAt(level, x, y) {
  return level.doors.find((d) => d.x === x && d.y === y && !d.open) ?? null;
}

export function blockedForPath(level) {
  return (x, y) => doorAt(level, x, y) !== null;
}

export function lightRadius(run) {
  const t = clamp(run.oil / TUNING.oilMax, 0, 1);
  return TUNING.lightRadiusEmpty + (TUNING.lightRadiusFull - TUNING.lightRadiusEmpty) * Math.sqrt(t);
}

export function revealAround(run, px, py, radius) {
  const { maze, explored } = run.level;
  const r = Math.ceil(radius);
  for (let y = Math.floor(py) - r; y <= Math.floor(py) + r; y++) {
    for (let x = Math.floor(px) - r; x <= Math.floor(px) + r; x++) {
      if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) continue;
      if (distance(px, py, x + 0.5, y + 0.5) > radius) continue;
      const i = y * maze.cols + x;
      if (!explored[i]) { explored[i] = 1; run.level.exploredCount++; }
    }
  }
}

export function exploredPercent(run) {
  const level = run.level;
  let floorsSeen = 0;
  for (let y = 0; y < level.maze.rows; y++)
    for (let x = 0; x < level.maze.cols; x++)
      if (!isWall(level.maze, x, y) && level.explored[y * level.maze.cols + x]) floorsSeen++;
  return Math.round((floorsSeen / level.floorTotal) * 100);
}

function solidAt(level, x, y) {
  const cx = Math.floor(x), cy = Math.floor(y);
  return isWall(level.maze, cx, cy) || doorAt(level, cx, cy) !== null;
}

// Circle-versus-grid movement, axis separated so the keeper slides along hedges.
function moveActor(level, actor, dx, dy, radius = 0.3) {
  const tryMove = (nx, ny) => {
    const corners = [
      [nx - radius, ny - radius], [nx + radius, ny - radius],
      [nx - radius, ny + radius], [nx + radius, ny + radius],
    ];
    return !corners.some(([cx, cy]) => solidAt(level, cx, cy));
  };
  if (tryMove(actor.x + dx, actor.y)) actor.x += dx;
  if (tryMove(actor.x, actor.y + dy)) actor.y += dy;
}

export function burst(level, x, y, color, count, speed = 1.6) {
  for (let i = 0; i < count; i++) {
    const a = level.rng.range(0, Math.PI * 2);
    const v = level.rng.range(0.3, 1) * speed;
    level.particles.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.4,
      life: level.rng.range(0.4, 0.9), age: 0, color, size: level.rng.range(1.5, 3.4),
    });
  }
}

// Advance the simulation by dt seconds. `input` is {x, y, dash} from keys or
// a click-to-walk path; `events` collects sounds for audio.js to voice.
export function updateWorld(run, dt, input, events) {
  const level = run.level;
  const player = level.player;
  run.time += dt;
  run.oil = clamp(run.oil - TUNING.oilDrainPerSecond * dt, 0, TUNING.oilMax);
  run.shake = Math.max(0, run.shake - dt * 2.4);

  // --- keeper movement: keys win, otherwise follow the clicked path ---
  let mx = input.x, my = input.y;
  if ((mx !== 0 || my !== 0) && player.path.length) player.path = [];
  if (mx === 0 && my === 0 && player.path.length) {
    const next = player.path[0];
    const tx = next.x + 0.5, ty = next.y + 0.5;
    const d = distance(player.x, player.y, tx, ty);
    if (d < 0.09) player.path.shift();
    else { mx = (tx - player.x) / d; my = (ty - player.y) / d; }
  }
  const mag = Math.hypot(mx, my);
  player.dashing = input.dash && mag > 0 && run.stamina > 1;
  if (player.dashing) run.stamina = clamp(run.stamina - TUNING.staminaDrain * dt, 0, TUNING.staminaMax);
  else run.stamina = clamp(run.stamina + TUNING.staminaRegen * dt, 0, TUNING.staminaMax);
  player.moving = mag > 0;
  if (mag > 0) {
    const speed = TUNING.playerSpeed * (player.dashing ? TUNING.dashMultiplier : 1);
    moveActor(level, player, (mx / mag) * speed * dt, (my / mag) * speed * dt);
    if (mx !== 0) player.facing = mx > 0 ? 1 : -1;
    player.walkPhase += dt * (player.dashing ? 15 : 10);
    if (player.dashing && level.rng.chance(0.55))
      burst(level, player.x, player.y + 0.25, '#ffb35c', 1, 0.5);
  }

  // --- steps, breadcrumbs, exploration memory ---
  const cellX = Math.floor(player.x), cellY = Math.floor(player.y);
  if (cellX !== player.cellX || cellY !== player.cellY) {
    player.cellX = cellX; player.cellY = cellY;
    run.steps++;
    level.breadcrumbs.push({ x: cellX, y: cellY });
    if (level.breadcrumbs.length > 90) level.breadcrumbs.shift();
    events.push('step');
  }
  revealAround(run, player.x, player.y, lightRadius(run) + 0.6);

  collectPickups(run, events);
  updateWardens(run, dt, events);
  updateTraps(run, events);

  for (const p of level.particles) {
    p.age += dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vy -= dt * 0.7;
  }
  level.particles = level.particles.filter((p) => p.age < p.life);

  // --- the gate ---
  if (cellX === level.exit.x && cellY === level.exit.y) {
    if (level.gateOpen) {
      run.score += TUNING.depthClearBonus;
      events.push('gate');
      if (run.depthIndex >= DEPTHS.length - 1) {
        run.phase = 'won';
        run.score += Math.max(0, 2400 - Math.floor(run.time) * 4);
        run.score += exploredPercent(run) * TUNING.scorePerExploredPercent;
      } else {
        run.phase = 'depthClear';
        showBanner(run, `${level.depth.shortName} CLEARED`, 'Press Enter to descend', 99);
      }
    } else if (!level.gateWarnedAt || run.time - level.gateWarnedAt > 4) {
      level.gateWarnedAt = run.time;
      const left = TUNING.shardsPerDepth - shardsHeld(run);
      logEvent(run, `The gate is sealed — ${left} shard${left === 1 ? '' : 's'} still missing.`);
      events.push('sealed');
    }
  }
}

export function shardsHeld(run) {
  return run.level.shards.filter((s) => s.taken).length;
}

function collectPickups(run, events) {
  const level = run.level;
  const player = level.player;
  const near = (item) => distance(player.x, player.y, item.x + 0.5, item.y + 0.5) < 0.55;
  for (const shard of level.shards) {
    if (shard.taken || !near(shard)) continue;
    shard.taken = true;
    run.stats.shards++;
    run.score += TUNING.scorePerShard;
    burst(level, shard.x + 0.5, shard.y + 0.5, '#ffd977', 22, 2.2);
    const held = shardsHeld(run);
    logEvent(run, `Sun Shard ${held} of ${TUNING.shardsPerDepth} gathered.`);
    events.push('shard');
    if (held >= TUNING.shardsPerDepth && !level.gateOpen) {
      level.gateOpen = true;
      showBanner(run, 'THE EXIT GATE IS OPEN', 'Follow the beam of light — run!');
      logEvent(run, 'The seal breaks. The gate stands open!');
      events.push('unseal');
    }
  }
  for (const key of level.keys) {
    if (key.taken || !near(key)) continue;
    key.taken = true;
    run.keysHeld++;
    run.stats.keys++;
    run.score += TUNING.scorePerKey;
    burst(level, key.x + 0.5, key.y + 0.5, '#e8c268', 12, 1.4);
    logEvent(run, 'A brass key. Somewhere, a locked door waits.');
    events.push('key');
  }
  for (const flask of level.flasks) {
    if (flask.taken || !near(flask)) continue;
    flask.taken = true;
    run.stats.flasks++;
    run.score += TUNING.scorePerFlask;
    run.oil = clamp(run.oil + TUNING.oilFlaskRefill, 0, TUNING.oilMax);
    burst(level, flask.x + 0.5, flask.y + 0.5, '#ffb35c', 12, 1.2);
    logEvent(run, 'Lantern oil refilled. The light breathes again.');
    events.push('flask');
  }
  // Locked doors open by touch when a brass key is held.
  for (const door of level.doors) {
    if (door.open) continue;
    if (distance(player.x, player.y, door.x + 0.5, door.y + 0.5) > 1.05) continue;
    if (run.keysHeld > 0) {
      run.keysHeld--;
      door.open = true;
      burst(level, door.x + 0.5, door.y + 0.5, '#c9a45c', 16, 1.6);
      logEvent(run, 'The brass key turns. The vault opens.');
      events.push('door');
    } else if (!door.warnedAt || run.time - door.warnedAt > 4) {
      door.warnedAt = run.time;
      logEvent(run, 'Locked fast. It wants a brass key.');
      events.push('locked');
    }
  }
}

function updateTraps(run, events) {
  const level = run.level;
  const player = level.player;
  for (const trap of level.traps) {
    if (Math.floor(player.x) !== trap.x || Math.floor(player.y) !== trap.y) continue;
    if (run.time - trap.sprungAt < 2.5) continue;
    trap.sprungAt = run.time;
    run.oil = clamp(run.oil - TUNING.thornOilLoss, 0, TUNING.oilMax);
    run.stats.thornHits++;
    run.shake = Math.max(run.shake, 0.35);
    burst(level, player.x, player.y, '#9fd66b', 10, 1.5);
    logEvent(run, 'Thorns! The lantern sputters (−7 oil).');
    events.push('thorn');
  }
}

function updateWardens(run, dt, events) {
  const level = run.level;
  const player = level.player;
  for (const warden of level.wardens) {
    const d = distance(warden.x, warden.y, player.x, player.y);
    const sees = d < TUNING.wardenSightCells &&
      hasLineOfSight(level.maze, warden.x, warden.y, player.x, player.y);
    if (sees && warden.state !== 'chase') {
      warden.state = 'chase';
      logEvent(run, 'A Warden has seen your light!');
      events.push('alert');
    } else if (!sees && warden.state === 'chase' && d > TUNING.wardenSightCells + 2.5) {
      warden.state = 'patrol';
      warden.path = [];
    }
    warden.alert = clamp(warden.alert + (warden.state === 'chase' ? dt * 3 : -dt * 2), 0, 1);

    // Re-path a few times a second: chase the keeper, or drift between
    // far corners of the maze on patrol.
    if (run.time - warden.pathAt > 0.45 || !warden.path.length) {
      warden.pathAt = run.time;
      const from = { x: Math.floor(warden.x), y: Math.floor(warden.y) };
      let goal;
      if (warden.state === 'chase') goal = { x: Math.floor(player.x), y: Math.floor(player.y) };
      else {
        const dist = floodDistances(level.maze, from, blockedForPath(level));
        const options = floorCells(level.maze)
          .filter((c) => dist[c.y * level.maze.cols + c.x] > 9);
        goal = options.length ? level.rng.pick(options) : warden.home;
      }
      warden.path = findPath(level.maze, from, goal, blockedForPath(level)) ?? [];
      if (warden.path.length) warden.path.shift();
    }
    if (warden.path.length) {
      const next = warden.path[0];
      const tx = next.x + 0.5, ty = next.y + 0.5;
      const dd = distance(warden.x, warden.y, tx, ty);
      const speed = warden.state === 'chase' ? TUNING.wardenChaseSpeed : TUNING.wardenPatrolSpeed;
      if (dd < 0.08) warden.path.shift();
      else {
        warden.x += ((tx - warden.x) / dd) * speed * dt;
        warden.y += ((ty - warden.y) / dd) * speed * dt;
        warden.facing = tx >= warden.x ? 1 : -1;
      }
    }
    warden.phase += dt * (warden.state === 'chase' ? 7 : 3.5);

    if (d < 0.62 && run.time > player.invulnerableUntil) {
      player.invulnerableUntil = run.time + TUNING.invulnerableSeconds;
      run.oil = clamp(run.oil - TUNING.wardenTouchOilLoss, 0, TUNING.oilMax);
      run.stats.wardenHits++;
      run.shake = 0.8;
      burst(level, player.x, player.y, '#ff7a5c', 20, 2.4);
      logEvent(run, 'The Warden drains your lantern (−22 oil)!');
      events.push('hit');
      // The Warden recoils to its home corner, giving the keeper a chance.
      warden.x = warden.home.x + 0.5;
      warden.y = warden.home.y + 0.5;
      warden.state = 'patrol';
      warden.path = [];
      if (run.oil <= 0 && run.stats.wardenHits >= 3) {
        // Never a hard game-over by oil alone: the flame gutters but holds.
        run.oil = 12;
        logEvent(run, 'The flame gutters… and holds. Keep going.');
      }
    }
  }
}

// Click-to-walk: pathfind to a clicked cell, doors counting as walls until
// their key is held (then the keeper walks up and the touch opens them).
export function setWalkTarget(run, cellX, cellY) {
  const level = run.level;
  const from = { x: Math.floor(level.player.x), y: Math.floor(level.player.y) };
  const path = findPath(level.maze, from, { x: cellX, y: cellY }, blockedForPath(level));
  if (path && path.length > 1) {
    level.player.path = path.slice(1);
    level.player.pathTarget = { x: cellX, y: cellY };
    return true;
  }
  return false;
}
