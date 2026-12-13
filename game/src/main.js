// Bannerfall — Ashes of the Ninth Ford.
// Boot, the render loop, animation tweens, player actions (select / move /
// attack / skill / wait), combat sequences and the enemy phase. Rules live
// in world.js, painting in render.js, raw events in input.js.

import { CLASSES } from './config.js';
import { setMuted, sfx } from './audio.js';
import { attachInput, fitCanvas } from './input.js';
import { draw, skillTiles } from './render.js';
import { applyShot, SHOT_NAMES } from './shots.js';
import {
  applyDamage, battleOutcome, combatForecast, computeReachable, createState,
  dist, inRange, living, logLine, pathTo, planEnemy, playerTurnUpkeep,
  rollStrike, unitAt, unitById,
} from './world.js';

const params = new URLSearchParams(location.search);
const seed = Number.parseInt(params.get('seed') ?? '7', 10) || 7;
const shot = params.get('shot');

const state = createState(seed);
state.mouse = null;
if (shot && SHOT_NAMES.includes(shot)) applyShot(state, shot);

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusEl = document.getElementById('status');
fitCanvas(canvas);
window.addEventListener('resize', () => fitCanvas(canvas));

// Exposed for scripted playthrough tests; harmless in normal play.
window.__game = state;

// ---- Animation -----------------------------------------------------------
// Tiny tween list driven by the render loop; each returns a promise so
// combat and the enemy phase can be written as readable async sequences.
const tweens = [];
function tween(durMs, update) {
  return new Promise((resolve) => {
    tweens.push({ dur: durMs / 1000, t: 0, update, resolve });
  });
}
const sleep = (ms) => tween(ms, () => {});
const easeInOut = (k) => (k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2);

async function animateMove(unit, path) {
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1], to = path[i];
    sfx.step();
    await tween(150, (k) => {
      const e = easeInOut(k);
      unit.px = from.x + (to.x - from.x) * e;
      unit.py = from.y + (to.y - from.y) * e;
    });
    unit.px = to.x;
    unit.py = to.y;
  }
}

function addFloater(x, y, text, color, big = false) {
  state.floaters.push({ x, y, text, color, t: 0, big });
}

function showBanner(text, sub, enemy = false) {
  state.banner = { text, sub, enemy, t: 0 };
  sfx.phase();
}

function announce(msg) {
  if (statusEl) statusEl.textContent = msg;
}

// ---- Selection helpers ---------------------------------------------------

const selected = () => unitById(state, state.selectedId);

function selectUnit(unit) {
  state.selectedId = unit.id;
  state.mode = 'selected';
  state.forecast = null;
  state.skillKind = null;
  state.preMove = null;
  state.reachable = unit.hasMoved ? new Map() : computeReachable(state, unit);
  state.path = [];
  state.cursor = { x: unit.x, y: unit.y };
  sfx.select();
  announce(`${unit.name} selected. ${CLASSES[unit.cls].label}, ${unit.hp} HP.`);
}

function deselect() {
  state.selectedId = null;
  state.mode = 'idle';
  state.forecast = null;
  state.skillKind = null;
  state.path = [];
  state.reachable = new Map();
}

function finishActivation(unit) {
  unit.acted = true;
  deselect();
  if (checkOutcome()) return;
  if (living(state, 'player').every((u) => u.acted)) {
    logLine(state, 'All heroes have acted — end the turn when ready.');
  }
}

function checkOutcome() {
  const outcome = battleOutcome(state);
  if (!outcome) return false;
  state.screen = outcome;
  state.banner = null;
  deselect();
  if (outcome === 'victory') {
    logLine(state, 'Victory! The ford is yours.');
    sfx.victory();
  } else {
    logLine(state, 'Defeat… the banner falls.');
    sfx.defeat();
  }
  announce(outcome === 'victory' ? 'Victory!' : 'Defeat.');
  return true;
}

// ---- Combat sequence -----------------------------------------------------

