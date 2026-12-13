// Deterministic screenshot staging (?shot=cover|battle|move|victory).
// Each scene is built from the game's real state and render code — units are
// repositioned and wounded, a selection/forecast is set up exactly as play
// would, and animation is frozen (state.shotMode) so frames are stable.

import {
  combatForecast, computeReachable, living, logLine, pathTo, unitById,
} from './world.js';

function place(state, name, x, y, hp) {
  const u = state.units.find((v) => v.name === name);
  if (!u) return null;
  u.x = x; u.y = y; u.px = x; u.py = y;
  if (hp !== undefined) u.hp = hp;
  return u;
}

function stageBattle(state) {
  state.screen = 'battle';
  state.turn = 3;
  state.phase = 'player';
  // Mid-battle at the bridge: the squad has crossed, both sides bloodied.
  place(state, 'Ser Aldric', 5, 3, 27);
  const lyra = place(state, 'Lyra', 4, 4, 18);
  place(state, 'Ember', 3, 5, 22);
  place(state, 'Mira', 3, 4, 20);
  const rowan = place(state, 'Rowan', 5, 5, 19);
  const ghor = place(state, 'Ghor', 7, 4, 21);
  place(state, 'Vex', 8, 5, 14);
  place(state, 'Sable', 10, 2, 24);
  place(state, 'Morvain', 10, 6, 17);
  place(state, 'Karg', 8, 3, 24);
  place(state, 'Malachar', 11, 4, 48);
  rowan.acted = true;
  rowan.hasMoved = true;
  state.stats.damageDealt = 47;
  logLine(state, 'Turn 3 — Player Phase. Hold the bridge!');
  logLine(state, 'Rowan charges Vex for 9 damage!');
  logLine(state, 'Mira mends Rowan (+12 HP).');
  logLine(state, 'Ghor lumbers onto the bridge, axe raised…');
  // Archer selected, forecast open against the Brute on the bridge.
  state.selectedId = lyra.id;
  state.mode = 'forecast';
  state.cursor = { x: ghor.x, y: ghor.y };
  state.hover = { x: ghor.x, y: ghor.y };
  state.forecast = {
    attackerId: lyra.id, defenderId: ghor.id, kind: 'attack',
    calc: combatForecast(state, lyra, ghor, 'attack'),
  };
  state.floaters = [{ x: 8, y: 5, text: '-9', color: '#ffd76a', t: 0.25, big: false }];
}

function stageMove(state) {
  state.screen = 'battle';
  state.turn = 2;
  state.phase = 'player';
  const aldric = place(state, 'Ser Aldric', 3, 4, 31);
  place(state, 'Lyra', 2, 3, 24);
  place(state, 'Ember', 2, 6, 22);
  place(state, 'Mira', 2, 5, 24);
  const rowan = place(state, 'Rowan', 4, 4, 26);
  place(state, 'Ghor', 9, 4, 36);
  place(state, 'Vex', 9, 5, 26);
  place(state, 'Sable', 11, 2, 24);
  place(state, 'Morvain', 11, 6, 22);
  place(state, 'Karg', 9, 3, 30);
  place(state, 'Malachar', 11, 4, 48);
  rowan.acted = true;
  state.stats.damageDealt = 12;
  logLine(state, 'Turn 2 — Player Phase.');
  logLine(state, 'Rowan rides up the road toward the bridge.');
  logLine(state, 'Ser Aldric eyes the treeline…');
  // Knight selected: movement range up, path preview into the forest.
  state.selectedId = aldric.id;
  state.mode = 'selected';
  state.reachable = computeReachable(state, aldric);
  state.path = pathTo(state.reachable, 3, 2);
  state.hover = { x: 3, y: 2 };
  state.cursor = { x: 3, y: 2 };
}

function stageVictory(state) {
  state.screen = 'victory';
  state.turn = 6;
  state.phase = 'player';
  place(state, 'Ser Aldric', 8, 4, 24);
  place(state, 'Lyra', 7, 3, 15);
  place(state, 'Ember', 7, 5, 18);
  place(state, 'Mira', 6, 4, 21);
  place(state, 'Rowan', 9, 4, 12);
  for (const foe of living(state, 'enemy')) {
    foe.alive = false;
    foe.hp = 0;
    foe.deathT = 2; // fully faded; the field is quiet
  }
  state.stats = { kills: 6, lost: 0, damageDealt: 158 };
  logLine(state, 'Lyra fells Malachar! The warband breaks!');
}

export function applyShot(state, shot) {
  state.shotMode = shot;
  if (shot === 'cover') {
    state.screen = 'title';
  } else if (shot === 'battle') {
    stageBattle(state);
  } else if (shot === 'move') {
    stageMove(state);
  } else if (shot === 'victory') {
    stageVictory(state);
  }
}

// Shot names accepted in the URL, mirroring shots.json.
export const SHOT_NAMES = ['cover', 'battle', 'move', 'victory'];
