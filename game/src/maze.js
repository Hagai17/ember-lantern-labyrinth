// Maze growing and maze thinking: recursive-backtracker generation with
// braided loops, breadth-first pathfinding for click-to-walk and the Wardens,
// flood-fill distances for placing treasure far from the start, and a
// supercover line-of-sight test so Wardens only hunt what they can see.

export const WALL = 1;
export const FLOOR = 0;

export function generateMaze(cols, rows, rng, braidChance) {
  const grid = new Uint8Array(cols * rows).fill(WALL);
  const at = (x, y) => y * cols + x;
  const stack = [[1, 1]];
  grid[at(1, 1)] = FLOOR;
  const dirs = [[2, 0], [-2, 0], [0, 2], [0, -2]];
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = dirs
      .map(([dx, dy]) => [cx + dx, cy + dy, dx, dy])
      .filter(([nx, ny]) => nx > 0 && ny > 0 && nx < cols - 1 && ny < rows - 1 && grid[at(nx, ny)] === WALL);
    if (!options.length) { stack.pop(); continue; }
    const [nx, ny, dx, dy] = rng.pick(options);
    grid[at(cx + dx / 2, cy + dy / 2)] = FLOOR;
    grid[at(nx, ny)] = FLOOR;
    stack.push([nx, ny]);
  }
  // Braiding: knock through some dead ends so the labyrinth loops and a
  // chase can be escaped instead of ending in a corner.
  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      if (grid[at(x, y)] !== FLOOR) continue;
      const walls = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .filter(([dx, dy]) => grid[at(x + dx, y + dy)] === WALL);
      if (walls.length === 3 && rng.chance(braidChance)) {
        const removable = walls.filter(([dx, dy]) => {
          const bx = x + dx * 2, by = y + dy * 2;
          return bx > 0 && by > 0 && bx < cols - 1 && by < rows - 1 && grid[at(bx, by)] === FLOOR;
        });
        if (removable.length) {
          const [dx, dy] = rng.pick(removable);
          grid[at(x + dx, y + dy)] = FLOOR;
        }
      }
    }
  }
  return { cols, rows, grid };
}

export function isWall(maze, x, y) {
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return true;
  return maze.grid[y * maze.cols + x] === WALL;
}

export function floorCells(maze) {
  const cells = [];
  for (let y = 0; y < maze.rows; y++)
    for (let x = 0; x < maze.cols; x++)
      if (!isWall(maze, x, y)) cells.push({ x, y });
  return cells;
}

export function deadEnds(maze) {
  return floorCells(maze).filter(({ x, y }) =>
    [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => isWall(maze, x + dx, y + dy)).length === 3);
}

// Breadth-first distances from one cell; blocked(x,y) lets locked doors and
// thorn beds count as walls for whoever is asking.
export function floodDistances(maze, start, blocked = () => false) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [start];
  dist[start.y * maze.cols + start.x] = 0;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    const d = dist[y * maze.cols + x];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (isWall(maze, nx, ny) || blocked(nx, ny)) continue;
      if (dist[ny * maze.cols + nx] !== -1) continue;
      dist[ny * maze.cols + nx] = d + 1;
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

// Shortest cell path from start to goal (both inclusive), or null.
export function findPath(maze, start, goal, blocked = () => false) {
  if (isWall(maze, goal.x, goal.y) || blocked(goal.x, goal.y)) return null;
  const prev = new Int32Array(maze.cols * maze.rows).fill(-2);
  const queue = [start];
  prev[start.y * maze.cols + start.x] = -1;
  for (let head = 0; head < queue.length; head++) {
    const { x, y } = queue[head];
    if (x === goal.x && y === goal.y) break;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (isWall(maze, nx, ny) || blocked(nx, ny)) continue;
      if (prev[ny * maze.cols + nx] !== -2) continue;
      prev[ny * maze.cols + nx] = y * maze.cols + x;
      queue.push({ x: nx, y: ny });
    }
  }
  const goalIndex = goal.y * maze.cols + goal.x;
  if (prev[goalIndex] === -2) return null;
  const path = [];
  for (let i = goalIndex; i !== -1; i = prev[i])
    path.push({ x: i % maze.cols, y: Math.floor(i / maze.cols) });
  return path.reverse();
}

// Can a Warden at (ax,ay) see the keeper at (bx,by)? Sampled supercover line:
// any wall cell the segment passes through blocks the view.
export function hasLineOfSight(maze, ax, ay, bx, by) {
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) * 4);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const x = Math.floor(ax + (bx - ax) * t);
    const y = Math.floor(ay + (by - ay) * t);
    if (isWall(maze, x, y)) return false;
  }
  return true;
}
