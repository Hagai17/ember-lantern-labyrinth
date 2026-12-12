# Ember Lantern Labyrinth

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Hagai17/ember-lantern-labyrinth/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Hagai17/ember-lantern-labyrinth/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A lantern-lit maze crawler for the desktop browser. You are the keeper of a
small, stubborn flame in a labyrinth that grows itself anew from a seed:
hedge walls and torchlight in the Moss Garden, ember stone in the Crypt,
moonlit ice in the Frost Hollow. In each of the three depths, five **Sun
Shards** unseal the exit gate — its beam of light is visible through the fog,
so the way out is always worth finding. Brass keys open locked vaults, thorn
beds and patrolling **Wardens** drain your lantern oil (and your light
shrinks as the oil falls), and the map in the keeper's panel fills in as you
explore. Every run is timed, every step counted, and dawn grades you from
Wandering Wick to Keeper of the Dawn.

## How to play

Open `game/index.html` in a desktop browser (or serve the folder with any
static server). No network, no build step, no dependencies.

- **WASD / arrow keys** — walk the maze
- **Shift / Space** — dash (stamina gauge)
- **Click a corridor** — pathfind there
- **P** pause · **M** mute · **R** restart · **Enter** start / descend
- `?seed=anything` grows a particular labyrinth; `?shot=cover|depth|exit|win`
  stages the deterministic screenshot scenes

## What's inside

- `game/src/maze.js` — recursive-backtracker generation with braided loops,
  BFS pathfinding, flood-fill placement, Warden line-of-sight
- `game/src/world.js` — level stocking (shard vaults, keys, doors, thorns,
  oil flasks, Wardens) and the simulation: collision, dash, oil, hunting AI,
  exploration memory, scoring
- `game/src/render.js` — canvas painting: textured walls, torches, fog of
  war, the gate beam, keeper and Warden sprites, the filling map and panel
- `game/src/audio.js` — synthesized WebAudio pad and effects, no audio files
- `game/src/input.js`, `game/src/config.js`, `game/src/random.js`,
  `game/src/shots.js`, `game/src/main.js` — input, palettes/tuning, seeded
  RNG, screenshot scenes, game loop
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the output
  directory and writes `dossier.json` via `vendor/makefun-game.ts`

Run the hand-in locally with `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`.

## License

MIT — see [LICENSE](LICENSE).
