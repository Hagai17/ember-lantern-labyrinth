// Painting the labyrinth: textured hedge-and-stone walls with lit crowns,
// flagstone floors, torches, the sealed gate and its beam of light, glowing
// Sun Shards, brass keys, thorn beds, the lantern keeper and the Wardens,
// fog-of-war darkness with remembered corridors, fireflies and embers — and
// the keeper's panel with the filling map, clock, step count and oil gauge.

import { VIEW, TUNING, formatClock, gradeForScore } from './config.js';
import { isWall } from './maze.js';
import { cellHash, clamp, lerp } from './random.js';
import { lightRadius, shardsHeld, exploredPercent } from './world.js';

const SERIF = 'Georgia, "Palatino Linotype", "DejaVu Serif", serif';
const SANS = '"Segoe UI", "Helvetica Neue", "DejaVu Sans", sans-serif';

export function cameraFor(run) {
  const level = run.level;
  const t = VIEW.tile;
  const worldW = level.maze.cols * t;
  const worldH = level.maze.rows * t;
  const px = level.player.x * t;
  const py = level.player.y * t;
  const shakeX = run.shake > 0 ? (cellHash(Math.floor(run.time * 40), 3) - 0.5) * 10 * run.shake : 0;
  const shakeY = run.shake > 0 ? (cellHash(7, Math.floor(run.time * 40)) - 0.5) * 8 * run.shake : 0;
  return {
    x: clamp(px - VIEW.playWidth / 2, 0, Math.max(0, worldW - VIEW.playWidth)) + shakeX,
    y: clamp(py - VIEW.height / 2, 0, Math.max(0, worldH - VIEW.height)) + shakeY,
  };
}

export function renderGame(ctx, run, now) {
  const level = run.level;
  const pal = level.depth.palette;
  ctx.fillStyle = pal.sky;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const cam = cameraFor(run);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, VIEW.playWidth, VIEW.height);
  ctx.clip();
  drawMaze(ctx, run, cam, now);
  drawEntities(ctx, run, cam, now);
  drawDarkness(ctx, run, cam, now);
  drawGlowAndParticles(ctx, run, cam, now);
  ctx.restore();
  drawPanel(ctx, run, now);
  if (run.banner && run.time < run.banner.until && run.phase === 'playing')
    drawBanner(ctx, run.banner.text, run.banner.sub, pal.accent);
  if (run.phase === 'title') drawTitle(ctx, run, now);
  if (run.phase === 'paused') drawPaused(ctx, run);
  if (run.phase === 'depthClear') drawDepthClear(ctx, run, now);
  if (run.phase === 'won') drawWin(ctx, run, now);
}

function visibleCells(run, cam) {
  const t = VIEW.tile;
  const x0 = Math.max(0, Math.floor(cam.x / t));
  const y0 = Math.max(0, Math.floor(cam.y / t));
  const x1 = Math.min(run.level.maze.cols - 1, Math.ceil((cam.x + VIEW.playWidth) / t));
  const y1 = Math.min(run.level.maze.rows - 1, Math.ceil((cam.y + VIEW.height) / t));
  return { x0, y0, x1, y1 };
}

