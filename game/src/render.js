// The painter. Everything is drawn on one 1280x800 canvas: a painted-look
// battlefield (pre-rendered once to an offscreen canvas), unit tokens with
// HP bars, range/path overlays, side panels, banners and the title/victory
// screens. Buttons are canvas-drawn and registered in state.buttons each
// frame for input.js to hit-test.

import {
  BOARD_X, BOARD_Y, CLASSES, COLS, OBJECTIVE, PAL, PLAYER_SQUAD, ROWS, TILE, VIEW_H, VIEW_W,
} from './config.js';
import { tileHash } from './random.js';
import { attackTiles, key, living, terrainAt, unitAt, unitById, victoryRank } from './world.js';

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", system-ui, -apple-system, sans-serif';

export const tilePx = (x) => BOARD_X + x * TILE;
export const tilePy = (y) => BOARD_Y + y * TILE;
export const tileCenter = (x, y) => ({ cx: tilePx(x) + TILE / 2, cy: tilePy(y) + TILE / 2 });

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, { font = `14px ${SANS}`, color = PAL.parchment, align = 'left', baseline = 'alphabetic' } = {}) {
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(str, x, y);
}

function panel(ctx, x, y, w, h, { fill = PAL.panel, edge = PAL.panelEdge, r = 10 } = {}) {
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.45)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 3;
  rr(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.restore();
  rr(ctx, x, y, w, h, r);
  ctx.strokeStyle = edge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  // Inner gilt line.
  rr(ctx, x + 4, y + 4, w - 8, h - 8, Math.max(4, r - 3));
  ctx.strokeStyle = 'rgba(232,182,76,0.22)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

// Draws a button and registers its hit rect. Returns nothing; input.js
// dispatches on state.buttons ids.
export function button(state, ctx, id, x, y, w, h, label, { primary = false, danger = false, disabled = false, fontPx = 16, sub = null } = {}) {
  if (!disabled) state.buttons.push({ id, x, y, w, h });
  const hovered = !disabled && state.mouse && state.mouse.x >= x && state.mouse.x <= x + w && state.mouse.y >= y && state.mouse.y <= y + h;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (disabled) { grad.addColorStop(0, '#2a323c'); grad.addColorStop(1, '#1d242e'); }
  else if (primary) { grad.addColorStop(0, hovered ? '#f4c95f' : '#e8b64c'); grad.addColorStop(1, hovered ? '#d99a2b' : '#b97f1e'); }
  else if (danger) { grad.addColorStop(0, hovered ? '#c44a3e' : '#a83a30'); grad.addColorStop(1, '#7e2a22'); }
  else { grad.addColorStop(0, hovered ? '#33465c' : '#263646'); grad.addColorStop(1, '#1a2634'); }
  rr(ctx, x, y, w, h, 8);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = disabled ? '#3a4552' : primary ? '#7a5510' : PAL.panelEdge;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  const color = disabled ? '#6b7684' : primary ? '#2a1c05' : PAL.parchment;
  if (sub) {
    text(ctx, label, x + w / 2, y + h / 2 - 2, { font: `bold ${fontPx}px ${SANS}`, color, align: 'center', baseline: 'middle' });
    text(ctx, sub, x + w / 2, y + h / 2 + fontPx * 0.78, { font: `11px ${SANS}`, color: disabled ? '#59636f' : primary ? '#5c430f' : PAL.parchmentDim, align: 'center', baseline: 'middle' });
  } else {
    text(ctx, label, x + w / 2, y + h / 2 + 1, { font: `bold ${fontPx}px ${SANS}`, color, align: 'center', baseline: 'middle' });
  }
}

// ---- Terrain painting (pre-rendered) ------------------------------------

function paintTile(ctx, x, y) {
  const px = tilePx(x), py = tilePy(y);
  const terr = terrainAt(x, y);
  const h1 = tileHash(x, y, 1), h2 = tileHash(x, y, 2), h3 = tileHash(x, y, 3);
  const grad = ctx.createLinearGradient(px, py, px + TILE, py + TILE);
  if (terr.id === 'water') {
    grad.addColorStop(0, '#1d4e6b'); grad.addColorStop(0.55, '#256a8a'); grad.addColorStop(1, '#173d57');
  } else if (terr.id === 'mountain') {
    grad.addColorStop(0, '#6d6a63'); grad.addColorStop(1, '#4c4a44');
  } else if (terr.id === 'forest') {
    grad.addColorStop(0, '#2e5d33'); grad.addColorStop(1, '#1f4426');
  } else if (terr.id === 'road' || terr.id === 'bridge') {
    grad.addColorStop(0, '#8a7350'); grad.addColorStop(1, '#6f5a3d');
  } else if (terr.id === 'fort') {
    grad.addColorStop(0, '#7d7a72'); grad.addColorStop(1, '#5b584f');
  } else {
    const warm = h1 > 0.5;
    grad.addColorStop(0, warm ? '#5d7d3c' : '#527539');
    grad.addColorStop(1, warm ? '#47652e' : '#3f612c');
  }
  ctx.fillStyle = grad;
  ctx.fillRect(px, py, TILE, TILE);

  // Painterly speckle.
  for (let i = 0; i < 26; i++) {
    const sx = px + tileHash(x, y, 10 + i) * TILE;
    const sy = py + tileHash(x, y, 40 + i) * TILE;
    ctx.fillStyle = tileHash(x, y, 70 + i) > 0.5 ? 'rgba(255,246,200,0.05)' : 'rgba(10,20,10,0.08)';
    ctx.beginPath();
    ctx.ellipse(sx, sy, 3 + tileHash(x, y, 90 + i) * 7, 2 + tileHash(x, y, 110 + i) * 4, h2 * 3, 0, Math.PI * 2);
    ctx.fill();
  }

  if (terr.id === 'plain' || terr.id === 'forest') {
    // Grass blades / wildflowers.
    ctx.strokeStyle = 'rgba(160,200,110,0.5)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 7; i++) {
      const gx = px + 6 + tileHash(x, y, 130 + i) * (TILE - 12);
      const gy = py + TILE - 6 - tileHash(x, y, 150 + i) * (TILE - 16);
      ctx.beginPath();
      ctx.moveTo(gx, gy);
      ctx.quadraticCurveTo(gx + 2, gy - 6, gx + (tileHash(x, y, 170 + i) - 0.5) * 7, gy - 10);
      ctx.stroke();
    }
    if (h3 > 0.72 && terr.id === 'plain') {
      ctx.fillStyle = '#e8d06a';
      for (let i = 0; i < 4; i++) {
        ctx.beginPath();
        ctx.arc(px + 10 + tileHash(x, y, 190 + i) * 44, py + 10 + tileHash(x, y, 210 + i) * 44, 2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (terr.id === 'forest') {
    const trees = [[0.28, 0.62, 1], [0.62, 0.48, 1.25], [0.8, 0.74, 0.85], [0.45, 0.82, 0.8]];
    for (const [fx, fy, s] of trees) {
      const tx = px + fx * TILE, ty = py + fy * TILE;
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.beginPath(); ctx.ellipse(tx + 3, ty + 3, 13 * s, 5 * s, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#4a3421';
      ctx.fillRect(tx - 2 * s, ty - 8 * s, 4 * s, 10 * s);
      for (let tier = 0; tier < 3; tier++) {
        const w = (15 - tier * 3.6) * s, top = ty - (14 + tier * 11) * s;
        const tg = ctx.createLinearGradient(tx - w, top, tx + w, top + 16 * s);
        tg.addColorStop(0, '#3c7a42'); tg.addColorStop(1, '#1e4a28');
        ctx.fillStyle = tg;
        ctx.beginPath();
        ctx.moveTo(tx, top - 8 * s);
        ctx.lineTo(tx - w, top + 12 * s);
        ctx.lineTo(tx + w, top + 12 * s);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  if (terr.id === 'mountain') {
    const peaks = [[0.3, 0.78, 0.95], [0.62, 0.85, 1.25]];
    for (const [fx, fy, s] of peaks) {
      const bx = px + fx * TILE, by = py + fy * TILE;
      const mg = ctx.createLinearGradient(bx - 24 * s, by - 44 * s, bx + 24 * s, by);
      mg.addColorStop(0, '#9a968c'); mg.addColorStop(0.5, '#6e6a61'); mg.addColorStop(1, '#45423c');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.moveTo(bx, by - 46 * s);
      ctx.lineTo(bx - 25 * s, by);
      ctx.lineTo(bx + 25 * s, by);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(240,246,250,0.92)'; // snow cap
      ctx.beginPath();
      ctx.moveTo(bx, by - 46 * s);
      ctx.lineTo(bx - 8 * s, by - 32 * s);
      ctx.lineTo(bx - 3 * s, by - 35 * s);
      ctx.lineTo(bx + 2 * s, by - 31 * s);
      ctx.lineTo(bx + 8 * s, by - 32 * s);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = 'rgba(20,18,14,0.35)';
      ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(bx, by - 46 * s); ctx.lineTo(bx + 5 * s, by - 12 * s); ctx.stroke();
    }
  }

  if (terr.id === 'water') {
    // Sandy banks where the river meets land.
    ctx.fillStyle = 'rgba(196,170,116,0.85)';
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    for (const [dx, dy] of dirs) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS) continue;
      if (terrainAt(nx, ny).id === 'water') continue;
      if (dx === 1) ctx.fillRect(px + TILE - 5, py, 5, TILE);
      if (dx === -1) ctx.fillRect(px, py, 5, TILE);
      if (dy === 1) ctx.fillRect(px, py + TILE - 5, TILE, 5);
      if (dy === -1) ctx.fillRect(px, py, TILE, 5);
    }
    ctx.strokeStyle = 'rgba(190,225,245,0.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      const wy = py + 14 + i * 18 + h1 * 6;
      ctx.beginPath();
      for (let sx = 0; sx <= TILE; sx += 8) {
        const yy = wy + Math.sin((sx / TILE) * Math.PI * 2 + h2 * 6 + i) * 2.4;
        if (sx === 0) ctx.moveTo(px + sx, yy); else ctx.lineTo(px + sx, yy);
      }
      ctx.stroke();
    }
  }

  if (terr.id === 'road' || terr.id === 'bridge') {
    // Wheel ruts + stones; bridge gets planks and rails.
    if (terr.id === 'bridge') {
      ctx.fillStyle = '#1d4e6b';
      ctx.fillRect(px, py, TILE, TILE);
      const pg = ctx.createLinearGradient(px, py, px, py + TILE);
      pg.addColorStop(0, '#8a6844'); pg.addColorStop(1, '#6b4e30');
      ctx.fillStyle = pg;
      ctx.fillRect(px, py + 7, TILE, TILE - 14);
      ctx.strokeStyle = 'rgba(40,26,14,0.55)';
      ctx.lineWidth = 1.6;
      for (let i = 1; i < 6; i++) {
        ctx.beginPath(); ctx.moveTo(px + i * (TILE / 6), py + 7); ctx.lineTo(px + i * (TILE / 6), py + TILE - 7); ctx.stroke();
      }
      ctx.fillStyle = '#54391f';
      ctx.fillRect(px, py + 3, TILE, 5);
      ctx.fillRect(px, py + TILE - 8, TILE, 5);
    } else {
      ctx.strokeStyle = 'rgba(70,54,32,0.5)';
      ctx.lineWidth = 3;
      for (const off of [0.32, 0.68]) {
        ctx.beginPath();
        ctx.moveTo(px, py + TILE * off);
        ctx.quadraticCurveTo(px + TILE / 2, py + TILE * off + (h1 - 0.5) * 8, px + TILE, py + TILE * off);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(210,190,150,0.5)';
      for (let i = 0; i < 5; i++) {
        ctx.beginPath();
        ctx.arc(px + 8 + tileHash(x, y, 230 + i) * 48, py + 8 + tileHash(x, y, 250 + i) * 48, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (terr.id === 'fort') {
    const bx = px + 7, by = py + 12, bw = TILE - 14, bh = TILE - 20;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.fillRect(bx + 3, by + 4, bw, bh);
    const wg = ctx.createLinearGradient(bx, by, bx, by + bh);
    wg.addColorStop(0, '#a09c92'); wg.addColorStop(1, '#6e6a60');
    ctx.fillStyle = wg;
    ctx.fillRect(bx, by, bw, bh);
    ctx.strokeStyle = 'rgba(30,28,24,0.4)';
    ctx.lineWidth = 1;
    for (let i = 1; i < 4; i++) { ctx.beginPath(); ctx.moveTo(bx, by + i * (bh / 4)); ctx.lineTo(bx + bw, by + i * (bh / 4)); ctx.stroke(); }
    // Crenellations.
    ctx.fillStyle = '#8b877d';
    for (let i = 0; i < 5; i++) ctx.fillRect(bx + i * (bw / 5) + 1, by - 6, bw / 5 - 3, 7);
    // Gate + banner.
    ctx.fillStyle = '#3a2c1c';
    ctx.beginPath();
    ctx.arc(px + TILE / 2, py + TILE - 8, 8, Math.PI, 0);
    ctx.lineTo(px + TILE / 2 + 8, py + TILE - 8);
    ctx.lineTo(px + TILE / 2 - 8, py + TILE - 8);
    ctx.closePath(); ctx.fill();
    const east = x > COLS / 2;
    ctx.strokeStyle = '#2c2114';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(px + TILE / 2, by - 4); ctx.lineTo(px + TILE / 2, by - 20); ctx.stroke();
    ctx.fillStyle = east ? PAL.enemy : PAL.player;
    ctx.beginPath();
    ctx.moveTo(px + TILE / 2, by - 20);
    ctx.lineTo(px + TILE / 2 + 15, by - 16);
    ctx.lineTo(px + TILE / 2, by - 11);
    ctx.closePath(); ctx.fill();
  }

  // Grid line, soft.
  ctx.strokeStyle = 'rgba(12,18,12,0.22)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

let boardCache = null;
function boardCanvas() {
  if (boardCache) return boardCache;
  boardCache = document.createElement('canvas');
  boardCache.width = COLS * TILE;
  boardCache.height = ROWS * TILE;
  const bctx = boardCache.getContext('2d');
  bctx.translate(-BOARD_X, -BOARD_Y);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) paintTile(bctx, x, y);
  return boardCache;
}

// ---- Units ---------------------------------------------------------------

function drawUnit(state, ctx, u) {
  const { cx, cy } = tileCenter(u.px, u.py);
  const bob = state.shotMode ? 0 : Math.sin(state.time * 2.2 + u.id * 1.7) * 1.2;
  const x = cx + u.lungeX, y = cy + u.lungeY + bob;
  const R = u.boss ? 25 : 22;
  let alpha = 1;
  if (!u.alive) alpha = Math.max(0, 1 - u.deathT * 1.6);
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;

  // Ground shadow + side ring.
  ctx.fillStyle = 'rgba(0,0,0,0.38)';
  ctx.beginPath(); ctx.ellipse(cx, cy + R - 2, R * 0.92, 7, 0, 0, Math.PI * 2); ctx.fill();
  const isPlayer = u.side === 'player';
  const selected = state.selectedId === u.id;
  if (selected) {
    const pulse = state.shotMode ? 5 : 5 + Math.sin(state.time * 5) * 1.6;
    ctx.strokeStyle = PAL.gold;
    ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(x, y - 2, R + pulse, 0, Math.PI * 2); ctx.stroke();
  }

  // Shield-shaped token: pointed bottom, banner top.
  const spent = isPlayer && u.acted && state.phase === 'player';
  const body = ctx.createLinearGradient(x, y - R, x, y + R);
  if (spent) { body.addColorStop(0, '#5a646e'); body.addColorStop(1, '#39424c'); }
  else if (isPlayer) { body.addColorStop(0, '#2e5f92'); body.addColorStop(1, '#173a5e'); }
  else { body.addColorStop(0, '#8e2f2c'); body.addColorStop(1, '#571c1e'); }
  ctx.beginPath();
  ctx.moveTo(x - R, y - R + 6);
  ctx.quadraticCurveTo(x - R, y - R - 4, x - R + 10, y - R - 4);
  ctx.lineTo(x + R - 10, y - R - 4);
  ctx.quadraticCurveTo(x + R, y - R - 4, x + R, y - R + 6);
  ctx.quadraticCurveTo(x + R, y + R * 0.45, x, y + R + 4);
  ctx.quadraticCurveTo(x - R, y + R * 0.45, x - R, y - R + 6);
  ctx.closePath();
  ctx.fillStyle = body;
  ctx.fill();
  ctx.strokeStyle = u.boss ? PAL.gold : isPlayer ? PAL.playerLight : PAL.enemyLight;
  ctx.lineWidth = u.boss ? 3 : 2.2;
  ctx.stroke();
  // Inner gilt trim.
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = 'rgba(232,182,76,0.35)';
  ctx.lineWidth = 1.4;
  ctx.strokeRect(x - R + 5, y - R + 1, R * 2 - 10, R * 2 - 2);
  if (u.flash > 0) {
    ctx.fillStyle = `rgba(255,240,220,${Math.min(0.85, u.flash)})`;
    ctx.fillRect(x - R, y - R - 6, R * 2, R * 2 + 12);
  }
  ctx.restore();

  // Class glyph + name initial.
  const cls = CLASSES[u.cls];
  text(ctx, cls.glyph, x, y - 3, {
    font: `${u.boss ? 30 : 26}px ${SERIF}`, color: spent ? '#aeb8c2' : '#fff3d6', align: 'center', baseline: 'middle',
  });
  text(ctx, u.name, x, y + R - 9, {
    font: `bold 10px ${SANS}`, color: spent ? '#c3ccd5' : PAL.parchment, align: 'center', baseline: 'middle',
  });

  if (u.boss) {
    text(ctx, '♛', x, y - R - 12, { font: `18px ${SERIF}`, color: PAL.gold, align: 'center', baseline: 'middle' });
  }
  if (u.shield > 0) {
    text(ctx, '🛡', x + R - 2, y - R + 2, { font: '13px sans-serif', align: 'center', baseline: 'middle' });
  }
  if (spent) {
    text(ctx, '✓', x + R - 3, y + 6, { font: `bold 15px ${SANS}`, color: '#b9e29a', align: 'center', baseline: 'middle' });
  }

  // HP bar with numbers, under the token.
  const bw = 52, bh = 11, bx = cx - bw / 2, by = cy + TILE / 2 - bh - 2;
  rr(ctx, bx - 1, by - 1, bw + 2, bh + 2, 4);
  ctx.fillStyle = 'rgba(8,12,16,0.85)';
  ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  const hpColor = frac > 0.55 ? '#6fbf4e' : frac > 0.28 ? '#e0a83c' : '#d94f3d';
  if (frac > 0) {
    rr(ctx, bx, by, Math.max(6, bw * frac), bh, 3);
    ctx.fillStyle = hpColor;
    ctx.fill();
  }
  text(ctx, `${u.hp}/${u.maxHp}`, cx, by + bh / 2 + 0.5, {
    font: `bold 9.5px ${SANS}`, color: '#ffffff', align: 'center', baseline: 'middle',
  });
  ctx.restore();
}

// ---- Board + overlays ----------------------------------------------------

function drawBoard(state, ctx) {
  // Frame.
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#0d141c';
  ctx.fillRect(BOARD_X - 6, BOARD_Y - 6, COLS * TILE + 12, ROWS * TILE + 12);
  ctx.restore();
  ctx.drawImage(boardCanvas(), BOARD_X, BOARD_Y);

  // Animated water shimmer.
  if (!state.shotMode) {
    ctx.fillStyle = 'rgba(210,240,255,0.20)';
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        if (terrainAt(x, y).id !== 'water') continue;
        const { cx, cy } = tileCenter(x, y);
        const off = Math.sin(state.time * 1.8 + x * 1.3 + y * 2.1) * 12;
        ctx.beginPath();
        ctx.ellipse(cx + off, cy - 10 + (y % 3) * 9, 11, 2.2, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const sel = unitById(state, state.selectedId);

  // Movement range.
  if (sel && state.mode === 'selected' && !sel.hasMoved) {
    for (const [k] of state.reachable) {
      const [x, y] = k.split(',').map(Number);
      if (x === sel.x && y === sel.y) continue;
      ctx.fillStyle = 'rgba(84,156,230,0.34)';
      ctx.fillRect(tilePx(x) + 2, tilePy(y) + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(150,200,250,0.65)';
      ctx.lineWidth = 1.4;
      ctx.strokeRect(tilePx(x) + 2.5, tilePy(y) + 2.5, TILE - 5, TILE - 5);
    }
  }

  // Attack / skill target range.
  if (sel && (state.mode === 'target' || state.mode === 'skillTarget')) {
    const tiles = state.mode === 'target'
      ? attackTiles(sel)
      : skillTiles(state, sel);
    const color = state.mode === 'target' ? 'rgba(224,70,52,0.36)' : 'rgba(232,182,76,0.34)';
    const edge = state.mode === 'target' ? 'rgba(255,150,130,0.8)' : 'rgba(255,220,150,0.85)';
    for (const t of tiles) {
      ctx.fillStyle = color;
      ctx.fillRect(tilePx(t.x) + 2, tilePy(t.y) + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = edge;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(tilePx(t.x) + 2.5, tilePy(t.y) + 2.5, TILE - 5, TILE - 5);
    }
    // Emberfall blast preview around the hovered tile.
    if (state.skillKind === 'emberfall' && state.hover) {
      ctx.fillStyle = 'rgba(226,112,58,0.45)';
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const x = state.hover.x + dx, y = state.hover.y + dy;
          if (x < 0 || y < 0 || x >= COLS || y >= ROWS) continue;
          ctx.fillRect(tilePx(x) + 1, tilePy(y) + 1, TILE - 2, TILE - 2);
        }
      }
    }
  }

  // Path preview.
  if (sel && state.mode === 'selected' && state.path.length > 1) {
    ctx.save();
    ctx.strokeStyle = PAL.gold;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash([2, 9]);
    ctx.beginPath();
    state.path.forEach((p, i) => {
      const { cx, cy } = tileCenter(p.x, p.y);
      if (i === 0) ctx.moveTo(cx, cy); else ctx.lineTo(cx, cy);
    });
    ctx.stroke();
    ctx.setLineDash([]);
    const end = state.path[state.path.length - 1];
    const { cx, cy } = tileCenter(end.x, end.y);
    ctx.strokeStyle = PAL.gold;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(cx, cy, 13, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = PAL.gold;
    ctx.beginPath(); ctx.arc(cx, cy, 4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  // Hover + keyboard cursor.
  if (state.hover && state.screen === 'battle') {
    ctx.strokeStyle = 'rgba(255,255,255,0.75)';
    ctx.lineWidth = 2;
    ctx.strokeRect(tilePx(state.hover.x) + 1.5, tilePy(state.hover.y) + 1.5, TILE - 3, TILE - 3);
  }
  if (state.screen === 'battle' && state.cursor) {
    const { cx, cy } = tileCenter(state.cursor.x, state.cursor.y);
    ctx.strokeStyle = 'rgba(232,182,76,0.9)';
    ctx.lineWidth = 2.4;
    const r = TILE / 2 - 5, len = 11;
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.moveTo(cx + sx * r, cy + sy * r - sy * len);
      ctx.lineTo(cx + sx * r, cy + sy * r);
      ctx.lineTo(cx + sx * r - sx * len, cy + sy * r);
      ctx.stroke();
    }
  }

  // Units, back row first so tokens overlap naturally.
  const sorted = [...state.units].sort((a, b) => a.py - b.py);
  for (const u of sorted) drawUnit(state, ctx, u);

  // Forecast target reticle.
  if (state.forecast) {
    const def = unitById(state, state.forecast.defenderId);
    if (def) {
      const { cx, cy } = tileCenter(def.px, def.py);
      ctx.strokeStyle = '#ff6a55';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(cx, cy - 2, 31, 0, Math.PI * 2); ctx.stroke();
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 31, cy - 2 + Math.sin(a) * 31);
        ctx.lineTo(cx + Math.cos(a) * 39, cy - 2 + Math.sin(a) * 39);
        ctx.stroke();
      }
    }
  }

  // Floating combat numbers.
  for (const f of state.floaters) {
    const { cx, cy } = tileCenter(f.x, f.y);
    const rise = f.t * 44;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - f.t * 0.85);
    ctx.font = `bold ${f.big ? 30 : 22}px ${SERIF}`;
    ctx.textAlign = 'center';
    ctx.lineWidth = 4;
    ctx.strokeStyle = 'rgba(10,10,14,0.85)';
    ctx.strokeText(f.text, cx, cy - 34 - rise);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, cx, cy - 34 - rise);
    ctx.restore();
  }

  // Board gilt frame.
  ctx.strokeStyle = PAL.panelEdge;
  ctx.lineWidth = 2;
  ctx.strokeRect(BOARD_X - 6, BOARD_Y - 6, COLS * TILE + 12, ROWS * TILE + 12);
}

// Tiles a skill can be aimed at, by class.
export function skillTiles(state, unit) {
  const tiles = [];
  const range = unit.cls === 'mage' ? [0, 3] : unit.cls === 'cleric' ? [0, 2] : [unit.rngMin, unit.rngMax];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
      if (d >= range[0] && d <= range[1]) tiles.push({ x, y });
    }
  }
  return tiles;
}

// ---- Chrome: top bar, side panel, bottom strip ---------------------------

function drawTopBar(state, ctx) {
  const grad = ctx.createLinearGradient(0, 0, 0, 56);
  grad.addColorStop(0, '#1c2a38');
  grad.addColorStop(1, '#101820');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, 56);
  ctx.fillStyle = PAL.panelEdge;
  ctx.fillRect(0, 56, VIEW_W, 2);

  text(ctx, '⚜ BANNERFALL', 24, 37, { font: `bold 25px ${SERIF}`, color: PAL.gold });
  text(ctx, 'Ashes of the Ninth Ford', 252, 37, { font: `italic 15px ${SERIF}`, color: PAL.parchmentDim });

  // Turn / phase pill, centred.
  const phaseText = state.phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE';
  const pillW = 238, pillX = VIEW_W / 2 - pillW / 2;
  rr(ctx, pillX, 9, pillW, 38, 19);
  ctx.fillStyle = state.phase === 'player' ? 'rgba(46,95,146,0.85)' : 'rgba(142,47,44,0.9)';
  ctx.fill();
  ctx.strokeStyle = PAL.panelEdge;
  ctx.lineWidth = 1.4;
  ctx.stroke();
  text(ctx, `Turn ${state.turn}  ·  ${phaseText}`, VIEW_W / 2, 34, {
    font: `bold 17px ${SANS}`, color: '#fff6e0', align: 'center',
  });

  const foes = living(state, 'enemy').length;
  const mine = living(state, 'player').length;
  text(ctx, `⚔ Foes ${foes} · 🛡 Squad ${mine}/5`, 910, 35, {
    font: `bold 14px ${SANS}`, color: PAL.parchment, align: 'right',
  });
  button(state, ctx, 'mute', 916, 10, 52, 36, state.muted ? '🔇' : '🔊', { fontPx: 17 });
  button(state, ctx, 'help', 976, 10, 52, 36, '?', { fontPx: 19 });
  text(ctx, `Seed ${state.seed}`, 1256, 35, { font: `13px ${SANS}`, color: PAL.parchmentDim, align: 'right' });
}

function statChip(ctx, x, y, label, value, w = 76) {
  rr(ctx, x, y, w, 40, 7);
  ctx.fillStyle = 'rgba(255,244,214,0.07)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(138,109,59,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  text(ctx, label, x + w / 2, y + 15, { font: `bold 10px ${SANS}`, color: PAL.parchmentDim, align: 'center' });
  text(ctx, String(value), x + w / 2, y + 33, { font: `bold 16px ${SANS}`, color: PAL.parchment, align: 'center' });
}

function drawUnitCard(state, ctx, u, x, y, w) {
  const cls = CLASSES[u.cls];
  const isPlayer = u.side === 'player';
  // Portrait medallion.
  const cx = x + 42, cy = y + 42;
  const grad = ctx.createRadialGradient(cx - 10, cy - 12, 6, cx, cy, 38);
  if (isPlayer) { grad.addColorStop(0, '#3d74ab'); grad.addColorStop(1, '#173a5e'); }
  else { grad.addColorStop(0, '#a8403a'); grad.addColorStop(1, '#571c1e'); }
  ctx.beginPath(); ctx.arc(cx, cy, 36, 0, Math.PI * 2);
  ctx.fillStyle = grad; ctx.fill();
  ctx.strokeStyle = u.boss ? PAL.gold : PAL.panelEdge;
  ctx.lineWidth = 2.4; ctx.stroke();
  text(ctx, cls.glyph, cx, cy + 2, { font: `40px ${SERIF}`, color: '#fff3d6', align: 'center', baseline: 'middle' });

  text(ctx, u.name + (u.boss ? '  ♛' : ''), x + 92, y + 30, { font: `bold 23px ${SERIF}`, color: PAL.parchment });
  text(ctx, `${cls.label}${isPlayer ? '' : ' · enemy'}${u.acted && isPlayer ? ' · has acted ✓' : ''}`, x + 92, y + 52, {
    font: `14px ${SANS}`, color: isPlayer ? PAL.playerLight : PAL.enemyLight,
  });

  // HP bar.
  const bw = w - 92 - 14, bx = x + 92, by = y + 62;
  rr(ctx, bx, by, bw, 17, 5);
  ctx.fillStyle = 'rgba(0,0,0,0.55)'; ctx.fill();
  const frac = Math.max(0, u.hp / u.maxHp);
  if (frac > 0) {
    rr(ctx, bx, by, Math.max(10, bw * frac), 17, 5);
    ctx.fillStyle = frac > 0.55 ? '#6fbf4e' : frac > 0.28 ? '#e0a83c' : '#d94f3d';
    ctx.fill();
  }
  text(ctx, `HP ${u.hp} / ${u.maxHp}`, bx + bw / 2, by + 13, {
    font: `bold 12px ${SANS}`, color: '#fff', align: 'center',
  });

  const chipY = y + 92, gap = 8, chipW = (w - 28 - gap * 3) / 4;
  statChip(ctx, x + 14, chipY, 'ATK', u.atk, chipW);
  statChip(ctx, x + 14 + (chipW + gap), chipY, 'DEF', u.def + (u.shield > 0 ? 3 : 0), chipW);
  statChip(ctx, x + 14 + (chipW + gap) * 2, chipY, 'MOV', u.mov, chipW);
  statChip(ctx, x + 14 + (chipW + gap) * 3, chipY, 'RANGE', u.rngMin === u.rngMax ? u.rngMin : `${u.rngMin}–${u.rngMax}`, chipW);

  let ty = chipY + 58;
  if (cls.skill) {
    const cd = u.skillCd > 0 ? `  (cooldown ${u.skillCd})` : '';
    text(ctx, `✦ ${cls.skill}${cd}`, x + 14, ty, { font: `bold 15px ${SANS}`, color: PAL.gold });
    text(ctx, cls.skillText, x + 14, ty + 19, { font: `12.5px ${SANS}`, color: PAL.parchmentDim });
    ty += 40;
  }
  if (u.shield > 0) {
    text(ctx, '🛡 Shield Wall active: +3 DEF', x + 14, ty, { font: `13px ${SANS}`, color: PAL.playerLight });
    ty += 20;
  }
  return ty;
}

function drawForecast(state, ctx, x, y, w) {
  const f = state.forecast;
  const atk = unitById(state, f.attackerId);
  const def = unitById(state, f.defenderId);
  if (!atk || !def) return y;
  const fc = f.calc;
  panel(ctx, x, y, w, 176, { fill: 'rgba(40,22,20,0.94)', edge: '#a85a3b' });
  text(ctx, '⚔ COMBAT FORECAST', x + 16, y + 27, { font: `bold 15px ${SANS}`, color: PAL.gold });
  text(ctx, `${atk.name} → ${def.name}`, x + 16, y + 52, { font: `bold 18px ${SERIF}`, color: PAL.parchment });
  const rows = [
    ['Damage', `${fc.dmg}${fc.bonus ? ` (incl. +${fc.bonus} skill)` : ''}`],
    ['Hit chance', `${fc.hit}%`],
    ['Crit chance', `${fc.crit}%  (×2 damage)`],
    ['Counter', fc.counter ? `${fc.counter.dmg} dmg · ${fc.counter.hit}% hit` : 'none'],
    ['Terrain', `${fc.terrainName}${fc.terrainDef ? ` (+${fc.terrainDef} DEF)` : ''}`],
  ];
  rows.forEach(([label, value], i) => {
    const ry = y + 78 + i * 19;
    text(ctx, label, x + 16, ry, { font: `13px ${SANS}`, color: PAL.parchmentDim });
    text(ctx, value, x + w - 16, ry, { font: `bold 13.5px ${SANS}`, color: PAL.parchment, align: 'right' });
  });
  if (fc.dmg >= def.hp) {
    text(ctx, '☠ A hit would fell the target!', x + w / 2, y + 78 + rows.length * 19, {
      font: `bold 13px ${SANS}`, color: PAL.bad, align: 'center',
    });
  }
  return y + 176;
}

function drawSidePanel(state, ctx) {
  const x = 876, y = 70, w = 380, h = 716;
  panel(ctx, x, y, w, h);
  let cy = y + 16;
  const sel = unitById(state, state.selectedId);
  const hoverUnit = state.hover ? unitAt(state, state.hover.x, state.hover.y) : null;
  const shown = sel || hoverUnit;

  if (shown) {
    cy = drawUnitCard(state, ctx, shown, x, cy, w) + 6;
  } else {
    text(ctx, 'Your squad', x + 16, cy + 22, { font: `bold 21px ${SERIF}`, color: PAL.parchment });
    cy += 38;
    for (const u of state.units.filter((v) => v.side === 'player')) {
      const cls = CLASSES[u.cls];
      text(ctx, cls.glyph, x + 24, cy + 16, { font: `19px ${SERIF}`, color: u.alive ? PAL.playerLight : '#5a646e', align: 'center' });
      text(ctx, `${u.name} · ${cls.label}`, x + 46, cy + 16, {
        font: `14px ${SANS}`, color: u.alive ? PAL.parchment : '#5a646e',
      });
      text(ctx, u.alive ? `${u.hp}/${u.maxHp} HP${u.acted ? ' ✓' : ''}` : 'fallen', x + w - 16, cy + 16, {
        font: `13px ${SANS}`, color: u.alive ? PAL.parchmentDim : PAL.bad, align: 'right',
      });
      cy += 27;
    }
    cy += 4;
    text(ctx, 'Select a unit to move and fight.', x + 16, cy + 14, { font: `italic 13.5px ${SANS}`, color: PAL.parchmentDim });
    cy += 34;
  }

  // Action buttons for a selected, ready player unit.
  const canAct = sel && sel.side === 'player' && !sel.acted && state.phase === 'player' && state.mode !== 'busy';
  if (canAct) {
    const cls = CLASSES[sel.cls];
    const bw = (w - 32 - 10) / 2;
    const inForecast = state.mode === 'forecast';
    if (inForecast) {
      button(state, ctx, 'confirm', x + 16, cy, bw, 52, '⚔ Strike!', { primary: true, fontPx: 18 });
      button(state, ctx, 'cancel', x + 16 + bw + 10, cy, bw, 52, '↩ Back', { fontPx: 16 });
      cy += 62;
    } else {
      const targets = living(state, 'enemy').some((e) => {
        const d = Math.abs(e.x - sel.x) + Math.abs(e.y - sel.y);
        return d >= sel.rngMin && d <= sel.rngMax;
      });
      button(state, ctx, 'attack', x + 16, cy, bw, 50, '⚔ Attack', {
        sub: targets ? '1 · choose target' : 'no target in range', disabled: !targets || state.mode === 'target',
      });
      const skillReady = sel.skillCd === 0;
      button(state, ctx, 'skill', x + 16 + bw + 10, cy, bw, 50, `✦ ${cls.skill}`, {
        sub: skillReady ? '2 · use skill' : `cooldown ${sel.skillCd}`, disabled: !skillReady || state.mode === 'skillTarget',
        fontPx: cls.skill.length > 11 ? 14.5 : 16,
      });
      cy += 60;
      button(state, ctx, 'wait', x + 16, cy, bw, 44, '⏳ Wait', { sub: '3 · end activation' });
      button(state, ctx, 'cancel', x + 16 + bw + 10, cy, bw, 44, sel.hasMoved ? '↩ Undo move' : '✕ Deselect', { sub: 'Esc' });
      cy += 54;
      if (state.mode === 'selected' && !sel.hasMoved) {
        text(ctx, 'Blue tiles: movement range. Click one to move,', x + 16, cy + 14, { font: `13px ${SANS}`, color: PAL.playerLight });
        text(ctx, 'or attack / use a skill from here.', x + 16, cy + 32, { font: `13px ${SANS}`, color: PAL.playerLight });
        cy += 42;
      } else if (state.mode === 'target') {
        text(ctx, 'Red tiles: weapon range. Click an enemy', x + 16, cy + 14, { font: `13px ${SANS}`, color: PAL.enemyLight });
        text(ctx, 'to see the combat forecast.', x + 16, cy + 32, { font: `13px ${SANS}`, color: PAL.enemyLight });
        cy += 42;
      } else if (state.mode === 'skillTarget') {
        text(ctx, skillHint(sel), x + 16, cy + 14, { font: `13px ${SANS}`, color: PAL.gold });
        cy += 24;
      }
    }
  }

  if (state.forecast) {
    cy = drawForecast(state, ctx, x + 12, cy + 4, w - 24) + 12;
  }

  // Terrain readout for the hovered / cursor tile.
  const focus = state.hover || state.cursor;
  if (focus && state.screen === 'battle' && cy + 70 < y + h - 124) {
    const terr = terrainAt(focus.x, focus.y);
    const occupant = unitAt(state, focus.x, focus.y);
    const boxH = 62;
    const by = Math.min(cy + 2, y + h - 150);
    rr(ctx, x + 12, by, w - 24, boxH, 8);
    ctx.fillStyle = 'rgba(255,244,214,0.06)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(138,109,59,0.5)';
    ctx.stroke();
    text(ctx, `⌖ ${terr.name}${occupant ? ` — ${occupant.name} (${CLASSES[occupant.cls].label})` : ''}`, x + 26, by + 24, {
      font: `bold 14.5px ${SANS}`, color: PAL.parchment,
    });
    text(ctx, terr.blurb, x + 26, by + 45, { font: `12.5px ${SANS}`, color: PAL.parchmentDim });
    // Terrain legend, when the panel has room (no forecast open).
    const legendY = by + boxH + 12;
    if (legendY + 118 < y + h - 124) {
      rr(ctx, x + 12, legendY, w - 24, 118, 8);
      ctx.fillStyle = 'rgba(255,244,214,0.04)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(138,109,59,0.4)';
      ctx.stroke();
      text(ctx, 'TERRAIN LEGEND', x + 26, legendY + 24, { font: `bold 11px ${SANS}`, color: PAL.gold });
      const legend = [
        ['🌲 Forest', 'move cost 2 · +2 DEF · −10% to be hit'],
        ['⛰ Mountain', 'move cost 3 · +3 DEF · −15% to be hit'],
        ['🏰 Fort', '+3 DEF · −10% to be hit · heals 4 HP/turn'],
        ['🌊 River', 'impassable — use the bridge or the ford'],
      ];
      legend.forEach(([name, desc], i) => {
        const ry = legendY + 48 + i * 19;
        text(ctx, name, x + 26, ry, { font: `bold 12.5px ${SANS}`, color: PAL.parchment });
        text(ctx, desc, x + w - 26, ry, { font: `12px ${SANS}`, color: PAL.parchmentDim, align: 'right' });
      });
    }
  }

  // Objective + End Turn pinned to the bottom.
  const endY = y + h - 118;
  text(ctx, '🎯 Objective', x + 16, endY, { font: `bold 14px ${SANS}`, color: PAL.gold });
  wrapText(ctx, OBJECTIVE, x + 16, endY + 20, w - 32, 17, `13px ${SANS}`, PAL.parchmentDim);
  const allActed = living(state, 'player').every((u) => u.acted);
  button(state, ctx, 'endTurn', x + 16, y + h - 62, w - 32, 48,
    state.phase === 'enemy' ? 'Enemy phase…' : allActed ? '⏭ End Turn (all acted)' : '⏭ End Turn',
    { primary: state.phase === 'player', disabled: state.phase !== 'player' || state.mode === 'busy', fontPx: 17 });
}

function skillHint(unit) {
  switch (unit.cls) {
    case 'mage': return 'Gold tiles: Emberfall blast centre (3×3).';
    case 'cleric': return 'Gold tiles: choose a wounded ally to Mend.';
    case 'archer': return 'Gold tiles: Piercing Shot target.';
    case 'lancer': return 'Gold tiles: Charge target.';
    default: return 'Gold tiles: skill target.';
  }
}

function wrapText(ctx, str, x, y, maxW, lineH, font, color) {
  ctx.font = font;
  const words = str.split(' ');
  let line = '', ly = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxW && line) {
      text(ctx, line, x, ly, { font, color });
      line = word;
      ly += lineH;
    } else line = trial;
  }
  if (line) text(ctx, line, x, ly, { font, color });
  return ly + lineH;
}

function drawBottomStrip(state, ctx) {
  const x = 24, w = COLS * TILE;
  // Turn-order strip.
  const oy = 656;
  panel(ctx, x, oy, w, 46, { r: 9 });
  text(ctx, 'ORDER', x + 14, oy + 29, { font: `bold 11px ${SANS}`, color: PAL.parchmentDim });
  const order = [
    ...state.units.filter((u) => u.side === 'player' && u.alive && !u.acted),
    ...state.units.filter((u) => u.side === 'player' && u.alive && u.acted),
    ...state.units.filter((u) => u.side === 'enemy' && u.alive),
    ...state.units.filter((u) => !u.alive),
  ];
  let cx = x + 62;
  for (const u of order) {
    const chipW = 62;
    const isSel = state.selectedId === u.id;
    rr(ctx, cx, oy + 7, chipW, 32, 16);
    ctx.fillStyle = !u.alive ? 'rgba(60,64,70,0.6)'
      : u.side === 'player' ? (u.acted ? 'rgba(46,95,146,0.35)' : 'rgba(46,95,146,0.85)')
      : 'rgba(142,47,44,0.8)';
    ctx.fill();
    ctx.strokeStyle = isSel ? PAL.gold : 'rgba(232,182,76,0.35)';
    ctx.lineWidth = isSel ? 2.2 : 1;
    ctx.stroke();
    text(ctx, CLASSES[u.cls].glyph, cx + 13, oy + 24, { font: `15px ${SERIF}`, color: '#fff3d6', align: 'center', baseline: 'middle' });
    text(ctx, u.alive ? u.name.split(' ').pop() : '✝', cx + 39, oy + 24, {
      font: `bold 10px ${SANS}`, color: u.alive ? PAL.parchment : '#8a929c', align: 'center', baseline: 'middle',
    });
    cx += chipW + 5;
  }

  // Combat log.
  const ly = 710;
  panel(ctx, x, ly, w, 76, { r: 9 });
  text(ctx, '📜 BATTLE LOG', x + 14, ly + 20, { font: `bold 11px ${SANS}`, color: PAL.gold });
  const lines = state.log.slice(-3);
  lines.forEach((line, i) => {
    text(ctx, line, x + 14, ly + 39 + i * 15, {
      font: `13px ${SANS}`, color: i === lines.length - 1 ? PAL.parchment : PAL.parchmentDim,
    });
  });
  if (!lines.length) {
    text(ctx, 'The warband holds the far bank. Cross the bridge — or the ford — and rout them.', x + 14, ly + 42, {
      font: `italic 13px ${SANS}`, color: PAL.parchmentDim,
    });
  }
}

function drawBanner(state, ctx) {
  if (!state.banner) return;
  const t = state.banner.t; // 0..1 progress
  const alpha = t < 0.18 ? t / 0.18 : t > 0.78 ? (1 - t) / 0.22 : 1;
  const slide = (1 - Math.min(1, t / 0.18)) * -60;
  ctx.save();
  ctx.globalAlpha = Math.max(0, alpha);
  const bw = 620, bh = 96, bx = VIEW_W / 2 - bw / 2 + slide, by = 300;
  const grad = ctx.createLinearGradient(bx, by, bx + bw, by);
  const enemy = state.banner.enemy;
  grad.addColorStop(0, 'rgba(10,14,20,0)');
  grad.addColorStop(0.18, enemy ? 'rgba(90,26,24,0.94)' : 'rgba(24,52,86,0.94)');
  grad.addColorStop(0.82, enemy ? 'rgba(90,26,24,0.94)' : 'rgba(24,52,86,0.94)');
  grad.addColorStop(1, 'rgba(10,14,20,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(bx, by, bw, bh);
  ctx.fillStyle = PAL.gold;
  ctx.fillRect(bx + 60, by + 8, bw - 120, 2);
  ctx.fillRect(bx + 60, by + bh - 10, bw - 120, 2);
  text(ctx, state.banner.text, VIEW_W / 2 + slide, by + 52, {
    font: `bold 40px ${SERIF}`, color: '#fff3d6', align: 'center',
  });
  if (state.banner.sub) {
    text(ctx, state.banner.sub, VIEW_W / 2 + slide, by + 78, {
      font: `15px ${SANS}`, color: PAL.parchmentDim, align: 'center',
    });
  }
  ctx.restore();
}

function drawHelp(state, ctx) {
  ctx.fillStyle = 'rgba(6,10,14,0.72)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 760, h = 560, x = VIEW_W / 2 - w / 2, y = 120;
  panel(ctx, x, y, w, h, { fill: 'rgba(18,27,37,0.98)' });
  text(ctx, 'How to play', x + w / 2, y + 52, { font: `bold 32px ${SERIF}`, color: PAL.gold, align: 'center' });
  const lines = [
    ['🎯 Objective', OBJECTIVE],
    ['🖱 Mouse', 'Click a blue-ringed ally, click a blue tile to move, then Attack, use a Skill, or Wait. Click an enemy in red range to see the forecast before you strike.'],
    ['⌨ Keyboard', 'Arrows / WASD move the cursor · Enter or Space select & confirm · Tab next ready unit · 1 Attack · 2 Skill · 3 Wait · E end turn · Esc cancel / undo move · M mute.'],
    ['🌲 Terrain', 'Forest +2 DEF (cost 2) · Mountain +3 DEF (cost 3) · Fort +3 DEF and heals 4 HP/turn · River is impassable — cross at the bridge or the southern ford. Cover also makes you harder to hit.'],
    ['⚔ Combat', 'Damage = ATK − DEF − terrain. The defender counterattacks if you are in their range. Archers strike at range 2–3 (not adjacent); magic ignores terrain DEF.'],
    ['✦ Skills', 'Shield Wall guards allies · Piercing Shot ignores cover · Emberfall burns a 3×3 area · Mend heals · Charge rewards a long run-up. Watch the cooldowns.'],
    ['♛ The Warlord', 'Malachar hits hard and soaks damage. Soften him with arrows and fire, hold the bridge, and keep Mira alive.'],
  ];
  let ly = y + 92;
  for (const [head, body] of lines) {
    text(ctx, head, x + 36, ly, { font: `bold 16px ${SANS}`, color: PAL.gold });
    ly = wrapText(ctx, body, x + 36, ly + 22, w - 72, 19, `14.5px ${SANS}`, PAL.parchment) + 12;
  }
  button(state, ctx, 'closeHelp', x + w / 2 - 110, y + h - 66, 220, 46, 'Back to battle', { primary: true, fontPx: 16 });
}

// ---- Title / end screens -------------------------------------------------

function drawLandscape(ctx, time, shotMode) {
  // Dusk sky.
  const sky = ctx.createLinearGradient(0, 0, 0, VIEW_H);
  sky.addColorStop(0, '#131c2e');
  sky.addColorStop(0.42, '#2c3a55');
  sky.addColorStop(0.62, '#7a4a3a');
  sky.addColorStop(0.74, '#c47a45');
  sky.addColorStop(1, '#1d2b1e');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Stars + moon.
  ctx.fillStyle = 'rgba(255,246,220,0.8)';
  for (let i = 0; i < 90; i++) {
    const sx = tileHash(i, 3, 5) * VIEW_W, sy = tileHash(i, 7, 9) * 300;
    ctx.globalAlpha = 0.25 + tileHash(i, 11, 2) * 0.7;
    ctx.fillRect(sx, sy, 2, 2);
  }
  ctx.globalAlpha = 1;
  const moon = ctx.createRadialGradient(1085, 105, 8, 1085, 105, 90);
  moon.addColorStop(0, 'rgba(255,240,200,0.95)');
  moon.addColorStop(0.32, 'rgba(255,232,180,0.55)');
  moon.addColorStop(1, 'rgba(255,232,180,0)');
  ctx.fillStyle = moon;
  ctx.beginPath(); ctx.arc(1085, 105, 90, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f6e8c4';
  ctx.beginPath(); ctx.arc(1085, 105, 34, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(210,190,150,0.5)';
  ctx.beginPath(); ctx.arc(1072, 96, 7, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(1096, 116, 5, 0, Math.PI * 2); ctx.fill();

  // Far mountains.
  ctx.fillStyle = '#232f45';
  ctx.beginPath();
  ctx.moveTo(0, 470);
  const ridge = [[90, 350], [210, 430], [330, 320], [470, 440], [600, 360], [740, 450], [880, 330], [1010, 440], [1140, 360], [1280, 450]];
  for (const [rx, ry] of ridge) ctx.lineTo(rx, ry);
  ctx.lineTo(VIEW_W, 560); ctx.lineTo(0, 560);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = 'rgba(240,246,250,0.75)';
  for (const [rx, ry] of [[330, 320], [880, 330], [90, 350]]) {
    ctx.beginPath();
    ctx.moveTo(rx, ry); ctx.lineTo(rx - 16, ry + 26); ctx.lineTo(rx - 5, ry + 20);
    ctx.lineTo(rx + 4, ry + 27); ctx.lineTo(rx + 16, ry + 26);
    ctx.closePath(); ctx.fill();
  }
  // Near hills + pine silhouettes.
  const hills = ctx.createLinearGradient(0, 470, 0, VIEW_H);
  hills.addColorStop(0, '#2c4630');
  hills.addColorStop(1, '#16241a');
  ctx.fillStyle = hills;
  ctx.beginPath();
  ctx.moveTo(0, 540);
  ctx.quadraticCurveTo(320, 470, 640, 545);
  ctx.quadraticCurveTo(960, 615, VIEW_W, 530);
  ctx.lineTo(VIEW_W, VIEW_H); ctx.lineTo(0, VIEW_H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#101d13';
  for (let i = 0; i < 46; i++) {
    const tx = tileHash(i, 21, 4) * VIEW_W;
    const ty = 545 + tileHash(i, 23, 6) * 190;
    const s = 0.7 + tileHash(i, 27, 8) * 1.1;
    for (let tier = 0; tier < 3; tier++) {
      const wdt = (17 - tier * 4) * s, top = ty - (16 + tier * 13) * s;
      ctx.beginPath();
      ctx.moveTo(tx, top - 10 * s);
      ctx.lineTo(tx - wdt, top + 14 * s);
      ctx.lineTo(tx + wdt, top + 14 * s);
      ctx.closePath(); ctx.fill();
    }
  }
  // The river, catching the last light.
  const river = ctx.createLinearGradient(0, 560, 0, VIEW_H);
  river.addColorStop(0, 'rgba(70,130,165,0.0)');
  river.addColorStop(0.35, 'rgba(70,130,165,0.55)');
  river.addColorStop(1, 'rgba(30,70,100,0.85)');
  ctx.fillStyle = river;
  ctx.beginPath();
  ctx.moveTo(430, VIEW_H);
  ctx.quadraticCurveTo(560, 640, 620, 560);
  ctx.quadraticCurveTo(660, 640, 790, VIEW_H);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,0.5)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const ry = 610 + i * 26;
    const wob = shotMode ? 0 : Math.sin(time * 1.4 + i * 2) * 8;
    ctx.beginPath();
    ctx.moveTo(560 + wob - i * 6, ry);
    ctx.quadraticCurveTo(615 + wob, ry - 5, 675 + wob + i * 6, ry);
    ctx.stroke();
  }
  // Fort silhouette with a banner, east bank.
  ctx.fillStyle = '#141c26';
  ctx.fillRect(1010, 452, 120, 96);
  ctx.fillRect(990, 420, 34, 128);
  ctx.fillRect(1116, 420, 34, 128);
  for (let i = 0; i < 6; i++) ctx.fillRect(1012 + i * 20, 440, 12, 14);
  ctx.fillStyle = 'rgba(255,196,96,0.95)';
  ctx.fillRect(1058, 486, 12, 18);
  ctx.fillRect(1000, 452, 9, 13);
  ctx.strokeStyle = '#0c1219';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(1070, 452); ctx.lineTo(1070, 398); ctx.stroke();
  ctx.fillStyle = PAL.enemy;
  ctx.beginPath();
  ctx.moveTo(1070, 398); ctx.lineTo(1112, 408); ctx.lineTo(1070, 420);
  ctx.closePath(); ctx.fill();
  // Player banner, west bank.
  ctx.strokeStyle = '#0c1219';
  ctx.beginPath(); ctx.moveTo(150, 560); ctx.lineTo(150, 470); ctx.stroke();
  ctx.fillStyle = PAL.player;
  ctx.beginPath();
  ctx.moveTo(150, 470); ctx.lineTo(202, 484); ctx.lineTo(150, 500);
  ctx.closePath(); ctx.fill();
  text(ctx, '⚜', 166, 492, { font: `17px ${SERIF}`, color: '#fff3d6', align: 'center' });
}

function drawTitle(state, ctx) {
  drawLandscape(ctx, state.time, state.shotMode);
  // Soft darkening behind the title block.
  const shade = ctx.createLinearGradient(0, 0, 0, 420);
  shade.addColorStop(0, 'rgba(8,12,20,0.55)');
  shade.addColorStop(1, 'rgba(8,12,20,0)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, VIEW_W, 420);

  text(ctx, '⚜', VIEW_W / 2, 74, { font: `34px ${SERIF}`, color: PAL.gold, align: 'center' });
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.8)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 4;
  text(ctx, 'BANNERFALL', VIEW_W / 2, 152, { font: `bold 92px ${SERIF}`, color: '#f6e3b4', align: 'center' });
  ctx.restore();
  // Gilt rule with diamond.
  ctx.fillStyle = PAL.gold;
  ctx.fillRect(VIEW_W / 2 - 300, 172, 270, 2);
  ctx.fillRect(VIEW_W / 2 + 30, 172, 270, 2);
  ctx.save();
  ctx.translate(VIEW_W / 2, 173);
  ctx.rotate(Math.PI / 4);
  ctx.fillRect(-7, -7, 14, 14);
  ctx.restore();
  text(ctx, 'A S H E S   O F   T H E   N I N T H   F O R D', VIEW_W / 2, 206, {
    font: `bold 21px ${SERIF}`, color: PAL.parchment, align: 'center',
  });
  text(ctx, 'A turn-based tactics battle — five heroes, one river, and the Warlord Malachar on the far bank.', VIEW_W / 2, 236, {
    font: `italic 16.5px ${SERIF}`, color: '#e6d3a8', align: 'center',
  });

  // How-it-works strip: objective / controls / terrain.
  const strip = [
    ['🎯 OBJECTIVE', 'Rout all 6 enemies across the ford. Hold the bridge, use the forest, fell the Warlord.'],
    ['🖱 HOW TO PLAY', 'Select a hero → blue tiles are movement → Attack, Skill or Wait. Forecasts show damage, hit & counter.'],
    ['🌲 TERRAIN', 'Forest & mountain give DEF · forts heal · the river is impassable except bridge and ford.'],
  ];
  const sw = 376, gap = 18, sx0 = VIEW_W / 2 - (sw * 3 + gap * 2) / 2, sy = 262;
  strip.forEach(([head, body], i) => {
    const x = sx0 + i * (sw + gap);
    panel(ctx, x, sy, sw, 92, { fill: 'rgba(14,22,32,0.82)' });
    text(ctx, head, x + 18, sy + 30, { font: `bold 14.5px ${SANS}`, color: PAL.gold });
    wrapText(ctx, body, x + 18, sy + 54, sw - 36, 18, `13.5px ${SANS}`, PAL.parchment);
  });

  // Squad cards.
  const cardW = 224, cardH = 196, cardGap = 16;
  const cx0 = VIEW_W / 2 - (cardW * 5 + cardGap * 4) / 2, cy0 = 378;
  PLAYER_SQUAD.forEach(([clsKey, name], i) => {
    const cls = CLASSES[clsKey];
    const x = cx0 + i * (cardW + cardGap);
    panel(ctx, x, cy0, cardW, cardH, { fill: 'rgba(16,26,38,0.92)' });
    const cx = x + cardW / 2;
    const grad = ctx.createRadialGradient(cx - 12, cy0 + 34, 8, cx, cy0 + 52, 46);
    grad.addColorStop(0, '#3d74ab'); grad.addColorStop(1, '#173a5e');
    ctx.beginPath(); ctx.arc(cx, cy0 + 52, 40, 0, Math.PI * 2);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = PAL.panelEdge; ctx.lineWidth = 2.2; ctx.stroke();
    text(ctx, cls.glyph, cx, cy0 + 54, { font: `44px ${SERIF}`, color: '#fff3d6', align: 'center', baseline: 'middle' });
    text(ctx, name, cx, cy0 + 118, { font: `bold 19px ${SERIF}`, color: PAL.parchment, align: 'center' });
    text(ctx, cls.label.toUpperCase(), cx, cy0 + 138, { font: `bold 11px ${SANS}`, color: PAL.playerLight, align: 'center' });
    text(ctx, `HP ${cls.hp} · ATK ${cls.atk} · DEF ${cls.def} · MOV ${cls.mov}`, cx, cy0 + 158, {
      font: `12.5px ${SANS}`, color: PAL.parchmentDim, align: 'center',
    });
    text(ctx, `✦ ${cls.skill}`, cx, cy0 + 180, { font: `bold 13.5px ${SANS}`, color: PAL.gold, align: 'center' });
  });

  button(state, ctx, 'start', VIEW_W / 2 - 190, 606, 380, 64, '⚔  START BATTLE', { primary: true, fontPx: 24 });
  button(state, ctx, 'help', VIEW_W / 2 + 206, 614, 150, 48, 'How to play', { fontPx: 15 });
  text(ctx, `Seed ${state.seed} · Mouse + keyboard · Tab cycles heroes · E ends turn · M mutes`, VIEW_W / 2, 706, {
    font: `13.5px ${SANS}`, color: '#d8c49a', align: 'center',
  });
  text(ctx, 'Every battle is deterministic from its seed — add ?seed=42 to the URL for a new one.', VIEW_W / 2, 730, {
    font: `italic 12.5px ${SANS}`, color: 'rgba(216,196,154,0.75)', align: 'center',
  });
}

function drawEndScreen(state, ctx) {
  const victory = state.screen === 'victory';
  ctx.fillStyle = 'rgba(6,10,14,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  const w = 640, h = 520, x = VIEW_W / 2 - w / 2, y = 128;
  panel(ctx, x, y, w, h, { fill: 'rgba(16,25,36,0.97)', edge: victory ? PAL.gold : '#8e4a42' });
  text(ctx, victory ? '⚜ VICTORY ⚜' : '☠ DEFEAT ☠', VIEW_W / 2, y + 78, {
    font: `bold 56px ${SERIF}`, color: victory ? PAL.gold : PAL.bad, align: 'center',
  });
  text(ctx, victory
    ? 'The banner of the Ninth Ford flies again over quiet water.'
    : 'The ford is lost, and the river keeps its silence.',
  VIEW_W / 2, y + 112, { font: `italic 16px ${SERIF}`, color: PAL.parchmentDim, align: 'center' });

  if (victory) {
    // Rank medallion.
    const cx = VIEW_W / 2, cy = y + 196;
    const grad = ctx.createRadialGradient(cx - 14, cy - 16, 8, cx, cy, 62);
    grad.addColorStop(0, '#f4c95f'); grad.addColorStop(1, '#a8741a');
    ctx.beginPath(); ctx.arc(cx, cy, 56, 0, Math.PI * 2);
    ctx.fillStyle = grad; ctx.fill();
    ctx.strokeStyle = '#7a5510'; ctx.lineWidth = 3; ctx.stroke();
    ctx.beginPath(); ctx.arc(cx, cy, 46, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(90,62,10,0.7)'; ctx.lineWidth = 1.6; ctx.stroke();
    text(ctx, victoryRank(state), cx, cy + 4, { font: `bold 58px ${SERIF}`, color: '#3a2805', align: 'center', baseline: 'middle' });
    text(ctx, 'RANK', cx, cy + 76, { font: `bold 12px ${SANS}`, color: PAL.parchmentDim, align: 'center' });
  }

  const survivors = living(state, 'player');
  const rows = [
    ['Turns taken', String(state.turn)],
    ['Enemies routed', `${state.stats.kills} / 6`],
    ['Heroes standing', `${survivors.length} / 5${survivors.length ? ` — ${survivors.map((u) => u.name.split(' ').pop()).join(', ')}` : ''}`],
    ['Heroes lost', String(state.stats.lost)],
    ['Damage dealt', String(state.stats.damageDealt)],
  ];
  let ry = y + (victory ? 306 : 170);
  for (const [label, value] of rows) {
    text(ctx, label, x + 70, ry, { font: `15px ${SANS}`, color: PAL.parchmentDim });
    text(ctx, value, x + w - 70, ry, { font: `bold 15px ${SANS}`, color: PAL.parchment, align: 'right' });
    ctx.fillStyle = 'rgba(138,109,59,0.35)';
    ctx.fillRect(x + 70, ry + 9, w - 140, 1);
    ry += 34;
  }
  button(state, ctx, 'playAgain', VIEW_W / 2 - 170, y + h - 76, 340, 56,
    victory ? '⚔ Play Again' : '⚔ Try Again', { primary: true, fontPx: 20 });
}

// ---- Root draw -----------------------------------------------------------

export function draw(state, ctx) {
  state.buttons = [];
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (state.screen === 'title') {
    drawTitle(state, ctx);
  } else {
    // Backdrop.
    const bg = ctx.createLinearGradient(0, 0, 0, VIEW_H);
    bg.addColorStop(0, '#16212e');
    bg.addColorStop(1, '#0d141c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    drawTopBar(state, ctx);
    drawBoard(state, ctx);
    drawSidePanel(state, ctx);
    drawBottomStrip(state, ctx);
    drawBanner(state, ctx);
    if (state.screen === 'victory' || state.screen === 'defeat') drawEndScreen(state, ctx);
  }
  if (state.helpOpen) drawHelp(state, ctx);
  // Vignette.
  const vg = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.42, VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.95);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.34)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}