async function strike(attacker, defender, calc, kindLabel) {
  const result = rollStrike(state, calc);
  const dx = Math.sign(defender.x - attacker.x), dy = Math.sign(defender.y - attacker.y);
  await tween(150, (k) => {
    const e = Math.sin(k * Math.PI) * 16;
    attacker.lungeX = dx * e;
    attacker.lungeY = dy * e;
  });
  attacker.lungeX = 0;
  attacker.lungeY = 0;
  if (!result.hit) {
    addFloater(defender.x, defender.y, 'MISS', '#cfd8e2');
    logLine(state, `${attacker.name}'s ${kindLabel} misses ${defender.name}.`);
    sfx.miss();
    await sleep(260);
    return result;
  }
  defender.flash = 0.9;
  const died = applyDamage(state, defender, result.dmg);
  if (attacker.side === 'player') state.stats.damageDealt += result.dmg;
  addFloater(defender.x, defender.y, result.crit ? `CRIT -${result.dmg}` : `-${result.dmg}`,
    result.crit ? '#ff9a3c' : '#ffd76a', result.crit);
  logLine(state, `${attacker.name} ${kindLabel === 'attack' ? 'hits' : `uses ${kindLabel} on`} ${defender.name} for ${result.dmg}${result.crit ? ' (CRITICAL!)' : ''}.`);
  if (result.crit) sfx.crit(); else sfx.hit();
  await sleep(340);
  if (died) {
    logLine(state, `${defender.name} falls!`);
    addFloater(defender.x, defender.y, '☠', '#e05a4e', true);
    sfx.death();
    await sleep(320);
  }
  return result;
}

// Full exchange: attacker strikes, defender counters if the forecast said so.
async function resolveCombat(attacker, defender, kind = 'attack') {
  const calc = combatForecast(state, attacker, defender, kind);
  const label = kind === 'attack' ? 'attack' : CLASSES[attacker.cls].skill;
  await strike(attacker, defender, calc, label);
  if (defender.alive && calc.counter && attacker.alive) {
    await sleep(160);
    await strike(defender, attacker, calc.counter, 'counterattack');
  }
}

// ---- Skills --------------------------------------------------------------

async function useSkillOnTile(unit, tile) {
  const cls = CLASSES[unit.cls];
  state.mode = 'busy';
  state.skillKind = null;
  if (unit.cls === 'mage') {
    // Emberfall: 3x3 fire, enemies only, 90% to catch each.
    sfx.fire();
    logLine(state, `${unit.name} calls down Emberfall!`);
    const victims = living(state, 'enemy').filter(
      (e) => Math.abs(e.x - tile.x) <= 1 && Math.abs(e.y - tile.y) <= 1,
    );
    for (const v of victims) v.flash = 0.9;
    addFloater(tile.x, tile.y, '🔥', '#ff9a3c', true);
    await sleep(380);
    if (!victims.length) logLine(state, 'The flames scorch empty ground.');
    for (const v of victims) {
      if (state.rng() < 0.9) {
        const died = applyDamage(state, v, 10);
        state.stats.damageDealt += 10;
        addFloater(v.x, v.y, '-10', '#ff9a3c');
        logLine(state, `${v.name} burns for 10${died ? ' and falls!' : ''}.`);
        if (died) sfx.death();
      } else {
        addFloater(v.x, v.y, 'MISS', '#cfd8e2');
        logLine(state, `${v.name} dodges the flames.`);
      }
    }
    await sleep(360);
  } else if (unit.cls === 'cleric') {
    const ally = unitAt(state, tile.x, tile.y);
    if (ally && ally.side === 'player') {
      const healed = Math.min(12, ally.maxHp - ally.hp);
      ally.hp += healed;
      addFloater(ally.x, ally.y, `+${healed}`, '#8fe07a');
      logLine(state, `${unit.name} mends ${ally.name} (+${healed} HP).`);
      sfx.heal();
      await sleep(380);
    }
  }
  unit.skillCd = cls.skillCd;
  finishActivation(unit);
}

function startSkill(unit) {
  const cls = CLASSES[unit.cls];
  if (unit.skillCd > 0) return;
  if (unit.cls === 'knight') {
    // Shield Wall resolves immediately on adjacent allies.
    state.mode = 'busy';
    const allies = living(state, 'player').filter((u) => u.id !== unit.id && dist(u, unit) === 1);
    unit.shield = 1;
    for (const a of allies) {
      a.shield = 1;
      addFloater(a.x, a.y, '🛡 +3 DEF', '#7db4e6');
    }
    addFloater(unit.x, unit.y, '🛡 Shield Wall', '#7db4e6');
    logLine(state, allies.length
      ? `${unit.name}'s Shield Wall guards ${allies.map((a) => a.name).join(', ')}.`
      : `${unit.name} raises a Shield Wall.`);
    sfx.confirm();
    unit.skillCd = cls.skillCd;
    sleep(420).then(() => finishActivation(unit));
    return;
  }
  state.mode = 'skillTarget';
  state.skillKind = unit.cls === 'mage' ? 'emberfall'
    : unit.cls === 'cleric' ? 'mend'
    : unit.cls === 'archer' ? 'piercing' : 'charge';
  sfx.select();
  announce(`${cls.skill}: choose a target.`);
}

// ---- Enemy phase ---------------------------------------------------------