function drawMaze(ctx, run, cam, now) {
  const level = run.level;
  const pal = level.depth.palette;
  const t = VIEW.tile;
  const { x0, y0, x1, y1 } = visibleCells(run, cam);
  // Floors first, then walls so crowns overlap the corridor below them.
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      if (isWall(level.maze, x, y)) continue;
      const sx = x * t - cam.x, sy = y * t - cam.y;
      ctx.fillStyle = (x + y) % 2 === 0 ? pal.floorA : pal.floorB;
      ctx.fillRect(sx, sy, t, t);
      ctx.strokeStyle = pal.floorLine;
      ctx.lineWidth = 1;
      ctx.strokeRect(sx + 0.5, sy + 0.5, t - 1, t - 1);
      // Bevelled flagstone: a pale inner edge along the top and left, so
      // each walkable cell reads as a sunken slab between raised walls.
      ctx.strokeStyle = 'rgba(255,255,255,0.30)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(sx + 2.5, sy + t - 3);
      ctx.lineTo(sx + 2.5, sy + 2.5);
      ctx.lineTo(sx + t - 3, sy + 2.5);
      ctx.stroke();
      const h = cellHash(x, y, level.depthIndex);
      if (h > 0.55) { // worn speckle and moss flecks
        ctx.fillStyle = pal.speckle;
        for (let i = 0; i < 4; i++) {
          const fx = sx + 6 + cellHash(x, y, i + 11) * (t - 12);
          const fy = sy + 6 + cellHash(x, y, i + 23) * (t - 12);
          ctx.globalAlpha = 0.35 + cellHash(x, y, i + 37) * 0.4;
          ctx.beginPath();
          ctx.arc(fx, fy, 1.4 + cellHash(x, y, i + 41) * 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }
      if (h > 0.86) { // a crack wandering across the flagstone
        ctx.strokeStyle = pal.floorLine;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        let cx = sx + 8 + h * 20, cy = sy + 6;
        ctx.moveTo(cx, cy);
        for (let i = 0; i < 3; i++) {
          cx += (cellHash(x, y, i + 53) - 0.5) * 16;
          cy += t / 3.4;
          ctx.lineTo(cx, cy);
        }
        ctx.stroke();
      }
    }
  }
  // Breadcrumb trail: faint ember dots where the keeper has walked.
  ctx.fillStyle = pal.accent;
  level.breadcrumbs.forEach((c, i) => {
    const sx = (c.x + 0.5) * t - cam.x, sy = (c.y + 0.5) * t - cam.y;
    if (sx < -t || sy < -t || sx > VIEW.playWidth + t || sy > VIEW.height + t) return;
    ctx.globalAlpha = 0.05 + (i / Math.max(1, level.breadcrumbs.length)) * 0.22;
    ctx.beginPath();
    ctx.arc(sx, sy, 2.6, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++)
      if (isWall(level.maze, x, y)) drawWallCell(ctx, run, cam, x, y, now);
}

function drawWallCell(ctx, run, cam, x, y, now) {
  const level = run.level;
  const pal = level.depth.palette;
  const t = VIEW.tile;
  const sx = x * t - cam.x, sy = y * t - cam.y;
  const floorBelow = !isWall(level.maze, x, y + 1);
  const floorLeft = !isWall(level.maze, x - 1, y);
  const floorRight = !isWall(level.maze, x + 1, y);
  const h = cellHash(x, y, 101 + level.depthIndex);
  // Drop shadow cast onto the corridor floor south and east of the block,
  // so the wall stands proud of the path instead of tiling flat with it.
  if (floorBelow) {
    const cast = ctx.createLinearGradient(sx, sy + t, sx, sy + t + 14);
    cast.addColorStop(0, 'rgba(0,0,0,0.45)');
    cast.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cast;
    ctx.fillRect(sx, sy + t, t, 14);
  }
  if (floorRight) {
    const cast = ctx.createLinearGradient(sx + t, sy, sx + t + 9, sy);
    cast.addColorStop(0, 'rgba(0,0,0,0.32)');
    cast.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cast;
    ctx.fillRect(sx + t, sy, 9, t);
  }
  // The block itself: a near-black body, a top slab inset from the cell
  // edges, and a bright rim where the lantern light catches its crown.
  ctx.fillStyle = pal.wallFace;
  ctx.fillRect(sx, sy, t, t);
  const crownH = floorBelow ? t * 0.70 : t;
  const grad = ctx.createLinearGradient(sx, sy, sx, sy + crownH);
  grad.addColorStop(0, pal.wallTop);
  grad.addColorStop(0.55, pal.wallTop);
  grad.addColorStop(1, pal.wallFace);
  ctx.fillStyle = grad;
  ctx.fillRect(sx + 2, sy + 2, t - 4, crownH - 3);
  // Bright top rim and side rims on every edge that faces a corridor:
  // the maze silhouette stays unmistakable even at contact-sheet size.
  ctx.fillStyle = pal.wallEdge;
  ctx.fillRect(sx + 2, sy + 2, t - 4, 4);
  if (floorLeft) { ctx.globalAlpha = 0.75; ctx.fillRect(sx, sy, 3, t); }
  if (floorRight) { ctx.globalAlpha = 0.5; ctx.fillRect(sx + t - 3, sy, 3, t); }
  ctx.globalAlpha = 1;
  if (floorBelow) {
    // Lit lip where the slab overhangs, then the shadowed front face with
    // two stone courses, darkening to the floor line.
    ctx.fillStyle = pal.wallEdge;
    ctx.globalAlpha = 0.9;
    ctx.fillRect(sx, sy + crownH - 1, t, 3);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,0.07)';
    ctx.fillRect(sx + 3, sy + crownH + 8, t - 6, 1.6);
    ctx.fillRect(sx + 3, sy + crownH + 17, t - 6, 1.6);
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(sx, sy + t - 5, t, 5);
  }
  // Stone courses / hedge clumps, seeded per cell.
  ctx.fillStyle = pal.wallEdge;
  ctx.globalAlpha = 0.22;
  for (let i = 0; i < 3; i++) {
    const bx = sx + 4 + cellHash(x, y, i + 61) * (t - 14);
    const by = sy + 4 + cellHash(x, y, i + 71) * (crownH - 12);
    ctx.beginPath();
    ctx.ellipse(bx, by, 5 + cellHash(x, y, i + 83) * 6, 3.4, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (h > 0.80) { // vines spilling over the crown
    ctx.strokeStyle = pal.vine;
    ctx.globalAlpha = 0.5;
    ctx.lineWidth = 3;
    for (let i = 0; i < 2; i++) {
      const vx = sx + 8 + cellHash(x, y, i + 97) * (t - 16);
      ctx.beginPath();
      ctx.moveTo(vx, sy + 2);
      ctx.quadraticCurveTo(vx + 5, sy + crownH * 0.55, vx - 3, sy + crownH + 4);
      ctx.stroke();
      ctx.fillStyle = pal.vine;
      ctx.beginPath();
      ctx.ellipse(vx + 3, sy + crownH * 0.4, 4.6, 2.8, 0.7, 0, Math.PI * 2);
      ctx.ellipse(vx - 3, sy + crownH * 0.68, 4, 2.4, -0.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  if (h > 0.9) { // a small bloom or ember crystal in the wall
    ctx.fillStyle = pal.flower;
    const fx = sx + 10 + h * 22, fy = sy + 9 + cellHash(x, y, 113) * 14;
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.ellipse(fx + Math.cos(a) * 3.4, fy + Math.sin(a) * 3.4, 2.6, 1.7, a, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath();
    ctx.arc(fx, fy, 1.8, 0, Math.PI * 2);
    ctx.fill();
  }
  // Torches on some corridor-facing walls, flames flickering.
  if (floorBelow && h > 0.78 && h <= 0.9) {
    const tx = sx + t / 2, ty = sy + crownH - 2;
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(tx, ty + 10);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    const flicker = 0.82 + Math.sin(now * 11 + x * 3.1 + y * 1.7) * 0.18;
    const flame = ctx.createRadialGradient(tx, ty - 5, 1, tx, ty - 5, 13 * flicker);
    flame.addColorStop(0, 'rgba(255,240,190,0.95)');
    flame.addColorStop(0.4, 'rgba(255,170,70,0.75)');
    flame.addColorStop(1, 'rgba(255,110,40,0)');
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.ellipse(tx, ty - 5, 7 * flicker, 11 * flicker, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawEntities(ctx, run, cam, now) {
  const level = run.level;
  const t = VIEW.tile;
  const px = (wx) => wx * t - cam.x;
  const py = (wy) => wy * t - cam.y;
  drawExitGate(ctx, run, px(level.exit.x + 0.5), py(level.exit.y + 0.5), now);
  for (const trap of level.traps) drawThornBed(ctx, run, px(trap.x + 0.5), py(trap.y + 0.5), trap, now);
  for (const door of level.doors) if (!door.open) drawLockedDoor(ctx, px(door.x + 0.5), py(door.y + 0.5), now);
  for (const flask of level.flasks) if (!flask.taken) drawOilFlask(ctx, px(flask.x + 0.5), py(flask.y + 0.5), now);
  for (const key of level.keys) if (!key.taken) drawBrassKey(ctx, px(key.x + 0.5), py(key.y + 0.5), now);
  for (const shard of level.shards) if (!shard.taken) drawSunShard(ctx, px(shard.x + 0.5), py(shard.y + 0.5), now);
  // Click-to-walk path: a dotted golden thread.
  if (level.player.path.length) {
    ctx.fillStyle = '#ffd977';
    for (const cell of level.player.path) {
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.arc(px(cell.x + 0.5), py(cell.y + 0.5), 3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  for (const warden of level.wardens) drawWarden(ctx, run, px(warden.x), py(warden.y), warden, now);
  drawKeeper(ctx, run, px(level.player.x), py(level.player.y), now);
}

function drawExitGate(ctx, run, sx, sy, now) {
  const level = run.level;
  const open = level.gateOpen;
  const t = VIEW.tile;
  // Beam of light: sealed it is a faint promise, open it blazes.
  const beamW = open ? 30 : 15;
  const beam = ctx.createLinearGradient(sx, sy - 190, sx, sy);
  beam.addColorStop(0, 'rgba(255,236,170,0)');
  beam.addColorStop(1, open ? 'rgba(255,224,140,0.55)' : 'rgba(255,224,140,0.16)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(sx - beamW, sy);
  ctx.lineTo(sx - beamW * 0.35, sy - 190);
  ctx.lineTo(sx + beamW * 0.35, sy - 190);
  ctx.lineTo(sx + beamW, sy);
  ctx.closePath();
  ctx.fill();
  // Stone arch with rune stones.
  ctx.fillStyle = '#453c33';
  ctx.fillRect(sx - t * 0.46, sy - t * 0.52, 9, t * 1.04);
  ctx.fillRect(sx + t * 0.46 - 9, sy - t * 0.52, 9, t * 1.04);
  ctx.fillStyle = '#574b3e';
  ctx.fillRect(sx - t * 0.52, sy - t * 0.66, t * 1.04, 11);
  ctx.fillStyle = '#857768';
  ctx.fillRect(sx - t * 0.52, sy - t * 0.66, t * 1.04, 3);
  const portal = ctx.createRadialGradient(sx, sy, 2, sx, sy, t * 0.5);
  if (open) {
    portal.addColorStop(0, 'rgba(255,250,220,0.98)');
    portal.addColorStop(0.55, 'rgba(255,205,110,0.85)');
    portal.addColorStop(1, 'rgba(255,160,60,0.25)');
  } else {
    portal.addColorStop(0, 'rgba(120,110,140,0.75)');
    portal.addColorStop(1, 'rgba(50,44,70,0.9)');
  }
  ctx.fillStyle = portal;
  ctx.beginPath();
  ctx.ellipse(sx, sy + 2, t * 0.34, t * 0.5, 0, 0, Math.PI * 2);
  ctx.fill();
  // Five rune sockets above the arch, lit as shards are gathered.
  const held = shardsHeld(run);
  for (let i = 0; i < TUNING.shardsPerDepth; i++) {
    const rx = sx + (i - 2) * 13, ry = sy - t * 0.66 - 9;
    ctx.save();
    ctx.translate(rx, ry);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i < held ? '#ffd977' : 'rgba(90,84,110,0.85)';
    if (i < held) { ctx.shadowColor = '#ffca55'; ctx.shadowBlur = 9; }
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
  }
  ctx.shadowBlur = 0;
  // Label so the way out reads at a glance.
  ctx.font = `700 13px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = open ? '#ffe9a8' : 'rgba(220,214,235,0.9)';
  ctx.strokeStyle = 'rgba(0,0,0,0.65)';
  ctx.lineWidth = 3;
  const label = open ? 'EXIT — OPEN!' : `EXIT GATE · ${held}/5 SHARDS`;
  const labelY = Math.min(sy + t * 0.78, VIEW.height - 6);
  ctx.strokeText(label, sx, labelY);
  ctx.fillText(label, sx, labelY);
  if (open) { // rising motes in the beam
    ctx.fillStyle = '#ffe9a8';
    for (let i = 0; i < 7; i++) {
      const my = sy - ((now * 34 + i * 27) % 150);
      const mx = sx + Math.sin(now * 2 + i * 2.4) * 12;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.arc(mx, my, 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function drawSunShard(ctx, sx, sy, now) {
  const bob = Math.sin(now * 2.6 + sx * 0.05) * 3.5;
  const glow = ctx.createRadialGradient(sx, sy + bob, 1, sx, sy + bob, 30);
  glow.addColorStop(0, 'rgba(255,224,140,0.65)');
  glow.addColorStop(1, 'rgba(255,190,80,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(sx, sy + bob, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(sx, sy + bob);
  ctx.rotate(Math.sin(now * 1.8 + sx) * 0.22);
  const body = ctx.createLinearGradient(0, -15, 0, 15);
  body.addColorStop(0, '#fff6d8');
  body.addColorStop(0.5, '#ffd35c');
  body.addColorStop(1, '#f08c2e');
  ctx.fillStyle = body;
  ctx.shadowColor = '#ffca55';
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(9, 0);
  ctx.lineTo(0, 16);
  ctx.lineTo(-9, 0);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(122,66,0,0.65)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.85)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(0, -16);
  ctx.lineTo(0, 16);
  ctx.moveTo(-9, 0);
  ctx.lineTo(9, 0);
  ctx.stroke();
  ctx.restore();
  ctx.fillStyle = '#fff3c4';
  for (let i = 0; i < 3; i++) {
    const a = now * 2.2 + i * 2.1 + sx;
    ctx.globalAlpha = 0.8;
    ctx.beginPath();
    ctx.arc(sx + Math.cos(a) * 15, sy + bob + Math.sin(a) * 11, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawBrassKey(ctx, sx, sy, now) {
  const bob = Math.sin(now * 3 + sy) * 2.5;
  ctx.save();
  ctx.translate(sx, sy + bob);
  ctx.rotate(-0.5 + Math.sin(now * 1.6) * 0.12);
  // Dark under-stroke first, so the brass reads on pale flagstones.
  for (const [style, width] of [['rgba(58,38,10,0.85)', 7.5], ['#e8c268', 4]]) {
  ctx.strokeStyle = style;
  ctx.lineWidth = width;
  ctx.shadowColor = 'rgba(232,194,104,0.8)';
  ctx.shadowBlur = 8;
  ctx.beginPath();
  ctx.arc(-8, 0, 6.5, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-2, 0);
  ctx.lineTo(15, 0);
  ctx.moveTo(10, 0);
  ctx.lineTo(10, 6);
  ctx.moveTo(15, 0);
  ctx.lineTo(15, 7);
  ctx.stroke();
  }
  ctx.restore();
  ctx.shadowBlur = 0;
}

function drawOilFlask(ctx, sx, sy, now) {
  const bob = Math.sin(now * 2.4 + sx * 0.1) * 2;
  ctx.save();
  ctx.translate(sx, sy + bob);
  const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, 22);
  glow.addColorStop(0, 'rgba(255,179,92,0.5)');
  glow.addColorStop(1, 'rgba(255,179,92,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a4a22';
  ctx.beginPath();
  ctx.ellipse(0, 5, 8.5, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffb35c';
  ctx.beginPath();
  ctx.ellipse(0, 7, 6.5, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5a3a1e';
  ctx.fillRect(-3, -11, 6, 7);
  ctx.fillStyle = '#c9a45c';
  ctx.fillRect(-4, -13, 8, 3.5);
  ctx.fillStyle = 'rgba(255,255,255,0.75)';
  ctx.beginPath();
  ctx.ellipse(-3, 2, 2, 4.5, 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawLockedDoor(ctx, sx, sy, now) {
  const t = VIEW.tile;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = '#4c3421';
  ctx.fillRect(-t / 2 + 2, -t / 2 + 1, t - 4, t - 2);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? '#5d4028' : '#54381f';
    ctx.fillRect(-t / 2 + 3 + i * ((t - 6) / 4), -t / 2 + 2, (t - 6) / 4 - 1.5, t - 4);
  }
  ctx.fillStyle = '#2e2a33';
  ctx.fillRect(-t / 2 + 2, -t / 2 + 7, t - 4, 5);
  ctx.fillRect(-t / 2 + 2, t / 2 - 12, t - 4, 5);
  ctx.fillStyle = '#8f96a3';
  for (const [rx, ry] of [[-14, -t / 2 + 9.5], [14, -t / 2 + 9.5], [-14, t / 2 - 9.5], [14, t / 2 - 9.5]]) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Brass padlock, gently swinging.
  ctx.rotate(Math.sin(now * 1.7) * 0.05);
  ctx.strokeStyle = '#c9a45c';
  ctx.lineWidth = 3.4;
  ctx.beginPath();
  ctx.arc(0, -3, 6, Math.PI, 0);
  ctx.stroke();
  const lock = ctx.createLinearGradient(0, -4, 0, 12);
  lock.addColorStop(0, '#e8c268');
  lock.addColorStop(1, '#a87f34');
  ctx.fillStyle = lock;
  ctx.shadowColor = 'rgba(232,194,104,0.7)';
  ctx.shadowBlur = 7;
  ctx.beginPath();
  ctx.roundRect(-8, -4, 16, 15, 3);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#3a2a10';
  ctx.beginPath();
  ctx.arc(0, 2.5, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillRect(-1.2, 2.5, 2.4, 5);
  ctx.restore();
  ctx.font = `700 10.5px ${SANS}`;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f0d492';
  ctx.strokeStyle = 'rgba(0,0,0,0.7)';
  ctx.lineWidth = 3;
  const labelY = sy + t / 2 + 12 > VIEW.height - 42 ? sy - t / 2 - 7 : sy + t / 2 + 12;
  ctx.strokeText('LOCKED', sx, labelY);
  ctx.fillText('LOCKED', sx, labelY);
}

function drawThornBed(ctx, run, sx, sy, trap, now) {
  const sprung = run.time - trap.sprungAt < 0.6;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.fillStyle = 'rgba(38,52,30,0.85)';
  ctx.beginPath();
  ctx.ellipse(0, 4, 19, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 9; i++) {
    const bx = -15 + cellHash(trap.x, trap.y, i + 201) * 30;
    const lean = (cellHash(trap.x, trap.y, i + 211) - 0.5) * 9;
    const height = (11 + cellHash(trap.x, trap.y, i + 223) * 13) * (sprung ? 1.35 : 1);
    ctx.strokeStyle = i % 3 ? '#5d7d43' : '#7fa653';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(bx, 10);
    ctx.quadraticCurveTo(bx + lean, 10 - height * 0.6, bx + lean * 1.6, 10 - height);
    ctx.stroke();
    ctx.fillStyle = '#d8e6c8';
    ctx.beginPath();
    ctx.moveTo(bx + lean * 1.6, 10 - height - 4);
    ctx.lineTo(bx + lean * 1.6 - 2.4, 10 - height + 2);
    ctx.lineTo(bx + lean * 1.6 + 2.4, 10 - height + 2);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawKeeper(ctx, run, sx, sy, now) {
  const player = run.level.player;
  const bob = player.moving ? Math.abs(Math.sin(player.walkPhase)) * 3.2 : Math.sin(now * 2.2) * 1.1;
  const blink = run.time < player.invulnerableUntil && Math.floor(now * 14) % 2 === 0;
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(1.14, 1.14);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.beginPath();
  ctx.ellipse(0, 17, 13, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = blink ? 0.45 : 1;
  ctx.scale(player.facing, 1);
  // Cloak: a deep teal bell with a golden hem.
  const cloak = ctx.createLinearGradient(0, -16, 0, 18);
  cloak.addColorStop(0, '#2e6b6e');
  cloak.addColorStop(1, '#173d42');
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -17);
  ctx.quadraticCurveTo(13, -8, 12, 8);
  ctx.quadraticCurveTo(11, 16, 6, 17);
  ctx.lineTo(-7, 17);
  ctx.quadraticCurveTo(-12, 15, -11, 6);
  ctx.quadraticCurveTo(-12, -9, 0, -17);
  ctx.fill();
  ctx.strokeStyle = '#d8a84e';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-9, 14.5);
  ctx.quadraticCurveTo(0, 17.5, 9, 14.5);
  ctx.stroke();
  // Hood and shadowed face with two kind eyes.
  ctx.fillStyle = '#24555a';
  ctx.beginPath();
  ctx.arc(0, -13, 9.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#12262b';
  ctx.beginPath();
  ctx.ellipse(1.5, -12, 6.4, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffe9a8';
  ctx.beginPath();
  ctx.arc(0, -12.5, 1.5, 0, Math.PI * 2);
  ctx.arc(4.6, -12.5, 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Scarf knot and satchel.
  ctx.fillStyle = '#c9553e';
  ctx.beginPath();
  ctx.ellipse(1, -5.5, 6.5, 3, 0.15, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7a5230';
  ctx.beginPath();
  ctx.roundRect(-13, 3, 8, 9, 2);
  ctx.fill();
  // Arm out to the lantern, swinging as the keeper walks.
  const swing = player.moving ? Math.sin(player.walkPhase) * 3 : Math.sin(now * 1.8) * 1.4;
  const lx = 15, ly = 2 - bob * 0.4 + swing * 0.4;
  ctx.strokeStyle = '#24555a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(6, -3 - bob * 0.3);
  ctx.lineTo(lx - 2, ly - 6);
  ctx.stroke();
  ctx.translate(lx, ly);
  ctx.rotate(swing * 0.03);
  ctx.strokeStyle = '#3a2c18';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, -7, 4.5, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = '#2e2a33';
  ctx.fillRect(-6, -7, 12, 3);
  ctx.fillRect(-6, 6, 12, 3);
  const flame = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 8);
  flame.addColorStop(0, '#fff8dc');
  flame.addColorStop(0.55, '#ffc95e');
  flame.addColorStop(1, '#f08c2e');
  ctx.fillStyle = flame;
  ctx.shadowColor = '#ffb35c';
  ctx.shadowBlur = 16;
  ctx.beginPath();
  ctx.roundRect(-4.6, -4, 9.2, 10, 2.5);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.restore();
}

function drawWarden(ctx, run, sx, sy, warden, now) {
  const hover = Math.sin(warden.phase) * 3;
  const chasing = warden.state === 'chase';
  ctx.save();
  ctx.translate(sx, sy + hover);
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.ellipse(0, 20 - hover, 14, 4.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.scale(warden.facing, 1);
  // Tattered shroud, taller than the keeper, hem dissolving into wisps.
  const shroud = ctx.createLinearGradient(0, -24, 0, 20);
  shroud.addColorStop(0, chasing ? '#4a2438' : '#33283f');
  shroud.addColorStop(1, 'rgba(24,18,34,0.25)');
  ctx.fillStyle = shroud;
  ctx.beginPath();
  ctx.moveTo(0, -25);
  ctx.quadraticCurveTo(14, -18, 13, 2);
  for (let i = 0; i < 5; i++) {
    const hx = 13 - i * 6.5;
    ctx.lineTo(hx - 3, 12 + Math.sin(now * 5 + i * 1.9 + warden.seed) * 4 + (i % 2) * 5);
    ctx.lineTo(hx - 6.5, 6);
  }
  ctx.quadraticCurveTo(-14, -16, 0, -25);
  ctx.fill();
  // Long arms reaching for the light.
  ctx.strokeStyle = chasing ? '#4a2438' : '#33283f';
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  const reach = chasing ? 15 : 10;
  ctx.beginPath();
  ctx.moveTo(8, -8);
  ctx.quadraticCurveTo(reach, -4, reach + 4, 3 + Math.sin(now * 4 + warden.seed) * 2.5);
  ctx.stroke();
  ctx.strokeStyle = '#cfc4de';
  ctx.lineWidth = 1.8;
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.moveTo(reach + 4, 3 + i * 2 - 2);
    ctx.lineTo(reach + 9, 5 + i * 2.6 - 2);
    ctx.stroke();
  }
  // Pale mask face and burning eyes.
  ctx.fillStyle = '#ddd3e8';
  ctx.beginPath();
  ctx.ellipse(2, -17, 7, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  const eyeColor = chasing ? '#ff5a3c' : '#b48ce8';
  ctx.fillStyle = eyeColor;
  ctx.shadowColor = eyeColor;
  ctx.shadowBlur = chasing ? 12 : 7;
  ctx.beginPath();
  ctx.ellipse(0, -18.5, 1.9, 2.8, 0, 0, Math.PI * 2);
  ctx.ellipse(5.4, -18.5, 1.9, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#4a3a5c';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.ellipse(2.7, -11.5, 2.2, 3.4, 0, 0, Math.PI * 2);
  ctx.stroke();
  // Crown of thorn antlers.
  ctx.strokeStyle = '#241a30';
  ctx.lineWidth = 2.6;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 4, -24);
    ctx.quadraticCurveTo(side * 11, -31, side * 13, -37);
    ctx.moveTo(side * 8, -28);
    ctx.lineTo(side * 14, -31);
    ctx.stroke();
  }
  ctx.restore();
  if (chasing) {
    ctx.font = `800 17px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ff7a5c';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)';
    ctx.lineWidth = 4;
    const bounce = Math.abs(Math.sin(now * 6)) * 4;
    ctx.strokeText('!', sx, sy - 44 - bounce);
    ctx.fillText('!', sx, sy - 44 - bounce);
  }
}

// Fog of war: near the lantern the maze is clear, remembered corridors stay
// dimly visible, and the unexplored dark is nearly black. The exit beam and
// shard glows are drawn after this, so they pierce the dark as beacons.
function drawDarkness(ctx, run, cam, now) {
  const level = run.level;
  const pal = level.depth.palette;
  const t = VIEW.tile;
  const player = level.player;
  const radius = lightRadius(run);
  const flicker = 1 + Math.sin(now * 9.3) * 0.012 + Math.sin(now * 23.7) * 0.008;
  const { x0, y0, x1, y1 } = visibleCells(run, cam);
  ctx.fillStyle = pal.fog;
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(player.x - (x + 0.5), player.y - (y + 0.5));
      const seen = level.explored[y * level.maze.cols + x] === 1;
      let alpha;
      if (d < radius * flicker) alpha = clamp((d / (radius * flicker) - 0.45) * 0.85, 0, 0.46);
      else alpha = seen ? 0.40 : 0.94;
      if (alpha <= 0.01) continue;
      ctx.globalAlpha = alpha;
      ctx.fillRect(x * t - cam.x - 0.5, y * t - cam.y - 0.5, t + 1, t + 1);
    }
  }
  ctx.globalAlpha = 1;
  // Warm lantern halo over everything.
  const px = player.x * t - cam.x, py = player.y * t - cam.y;
  const halo = ctx.createRadialGradient(px, py, 8, px, py, radius * t * 1.15 * flicker);
  halo.addColorStop(0, 'rgba(255,190,100,0.20)');
  halo.addColorStop(0.6, 'rgba(255,160,70,0.08)');
  halo.addColorStop(1, 'rgba(255,140,50,0)');
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, VIEW.playWidth, VIEW.height);
  // Vignette.
  const vig = ctx.createRadialGradient(
    VIEW.playWidth / 2, VIEW.height / 2, VIEW.height * 0.42,
    VIEW.playWidth / 2, VIEW.height / 2, VIEW.playWidth * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, VIEW.playWidth, VIEW.height);
}

function drawGlowAndParticles(ctx, run, cam, now) {
  const level = run.level;
  const t = VIEW.tile;
  // Beacon glows that pierce the fog: the gate always, shards once seen.
  const gateX = (level.exit.x + 0.5) * t - cam.x;
  const gateY = (level.exit.y + 0.5) * t - cam.y;
  if (gateX > -80 && gateX < VIEW.playWidth + 80) {
    const g = ctx.createRadialGradient(gateX, gateY - 30, 2, gateX, gateY - 30, 95);
    g.addColorStop(0, level.gateOpen ? 'rgba(255,232,160,0.5)' : 'rgba(255,224,140,0.20)');
    g.addColorStop(1, 'rgba(255,224,140,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(gateX, gateY - 30, 95, 0, Math.PI * 2);
    ctx.fill();
  }
  for (const p of level.particles) {
    ctx.globalAlpha = clamp(1 - p.age / p.life, 0, 1);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x * t - cam.x, p.y * t - cam.y, p.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  // Ambient motes drifting in the lantern light: fireflies in the garden,
  // embers in the crypt, snow-light in the frost.
  const player = level.player;
  const moteColor = ['#d8f7a8', '#ffb35c', '#cfe9ff'][level.depthIndex];
  ctx.fillStyle = moteColor;
  for (let i = 0; i < 26; i++) {
    const seedA = cellHash(i, level.depthIndex, 301) * Math.PI * 2;
    const seedR = 0.6 + cellHash(i, level.depthIndex, 307) * 4.6;
    const wx = player.x + Math.cos(seedA + now * 0.14) * seedR + Math.sin(now * 0.9 + i) * 0.3;
    const wy = player.y + Math.sin(seedA + now * 0.11) * seedR * 0.72 + Math.cos(now * 0.7 + i * 2) * 0.25;
    ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(now * 1.7 + i * 2.3));
    ctx.beginPath();
    ctx.arc(wx * t - cam.x, wy * t - cam.y, 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

// ---------------------------------------------------------------- panel ---

function drawPanel(ctx, run, now) {
  const level = run.level;
  const pal = level.depth.palette;
  const x = VIEW.panelX;
  const w = VIEW.width - x;
  const grad = ctx.createLinearGradient(x, 0, VIEW.width, 0);
  grad.addColorStop(0, pal.panel);
  grad.addColorStop(1, '#0d0f0c');
  ctx.fillStyle = grad;
  ctx.fillRect(x, 0, w, VIEW.height);
  ctx.fillStyle = pal.panelEdge;
  ctx.fillRect(x, 0, 3, VIEW.height);
  ctx.fillStyle = 'rgba(255,217,119,0.16)';
  ctx.fillRect(x + 3, 0, 1, VIEW.height);

  const pad = x + 20;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#f5e3b0';
  ctx.font = `700 25px ${SERIF}`;
  ctx.fillText('Ember Lantern Labyrinth', pad, 32);
  ctx.fillStyle = pal.accent;
  ctx.font = `700 13px ${SANS}`;
  ctx.fillText(level.depth.name.toUpperCase(), pad, 54);
  ctx.fillStyle = 'rgba(245,227,176,0.55)';
  ctx.fillRect(pad, 64, w - 40, 1);

  // Objective, wrapped by hand for a steady layout.
  ctx.fillStyle = '#e8dfc8';
  ctx.font = `15px ${SANS}`;
  wrapText(ctx, level.gateOpen
    ? 'The gate is OPEN — follow the beam and run for the light!'
    : level.depth.objective, pad, 84, w - 40, 19);

  // Sun Shards: five diamond sockets.
  const held = shardsHeld(run);
  ctx.fillStyle = '#cbbd97';
  ctx.font = `700 12px ${SANS}`;
  ctx.fillText('SUN SHARDS', pad, 132);
  for (let i = 0; i < TUNING.shardsPerDepth; i++) {
    const sx = pad + 96 + i * 30, sy = 126;
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(Math.PI / 4);
    if (i < held) {
      ctx.fillStyle = '#ffd35c';
      ctx.shadowColor = '#ffca55';
      ctx.shadowBlur = 9;
    } else {
      ctx.fillStyle = 'rgba(203,189,151,0.18)';
      ctx.strokeStyle = 'rgba(203,189,151,0.55)';
      ctx.lineWidth = 1.4;
    }
    ctx.fillRect(-8, -8, 16, 16);
    if (i >= held) ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();
  }
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f5e3b0';
  ctx.font = `800 19px ${SANS}`;
  ctx.fillText(`${held} / ${TUNING.shardsPerDepth}`, pad + 252, 133);

  // Clock, steps, score — the run, timed and counted.
  statBlock(ctx, pad, 156, 'TIME', formatClock(run.time));
  statBlock(ctx, pad + 118, 156, 'STEPS', String(run.steps));
  statBlock(ctx, pad + 236, 156, 'SCORE', String(run.score));

  // Lantern oil and dash stamina gauges.
  gauge(ctx, pad, 198, w - 40, 'LANTERN OIL', run.oil / TUNING.oilMax,
    run.oil > 28 ? '#ffb35c' : '#ff5a3c', `${Math.ceil(run.oil)}`);
  gauge(ctx, pad, 224, w - 40, 'DASH  (SHIFT)', run.stamina / TUNING.staminaMax,
    '#8fd6c9', '');
  ctx.fillStyle = '#cbbd97';
  ctx.font = `700 12px ${SANS}`;
  ctx.fillText(`BRASS KEYS  ${'⚿ '.repeat(run.keysHeld) || '—'}`, pad, 250);
  ctx.fillStyle = '#e8dfc8';
  ctx.font = `700 13px ${SANS}`;
  ctx.textAlign = 'right';
  ctx.fillText(`MAP ${exploredPercent(run)}% EXPLORED`, VIEW.width - 20, 250);
  ctx.textAlign = 'left';

  drawMinimap(ctx, run, pad, 260, w - 40, 122);

  // Event log.
  ctx.fillStyle = 'rgba(245,227,176,0.5)';
  ctx.fillRect(pad, 392, w - 40, 1);
  ctx.font = `13px ${SANS}`;
  run.log.slice(-3).forEach((line, i, arr) => {
    ctx.fillStyle = i === arr.length - 1 ? '#f0e6cc' : 'rgba(232,223,200,0.55)';
    ctx.fillText(`› ${line}`, pad, 412 + i * 17);
  });

  ctx.fillStyle = 'rgba(203,189,151,0.8)';
  ctx.font = `11.5px ${SANS}`;
  ctx.fillText('WASD move · click to pathfind · SHIFT dash · P · M · R', pad, 472);
}

function statBlock(ctx, x, y, label, value) {
  ctx.fillStyle = '#cbbd97';
  ctx.font = `700 11.5px ${SANS}`;
  ctx.fillText(label, x, y);
  ctx.fillStyle = '#fff6dc';
  ctx.font = `800 27px ${SANS}`;
  ctx.fillText(value, x, y + 28);
}

function gauge(ctx, x, y, w, label, fraction, color, valueText) {
  ctx.fillStyle = '#cbbd97';
  ctx.font = `700 11.5px ${SANS}`;
  ctx.fillText(label, x, y + 4);
  const barX = x + 118, barW = w - 118 - (valueText ? 34 : 0);
  ctx.fillStyle = 'rgba(255,255,255,0.10)';
  ctx.beginPath();
  ctx.roundRect(barX, y - 6, barW, 12, 6);
  ctx.fill();
  const fillW = Math.max(0, Math.min(1, fraction)) * barW;
  if (fillW > 2) {
    const grad = ctx.createLinearGradient(barX, 0, barX + barW, 0);
    grad.addColorStop(0, color);
    grad.addColorStop(1, '#ffe9a8');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.roundRect(barX, y - 6, fillW, 12, 6);
    ctx.fill();
  }
  if (valueText) {
    ctx.fillStyle = '#fff6dc';
    ctx.font = `800 15px ${SANS}`;
    ctx.fillText(valueText, barX + barW + 8, y + 5);
  }
}

// The map that fills as you go: explored corridors in parchment ink,
// unexplored maze hidden, keeper, shards and gate marked once seen.
function drawMinimap(ctx, run, x, y, w, h) {
  const level = run.level;
  const pal = level.depth.palette;
  ctx.fillStyle = 'rgba(0,0,0,0.42)';
  ctx.beginPath();
  ctx.roundRect(x - 5, y - 5, w + 10, h + 10, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(245,227,176,0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  const cell = Math.min(w / level.maze.cols, h / level.maze.rows);
  const mapW = cell * level.maze.cols;
  const ox = x + Math.max(0, (w - mapW) / 2 - 34);
  const oy = y + (h - cell * level.maze.rows) / 2;
  drawMapLegend(ctx, ox + mapW + 16, y + 14);
  for (let cy = 0; cy < level.maze.rows; cy++) {
    for (let cx = 0; cx < level.maze.cols; cx++) {
      if (!level.explored[cy * level.maze.cols + cx]) continue;
      ctx.fillStyle = isWall(level.maze, cx, cy) ? 'rgba(120,105,80,0.5)' : '#e6d3a3';
      ctx.fillRect(ox + cx * cell, oy + cy * cell, Math.ceil(cell), Math.ceil(cell));
    }
  }
  const dot = (cx, cy, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (cx + 0.5) * cell, oy + (cy + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const shard of level.shards)
    if (!shard.taken && level.explored[shard.y * level.maze.cols + shard.x])
      dot(shard.x, shard.y, '#f08c2e', 3.2);
  for (const door of level.doors)
    if (!door.open && level.explored[door.y * level.maze.cols + door.x])
      dot(door.x, door.y, '#8a5a2e', 3);
  if (level.explored[level.exit.y * level.maze.cols + level.exit.x] || level.gateOpen) {
    const ex = ox + (level.exit.x + 0.5) * cell, ey = oy + (level.exit.y + 0.5) * cell;
    ctx.fillStyle = level.gateOpen ? '#ffe9a8' : '#b48ce8';
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 8;
    ctx.save();
    ctx.translate(ex, ey);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#fff6dc';
    ctx.font = `800 10px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.fillText('EXIT', ex, ey - 8);
    ctx.textAlign = 'left';
  }
  // Keeper: a bright lantern dot with a soft ring.
  const kx = ox + level.player.x * cell, ky = oy + level.player.y * cell;
  ctx.strokeStyle = 'rgba(255,217,119,0.8)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(kx, ky, 6, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff3c4';
  ctx.shadowColor = '#ffca55';
  ctx.shadowBlur = 9;
  ctx.beginPath();
  ctx.arc(kx, ky, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  void pal;
}

function drawMapLegend(ctx, x, y) {
  const rows = [
    ['#ffe9a8', 'EXIT gate'],
    ['#f08c2e', 'Sun Shard'],
    ['#a8763e', 'locked door'],
    ['#fff3c4', 'you, keeper'],
  ];
  ctx.font = `12px ${SANS}`;
  rows.forEach(([color, label], i) => {
    const ry = y + i * 24;
    ctx.fillStyle = color;
    ctx.save();
    ctx.translate(x + 5, ry - 4);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-4, -4, 8, 8);
    ctx.restore();
    ctx.fillStyle = 'rgba(232,223,200,0.85)';
    ctx.fillText(label, x + 18, ry);
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = trial;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

function drawBanner(ctx, text, sub, accent) {
  const cx = VIEW.playWidth / 2;
  ctx.fillStyle = 'rgba(10,8,6,0.72)';
  ctx.beginPath();
  ctx.roundRect(cx - 300, 26, 600, 74, 12);
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.6;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = `800 30px ${SERIF}`;
  ctx.fillText(text, cx, 62);
  ctx.fillStyle = '#e8dfc8';
  ctx.font = `15px ${SANS}`;
  ctx.fillText(sub, cx, 86);
  ctx.textAlign = 'left';
}

// -------------------------------------------------------------- overlays ---

function dimPlayfield(ctx, alpha = 0.55) {
  ctx.fillStyle = `rgba(6,6,10,${alpha})`;
  ctx.fillRect(0, 0, VIEW.playWidth, VIEW.height);
}

function drawTitle(ctx, run, now) {
  dimPlayfield(ctx, 0.42);
  const cx = VIEW.playWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.shadowColor = 'rgba(255,180,80,0.65)';
  ctx.shadowBlur = 22;
  ctx.font = `800 54px ${SERIF}`;
  ctx.fillText('Ember Lantern Labyrinth', cx, 128);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f0e6cc';
  ctx.font = `italic 18px ${SERIF}`;
  ctx.fillText('Five Sun Shards unseal the gate. The Wardens hunt your light.', cx, 162);
  const lines = [
    'WASD / arrow keys — walk the maze        SHIFT / SPACE — dash',
    'Click a corridor — pathfind there        P pause · M mute · R restart',
    'Brass keys open locked vaults. Thorn beds and Wardens drain your oil.',
    'Three depths: Moss Garden → Ember Crypt → Frost Hollow. Reach dawn.',
  ];
  ctx.font = `16px ${SANS}`;
  lines.forEach((line, i) => ctx.fillText(line, cx, 212 + i * 27));
  const pulse = 0.72 + Math.sin(now * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffd35c';
  ctx.font = `800 24px ${SANS}`;
  ctx.fillText('Press ENTER to light the lantern', cx, 356);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawPaused(ctx, run) {
  dimPlayfield(ctx, 0.6);
  const cx = VIEW.playWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.font = `800 42px ${SERIF}`;
  ctx.fillText('The lantern rests', cx, 220);
  ctx.fillStyle = '#f0e6cc';
  ctx.font = `17px ${SANS}`;
  ctx.fillText(`Time ${formatClock(run.time)} · Steps ${run.steps} · Score ${run.score}`, cx, 258);
  ctx.fillText('Press P to keep walking', cx, 292);
  ctx.textAlign = 'left';
}

function drawDepthClear(ctx, run, now) {
  dimPlayfield(ctx, 0.45);
  const cx = VIEW.playWidth / 2;
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.shadowColor = 'rgba(255,180,80,0.6)';
  ctx.shadowBlur = 18;
  ctx.font = `800 44px ${SERIF}`;
  ctx.fillText(`${run.level.depth.shortName} CLEARED`, cx, 196);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f0e6cc';
  ctx.font = `18px ${SANS}`;
  ctx.fillText(`Time ${formatClock(run.time)} · Steps ${run.steps} · Score ${run.score}`, cx, 238);
  const pulse = 0.72 + Math.sin(now * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffd35c';
  ctx.font = `800 22px ${SANS}`;
  ctx.fillText('Press ENTER to descend deeper', cx, 296);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawWin(ctx, run, now) {
  dimPlayfield(ctx, 0.5);
  const cx = VIEW.playWidth / 2;
  const grade = gradeForScore(run.score);
  ctx.fillStyle = 'rgba(14,12,8,0.88)';
  ctx.beginPath();
  ctx.roundRect(cx - 320, 52, 640, 376, 16);
  ctx.fill();
  ctx.strokeStyle = '#d8a84e';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe9a8';
  ctx.shadowColor = 'rgba(255,190,90,0.7)';
  ctx.shadowBlur = 18;
  ctx.font = `800 42px ${SERIF}`;
  ctx.fillText('DAWN — YOU ESCAPED!', cx, 112);
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#f0e6cc';
  ctx.font = `italic 16.5px ${SERIF}`;
  ctx.fillText('The lantern keeper steps out of the labyrinth into first light.', cx, 140);
  const rows = [
    ['Run time', formatClock(run.time)],
    ['Steps counted', String(run.steps)],
    ['Sun Shards gathered', `${run.stats.shards} / 15`],
    ['Brass keys turned', String(run.stats.keys)],
    ['Oil flasks drunk', String(run.stats.flasks)],
    ['Warden strikes survived', String(run.stats.wardenHits)],
    ['Final map explored', `${exploredPercent(run)}%`],
  ];
  ctx.font = `16.5px ${SANS}`;
  rows.forEach(([label, value], i) => {
    const y = 178 + i * 27;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#cbbd97';
    ctx.fillText(label, cx - 270, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff6dc';
    ctx.font = `800 17px ${SANS}`;
    ctx.fillText(value, cx + 130, y);
    ctx.font = `16.5px ${SANS}`;
  });
  // Grade medallion.
  const gx = cx + 222, gy = 252;
  const medal = ctx.createRadialGradient(gx - 12, gy - 14, 6, gx, gy, 58);
  medal.addColorStop(0, '#ffe9a8');
  medal.addColorStop(0.6, '#d8a84e');
  medal.addColorStop(1, '#8a6d3b');
  ctx.fillStyle = medal;
  ctx.shadowColor = 'rgba(255,200,90,0.75)';
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(gx, gy, 54, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = '#fff3c4';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, 46, 0, Math.PI * 2);
  ctx.stroke();
  ctx.textAlign = 'center';
  ctx.fillStyle = '#4a3410';
  ctx.font = `800 52px ${SERIF}`;
  ctx.fillText(grade.letter, gx, gy + 19);
  ctx.fillStyle = '#f5e3b0';
  ctx.font = `700 14.5px ${SANS}`;
  ctx.fillText(grade.title, gx, gy + 78);
  ctx.fillStyle = '#fff6dc';
  ctx.font = `800 26px ${SANS}`;
  ctx.fillText(`FINAL SCORE  ${run.score}`, cx - 70, 392);
  const pulse = 0.72 + Math.sin(now * 3.2) * 0.28;
  ctx.globalAlpha = pulse;
  ctx.fillStyle = '#ffd35c';
  ctx.font = `800 18px ${SANS}`;
  ctx.fillText('Press ENTER to walk a new labyrinth', cx, 452);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}
