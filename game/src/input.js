// Pointer + keyboard input. Translates raw events into game actions supplied
// by main.js; knows the canvas geometry (1280x800 logical space, CSS-scaled
// to the window) and the button registry render.js rebuilds each frame.

import { BOARD_X, BOARD_Y, COLS, ROWS, TILE, VIEW_H, VIEW_W } from './config.js';
import { unlockAudio } from './audio.js';

export function toLogical(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

export function tileAtPoint(p) {
  const x = Math.floor((p.x - BOARD_X) / TILE);
  const y = Math.floor((p.y - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

export function attachInput(canvas, state, actions) {
  canvas.addEventListener('pointermove', (event) => {
    const p = toLogical(canvas, event);
    state.mouse = p;
    const tile = tileAtPoint(p);
    if (tile) {
      state.hover = tile;
      actions.onHover(tile);
    } else {
      state.hover = null;
    }
  });

  canvas.addEventListener('pointerdown', (event) => {
    unlockAudio();
    const p = toLogical(canvas, event);
    state.mouse = p;
    // Buttons first (topmost = last drawn).
    for (let i = state.buttons.length - 1; i >= 0; i--) {
      const b = state.buttons[i];
      if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
        actions.onButton(b.id);
        return;
      }
    }
    const tile = tileAtPoint(p);
    if (tile) actions.onTile(tile);
  });

  canvas.addEventListener('pointerleave', () => {
    state.hover = null;
    state.mouse = null;
  });

  window.addEventListener('keydown', (event) => {
    unlockAudio();
    const k = event.key;
    const lower = k.toLowerCase();
    const handled = () => event.preventDefault();

    if (lower === 'm') { actions.onButton('mute'); return; }
    if (state.helpOpen) {
      if (k === 'Escape' || k === 'Enter' || k === ' ') { handled(); actions.onButton('closeHelp'); }
      return;
    }
    if (state.screen === 'title') {
      if (k === 'Enter' || k === ' ') { handled(); actions.onButton('start'); }
      return;
    }
    if (state.screen === 'victory' || state.screen === 'defeat') {
      if (k === 'Enter' || k === ' ') { handled(); actions.onButton('playAgain'); }
      return;
    }

    const moves = {
      arrowup: [0, -1], w: [0, -1],
      arrowdown: [0, 1], s: [0, 1],
      arrowleft: [-1, 0], a: [-1, 0],
      arrowright: [1, 0], d: [1, 0],
    };
    if (moves[lower]) {
      handled();
      const [dx, dy] = moves[lower];
      state.cursor = {
        x: Math.max(0, Math.min(COLS - 1, state.cursor.x + dx)),
        y: Math.max(0, Math.min(ROWS - 1, state.cursor.y + dy)),
      };
      state.hover = { ...state.cursor };
      actions.onHover(state.cursor);
      actions.onCursor();
      return;
    }
    if (k === 'Enter' || k === ' ') { handled(); actions.onTile({ ...state.cursor }); return; }
    if (k === 'Escape') { handled(); actions.onButton('cancel'); return; }
    if (k === 'Tab') { handled(); actions.onTab(); return; }
    if (lower === 'e') { actions.onButton('endTurn'); return; }
    if (k === '1') actions.onButton('attack');
    if (k === '2') actions.onButton('skill');
    if (k === '3') actions.onButton('wait');
    if (k === '4') actions.onButton('cancel');
  });
}

// Keeps the canvas fitted to the window while preserving the 1280x800
// logical space (letterboxed by CSS in index.html).
export function fitCanvas(canvas) {
  const scale = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = `${Math.floor(VIEW_W * scale)}px`;
  canvas.style.height = `${Math.floor(VIEW_H * scale)}px`;
}