async function enemyPhase() {
  state.phase = 'enemy';
  deselect();
  showBanner('ENEMY PHASE', `Turn ${state.turn} — the warband moves`, true);
  logLine(state, `— Enemy Phase (turn ${state.turn}) —`);
  await sleep(950);
  for (const foe of living(state, 'enemy')) {
    if (state.screen !== 'battle') return;
    const plan = planEnemy(state, foe);
    if (plan && plan.path.length > 1) {
      state.cursor = { x: foe.x, y: foe.y };
      await animateMove(foe, plan.path);
      foe.x = plan.x;
      foe.y = plan.y;
      foe.px = plan.x;
      foe.py = plan.y;
    }
    await sleep(180);
    const target = plan?.targetId ? unitById(state, plan.targetId) : null;
    if (target && target.alive && inRange(foe, target)) {
      state.mode = 'busy';
      await resolveCombat(foe, target, 'attack');
      state.mode = 'idle';
      if (checkOutcome()) return;
    }
    await sleep(220);
  }
  state.turn++;
  playerTurnUpkeep(state);
  state.phase = 'player';
  state.mode = 'idle';
  showBanner('PLAYER PHASE', `Turn ${state.turn} — your move`);
  logLine(state, `— Turn ${state.turn}: Player Phase —`);
  announce(`Turn ${state.turn}, player phase.`);
}

// ---- Player actions ------------------------------------------------------

async function moveSelectedTo(unit, tile) {
  const path = pathTo(state.reachable, tile.x, tile.y);
  state.mode = 'busy';
  state.preMove = { x: unit.x, y: unit.y };
  state.path = [];
  await animateMove(unit, path);
  unit.x = tile.x;
  unit.y = tile.y;
  unit.px = tile.x;
  unit.py = tile.y;
  unit.hasMoved = true;
  unit.movedDist = path.length - 1;
  state.reachable = new Map();
  state.mode = 'selected';
  state.cursor = { x: unit.x, y: unit.y };
  announce(`${unit.name} moved. Attack, use a skill, or wait.`);
}

function openForecast(attacker, defender, kind) {
  state.mode = 'forecast';
  state.forecast = {
    attackerId: attacker.id, defenderId: defender.id, kind,
    calc: combatForecast(state, attacker, defender, kind),
  };
  sfx.select();
}

async function confirmForecast() {
  const f = state.forecast;
  if (!f) return;
  const attacker = unitById(state, f.attackerId);
  const defender = unitById(state, f.defenderId);
  state.forecast = null;
  state.mode = 'busy';
  if (f.kind !== 'attack') attacker.skillCd = CLASSES[attacker.cls].skillCd;
  await resolveCombat(attacker, defender, f.kind);
  finishActivation(attacker);
}

function cancelAction() {
  const unit = selected();
  if (state.mode === 'forecast') {
    const kind = state.forecast?.kind;
    state.forecast = null;
    state.mode = kind && kind !== 'attack' ? 'skillTarget' : 'target';
    if (state.mode === 'skillTarget') state.skillKind = kind;
    sfx.cancel();
    return;
  }
  if (state.mode === 'target' || state.mode === 'skillTarget') {
    state.mode = 'selected';
    state.skillKind = null;
    sfx.cancel();
    return;
  }
  if (unit && state.mode === 'selected') {
    if (unit.hasMoved && state.preMove) {
      // Undo the move: back to the start tile, range restored.
      unit.x = state.preMove.x;
      unit.y = state.preMove.y;
      unit.px = unit.x;
      unit.py = unit.y;
      unit.hasMoved = false;
      unit.movedDist = 0;
      state.preMove = null;
      state.reachable = computeReachable(state, unit);
      state.cursor = { x: unit.x, y: unit.y };
      sfx.cancel();
      return;
    }
    deselect();
    sfx.cancel();
  }
}

