// Battle state and rules: units, movement (Dijkstra over terrain costs),
// combat maths, skills bookkeeping and the enemy AI planner. Pure logic —
// main.js animates what this module decides, render.js paints it.

import { CLASSES, COLS, ENEMY_SQUAD, MAP_ROWS, PLAYER_SQUAD, ROWS, TERRAIN } from './config.js';
import { makeRng, rollPct } from './random.js';

export const key = (x, y) => `${x},${y}`;
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const terrainAt = (x, y) => TERRAIN[MAP_ROWS[y][x]];
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

let nextId = 1;
function makeUnit(side, cls, name, x, y) {
  const c = CLASSES[cls];
  return {
    id: nextId++, side, cls, name, x, y,
    hp: c.hp, maxHp: c.hp, atk: c.atk, def: c.def, mov: c.mov,
    rngMin: c.rng[0], rngMax: c.rng[1], acc: c.acc, crit: c.crit,
    magic: !!c.magic, boss: !!c.boss,
    alive: true, acted: false, hasMoved: false, movedDist: 0,
    skillCd: 0, shield: 0, // shield: +3 DEF while > 0
    px: x, py: y, // painted position in tile coords (animation)
    flash: 0, deathT: 0, lungeX: 0, lungeY: 0,
  };
}

export function createState(seed) {
  nextId = 1;
  const units = [
    ...PLAYER_SQUAD.map(([cls, name, x, y]) => makeUnit('player', cls, name, x, y)),
    ...ENEMY_SQUAD.map(([cls, name, x, y]) => makeUnit('enemy', cls, name, x, y)),
  ];
  return {
    seed, rng: makeRng(seed),
    screen: 'title', // title | battle | victory | defeat
    turn: 1, phase: 'player', // player | enemy
    units,
    selectedId: null,
    mode: 'idle', // idle | selected | target | skillTarget | forecast | busy
    reachable: new Map(), path: [],
    hover: null, cursor: { x: 2, y: 4 },
    forecast: null, // { attackerId, defenderId, kind }
    skillKind: null,
    preMove: null, // { x, y } for undoing a move before acting
    log: [],
    floaters: [],
    banner: null, // { text, sub, t }
    helpOpen: false, muted: false,
    buttons: [],
    stats: { kills: 0, lost: 0, damageDealt: 0 },
    shotMode: null,
    time: 0,
  };
}

export const unitById = (state, id) => state.units.find((u) => u.id === id) || null;
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const living = (state, side) => state.units.filter((u) => u.alive && u.side === side);

export function logLine(state, text) {
  state.log.push(text);
  if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
}

// Dijkstra from the unit's tile: terrain entry costs, allies may be passed
// through but not stopped on, enemies block entirely. Returns a Map of
// "x,y" -> { cost, prev } for every tile the unit may end its move on
// (its own tile included at cost 0).
export function computeReachable(state, unit) {
  const best = new Map([[key(unit.x, unit.y), { cost: 0, prev: null }]]);
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    if (cur.cost > best.get(key(cur.x, cur.y)).cost) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(nx, ny).cost;
      if (!Number.isFinite(step)) continue;
      const occupant = unitAt(state, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // enemies block
      const cost = cur.cost + step;
      if (cost > unit.mov) continue;
      const k = key(nx, ny);
      if (!best.has(k) || cost < best.get(k).cost) {
        best.set(k, { cost, prev: key(cur.x, cur.y) });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Cannot end a move on an ally's tile.
  for (const [k] of [...best]) {
    const [x, y] = k.split(',').map(Number);
    const occupant = unitAt(state, x, y);
    if (occupant && occupant.id !== unit.id) best.delete(k);
  }
  return best;
}

export function pathTo(reachable, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) {
    const [px, py] = k.split(',').map(Number);
    path.unshift({ x: px, y: py });
    k = reachable.get(k)?.prev ?? null;
  }
  return path;
}

// Tiles an attacker standing at (x,y) could strike with its weapon range.
export function attackTiles(unit, x = unit.x, y = unit.y) {
  const tiles = [];
  for (let ty = 0; ty < ROWS; ty++) {
    for (let tx = 0; tx < COLS; tx++) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d >= unit.rngMin && d <= unit.rngMax) tiles.push({ x: tx, y: ty });
    }
  }
  return tiles;
}

export const inRange = (unit, target, x = unit.x, y = unit.y) => {
  const d = Math.abs(target.x - x) + Math.abs(target.y - y);
  return d >= unit.rngMin && d <= unit.rngMax;
};

