// Ember Lantern Labyrinth — entry point. Wires the canvas, input, audio and
// simulation together, runs the frame loop, and handles the run lifecycle:
// title → three depths of shard-hunting → dawn, with pause, mute and restart.
// A ?shot= scene freezes the clock for deterministic screenshots; ?seed=
// grows a particular labyrinth so runs can be shared and replayed.

import { VIEW, DEPTHS } from './config.js';
import { createRun, buildLevel, updateWorld, setWalkTarget, logEvent, showBanner } from './world.js';
import { renderGame, cameraFor } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { applyShotScene, SHOT_CLOCK } from './shots.js';

const canvas = document.getElementById('game');
const statusLine = document.getElementById('status');
canvas.width = VIEW.width;
canvas.height = VIEW.height;
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const seed = params.get('seed') ?? 'ember-lantern';
const shotName = params.get('shot');
const audio = createAudio();

let run = createRun(seed);
buildLevel(run, 0);
logEvent(run, 'The Moss Garden. Five Sun Shards hide here.');
const shotMode = shotName ? applyShotScene(run, shotName) : false;

function announce(text) {
  statusLine.textContent = text;
}

function startRun() {
  run = createRun(seed);
  buildLevel(run, 0);
  run.phase = 'playing';
  logEvent(run, 'The Moss Garden. Five Sun Shards hide here.');
  showBanner(run, DEPTHS[0].name.toUpperCase(), DEPTHS[0].objective, 3.2);
  audio.unlock();
  audio.play('start');
  announce('Depth one, the Moss Garden. Gather five Sun Shards to unseal the gate.');
}

function descend() {
  const next = run.depthIndex + 1;
  buildLevel(run, next);
  run.phase = 'playing';
  run.oil = Math.min(100, run.oil + 30);
  logEvent(run, `${DEPTHS[next].name}. The dark deepens.`);
  showBanner(run, DEPTHS[next].name.toUpperCase(), DEPTHS[next].objective, 3.2);
  audio.play('descend');
  announce(`${DEPTHS[next].name}. Gather five Sun Shards.`);
}

const input = createInput(canvas, {
  camera: () => cameraFor(run),
  onConfirm() {
    audio.unlock();
    if (run.phase === 'title' || run.phase === 'won') startRun();
    else if (run.phase === 'depthClear') descend();
  },
  onPause() {
    if (run.phase === 'playing') { run.phase = 'paused'; announce('Paused.'); }
    else if (run.phase === 'paused') { run.phase = 'playing'; announce('Walking again.'); }
  },
  onMute() {
    audio.unlock();
    announce(audio.toggleMute() ? 'Sound off.' : 'Sound on.');
  },
  onRestart() {
    if (run.phase !== 'title') startRun();
  },
  onClickCell(cellX, cellY) {
    audio.unlock();
    if (run.phase === 'title' || run.phase === 'won') { startRun(); return; }
    if (run.phase !== 'playing') return;
    if (setWalkTarget(run, cellX, cellY)) announce('Pathfinding to the clicked corridor.');
  },
});

let lastTimestamp = null;
function frame(timestamp) {
  requestAnimationFrame(frame);
  if (shotMode) {
    renderGame(ctx, run, SHOT_CLOCK);
    return;
  }
  const now = timestamp / 1000;
  const dt = lastTimestamp === null ? 0 : Math.min(0.05, now - lastTimestamp);
  lastTimestamp = now;
  if (run.phase === 'playing' && dt > 0) {
    const events = [];
    updateWorld(run, dt, input.read(), events);
    for (const event of events) audio.play(event);
    if (run.phase === 'won') {
      audio.play('gate');
      announce(`You escaped at dawn. Final score ${run.score}.`);
    } else if (run.phase === 'depthClear') {
      announce('Depth cleared. Press Enter to descend.');
    }
  }
  renderGame(ctx, run, now);
}
requestAnimationFrame(frame);

// A small handle for play-testing in the console and automated checks.
window.emberLantern = {
  get run() { return run; },
  startRun,
  descend,
};