function onTile(tile) {
  if (state.screen !== 'battle' || state.phase !== 'player') return;
  if (state.mode === 'busy' || state.mode === 'forecast') return;
  state.cursor = { ...tile };
  const unit = selected();
  const occupant = unitAt(state, tile.x, tile.y);

  if (state.mode === 'target' && unit) {
    if (occupant && occupant.side === 'enemy' && inRange(unit, occupant)) {
      openForecast(unit, occupant, 'attack');
    } else cancelAction();
    return;
  }

  if (state.mode === 'skillTarget' && unit) {
    const inSkillRange = skillTiles(state, unit).some((t) => t.x === tile.x && t.y === tile.y);
    if (!inSkillRange) { cancelAction(); return; }
    if (state.skillKind === 'emberfall') { useSkillOnTile(unit, tile); return; }
    if (state.skillKind === 'mend') {
      if (occupant && occupant.side === 'player' && occupant.hp < occupant.maxHp) useSkillOnTile(unit, tile);
      else { logLine(state, 'Mend needs a wounded ally.'); sfx.cancel(); }
      return;
    }
    // Piercing Shot / Charge aim at an enemy.
    if (occupant && occupant.side === 'enemy' && inRange(unit, occupant)) {
      openForecast(unit, occupant, state.skillKind);
    } else cancelAction();
    return;
  }

  if (unit && state.mode === 'selected') {
    if (occupant && occupant.side === 'enemy' && inRange(unit, occupant)) {
      openForecast(unit, occupant, 'attack');
      return;
    }
    if (occupant && occupant.side === 'player' && occupant.id !== unit.id && !occupant.acted) {
      selectUnit(occupant);
      return;
    }
    if (!unit.hasMoved && state.reachable.has(`${tile.x},${tile.y}`)
        && !(tile.x === unit.x && tile.y === unit.y)) {
      moveSelectedTo(unit, tile);
      return;
    }
    return;
  }

  if (occupant && occupant.side === 'player' && !occupant.acted) {
    selectUnit(occupant);
  }
}

function onHover(tile) {
  const unit = selected();
  if (unit && state.mode === 'selected' && !unit.hasMoved
      && state.reachable.has(`${tile.x},${tile.y}`)) {
    state.path = pathTo(state.reachable, tile.x, tile.y);
  } else if (state.mode === 'selected') {
    state.path = [];
  }
}

function resetBattle(newSeed) {
  const muted = state.muted;
  Object.assign(state, createState(newSeed));
  state.muted = muted;
  state.mouse = null;
  state.screen = 'battle';
  showBanner('PLAYER PHASE', 'Turn 1 — cross the ford and rout the warband');
  logLine(state, 'Turn 1 — Player Phase. The warband holds the far bank.');
  announce('Battle started. Turn 1, player phase.');
}

function onButton(id) {
  if (id === 'mute') {
    state.muted = !state.muted;
    setMuted(state.muted);
    return;
  }
  if (id === 'help') { state.helpOpen = true; sfx.select(); return; }
  if (id === 'closeHelp') { state.helpOpen = false; sfx.cancel(); return; }
  if (id === 'start') { sfx.confirm(); resetBattle(seed); return; }
  if (id === 'playAgain') { sfx.confirm(); resetBattle(seed); return; }
  if (state.screen !== 'battle' || state.phase !== 'player' || state.mode === 'busy') return;
  const unit = selected();
  if (id === 'endTurn') {
    deselect();
    state.mode = 'busy';
    enemyPhase().then(() => { if (state.mode === 'busy') state.mode = 'idle'; });
    return;
  }
  if (id === 'cancel') { cancelAction(); return; }
  if (id === 'confirm') { confirmForecast(); return; }
  if (!unit || unit.acted) return;
  if (id === 'attack' && state.mode === 'selected') {
    state.mode = 'target';
    sfx.select();
    announce('Choose a target in red range.');
  } else if (id === 'skill' && state.mode === 'selected') {
    startSkill(unit);
  } else if (id === 'wait' && (state.mode === 'selected' || state.mode === 'target' || state.mode === 'skillTarget')) {
    logLine(state, `${unit.name} waits.`);
    sfx.confirm();
    finishActivation(unit);
  }
}

function onTab() {
  if (state.screen !== 'battle' || state.phase !== 'player' || state.mode === 'busy') return;
  const ready = living(state, 'player').filter((u) => !u.acted);
  if (!ready.length) return;
  const current = ready.findIndex((u) => u.id === state.selectedId);
  selectUnit(ready[(current + 1) % ready.length]);
}

attachInput(canvas, state, {
  onTile,
  onHover,
  onButton,
  onTab,
  onCursor: () => sfx.cursor(),
});

// ---- Render loop ---------------------------------------------------------

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (!state.shotMode) {
    state.time += dt;
    for (let i = tweens.length - 1; i >= 0; i--) {
      const tw = tweens[i];
      tw.t += dt;
      const k = Math.min(1, tw.t / tw.dur);
      tw.update(k);
      if (k >= 1) {
        tweens.splice(i, 1);
        tw.resolve();
      }
    }
    for (const f of state.floaters) f.t += dt;
    state.floaters = state.floaters.filter((f) => f.t < 1.15);
    for (const u of state.units) {
      if (u.flash > 0) u.flash = Math.max(0, u.flash - dt * 2.4);
      if (!u.alive && u.deathT > 0 && u.deathT < 2) u.deathT += dt;
    }
    if (state.banner) {
      state.banner.t += dt / 1.5;
      if (state.banner.t >= 1) state.banner = null;
    }
  }
  draw(state, ctx);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
