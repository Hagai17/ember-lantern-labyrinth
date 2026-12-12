// Keyboard and mouse: WASD/arrows to walk, Shift/Space to dash, click a
// corridor to pathfind there, Enter to start/descend, P pause, M mute,
// R restart. Input only reports intent; world.js decides what it means.

import { VIEW } from './config.js';
import { cameraFor } from './render.js';

const KEY_DIRS = {
  ArrowUp: [0, -1], KeyW: [0, -1],
  ArrowDown: [0, 1], KeyS: [0, 1],
  ArrowLeft: [-1, 0], KeyA: [-1, 0],
  ArrowRight: [1, 0], KeyD: [1, 0],
};

export function createInput(canvas, handlers) {
  const held = new Set();
  const input = {
    x: 0, y: 0, dash: false,
    read() {
      let x = 0, y = 0;
      for (const code of held) {
        const dir = KEY_DIRS[code];
        if (dir) { x += dir[0]; y += dir[1]; }
      }
      input.x = Math.sign(x);
      input.y = Math.sign(y);
      input.dash = held.has('ShiftLeft') || held.has('ShiftRight') || held.has('Space');
      return input;
    },
  };

  window.addEventListener('keydown', (event) => {
    if (KEY_DIRS[event.code] || event.code === 'Space') event.preventDefault();
    if (event.repeat) return;
    held.add(event.code);
    if (event.code === 'Enter') handlers.onConfirm();
    else if (event.code === 'KeyP' || event.code === 'Escape') handlers.onPause();
    else if (event.code === 'KeyM') handlers.onMute();
    else if (event.code === 'KeyR') handlers.onRestart();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('pointerdown', (event) => {
    const rect = canvas.getBoundingClientRect();
    const scaleX = VIEW.width / rect.width;
    const scaleY = VIEW.height / rect.height;
    const px = (event.clientX - rect.left) * scaleX;
    const py = (event.clientY - rect.top) * scaleY;
    if (px >= VIEW.playWidth) return; // clicks on the panel do nothing
    const cam = handlers.camera();
    const cellX = Math.floor((px + cam.x) / VIEW.tile);
    const cellY = Math.floor((py + cam.y) / VIEW.tile);
    handlers.onClickCell(cellX, cellY);
  });

  return input;
}

export { cameraFor };