// ---- Combat -------------------------------------------------------------
// kind: 'attack' | 'piercing' | 'charge'. Returns the numbers the forecast
// panel shows and resolveCombat rolls against.
export function combatForecast(state, attacker, defender, kind = 'attack') {
  const terr = terrainAt(defender.x, defender.y);
  let bonus = 0;
  if (kind === 'piercing') bonus = 4;
  if (kind === 'charge') bonus = 2 + (attacker.movedDist >= 3 ? 4 : 0);
  const ignoresTerrain = attacker.magic || kind === 'piercing';
  const terrainDef = ignoresTerrain ? 0 : terr.def;
  const shieldDef = defender.shield > 0 ? 3 : 0;
  const dmg = Math.max(1, attacker.atk + bonus - defender.def - terrainDef - shieldDef);
  const hit = Math.max(35, Math.min(100, attacker.acc - terr.avo));
  const crit = attacker.crit;
  let counter = null;
  if (defender.hp - dmg > 0 && inRange(defender, attacker)) {
    const aTerr = terrainAt(attacker.x, attacker.y);
    const aTerrainDef = defender.magic ? 0 : aTerr.def;
    const aShield = attacker.shield > 0 ? 3 : 0;
    counter = {
      dmg: Math.max(1, defender.atk - 2 - attacker.def - aTerrainDef - aShield),
      hit: Math.max(35, Math.min(100, defender.acc - aTerr.avo)),
      crit: defender.crit,
    };
  }
  return { dmg, hit, crit, counter, terrainName: terr.name, terrainDef, bonus };
}

// Rolls one strike. Returns { hit, crit, dmg }.
export function rollStrike(state, forecast) {
  if (!rollPct(state.rng, forecast.hit)) return { hit: false, crit: false, dmg: 0 };
  const crit = rollPct(state.rng, forecast.crit);
  return { hit: true, crit, dmg: forecast.dmg * (crit ? 2 : 1) };
}

export function applyDamage(state, unit, dmg) {
  unit.hp = Math.max(0, unit.hp - dmg);
  if (unit.hp === 0 && unit.alive) {
    unit.alive = false;
    unit.deathT = 0.0001;
    if (unit.side === 'enemy') state.stats.kills++;
    else state.stats.lost++;
    return true;
  }
  return false;
}

// ---- Enemy AI -----------------------------------------------------------
// Plans one enemy's whole activation: the best (destination, target) pair by
// expected value, or an advance toward the nearest player when nothing is in
// reach. Ranged units prefer to keep their distance; everyone prefers kills,
// wounded targets and defensive terrain, and avoids standing in a crowd.
export function planEnemy(state, unit) {
  const reachable = computeReachable(state, unit);
  const players = living(state, 'player');
  let best = null;
  for (const [k, node] of reachable) {
    const [x, y] = k.split(',').map(Number);
    const terr = terrainAt(x, y);
    for (const target of players) {
      if (!inRange(unit, target, x, y)) continue;
      const ghost = { ...unit, x, y };
      const f = combatForecast(state, ghost, target);
      const expected = (f.dmg * f.hit) / 100;
      let score = expected * 3 + terr.def * 2;
      if (f.dmg >= target.hp) score += 60; // take the kill
      score += (1 - target.hp / target.maxHp) * 14; // finish the wounded
      if (target.cls === 'cleric' || target.cls === 'mage') score += 6;
      if (f.counter) score -= (f.counter.dmg * f.counter.hit) / 100 * 2;
      if (unit.rngMax >= 2) score += dist({ x, y }, target) * 1.5; // keep range
      score -= node.cost * 0.4;
      if (!best || score > best.score) best = { score, x, y, targetId: target.id, path: pathTo(reachable, x, y) };
    }
  }
  if (best) return best;
  // Nothing in reach: advance on the nearest player (weakest breaks ties).
  let advance = null;
  for (const [k, node] of reachable) {
    const [x, y] = k.split(',').map(Number);
    const nearest = Math.min(...players.map((p) => Math.abs(p.x - x) + Math.abs(p.y - y)));
    const score = -nearest * 4 + terrainAt(x, y).def * 2 - node.cost * 0.3;
    if (!advance || score > advance.score) {
      advance = { score, x, y, targetId: null, path: pathTo(reachable, x, y) };
    }
  }
  return advance;
}

// Start-of-player-turn upkeep: fort healing, cooldowns, shield expiry.
export function playerTurnUpkeep(state) {
  for (const u of living(state, 'player')) {
    u.acted = false;
    u.hasMoved = false;
    u.movedDist = 0;
    if (u.skillCd > 0) u.skillCd--;
    if (u.shield > 0) u.shield--;
    if (terrainAt(u.x, u.y).id === 'fort' && u.hp < u.maxHp) {
      const healed = Math.min(4, u.maxHp - u.hp);
      u.hp += healed;
      logLine(state, `${u.name} rests in the fort (+${healed} HP).`);
    }
  }
  for (const u of living(state, 'enemy')) {
    if (u.shield > 0) u.shield--;
    if (terrainAt(u.x, u.y).id === 'fort' && u.hp < u.maxHp) {
      u.hp = Math.min(u.maxHp, u.hp + 4);
    }
  }
}

export function battleOutcome(state) {
  if (living(state, 'enemy').length === 0) return 'victory';
  if (living(state, 'player').length === 0) return 'defeat';
  return null;
}

export function victoryRank(state) {
  const survivors = living(state, 'player').length;
  if (survivors === 5 && state.turn <= 8) return 'S';
  if (survivors >= 4 && state.turn <= 11) return 'A';
  if (survivors >= 3) return 'B';
  return 'C';
}
