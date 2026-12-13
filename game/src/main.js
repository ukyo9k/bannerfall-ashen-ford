// Bannerfall: The Ashen Ford — game shell.
// Input, turn flow, animation and all canvas UI live here. Rules are in
// engine.js, numbers in data.js, painting in art.js, sound in audio.js.
//
// Flow: title -> chapter intro -> player phase / enemy phase -> victory
// (next chapter) or defeat (retry). Three chapters, heroes keep their
// levels between battles.

import { COLS, ROWS, TERRAIN, CLASSES, HEROES, CHAPTERS, TIPS } from './data.js';
import {
  makeRng, makeUnit, gainExp, terrainAt, unitAt, reachableTiles, pathTo,
  strikeTiles, forecast, rollStrike, canHitFrom, chooseEnemyAction,
  manhattan, clamp, key,
} from './engine.js';
import { drawTile, drawUnitFigure, drawPortrait, roundRect, hash2 } from './art.js';
import { sfx, setMusic, setMuted, isMuted, unlockAudio } from './audio.js';

// --- layout -----------------------------------------------------------------
const W = 1280, H = 720;
const TILE = 62;
const BOARD_X = 28, BOARD_Y = 76;
const BOARD_W = COLS * TILE, BOARD_H = ROWS * TILE;
const PANEL_X = BOARD_X + BOARD_W + 24;          // 796
const PANEL_W = W - PANEL_X - 28;                // 456
const LOG_Y = BOARD_Y + BOARD_H + 14;            // 648

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');
const SEED = Number(params.get('seed') || 20261213);

// --- state ------------------------------------------------------------------
const G = {
  mode: 'title',           // title | intro | play | victory | defeat | ending
  overlay: null,           // help | pause | null
  chapterIndex: 0,
  chapter: CHAPTERS[0],
  units: [],
  roster: null,            // persistent hero records between chapters
  turn: 1,
  phase: 'player',         // player | enemy
  sub: 'idle',             // idle | selected | menu | target | forecast
  selected: null,
  reach: null,             // Map from reachableTiles for the selected unit
  origin: null,            // tile the selected unit started its move from
  menuItems: [],
  targetKind: null,        // attack | ability
  pending: null,           // forecast context awaiting confirmation
  cursor: { x: 1, y: 4 },
  hover: null,             // tile under the mouse
  busy: false,             // animation / enemy phase in progress
  banner: null,            // { text, sub, t, dur, color }
  log: [],
  floaters: [],            // damage numbers etc.
  particles: [],
  projectiles: [],
  buttons: [],             // clickable rects rebuilt every frame
  shake: 0,
  speed: 1,
  time: 0,
  frozenTime: SHOT ? 12.35 : null,
  stats: null,
  rng: makeRng(SEED),
  tipIndex: Math.floor(Math.random() * TIPS.length),
  grade: null,
};

function freshStats() {
  return { kills: 0, dealt: 0, taken: 0, healed: 0, turns: 0, chapters: 0 };
}
G.stats = freshStats();

function freshRoster() {
  return HEROES.map((h) => ({
    id: h.id, name: h.name, cls: h.cls, quote: h.quote,
    level: 1, exp: 0, maxHp: CLASSES[h.cls].hp,
    atk: CLASSES[h.cls].atk, def: CLASSES[h.cls].def, hp: CLASSES[h.cls].hp,
  }));
}
G.roster = freshRoster();

const heroes = () => G.units.filter((u) => u.side === 'player');
const enemies = () => G.units.filter((u) => u.side === 'enemy');
const livingHeroes = () => heroes().filter((u) => u.alive);
const livingEnemies = () => enemies().filter((u) => u.alive);
const tileCenter = (x, y) => ({
  x: BOARD_X + x * TILE + TILE / 2,
  y: BOARD_Y + y * TILE + TILE / 2,
});

function log(message, color = '#d8cba8') {
  G.log.push({ message, color });
  if (G.log.length > 40) G.log.shift();
}

function showBanner(text, sub = '', color = '#d9b45b', dur = 1500) {
  G.banner = { text, sub, color, t: 0, dur };
}

function floater(x, y, text, color = '#ffffff', size = 22) {
  const c = tileCenter(x, y);
  G.floaters.push({
    x: c.x + (Math.random() * 16 - 8), y: c.y - 34,
    text, color, size, t: 0, dur: 1150,
  });
}

function burst(x, y, color, count = 16, speed = 130) {
  const c = tileCenter(x, y);
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = speed * (0.35 + Math.random() * 0.85);
    G.particles.push({
      x: c.x, y: c.y - 18,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v - 55,
      life: 0, dur: 480 + Math.random() * 520,
      size: 2 + Math.random() * 3.6, color,
      gravity: 260,
    });
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms / G.speed));

// --- chapter setup ----------------------------------------------------------

function startCampaign() {
  G.roster = freshRoster();
  G.stats = freshStats();
  G.chapterIndex = 0;
  setupChapter(0);
  G.mode = 'intro';
}

function setupChapter(index) {
  G.chapterIndex = index;
  G.chapter = CHAPTERS[index];
  G.turn = 1;
  G.phase = 'player';
  G.sub = 'idle';
  G.selected = null;
  G.pending = null;
  G.busy = false;
  G.log = [];
  G.floaters = [];
  G.particles = [];
  G.projectiles = [];
  G.rng = makeRng(SEED + index * 7919);

  G.units = [];
  G.roster.forEach((rec, i) => {
    const [x, y] = G.chapter.heroes[i];
    const unit = makeUnit({
      name: rec.name, cls: rec.cls, side: 'player', x, y,
      level: rec.level, quote: rec.quote,
    });
    // carry campaign growth over the fresh class base
    unit.maxHp = rec.maxHp;
    unit.atk = rec.atk;
    unit.def = rec.def;
    unit.exp = rec.exp;
    unit.hp = clamp(rec.hp, 1, rec.maxHp);
    unit.heroId = rec.id;
    G.units.push(unit);
  });
  for (const [cls, x, y, name, boss] of G.chapter.enemies) {
    const unit = makeUnit({
      name: name || CLASSES[cls].title, cls, side: 'enemy', x, y,
      boss: !!boss, level: 1 + index,
    });
    // later chapters hit a little harder than raw growth suggests
    if (index > 0 && !boss) unit.atk += index - 1;
    G.units.push(unit);
  }
  G.cursor = { ...{ x: G.chapter.heroes[0][0], y: G.chapter.heroes[0][1] } };
  log(G.chapter.objective + '.', '#d9b45b');
  log('Select a hero (blue ring) to move and strike.');
}

function beginBattle() {
  G.mode = 'play';
  G.phase = 'player';
  G.sub = 'idle';
  showBanner('Player Phase', `Turn ${G.turn} — ${G.chapter.objective}`, '#7db8ff');
  sfx('phase');
  setMusic('calm');
  log('Your move, commander.');
}

function saveRoster() {
  for (const unit of heroes()) {
    const rec = G.roster.find((r) => r.id === unit.heroId);
    if (!rec) continue;
    rec.level = unit.level;
    rec.exp = unit.exp;
    rec.maxHp = unit.maxHp;
    rec.atk = unit.atk;
    rec.def = unit.def;
    // the fallen are carried home; everyone mends between chapters
    rec.hp = unit.alive
      ? Math.min(rec.maxHp, unit.hp + Math.ceil(rec.maxHp * 0.55))
      : Math.ceil(rec.maxHp * 0.5);
  }
}

// --- selection & menus ------------------------------------------------------

function selectUnit(unit) {
  G.selected = unit;
  G.origin = { x: unit.x, y: unit.y };
  G.reach = reachableTiles(unit, G.chapter, G.units);
  G.sub = 'selected';
  G.cursor = { x: unit.x, y: unit.y };
  sfx('select');
}

function deselect() {
  G.selected = null;
  G.reach = null;
  G.origin = null;
  G.pending = null;
  G.targetKind = null;
  if (G.mode === 'play') G.sub = 'idle';
}

function targetsFrom(unit, x, y) {
  return livingEnemies().filter((e) => canHitFrom(unit, G.chapter, x, y, e));
}

function openMenu() {
  const unit = G.selected;
  const items = [];
  const foes = targetsFrom(unit, unit.x, unit.y);
  items.push({
    id: 'attack', label: 'Attack', hotkey: '1',
    enabled: foes.length > 0,
    note: foes.length ? unit.weapon : 'no foe in reach',
  });
  if (unit.ability) {
    const ready = unit.cooldown <= 0;
    items.push({
      id: 'ability', label: unit.ability.name, hotkey: '2',
      enabled: ready,
      note: ready ? 'ready' : `cooldown ${unit.cooldown}`,
    });
  }
  items.push({ id: 'wait', label: 'Wait', hotkey: '3', enabled: true, note: 'end this unit' });
  G.menuItems = items;
  G.sub = 'menu';
}

function finishUnit(unit) {
  unit.acted = true;
  unit.moved = true;
  deselect();
  if (G.mode === 'play' && livingHeroes().every((u) => u.acted)) {
    log('Every hero has acted — end the turn when ready.', '#7db8ff');
  }
}

// Animate a unit walking its path tile by tile.
async function walkPath(unit, path) {
  if (path.length <= 1) return;
  G.busy = true;
  for (let i = 1; i < path.length; i++) {
    const from = path[i - 1];
    const to = path[i];
    unit.face = to.x > from.x ? 1 : to.x < from.x ? -1 : unit.face;
    const dur = 150;
    const t0 = performance.now();
    sfx('step');
    await new Promise((resolve) => {
      const step = (now) => {
        const k = clamp((now - t0) / (dur / G.speed), 0, 1);
        unit.px = from.x + (to.x - from.x) * k;
        unit.py = from.y + (to.y - from.y) * k - Math.sin(k * Math.PI) * 0.06;
        if (k < 1) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  }
  unit.x = path[path.length - 1].x;
  unit.y = path[path.length - 1].y;
  unit.px = unit.x;
  unit.py = unit.y;
  G.busy = false;
}

async function moveSelectedTo(x, y) {
  const unit = G.selected;
  const path = pathTo(G.reach, x, y);
  if (!path.length) return;
  G.sub = 'idle'; // input locked by busy while walking
  await walkPath(unit, path);
  unit.moved = true;
  G.cursor = { x: unit.x, y: unit.y };
  openMenu();
}

// --- combat -----------------------------------------------------------------

function awardExp(unit, amount) {
  if (gainExp(unit, amount)) {
    floater(unit.x, unit.y, `LEVEL ${unit.level}!`, '#ffd95e', 24);
    burst(unit.x, unit.y, '#ffd95e', 22, 120);
    sfx('levelup');
    log(`${unit.name} reaches level ${unit.level}! ATK and HP rise.`, '#ffd95e');
  }
}

async function strikeAnimation(att, def, kind) {
  att.face = def.x >= att.x ? 1 : -1;
  def.face = att.x >= def.x ? 1 : -1;
  const ranged = manhattan(att, def) > 1 || att.cls === 'archer' || att.cls === 'bowman';
  if (ranged) {
    sfx(att.magic ? 'magic' : 'bow');
    const from = tileCenter(att.x, att.y);
    const to = tileCenter(def.x, def.y);
    const proj = {
      x0: from.x, y0: from.y - 34, x1: to.x, y1: to.y - 30,
      kind: att.magic ? (att.cls === 'mage' ? 'fire' : 'hex') : 'arrow',
      t: 0, dur: 330,
    };
    G.projectiles.push(proj);
    await wait(proj.dur);
    G.projectiles = G.projectiles.filter((p) => p !== proj);
  } else {
    sfx(att.cls === 'brute' ? 'hit' : 'sword');
    const t0 = performance.now();
    await new Promise((resolve) => {
      const step = (now) => {
        const k = clamp((now - t0) / (260 / G.speed), 0, 1);
        att.lunge = Math.sin(k * Math.PI);
        if (k < 1) requestAnimationFrame(step);
        else { att.lunge = 0; resolve(); }
      };
      requestAnimationFrame(step);
    });
  }
  void kind;
}

function applyDamage(target, amount, source) {
  target.hp = Math.max(0, target.hp - amount);
  target.flash = 1;
  if (source && source.side === 'player') G.stats.dealt += amount;
  if (target.side === 'player') G.stats.taken += amount;
  if (target.hp <= 0 && target.alive) {
    target.alive = false;
    burst(target.x, target.y, target.side === 'player' ? '#7db8ff' : '#ff8a70', 26, 150);
    sfx('death');
    log(`${target.name} falls!`, target.side === 'player' ? '#ff9a8a' : '#a8d8a8');
    if (source && source.side === 'player') G.stats.kills += 1;
    // fade the body out over the next second
    const t0 = performance.now();
    const fadeStep = (now) => {
      target.fade = clamp(1 - (now - t0) / 900, 0, 1);
      if (target.fade > 0) requestAnimationFrame(fadeStep);
    };
    requestAnimationFrame(fadeStep);
  }
}

// One full exchange: attacker strikes, defender counters if able.
// opts: { ability: 'longshot'|'venom'|null }
async function resolveAttack(att, def, opts = {}) {
  G.busy = true;
  const fc = forecast(att, def, G.chapter);
  if (opts.ability === 'longshot') {
    fc.damage += 4;
    fc.hit = 100;
    fc.kills = fc.damage >= def.hp;
  }
  await strikeAnimation(att, def, opts.ability);
  const roll = rollStrike(G.rng, fc);
  if (!roll.hit) {
    floater(def.x, def.y, 'MISS', '#cfd8e2', 20);
    sfx('miss');
    log(`${att.name}'s ${att.weapon} misses ${def.name}.`);
    awardExp(att, 6);
  } else {
    applyDamage(def, roll.damage, att);
    floater(def.x, def.y, roll.crit ? `${roll.damage} CRIT!` : `${roll.damage}`,
      roll.crit ? '#ffd95e' : '#ffffff', roll.crit ? 28 : 23);
    sfx(roll.crit ? 'crit' : 'hit');
    if (roll.crit) G.shake = 7;
    burst(def.x, def.y, roll.crit ? '#ffd95e' : '#e8e0c8', roll.crit ? 20 : 10, 110);
    log(`${att.name} hits ${def.name} for ${roll.damage}${roll.crit ? ' — a critical blow!' : ''}.`);
    if (opts.ability === 'venom' && def.alive) {
      def.poison = 3;
      floater(def.x, def.y, 'POISONED', '#9ad17a', 17);
      sfx('poison');
      log(`${def.name} is poisoned by Fen's venom.`, '#9ad17a');
    }
    awardExp(att, def.alive ? 14 : 34);
  }
  await wait(420);

  // counterattack
  if (def.alive && att.alive && canHitFrom(def, G.chapter, def.x, def.y, att)) {
    const cfc = forecast(def, att, G.chapter);
    await strikeAnimation(def, att, null);
    const croll = rollStrike(G.rng, cfc);
    if (!croll.hit) {
      floater(att.x, att.y, 'MISS', '#cfd8e2', 20);
      sfx('miss');
      log(`${def.name} counters — and misses.`);
    } else {
      applyDamage(att, croll.damage, def);
      floater(att.x, att.y, croll.crit ? `${croll.damage} CRIT!` : `${croll.damage}`,
        croll.crit ? '#ffd95e' : '#ffb0a0', croll.crit ? 28 : 23);
      sfx(croll.crit ? 'crit' : 'hit');
      if (croll.crit) G.shake = 7;
      log(`${def.name} counters ${att.name} for ${croll.damage}.`);
      awardExp(att, 8);
    }
    await wait(420);
  }
  G.busy = false;
  checkBattleEnd();
}

// Signature abilities. Target validity is checked by the caller.
async function resolveAbility(unit, targetTile) {
  const ability = unit.ability;
  unit.cooldown = ability.cooldown;
  G.busy = true;
  if (ability.id === 'bulwark') {
    unit.guard = 5;
    const healed = Math.min(6, unit.maxHp - unit.hp);
    unit.hp += healed;
    floater(unit.x, unit.y, `GUARD +${healed}`, '#7db8ff', 19);
    burst(unit.x, unit.y, '#7db8ff', 14, 90);
    sfx('guard');
    log(`${unit.name} raises the greatshield: +5 DEF, mends ${healed} HP.`, '#7db8ff');
    awardExp(unit, 10);
    await wait(520);
  } else if (ability.id === 'mend') {
    const ally = unitAt(G.units, targetTile.x, targetTile.y);
    unit.face = ally.x >= unit.x ? 1 : -1;
    sfx('heal');
    burst(ally.x, ally.y, '#ffe9a8', 20, 80);
    const healed = Math.min(14, ally.maxHp - ally.hp);
    ally.hp += healed;
    const cured = ally.poison > 0;
    ally.poison = 0;
    floater(ally.x, ally.y, `+${healed}`, '#a8e8a8', 24);
    log(`${unit.name} mends ${ally.name} for ${healed} HP${cured ? ' and cures the poison' : ''}.`, '#a8e8a8');
    G.stats.healed += healed;
    awardExp(unit, 16);
    await wait(620);
  } else if (ability.id === 'firestorm') {
    unit.face = targetTile.x >= unit.x ? 1 : -1;
    sfx('fire');
    G.shake = 6;
    const affected = [{ x: targetTile.x, y: targetTile.y },
      { x: targetTile.x + 1, y: targetTile.y }, { x: targetTile.x - 1, y: targetTile.y },
      { x: targetTile.x, y: targetTile.y + 1 }, { x: targetTile.x, y: targetTile.y - 1 }];
    for (const tile of affected) burst(tile.x, tile.y, '#ff9a3c', 18, 140);
    let hits = 0;
    for (const foe of livingEnemies()) {
      if (!affected.some((t) => t.x === foe.x && t.y === foe.y)) continue;
      const dmg = Math.max(1, 8 - Math.floor(foe.def / 3));
      applyDamage(foe, dmg, unit);
      floater(foe.x, foe.y, `${dmg}`, '#ffb35c', 24);
      hits++;
    }
    log(hits
      ? `${unit.name}'s firestorm engulfs ${hits} ${hits === 1 ? 'enemy' : 'enemies'}!`
      : `${unit.name}'s firestorm scorches empty ground.`, '#ffb35c');
    awardExp(unit, hits ? 20 : 6);
    await wait(720);
  } else if (ability.id === 'longshot' || ability.id === 'venom') {
    const foe = unitAt(G.units, targetTile.x, targetTile.y);
    G.busy = false;
    await resolveAttack(unit, foe, { ability: ability.id });
    return; // resolveAttack cleared busy and checked the end
  }
  G.busy = false;
  checkBattleEnd();
}

// --- phase flow -------------------------------------------------------------

function phaseStartEffects(side) {
  for (const unit of G.units) {
    if (!unit.alive || unit.side !== side) continue;
    if (unit.poison > 0) {
      unit.poison -= 1;
      applyDamage(unit, 4, null);
      floater(unit.x, unit.y, '4 poison', '#9ad17a', 17);
      sfx('poison');
      log(`Poison bites ${unit.name} for 4.`, '#9ad17a');
    }
    if (!unit.alive) continue;
    const heal = terrainAt(G.chapter, unit.x, unit.y).heal;
    if (heal > 0 && unit.hp < unit.maxHp) {
      const amount = Math.min(heal, unit.maxHp - unit.hp);
      unit.hp += amount;
      floater(unit.x, unit.y, `+${amount}`, '#a8e8a8', 17);
      log(`${unit.name} rests on ${terrainAt(G.chapter, unit.x, unit.y).name.toLowerCase()} ground: +${amount} HP.`);
    }
  }
}

async function endPlayerTurn() {
  if (G.busy || G.phase !== 'player' || G.mode !== 'play') return;
  deselect();
  G.phase = 'enemy';
  G.sub = 'idle';
  G.busy = true;
  showBanner('Enemy Phase', 'The war-band answers…', '#ff8a70');
  sfx('enemyPhase');
  setMusic('battle');
  await wait(950);
  phaseStartEffects('enemy');
  await wait(350);
  if (checkBattleEnd()) { G.busy = false; return; }

  for (const foe of livingEnemies()) {
    if (G.mode !== 'play') break;
    if (!foe.alive) continue;
    const action = chooseEnemyAction(foe, G.chapter, G.units, G.rng);
    if (action.moveTo.x !== foe.x || action.moveTo.y !== foe.y) {
      const reach = reachableTiles(foe, G.chapter, G.units);
      const path = pathTo(reach, action.moveTo.x, action.moveTo.y);
      if (path.length > 1) await walkPath(foe, path);
    }
    foe.acted = true;
    if (action.target && action.target.alive && foe.alive) {
      await resolveAttack(foe, action.target);
      if (G.mode !== 'play') break;
    } else {
      await wait(160);
    }
  }
  G.busy = false;
  if (G.mode !== 'play') return;

  // back to the player
  G.turn += 1;
  G.stats.turns += 1;
  G.phase = 'player';
  for (const hero of heroes()) {
    hero.acted = false;
    hero.moved = false;
    hero.guard = 0;
    if (hero.cooldown > 0) hero.cooldown -= 1;
  }
  for (const foe of enemies()) foe.acted = false;
  showBanner('Player Phase', `Turn ${G.turn} — ${G.chapter.objective}`, '#7db8ff');
  sfx('phase');
  setMusic('calm');
  phaseStartEffects('player');
  checkBattleEnd();
  const first = livingHeroes().find((u) => !u.acted);
  if (first) G.cursor = { x: first.x, y: first.y };
}

function checkBattleEnd() {
  if (G.mode !== 'play') return true;
  const bossDown = G.chapter.objectiveKind === 'boss'
    && enemies().some((u) => u.boss && !u.alive);
  const routed = livingEnemies().length === 0;
  if (bossDown || routed) {
    G.mode = 'victory';
    G.stats.chapters += 1;
    const standing = livingHeroes().length;
    const score = (G.chapter.par + 2 - G.turn) + standing;
    G.grade = score >= 9 ? 'S' : score >= 7 ? 'A' : score >= 5 ? 'B' : 'C';
    saveRoster();
    showBanner('Victory!', G.chapter.objective + ' — done.', '#ffd95e', 2200);
    sfx('victory');
    setMusic('calm');
    log(`Chapter won in ${G.turn} turns. Grade ${G.grade}.`, '#ffd95e');
    return true;
  }
  if (livingHeroes().length === 0) {
    G.mode = 'defeat';
    showBanner('Defeat', 'The banner falls… this time.', '#ff8a70', 2200);
    sfx('defeat');
    setMusic('off');
    return true;
  }
  return false;
}

// --- input ------------------------------------------------------------------

function tileFromEvent(event) {
  const rect = canvas.getBoundingClientRect();
  const mx = (event.clientX - rect.left) * (W / rect.width);
  const my = (event.clientY - rect.top) * (H / rect.height);
  return { mx, my };
}

function tileAt(mx, my) {
  const x = Math.floor((mx - BOARD_X) / TILE);
  const y = Math.floor((my - BOARD_Y) / TILE);
  if (x < 0 || y < 0 || x >= COLS || y >= ROWS) return null;
  return { x, y };
}

function abilityTiles(unit) {
  const ability = unit.ability;
  if (!ability) return [];
  if (ability.id === 'mend') {
    return livingHeroes()
      .filter((a) => a !== unit && manhattan(unit, a) >= 1 && manhattan(unit, a) <= 3)
      .map((a) => ({ x: a.x, y: a.y }));
  }
  if (ability.id === 'firestorm') {
    return strikeTiles(unit, G.chapter, unit.x, unit.y, [1, 3]);
  }
  if (ability.id === 'longshot') {
    return livingEnemies()
      .filter((e) => { const d = manhattan(unit, e); return d >= 2 && d <= 5; })
      .map((e) => ({ x: e.x, y: e.y }));
  }
  if (ability.id === 'venom') {
    return livingEnemies()
      .filter((e) => manhattan(unit, e) === 1)
      .map((e) => ({ x: e.x, y: e.y }));
  }
  return [];
}

async function confirmPending() {
  const pending = G.pending;
  if (!pending) return;
  const unit = G.selected;
  G.pending = null;
  G.sub = 'idle';
  if (pending.kind === 'ability') {
    await resolveAbility(unit, { x: pending.defender.x, y: pending.defender.y });
  } else {
    await resolveAttack(unit, pending.defender);
  }
  if (G.mode === 'play') finishUnit(unit);
}

function cancelToMenuOrIdle() {
  if (G.sub === 'forecast') {
    // back to choosing a target
    G.pending = null;
    G.sub = 'target';
    sfx('cancel');
  } else if (G.sub === 'target') {
    G.targetKind = null;
    openMenu();
    sfx('cancel');
  } else if (G.sub === 'menu') {
    const unit = G.selected;
    if (unit && G.origin && (unit.x !== G.origin.x || unit.y !== G.origin.y)) {
      // undo the move, back to picking a destination
      unit.x = G.origin.x;
      unit.y = G.origin.y;
      unit.px = unit.x;
      unit.py = unit.y;
      unit.moved = false;
      G.reach = reachableTiles(unit, G.chapter, G.units);
      G.sub = 'selected';
      log(`${unit.name} steps back. Choose again.`);
    } else {
      deselect();
    }
    sfx('cancel');
  } else if (G.sub === 'selected') {
    deselect();
    sfx('cancel');
  }
}

async function chooseMenuItem(item) {
  const unit = G.selected;
  if (!item || !item.enabled || !unit) { sfx('cancel'); return; }
  if (item.id === 'wait') {
    log(`${unit.name} waits, watching the field.`);
    sfx('cursor');
    finishUnit(unit);
  } else if (item.id === 'attack') {
    G.targetKind = 'attack';
    G.sub = 'target';
    sfx('select');
  } else if (item.id === 'ability') {
    if (unit.ability.target === 'self') {
      G.sub = 'idle';
      await resolveAbility(unit, { x: unit.x, y: unit.y });
      if (G.mode === 'play') finishUnit(unit);
    } else {
      const tiles = abilityTiles(unit);
      if (!tiles.length) {
        log(`${unit.ability.name}: no valid target in range.`, '#ff9a8a');
        sfx('cancel');
        return;
      }
      G.targetKind = 'ability';
      G.sub = 'target';
      sfx('select');
    }
  }
}

async function clickTile(tile) {
  if (G.mode !== 'play' || G.phase !== 'player' || G.busy || G.overlay) return;
  G.cursor = { ...tile };
  const occupant = unitAt(G.units, tile.x, tile.y);

  if (G.sub === 'forecast') {
    if (G.pending && tile.x === G.pending.defender.x && tile.y === G.pending.defender.y) {
      await confirmPending();
    } else {
      cancelToMenuOrIdle();
    }
    return;
  }

  if (G.sub === 'target') {
    const unit = G.selected;
    if (G.targetKind === 'attack') {
      if (occupant && occupant.side === 'enemy'
          && targetsFrom(unit, unit.x, unit.y).includes(occupant)) {
        G.pending = { kind: 'attack', defender: occupant };
        G.sub = 'forecast';
        sfx('select');
      } else cancelToMenuOrIdle();
    } else if (unit.ability.id === 'mend' || unit.ability.id === 'firestorm') {
      const valid = abilityTiles(unit).some((t) => t.x === tile.x && t.y === tile.y);
      if (valid) {
        G.sub = 'idle';
        await resolveAbility(unit, tile);
        if (G.mode === 'play') finishUnit(unit);
      } else cancelToMenuOrIdle();
    } else {
      // longshot / venom go through the forecast like a normal attack
      const valid = abilityTiles(unit).some((t) => t.x === tile.x && t.y === tile.y);
      if (valid && occupant) {
        G.pending = { kind: 'ability', defender: occupant };
        G.sub = 'forecast';
        sfx('select');
      } else cancelToMenuOrIdle();
    }
    return;
  }

  if (G.sub === 'menu') {
    // clicking elsewhere does nothing; Esc undoes, menu buttons choose
    return;
  }

  if (G.sub === 'selected') {
    const unit = G.selected;
    if (occupant === unit) { openMenu(); sfx('select'); return; }
    if (occupant && occupant.side === 'enemy'
        && targetsFrom(unit, unit.x, unit.y).includes(occupant)) {
      // strike without moving first
      G.pending = { kind: 'attack', defender: occupant };
      G.sub = 'forecast';
      sfx('select');
      return;
    }
    if (occupant && occupant.side === 'player' && !occupant.acted) {
      selectUnit(occupant);
      return;
    }
    if (G.reach && G.reach.get(key(tile.x, tile.y))?.stop) {
      await moveSelectedTo(tile.x, tile.y);
      return;
    }
    sfx('cancel');
    return;
  }

  // idle: pick a hero
  if (occupant && occupant.side === 'player' && !occupant.acted) {
    selectUnit(occupant);
  } else if (occupant) {
    sfx('cursor');
  }
}

canvas.addEventListener('mousemove', (event) => {
  const { mx, my } = tileFromEvent(event);
  G.hover = tileAt(mx, my);
  if (G.hover && G.mode === 'play' && !G.busy) G.cursor = { ...G.hover };
  const overButton = G.buttons.some((b) => mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h);
  canvas.style.cursor = overButton ? 'pointer' : 'default';
});

canvas.addEventListener('click', async (event) => {
  unlockAudio();
  canvas.focus();
  const { mx, my } = tileFromEvent(event);
  // buttons first, topmost (last drawn) wins
  for (let i = G.buttons.length - 1; i >= 0; i--) {
    const b = G.buttons[i];
    if (mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) {
      if (b.action) await b.action();
      return;
    }
  }
  const tile = tileAt(mx, my);
  if (tile) await clickTile(tile);
});

canvas.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  if (G.mode === 'play' && !G.busy) cancelToMenuOrIdle();
});

canvas.addEventListener('keydown', async (event) => {
  const k = event.key;
  const lower = k.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'tab'].includes(lower)) {
    event.preventDefault();
  }
  unlockAudio();

  if (lower === 'm') { toggleMute(); return; }
  if (lower === 'h') {
    G.overlay = G.overlay === 'help' ? null : 'help';
    sfx('cursor');
    return;
  }
  if (G.overlay) {
    if (k === 'Escape' || lower === 'p' || k === 'Enter') G.overlay = null;
    return;
  }
  if (lower === 'p' && G.mode === 'play') { G.overlay = 'pause'; return; }

  if (G.mode === 'title') {
    if (k === 'Enter' || k === ' ') startCampaign();
    return;
  }
  if (G.mode === 'intro') {
    if (k === 'Enter' || k === ' ') beginBattle();
    return;
  }
  if (G.mode === 'victory') {
    if (k === 'Enter' || k === ' ') nextChapter();
    return;
  }
  if (G.mode === 'defeat') {
    if (k === 'Enter' || k === ' ') retryChapter();
    return;
  }
  if (G.mode === 'ending') {
    if (k === 'Enter' || k === ' ') { G.mode = 'title'; setMusic('calm'); }
    return;
  }
  if (G.mode !== 'play' || G.busy) return;

  const moves = {
    arrowup: [0, -1], w: [0, -1],
    arrowdown: [0, 1], s: [0, 1],
    arrowleft: [-1, 0], a: [-1, 0],
    arrowright: [1, 0], d: [1, 0],
  };
  if (moves[lower]) {
    const [dx, dy] = moves[lower];
    G.cursor.x = clamp(G.cursor.x + dx, 0, COLS - 1);
    G.cursor.y = clamp(G.cursor.y + dy, 0, ROWS - 1);
    G.hover = { ...G.cursor };
    sfx('cursor');
    return;
  }
  if (k === 'Tab') {
    const ready = livingHeroes().filter((u) => !u.acted);
    if (ready.length) {
      const idx = G.selected ? ready.indexOf(G.selected) : -1;
      selectUnit(ready[(idx + 1) % ready.length]);
    }
    return;
  }
  if (k === 'Escape') { cancelToMenuOrIdle(); return; }
  if (G.sub === 'menu' && ['1', '2', '3'].includes(k)) {
    const item = G.menuItems[Number(k) - 1];
    if (item) await chooseMenuItem(item);
    return;
  }
  if (k === 'Enter') {
    if (G.sub === 'forecast') await confirmPending();
    else await clickTile({ ...G.cursor });
    return;
  }
  if (k === ' ' || lower === 'e') {
    if (G.phase === 'player') await endPlayerTurn();
  }
});

function toggleMute() {
  setMuted(!isMuted());
  log(isMuted() ? 'Sound off.' : 'Sound on.');
}

function nextChapter() {
  if (G.chapterIndex + 1 >= CHAPTERS.length) {
    G.mode = 'ending';
    setMusic('calm');
    return;
  }
  setupChapter(G.chapterIndex + 1);
  G.mode = 'intro';
}

function retryChapter() {
  // restore the roster snapshot from before this chapter's losses:
  // heroes return at full strength for the retry, levels kept.
  for (const rec of G.roster) rec.hp = rec.maxHp;
  setupChapter(G.chapterIndex);
  G.mode = 'intro';
}

// --- rendering --------------------------------------------------------------

const SERIF = 'Georgia, "Times New Roman", serif';
const SANS = '"Segoe UI", Verdana, sans-serif';

function text(str, x, y, { size = 15, color = '#e8dcc2', font = SANS, weight = 'normal',
  align = 'left', alpha = 1 } = {}) {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.font = `${weight} ${size}px ${font}`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
  ctx.restore();
}

function panelBox(x, y, w, h, { fill = 'rgba(28,24,32,0.92)', stroke = 'rgba(217,180,91,0.55)' } = {}) {
  ctx.fillStyle = fill;
  roundRect(ctx, x, y, w, h, 10);
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, h, 10);
  ctx.stroke();
}

function button(x, y, w, h, label, action, { primary = false, size = 16, disabled = false } = {}) {
  const hovered = G.mouse && G.mouse.x >= x && G.mouse.x <= x + w
    && G.mouse.y >= y && G.mouse.y <= y + h;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  if (disabled) { grad.addColorStop(0, '#3a3640'); grad.addColorStop(1, '#2c2830'); }
  else if (primary) { grad.addColorStop(0, hovered ? '#e8c86a' : '#d9b45b'); grad.addColorStop(1, '#a87f2e'); }
  else { grad.addColorStop(0, hovered ? '#4a4258' : '#3c3648'); grad.addColorStop(1, '#2a2534'); }
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  ctx.strokeStyle = disabled ? 'rgba(255,255,255,0.12)' : 'rgba(217,180,91,0.8)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, {
    size, align: 'center', weight: 'bold',
    color: disabled ? '#8a8494' : primary ? '#2a1e08' : '#e8dcc2',
  });
  if (!disabled && action) G.buttons.push({ x, y, w, h, action });
}

function hpBar(x, y, w, unit, h = 7) {
  const frac = clamp(unit.hp / unit.maxHp, 0, 1);
  ctx.fillStyle = 'rgba(10,8,10,0.75)';
  roundRect(ctx, x - 1, y - 1, w + 2, h + 2, 3);
  ctx.fill();
  ctx.fillStyle = frac > 0.5 ? '#6fce62' : frac > 0.25 ? '#e8c84a' : '#e85a4a';
  if (frac > 0) {
    roundRect(ctx, x, y, Math.max(3, w * frac), h, 2.5);
    ctx.fill();
  }
}

function drawBoard(t) {
  // board frame
  ctx.fillStyle = '#241a12';
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16, 12);
  ctx.fill();
  ctx.strokeStyle = 'rgba(217,180,91,0.7)';
  ctx.lineWidth = 2;
  roundRect(ctx, BOARD_X - 8, BOARD_Y - 8, BOARD_W + 16, BOARD_H + 16, 12);
  ctx.stroke();

  ctx.save();
  roundRect(ctx, BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 6);
  ctx.clip();
  if (G.shake > 0) {
    ctx.translate((Math.random() - 0.5) * G.shake, (Math.random() - 0.5) * G.shake);
  }
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      drawTile(ctx, G.chapter, x, y, BOARD_X + x * TILE, BOARD_Y + y * TILE, TILE, t);
    }
  }
  drawRangeOverlays(t);
  drawUnits(t);
  drawProjectiles();
  drawParticles();
  drawFloaters();
  // vignette
  const vig = ctx.createRadialGradient(W / 2 - 220, H / 2, 320, W / 2 - 220, H / 2, 720);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(10,6,4,0.34)');
  ctx.fillStyle = vig;
  ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);
  ctx.restore();

  // cursor frame
  if (G.mode === 'play' && G.phase === 'player' && !G.busy) {
    const { x, y } = G.cursor;
    const px = BOARD_X + x * TILE, py = BOARD_Y + y * TILE;
    const pulse = 0.65 + Math.sin(t * 5) * 0.35;
    ctx.strokeStyle = `rgba(255,230,150,${pulse})`;
    ctx.lineWidth = 3;
    const c = 13;
    for (const [cx, cy, dx, dy] of [
      [px + 2, py + 2, 1, 1], [px + TILE - 2, py + 2, -1, 1],
      [px + 2, py + TILE - 2, 1, -1], [px + TILE - 2, py + TILE - 2, -1, -1],
    ]) {
      ctx.beginPath();
      ctx.moveTo(cx + dx * c, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * c);
      ctx.stroke();
    }
  }
}

function paintTiles(tiles, fill, stroke) {
  for (const tile of tiles) {
    const px = BOARD_X + tile.x * TILE, py = BOARD_Y + tile.y * TILE;
    ctx.fillStyle = fill;
    ctx.fillRect(px + 1.5, py + 1.5, TILE - 3, TILE - 3);
    if (stroke) {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(px + 2.5, py + 2.5, TILE - 5, TILE - 5);
    }
  }
}

function drawRangeOverlays(t) {
  if (G.mode !== 'play' || G.phase !== 'player') return;
  const unit = G.selected;
  const pulse = 0.16 + Math.sin(t * 4.5) * 0.05;

  if (unit && G.sub === 'selected' && G.reach) {
    // strike range from where the unit stands, faint red
    paintTiles(strikeTiles(unit, G.chapter, unit.x, unit.y),
      'rgba(255,70,55,0.2)', null);
    // movement range, blue
    paintTiles([...G.reach.values()].filter((e) => e.stop),
      `rgba(60,140,255,${pulse + 0.27})`, 'rgba(170,215,255,0.8)');
    // path preview to the hovered tile
    const hover = G.hover || G.cursor;
    if (hover && G.reach.get(key(hover.x, hover.y))?.stop) {
      const path = pathTo(G.reach, hover.x, hover.y);
      ctx.fillStyle = 'rgba(255,240,190,0.95)';
      path.forEach((step, i) => {
        if (i === 0) return;
        const c = tileCenter(step.x, step.y);
        ctx.beginPath();
        ctx.arc(c.x, c.y, i === path.length - 1 ? 6 : 4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(90,60,20,0.8)';
        ctx.lineWidth = 1.4;
        ctx.stroke();
      });
    }
    // enemies strikeable right now get a red reticle
    for (const foe of targetsFrom(unit, unit.x, unit.y)) {
      const c = tileCenter(foe.x, foe.y);
      ctx.strokeStyle = `rgba(255,80,60,${0.7 + Math.sin(t * 6) * 0.3})`;
      ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.arc(c.x, c.y - 14, 26, 0, Math.PI * 2); ctx.stroke();
    }
  }

  if (unit && G.sub === 'target') {
    if (G.targetKind === 'attack') {
      paintTiles(strikeTiles(unit, G.chapter, unit.x, unit.y),
        `rgba(255,70,55,${pulse})`, 'rgba(255,120,100,0.5)');
      for (const foe of targetsFrom(unit, unit.x, unit.y)) {
        const c = tileCenter(foe.x, foe.y);
        ctx.strokeStyle = `rgba(255,80,60,${0.75 + Math.sin(t * 6) * 0.25})`;
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(c.x, c.y - 14, 27, 0, Math.PI * 2); ctx.stroke();
      }
    } else {
      const tiles = abilityTiles(unit);
      const isHeal = unit.ability.id === 'mend';
      paintTiles(tiles,
        isHeal ? `rgba(110,230,140,${pulse + 0.08})` : `rgba(190,120,255,${pulse + 0.08})`,
        isHeal ? 'rgba(160,255,190,0.7)' : 'rgba(215,170,255,0.7)');
      if (unit.ability.id === 'firestorm') {
        const hover = G.hover || G.cursor;
        if (hover && tiles.some((tile) => tile.x === hover.x && tile.y === hover.y)) {
          const plus = [hover,
            { x: hover.x + 1, y: hover.y }, { x: hover.x - 1, y: hover.y },
            { x: hover.x, y: hover.y + 1 }, { x: hover.x, y: hover.y - 1 }]
            .filter((tile) => tile.x >= 0 && tile.y >= 0 && tile.x < COLS && tile.y < ROWS);
          paintTiles(plus, 'rgba(255,130,40,0.42)', 'rgba(255,190,90,0.95)');
        }
      }
    }
  }

  if (G.sub === 'forecast' && G.pending && unit) {
    paintTiles([{ x: unit.x, y: unit.y }], 'rgba(70,150,255,0.3)', 'rgba(140,200,255,0.9)');
    const def = G.pending.defender;
    paintTiles([{ x: def.x, y: def.y }], 'rgba(255,70,55,0.34)', 'rgba(255,120,100,0.95)');
  }
}

function drawUnits(t) {
  const sorted = [...G.units].sort((a, b) => a.py - b.py);
  for (const unit of sorted) {
    if (!unit.alive && unit.fade <= 0) continue;
    const cx = BOARD_X + unit.px * TILE + TILE / 2;
    const feetY = BOARD_Y + unit.py * TILE + TILE - 7;
    const dim = unit.alive && unit.side === 'player' && unit.acted && G.phase === 'player';
    drawUnitFigure(ctx, unit, cx, feetY, 0.92, t, { dim });
    if (!unit.alive) continue;
    // HP bar + number
    hpBar(cx - 21, feetY + 6, 42, unit, 6.5);
    text(`${unit.hp}`, cx + 27, feetY + 10, {
      size: 12, weight: 'bold', color: '#ffffff',
    });
    // name tag for heroes and bosses
    if (unit.side === 'player' || unit.boss) {
      ctx.font = `bold 12px ${SANS}`;
      const label = unit.boss ? `★ ${unit.name}` : unit.name;
      const w = ctx.measureText(label).width + 12;
      ctx.fillStyle = unit.side === 'player' ? 'rgba(24,48,84,0.82)' : 'rgba(84,24,24,0.88)';
      roundRect(ctx, cx - w / 2, feetY - 76, w, 17, 8);
      ctx.fill();
      text(label, cx, feetY - 67, { size: 12, weight: 'bold', align: 'center', color: '#f2e8ce' });
    }
    // status pips
    let pipX = cx - 21;
    if (unit.poison > 0) {
      ctx.fillStyle = '#7ac74f';
      ctx.beginPath(); ctx.arc(pipX + 5, feetY - 6, 6, 0, Math.PI * 2); ctx.fill();
      text('☠', pipX + 5, feetY - 5.5, { size: 10, align: 'center', color: '#1c2a12' });
      pipX += 15;
    }
    if (unit.guard > 0) {
      ctx.fillStyle = '#7db8ff';
      ctx.beginPath(); ctx.arc(pipX + 5, feetY - 6, 6, 0, Math.PI * 2); ctx.fill();
      text('⛨', pipX + 5, feetY - 5.5, { size: 10, align: 'center', color: '#12283f' });
      pipX += 15;
    }
    if (unit.side === 'player' && unit.ability && unit.cooldown <= 0 && !unit.acted) {
      const sparkle = 0.6 + Math.sin(t * 5 + unit.bobSeed) * 0.4;
      text('✦', cx + 22, feetY - 58, { size: 15, align: 'center', color: `rgba(255,217,94,${sparkle})` });
    }
    if (dim) {
      text('✓', cx, feetY - 44, { size: 20, weight: 'bold', align: 'center', color: 'rgba(220,230,240,0.85)' });
    }
  }
}

function drawProjectiles() {
  for (const p of G.projectiles) {
    const k = clamp(p.t / p.dur, 0, 1);
    const x = p.x0 + (p.x1 - p.x0) * k;
    const y = p.y0 + (p.y1 - p.y0) * k - Math.sin(k * Math.PI) * 46;
    if (p.kind === 'arrow') {
      const angle = Math.atan2(p.y1 - p.y0 - Math.cos(k * Math.PI) * 40, p.x1 - p.x0);
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(angle);
      ctx.strokeStyle = '#e8dcc2';
      ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(-13, 0); ctx.lineTo(11, 0); ctx.stroke();
      ctx.fillStyle = '#d7dee8';
      ctx.beginPath();
      ctx.moveTo(16, 0); ctx.lineTo(9, -3.4); ctx.lineTo(9, 3.4);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c94a4a';
      ctx.beginPath();
      ctx.moveTo(-13, 0); ctx.lineTo(-18, -4); ctx.lineTo(-16, 0); ctx.lineTo(-18, 4);
      ctx.closePath(); ctx.fill();
      ctx.restore();
    } else {
      const color = p.kind === 'fire' ? '255,140,50' : '170,110,220';
      const grad = ctx.createRadialGradient(x, y, 0, x, y, 20);
      grad.addColorStop(0, `rgba(${color},0.95)`);
      grad.addColorStop(0.45, `rgba(${color},0.55)`);
      grad.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(x, y, 20, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff3d8';
      ctx.beginPath(); ctx.arc(x, y, 5.5, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawParticles() {
  for (const p of G.particles) {
    const alpha = 1 - p.life / p.dur;
    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (0.5 + alpha * 0.5), 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawFloaters() {
  for (const f of G.floaters) {
    const k = f.t / f.dur;
    const y = f.y - k * 44;
    const alpha = k < 0.65 ? 1 : 1 - (k - 0.65) / 0.35;
    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.font = `bold ${f.size}px ${SANS}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = 'rgba(16,10,6,0.9)';
    ctx.strokeText(f.text, f.x, y);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, y);
    ctx.restore();
  }
}

function drawTopBar() {
  ctx.fillStyle = 'rgba(20,16,22,0.94)';
  ctx.fillRect(0, 0, W, 58);
  ctx.fillStyle = '#d9b45b';
  ctx.fillRect(0, 58, W, 2.5);
  text('⚑ BANNERFALL', 28, 30, { size: 24, font: SERIF, weight: 'bold', color: '#d9b45b' });
  text('The Ashen Ford', 252, 31, { size: 16, font: SERIF, color: '#b8a888' });
  text(G.chapter.title, W / 2 + 60, 30, { size: 19, font: SERIF, align: 'center', color: '#e8dcc2' });
  const phaseLabel = G.mode === 'play'
    ? (G.phase === 'player' ? '● Player Phase' : '● Enemy Phase')
    : '';
  text(`Turn ${G.turn}   ${phaseLabel}`, W - 28, 30, {
    size: 17, weight: 'bold', align: 'right',
    color: G.phase === 'player' ? '#7db8ff' : '#ff8a70',
  });
}

function currentForecast() {
  const unit = G.selected;
  if (!unit || G.mode !== 'play') return null;
  if (G.sub === 'forecast' && G.pending) {
    return { att: unit, def: G.pending.defender, kind: G.pending.kind, confirm: true };
  }
  const hover = G.hover || G.cursor;
  if (!hover) return null;
  const occupant = unitAt(G.units, hover.x, hover.y);
  if (!occupant || occupant.side !== 'enemy') return null;
  if (G.sub === 'selected' && targetsFrom(unit, unit.x, unit.y).includes(occupant)) {
    return { att: unit, def: occupant, kind: 'attack', confirm: false };
  }
  if (G.sub === 'target' && G.targetKind === 'attack'
      && targetsFrom(unit, unit.x, unit.y).includes(occupant)) {
    return { att: unit, def: occupant, kind: 'attack', confirm: false };
  }
  if (G.sub === 'target' && G.targetKind === 'ability'
      && (unit.ability.id === 'longshot' || unit.ability.id === 'venom')
      && abilityTiles(unit).some((t) => t.x === hover.x && t.y === hover.y)) {
    return { att: unit, def: occupant, kind: 'ability', confirm: false };
  }
  return null;
}

function drawPanel(t) {
  let y = BOARD_Y;
  // objective card
  panelBox(PANEL_X, y, PANEL_W, 74);
  text('OBJECTIVE', PANEL_X + 16, y + 17, { size: 12, weight: 'bold', color: '#d9b45b' });
  text(G.chapter.objective, PANEL_X + 16, y + 40, { size: 20, font: SERIF, weight: 'bold' });
  const foesLeft = livingEnemies().length;
  const heroesLeft = livingHeroes().length;
  text(`Heroes ${heroesLeft}/5    Enemies ${foesLeft}    Par ${G.chapter.par} turns`,
    PANEL_X + 16, y + 62, { size: 13.5, color: '#b8a888' });
  y += 86;

  // turn-order strip: heroes act, then the war-band
  panelBox(PANEL_X, y, PANEL_W, 58);
  text('TURN ORDER', PANEL_X + 16, y + 15, { size: 11.5, weight: 'bold', color: '#d9b45b' });
  const order = [...heroes(), ...enemies()];
  const chip = 26;
  const startX = PANEL_X + 16;
  order.forEach((unit, i) => {
    const cx = startX + i * (chip + 3.5) + chip / 2;
    const cy = y + 39;
    const active = (G.phase === 'player') === (unit.side === 'player');
    ctx.save();
    if (!unit.alive) ctx.globalAlpha = 0.32;
    else if (unit.acted || !active) ctx.globalAlpha = 0.55;
    ctx.fillStyle = unit.side === 'player' ? '#2c4a72' : '#6e2a2a';
    ctx.beginPath(); ctx.arc(cx, cy, chip / 2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = G.selected === unit ? '#ffd95e'
      : unit.side === 'player' ? '#7db8ff' : '#ff8a70';
    ctx.lineWidth = G.selected === unit ? 3 : 1.8;
    ctx.beginPath(); ctx.arc(cx, cy, chip / 2, 0, Math.PI * 2); ctx.stroke();
    text(unit.name[0], cx, cy + 0.5, { size: 13, weight: 'bold', align: 'center', color: '#f2e8ce' });
    if (!unit.alive) {
      ctx.strokeStyle = '#ff6a55';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(cx - 8, cy - 8); ctx.lineTo(cx + 8, cy + 8);
      ctx.moveTo(cx + 8, cy - 8); ctx.lineTo(cx - 8, cy + 8);
      ctx.stroke();
    }
    ctx.restore();
  });
  text('heroes → war-band', PANEL_X + PANEL_W - 16, y + 15,
    { size: 12, align: 'right', color: '#8a8494' });
  y += 70;

  // unit card: hovered unit wins, then selected, then first hero
  const hover = G.hover || G.cursor;
  const hoveredUnit = hover ? unitAt(G.units, hover.x, hover.y) : null;
  const cardUnit = hoveredUnit || G.selected || livingHeroes()[0] || G.units[0];
  const cardH = 196;
  panelBox(PANEL_X, y, PANEL_W, cardH);
  if (cardUnit) {
    drawPortrait(ctx, cardUnit, PANEL_X + 14, y + 14, 104, 128, t);
    const tx = PANEL_X + 132;
    text(cardUnit.name + (cardUnit.boss ? ' ★' : ''), tx, y + 26,
      { size: 23, font: SERIF, weight: 'bold', color: cardUnit.side === 'player' ? '#a8ccff' : '#ffb0a0' });
    text(`${cardUnit.title} · Lv ${cardUnit.level}`, tx, y + 49, { size: 14.5, color: '#b8a888' });
    text(`HP ${cardUnit.hp}/${cardUnit.maxHp}`, tx, y + 72, { size: 15, weight: 'bold' });
    hpBar(tx + 92, y + 67, 150, cardUnit, 10);
    const stats = [
      ['ATK', cardUnit.atk], ['DEF', cardUnit.def + (cardUnit.guard || 0)],
      ['MOV', cardUnit.mov], ['RNG', cardUnit.range[0] === cardUnit.range[1]
        ? `${cardUnit.range[0]}` : `${cardUnit.range[0]}-${cardUnit.range[1]}`],
      ['HIT', cardUnit.hit], ['CRIT', cardUnit.crit],
    ];
    stats.forEach(([label, value], i) => {
      const sx = tx + (i % 3) * 104;
      const sy = y + 98 + Math.floor(i / 3) * 26;
      text(label, sx, sy, { size: 12, weight: 'bold', color: '#8a8494' });
      text(`${value}`, sx + 44, sy, { size: 16, weight: 'bold' });
    });
    text(`⚔ ${cardUnit.weapon}${cardUnit.magic ? ' (magic)' : ''}`, tx, y + 156, { size: 14, color: '#d8cba8' });
    if (cardUnit.side === 'player') {
      // experience bar
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(ctx, PANEL_X + 14, y + 152, 104, 7, 3);
      ctx.fill();
      ctx.fillStyle = '#ffd95e';
      roundRect(ctx, PANEL_X + 14, y + 152, Math.max(3, 104 * cardUnit.exp / 100), 7, 3);
      ctx.fill();
      text(`EXP ${cardUnit.exp}/100`, PANEL_X + 14, y + 171, { size: 11.5, color: '#b8a888' });
    }
    const statusBits = [];
    if (cardUnit.poison > 0) statusBits.push(`☠ poisoned (${cardUnit.poison})`);
    if (cardUnit.guard > 0) statusBits.push('⛨ guarding (+5 DEF)');
    if (cardUnit.acted && cardUnit.side === 'player') statusBits.push('✓ acted');
    if (statusBits.length) {
      text(statusBits.join('   '), tx, y + 178, { size: 13, color: '#9ad17a' });
    }
    if (cardUnit.ability) {
      const ready = cardUnit.cooldown <= 0;
      text(`✦ ${cardUnit.ability.name}${ready ? ' — ready' : ` — cooldown ${cardUnit.cooldown}`}`,
        PANEL_X + 14, y + cardH - 14, {
          size: 13.5, weight: 'bold', color: ready ? '#ffd95e' : '#8a8494',
        });
    } else if (cardUnit.quote) {
      text(`“${cardUnit.quote}”`, PANEL_X + 14, y + cardH - 14, { size: 13, font: SERIF, color: '#b8a888' });
    }
  }
  y += cardH + 12;

  // forecast card, or terrain + tip when no fight is brewing
  const fc = currentForecast();
  const restH = BOARD_Y + BOARD_H - y;
  panelBox(PANEL_X, y, PANEL_W, restH);
  if (fc) {
    drawForecast(fc, PANEL_X + 16, y + 14, PANEL_W - 32, restH - 28);
  } else if (G.sub === 'target' && G.targetKind === 'ability' && G.selected) {
    const ability = G.selected.ability;
    text('ABILITY', PANEL_X + 16, y + 20, { size: 12, weight: 'bold', color: '#d9b45b' });
    text(`✦ ${ability.name}`, PANEL_X + 16, y + 47, { size: 22, font: SERIF, weight: 'bold', color: '#e3c8ff' });
    wrapText(ability.blurb, PANEL_X + 16, y + 76, PANEL_W - 32, 15, '#d8cba8');
    let extra = 'Purple tiles are valid targets. Esc goes back.';
    if (ability.id === 'firestorm') {
      const hoverTile = G.hover || G.cursor;
      const plus = [hoverTile,
        { x: hoverTile.x + 1, y: hoverTile.y }, { x: hoverTile.x - 1, y: hoverTile.y },
        { x: hoverTile.x, y: hoverTile.y + 1 }, { x: hoverTile.x, y: hoverTile.y - 1 }];
      const caught = livingEnemies().filter((e) => plus.some((t) => t.x === e.x && t.y === e.y));
      extra = caught.length
        ? `The blast would catch: ${caught.map((e) => e.name).join(', ')}. Click to unleash!`
        : 'Orange tiles show the blast. Catch as many foes as you can.';
    } else if (ability.id === 'mend') {
      extra = 'Green tiles: allies Mira can mend. Click one to heal 14 HP.';
    }
    wrapText(extra, PANEL_X + 16, y + 122, PANEL_W - 32, 14.5, '#a8ccff');
  } else {
    const tile = hover || G.cursor;
    const terr = terrainAt(G.chapter, tile.x, tile.y);
    text('TERRAIN', PANEL_X + 16, y + 20, { size: 12, weight: 'bold', color: '#d9b45b' });
    text(terr.name, PANEL_X + 16, y + 45, { size: 20, font: SERIF, weight: 'bold' });
    wrapText(terr.blurb, PANEL_X + 16, y + 70, PANEL_W - 32, 15, '#d8cba8');
    const hint = G.sub === 'selected'
      ? 'Blue tiles: move. Click a red-ringed foe to strike, or click a tile then choose Attack / Ability / Wait.'
      : G.sub === 'target'
        ? (G.targetKind === 'attack' ? 'Choose a foe in the red range.' : `Choose a target for ${G.selected.ability.name}.`)
        : G.sub === 'menu'
          ? 'Choose an action. Esc undoes the move.'
          : 'Click a hero to command them. Tab cycles heroes, Space ends the turn.';
    wrapText(hint, PANEL_X + 16, y + 108, PANEL_W - 32, 14.5, '#a8ccff');
    text('✦ ' + TIPS[G.tipIndex % TIPS.length], PANEL_X + 16, y + restH - 18,
      { size: 12.5, color: '#8a8494' });
  }
}

function wrapText(str, x, y, maxWidth, size, color, lineHeight = 20) {
  ctx.font = `${size}px ${SANS}`;
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const testLine = line ? line + ' ' + word : word;
    if (ctx.measureText(testLine).width > maxWidth && line) {
      text(line, x, cy, { size, color });
      line = word;
      cy += lineHeight;
    } else line = testLine;
  }
  if (line) text(line, x, cy, { size, color });
  return cy;
}

function drawForecast(fc, x, y, w, h) {
  const { att, def, kind } = fc;
  const data = forecast(att, def, G.chapter);
  if (kind === 'ability' && att.ability.id === 'longshot') {
    data.damage += 4;
    data.hit = 100;
    data.kills = data.damage >= def.hp;
  }
  text(kind === 'ability' ? `✦ ${att.ability.name.toUpperCase()}` : 'COMBAT FORECAST',
    x, y + 6, { size: 12.5, weight: 'bold', color: '#d9b45b' });
  // attacker vs defender headers with HP bars
  const colW = (w - 44) / 2;
  text(att.name, x, y + 27, { size: 18, font: SERIF, weight: 'bold', color: '#a8ccff' });
  text(`HP ${att.hp}/${att.maxHp}`, x, y + 47, { size: 13, color: '#b8a888' });
  hpBar(x, y + 56, colW, att, 8);
  text('⚔', x + colW + 22, y + 38, { size: 22, align: 'center', color: '#d9b45b' });
  const dx = x + colW + 44;
  text(def.name, dx, y + 27, { size: 18, font: SERIF, weight: 'bold', color: '#ffb0a0' });
  text(`HP ${def.hp}/${def.maxHp} · ${data.defenderTerrain}`, dx, y + 47, { size: 13, color: '#b8a888' });
  hpBar(dx, y + 56, colW, def, 8);

  const rows = [
    ['Damage', `${data.damage}${data.kills ? '  ☠ LETHAL' : ''}`,
      data.counter ? `${data.counter.damage}${data.counterKills ? '  ☠ LETHAL' : ''}` : '—'],
    ['Hit', `${data.hit}%`, data.counter ? `${data.counter.hit}%` : 'no counter'],
    ['Crit', `${data.crit}%`, data.counter ? `${data.counter.crit}%` : '—'],
  ];
  rows.forEach(([label, mine, theirs], i) => {
    const ry = y + 80 + i * 23;
    text(label, x + colW + 22, ry, { size: 12.5, weight: 'bold', align: 'center', color: '#8a8494' });
    text(mine, x + colW - 34, ry, {
      size: 16.5, weight: 'bold', align: 'right',
      color: mine.includes('LETHAL') ? '#ffd95e' : '#e8dcc2',
    });
    text(theirs, dx + 34, ry, {
      size: 16.5, weight: 'bold',
      color: theirs.includes('LETHAL') ? '#ff8a70' : '#e8dcc2',
    });
  });
  if (kind === 'ability' && att.ability.id === 'venom') {
    text('On hit: poison 4/turn for 3 turns.', x, y + 80 + 3 * 23, { size: 13, color: '#9ad17a' });
  }
  if (fc.confirm) {
    const by = y + h - 40;
    button(x, by, colW + 10, 40, '⚔ Strike!  (Enter)', () => confirmPending(), { primary: true, size: 16 });
    button(dx + 6, by, colW - 6, 40, 'Back  (Esc)', () => cancelToMenuOrIdle(), { size: 15 });
  } else {
    text('Click the foe to confirm this fight.', x, y + h - 14, { size: 13, color: '#8a8494' });
  }
}

function drawLogStrip() {
  panelBox(BOARD_X - 8, LOG_Y, BOARD_W + 16, 58, { fill: 'rgba(24,20,28,0.94)' });
  const lines = G.log.slice(-3);
  lines.forEach((entry, i) => {
    text(entry.message, BOARD_X + 10, LOG_Y + 14 + i * 17, { size: 14, color: entry.color });
  });
  // action buttons under the panel
  const by = LOG_Y;
  const allActed = G.mode === 'play' && livingHeroes().length > 0
    && livingHeroes().every((u) => u.acted);
  button(PANEL_X, by, 210, 58,
    G.phase === 'enemy' ? 'Enemy phase…' : allActed ? '▶ End Turn (Space)' : 'End Turn (Space)',
    () => endPlayerTurn(),
    { primary: allActed, size: 17, disabled: G.mode !== 'play' || G.phase !== 'player' || G.busy });
  button(PANEL_X + 222, by, 108, 58, 'Help (H)', () => { G.overlay = 'help'; }, { size: 15 });
  button(PANEL_X + 342, by, 114, 58, isMuted() ? 'Sound: Off' : 'Sound: On',
    () => toggleMute(), { size: 15 });
}

function drawMenu() {
  if (G.sub !== 'menu' || !G.selected) return;
  const unit = G.selected;
  const c = tileCenter(unit.x, unit.y);
  const mw = 218;
  const mh = G.menuItems.length * 46 + 16;
  let mx = c.x + 40;
  let my = c.y - mh / 2;
  if (mx + mw > BOARD_X + BOARD_W - 6) mx = c.x - mw - 40;
  my = clamp(my, BOARD_Y + 6, BOARD_Y + BOARD_H - mh - 6);
  panelBox(mx, my, mw, mh, { fill: 'rgba(26,22,34,0.97)' });
  G.menuItems.forEach((item, i) => {
    const iy = my + 8 + i * 46;
    button(mx + 8, iy, mw - 16, 40, '', null, { disabled: !item.enabled });
    text(`${item.hotkey}. ${item.label}`, mx + 20, iy + 20, {
      size: 16, weight: 'bold', color: item.enabled ? '#e8dcc2' : '#8a8494',
    });
    text(item.note, mx + mw - 20, iy + 20, {
      size: 12, align: 'right', color: item.enabled ? '#b8a888' : '#6a6474',
    });
    if (item.enabled) {
      G.buttons.push({
        x: mx + 8, y: iy, w: mw - 16, h: 40,
        action: () => chooseMenuItem(item),
      });
    }
  });
  if (unit.ability) {
    // ability blurb floats under the menu
    const by = my + mh + 8;
    if (by + 52 < BOARD_Y + BOARD_H) {
      panelBox(mx, by, mw, 52, { fill: 'rgba(26,22,34,0.92)' });
      wrapText(`✦ ${unit.ability.blurb}`, mx + 12, by + 16, mw - 24, 12, '#d8cba8', 16);
    }
  }
}

function drawBanner() {
  if (!G.banner) return;
  const { text: label, sub, color, t, dur } = G.banner;
  const k = t / dur;
  const slide = k < 0.14 ? k / 0.14 : k > 0.82 ? Math.max(0, (1 - k) / 0.18) : 1;
  const ease = 1 - Math.pow(1 - slide, 3);
  const cy = BOARD_Y + BOARD_H / 2 - 40;
  const w = 620 * ease;
  ctx.save();
  ctx.globalAlpha = Math.min(1, slide * 1.6);
  const grad = ctx.createLinearGradient(BOARD_X + BOARD_W / 2 - w / 2, 0, BOARD_X + BOARD_W / 2 + w / 2, 0);
  grad.addColorStop(0, 'rgba(16,12,20,0)');
  grad.addColorStop(0.18, 'rgba(16,12,20,0.88)');
  grad.addColorStop(0.82, 'rgba(16,12,20,0.88)');
  grad.addColorStop(1, 'rgba(16,12,20,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(BOARD_X + BOARD_W / 2 - w / 2, cy - 52, w, 104);
  ctx.fillStyle = color;
  ctx.fillRect(BOARD_X + BOARD_W / 2 - w / 2 + 60, cy - 52, w - 120, 2.5);
  ctx.fillRect(BOARD_X + BOARD_W / 2 - w / 2 + 60, cy + 50, w - 120, 2.5);
  text(label, BOARD_X + BOARD_W / 2, cy - 12, {
    size: 44, font: SERIF, weight: 'bold', align: 'center', color,
  });
  if (sub) {
    text(sub, BOARD_X + BOARD_W / 2, cy + 26, {
      size: 17, font: SERIF, align: 'center', color: '#e8dcc2',
    });
  }
  ctx.restore();
}

// --- full-screen scenes -----------------------------------------------------

function drawTitle(t) {
  // dawn sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#2c3550');
  sky.addColorStop(0.45, '#7a5a68');
  sky.addColorStop(0.72, '#d98e5f');
  sky.addColorStop(1, '#3a2c20');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  // sun
  const sunGrad = ctx.createRadialGradient(W / 2, 470, 10, W / 2, 470, 260);
  sunGrad.addColorStop(0, 'rgba(255,220,150,0.95)');
  sunGrad.addColorStop(0.25, 'rgba(255,180,100,0.55)');
  sunGrad.addColorStop(1, 'rgba(255,160,80,0)');
  ctx.fillStyle = sunGrad;
  ctx.fillRect(0, 120, W, 560);
  ctx.fillStyle = '#ffe9b8';
  ctx.beginPath(); ctx.arc(W / 2, 470, 52, 0, Math.PI * 2); ctx.fill();
  // mountain layers
  const ridge = (baseY, amp, color, salt) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, H);
    for (let x = 0; x <= W; x += 40) {
      const y = baseY - (hash2(x / 40, salt, 5) * amp + Math.sin(x * 0.004 + salt) * amp * 0.5);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(W, H);
    ctx.closePath();
    ctx.fill();
  };
  ridge(520, 130, '#4a4058', 3);
  ridge(580, 90, '#372e42', 7);
  // the river catching the light
  ctx.fillStyle = '#2c4a66';
  ctx.beginPath();
  ctx.moveTo(W / 2 - 60, 540);
  ctx.quadraticCurveTo(W / 2 - 130, 640, W / 2 - 260, H);
  ctx.lineTo(W / 2 + 260, H);
  ctx.quadraticCurveTo(W / 2 + 130, 640, W / 2 + 60, 540);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(255,210,140,0.55)';
  ctx.lineWidth = 2;
  for (let i = 0; i < 7; i++) {
    const ry = 575 + i * 20;
    const rw = 26 + i * 22 + Math.sin(t * 1.8 + i * 2) * 7;
    ctx.beginPath();
    ctx.moveTo(W / 2 - rw, ry);
    ctx.quadraticCurveTo(W / 2, ry - 5, W / 2 + rw, ry);
    ctx.stroke();
  }
  // bridge silhouette + banner poles
  ctx.fillStyle = '#1e1826';
  ctx.fillRect(W / 2 - 210, 548, 420, 13);
  for (let i = 0; i < 9; i++) ctx.fillRect(W / 2 - 200 + i * 50, 530, 6, 20);
  ctx.fillRect(W / 2 - 200, 528, 400, 5);
  for (const dir of [-1, 1]) {
    const px = W / 2 + dir * 196;
    ctx.fillRect(px - 3, 452, 6, 100);
    const wave = Math.sin(t * 3 + dir) * 5;
    ctx.fillStyle = dir < 0 ? '#3e6fb0' : '#5e1f24';
    ctx.beginPath();
    ctx.moveTo(px, 452);
    ctx.quadraticCurveTo(px - dir * 34, 458 + wave, px - dir * 58, 468 + wave);
    ctx.quadraticCurveTo(px - dir * 32, 476 + wave, px, 484);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#1e1826';
  }
  // pine silhouettes
  for (let i = 0; i < 26; i++) {
    const px = hash2(i, 3, 11) * W;
    if (Math.abs(px - W / 2) < 250) continue;
    const baseY = 600 + hash2(i, 4, 12) * 110;
    const hgt = 60 + hash2(i, 5, 13) * 90;
    ctx.fillStyle = '#191422';
    ctx.beginPath();
    ctx.moveTo(px - hgt * 0.24, baseY);
    ctx.lineTo(px, baseY - hgt);
    ctx.lineTo(px + hgt * 0.24, baseY);
    ctx.closePath(); ctx.fill();
  }
  // drifting embers
  for (let i = 0; i < 34; i++) {
    const ex = (hash2(i, 8, 21) * W + t * (14 + hash2(i, 9, 22) * 22)) % W;
    const ey = H - ((hash2(i, 10, 23) * H + t * (26 + hash2(i, 11, 24) * 34)) % H);
    ctx.fillStyle = `rgba(255,${140 + Math.floor(hash2(i, 12, 25) * 70)},60,${0.35 + hash2(i, 13, 26) * 0.55})`;
    ctx.beginPath(); ctx.arc(ex, ey, 1.4 + hash2(i, 14, 27) * 2, 0, Math.PI * 2); ctx.fill();
  }

  // title block
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.75)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 5;
  text('BANNERFALL', W / 2, 138, { size: 96, font: SERIF, weight: 'bold', align: 'center', color: '#f2dfae' });
  ctx.restore();
  ctx.fillStyle = '#d9b45b';
  ctx.fillRect(W / 2 - 300, 192, 600, 2.5);
  text('✦  T H E   A S H E N   F O R D  ✦', W / 2, 222,
    { size: 25, font: SERIF, align: 'center', color: '#e8dcc2' });
  text('Five heroes. Three battles. One stolen banner.',
    W / 2, 258, { size: 17.5, font: SERIF, align: 'center', color: '#d8cba8' });

  // the five heroes, standing on the bridge
  const lineup = HEROES.map((h, i) => makeUnit({
    name: h.name, cls: h.cls, side: 'player', x: i, y: 0,
  }));
  lineup.forEach((unit, i) => {
    unit.face = i < 2 ? 1 : i > 2 ? -1 : 1;
    unit.bobSeed = i * 1.37;
    drawUnitFigure(ctx, unit, W / 2 - 184 + i * 92, 550, 1.18, t, {});
  });

  const bw = 330, bx = W / 2 - bw / 2;
  button(bx, 586, bw, 52, '⚑  Start Campaign', () => { unlockAudio(); startCampaign(); },
    { primary: true, size: 20 });
  button(bx, 648, 158, 42, 'How to Play (H)', () => { G.overlay = 'help'; }, { size: 15 });
  button(bx + 172, 648, 158, 42, isMuted() ? 'Sound: Off' : 'Sound: On',
    () => toggleMute(), { size: 15 });
  text('Mouse + keyboard · terrain cover · forecasts · abilities · a war-band that fights back',
    W / 2, 706, { size: 13, align: 'center', color: 'rgba(232,220,194,0.75)' });
}

function drawIntro(t) {
  drawBoard(t);
  drawTopBar();
  ctx.fillStyle = 'rgba(10,8,14,0.62)';
  ctx.fillRect(0, 58, W, H - 58);
  const pw = 780, ph = 500;
  const px = (W - pw) / 2, py = 118;
  panelBox(px, py, pw, ph, { fill: 'rgba(26,22,34,0.97)' });
  text(G.chapter.title, W / 2, py + 48, { size: 34, font: SERIF, weight: 'bold', align: 'center', color: '#f2dfae' });
  text(G.chapter.place, W / 2, py + 82, { size: 16, font: SERIF, align: 'center', color: '#b8a888' });
  ctx.fillStyle = '#d9b45b';
  ctx.fillRect(W / 2 - 180, py + 102, 360, 2);
  G.chapter.intro.forEach((line, i) => {
    text(line, W / 2, py + 136 + i * 27, { size: 18.5, font: SERIF, align: 'center' });
  });
  const factsY = py + 136 + G.chapter.intro.length * 27 + 26;
  const facts = [
    ['Objective', G.chapter.objective],
    ['Enemy force', `${G.chapter.enemies.length} units${G.chapter.objectiveKind === 'boss' ? ' + the Warlord ★' : ''}`],
    ['Par', `${G.chapter.par} turns for a fine grade`],
  ];
  facts.forEach(([label, value], i) => {
    const fy = factsY + i * 30;
    text(label, W / 2 - 250, fy, { size: 15, weight: 'bold', color: '#d9b45b' });
    text(value, W / 2 - 110, fy, { size: 16.5 });
  });
  // roster chips with levels
  const rosterY = factsY + facts.length * 30 + 34;
  G.roster.forEach((rec, i) => {
    const cx = W / 2 - 264 + i * 132;
    const ghost = { ...makeUnit({ name: rec.name, cls: rec.cls, side: 'player', x: 0, y: 0 }), hp: rec.hp, maxHp: rec.maxHp, level: rec.level };
    drawPortrait(ctx, ghost, cx - 34, rosterY - 52, 68, 76, t);
    text(rec.name, cx, rosterY + 38, { size: 14.5, weight: 'bold', align: 'center' });
    text(`Lv ${rec.level} · ${rec.hp} HP`, cx, rosterY + 58, { size: 12.5, align: 'center', color: '#b8a888' });
  });
  button(W / 2 - 170, py + ph - 72, 340, 52, '⚔  Begin Battle  (Enter)',
    () => { unlockAudio(); beginBattle(); }, { primary: true, size: 20 });
}

function statRows(rows, cx, y, gap = 34) {
  rows.forEach(([label, value], i) => {
    text(label, cx - 190, y + i * gap, { size: 16, color: '#b8a888' });
    text(`${value}`, cx + 190, y + i * gap, { size: 17, weight: 'bold', align: 'right' });
  });
}

function drawVictory(t) {
  drawBoard(t);
  drawTopBar();
  ctx.fillStyle = 'rgba(10,8,14,0.58)';
  ctx.fillRect(0, 58, W, H - 58);
  const pw = 680, ph = 520;
  const px = (W - pw) / 2, py = 104;
  panelBox(px, py, pw, ph, { fill: 'rgba(26,22,34,0.97)' });
  text('VICTORY', W / 2 - 70, py + 58, { size: 52, font: SERIF, weight: 'bold', align: 'center', color: '#ffd95e' });
  // grade medallion
  const gx = W / 2 + 190, gy = py + 62;
  ctx.fillStyle = '#2c2434';
  ctx.beginPath(); ctx.arc(gx, gy, 44, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#d9b45b';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(gx, gy, 44, 0, Math.PI * 2); ctx.stroke();
  text(G.grade || 'B', gx, gy + 2, { size: 52, font: SERIF, weight: 'bold', align: 'center', color: '#ffd95e' });
  text('GRADE', gx, gy + 62, { size: 12, weight: 'bold', align: 'center', color: '#b8a888' });
  text(`${G.chapter.objective} — accomplished in ${G.turn} turns (par ${G.chapter.par}).`,
    W / 2, py + 112, { size: 17, font: SERIF, align: 'center' });
  text('The heroes mend their wounds and grow stronger before the next battle.',
    W / 2, py + 140, { size: 14.5, align: 'center', color: '#b8a888' });
  statRows([
    ['Heroes standing', `${livingHeroes().length} / 5`],
    ['Enemies felled (campaign)', G.stats.kills],
    ['Damage dealt', G.stats.dealt],
    ['Damage taken', G.stats.taken],
    ['Healing done', G.stats.healed],
  ], W / 2, py + 192);
  const last = G.chapterIndex + 1 >= CHAPTERS.length;
  button(W / 2 - 180, py + ph - 76, 360, 54,
    last ? '✦  Epilogue  (Enter)' : `▶  ${CHAPTERS[G.chapterIndex + 1].title.split('—')[0].trim()}  (Enter)`,
    () => nextChapter(), { primary: true, size: 19 });
}

function drawDefeat(t) {
  drawBoard(t);
  drawTopBar();
  ctx.fillStyle = 'rgba(14,6,8,0.66)';
  ctx.fillRect(0, 58, W, H - 58);
  const pw = 640, ph = 430;
  const px = (W - pw) / 2, py = 140;
  panelBox(px, py, pw, ph, { fill: 'rgba(30,20,26,0.97)', stroke: 'rgba(255,120,100,0.6)' });
  text('THE BANNER FALLS', W / 2, py + 62, { size: 44, font: SERIF, weight: 'bold', align: 'center', color: '#ff8a70' });
  const lines = [
    'Ash settles over the field, and the river keeps its counsel.',
    'But a banner is only cloth until someone raises it again.',
    'Your heroes keep their levels — regroup and try the battle anew.',
  ];
  lines.forEach((line, i) => {
    text(line, W / 2, py + 122 + i * 28, { size: 17, font: SERIF, align: 'center' });
  });
  statRows([
    ['Turns survived', G.turn],
    ['Enemies felled (campaign)', G.stats.kills],
    ['Damage dealt', G.stats.dealt],
  ], W / 2, py + 238);
  button(W / 2 - 170, py + ph - 140, 340, 52, '↻  Retry Chapter  (Enter)',
    () => retryChapter(), { primary: true, size: 19 });
  button(W / 2 - 170, py + ph - 76, 340, 46, 'Return to Title',
    () => { G.mode = 'title'; setMusic('calm'); }, { size: 16 });
}

function drawEnding(t) {
  drawTitle(t);
  ctx.fillStyle = 'rgba(10,8,14,0.66)';
  ctx.fillRect(0, 0, W, H);
  const pw = 760, ph = 540;
  const px = (W - pw) / 2, py = 86;
  panelBox(px, py, pw, ph, { fill: 'rgba(26,22,34,0.97)' });
  text('✦  THE BANNER RISES  ✦', W / 2, py + 54,
    { size: 40, font: SERIF, weight: 'bold', align: 'center', color: '#ffd95e' });
  const lines = [
    'Kharvane\'s stolen colours come down from the gate at dawn,',
    'and Bram\'s own banner — washed clean of ash — goes up in their place.',
    'The ford is open. The court\'s ember is cold. The keep is quiet under snow.',
    '',
    'Sella counts the wind over a peaceful river. Ivo closes the cinder tome.',
    'Mira rings the chapel bell. Fen is, as ever, nowhere to be seen.',
    'The burning season is over. The ford remembers its five.',
  ];
  lines.forEach((line, i) => {
    text(line, W / 2, py + 112 + i * 28, { size: 17.5, font: SERIF, align: 'center' });
  });
  statRows([
    ['Chapters won', `${G.stats.chapters} / 3`],
    ['Total turns', G.stats.turns + G.turn],
    ['Enemies felled', G.stats.kills],
    ['Damage dealt / taken', `${G.stats.dealt} / ${G.stats.taken}`],
    ['Healing done', G.stats.healed],
  ], W / 2, py + 112 + lines.length * 28 + 26, 30);
  button(W / 2 - 170, py + ph - 72, 340, 52, '⚑  New Campaign',
    () => startCampaign(), { primary: true, size: 19 });
}

function drawHelp() {
  ctx.fillStyle = 'rgba(8,6,12,0.72)';
  ctx.fillRect(0, 0, W, H);
  const pw = 920, ph = 600;
  const px = (W - pw) / 2, py = 60;
  panelBox(px, py, pw, ph, { fill: 'rgba(26,22,34,0.98)' });
  text('HOW TO PLAY', W / 2, py + 42, { size: 34, font: SERIF, weight: 'bold', align: 'center', color: '#f2dfae' });
  const colX = [px + 44, px + pw / 2 + 24];
  const sections = [
    ['Your turn', [
      'Click a hero (blue ring) — blue tiles are where they can move.',
      'Click a tile to walk there, then choose Attack, Ability or Wait.',
      'Click a red-ringed foe to strike without moving first.',
      'The forecast shows damage / hit / crit for both sides,',
      'including the counterattack. Click the foe again to confirm.',
      'Space or End Turn hands over to the war-band.',
    ]],
    ['Terrain & tactics', [
      'Pinewood, ruins, forts: +DEF and +avoid. Forts/villages heal.',
      'Hills give bowmen +1 range and +10 hit. Rivers block; use bridges.',
      'Magic halves enemy DEF. Poison ticks 4 HP each turn.',
      'Abilities (✦) cool down over turns — time them well.',
      'Heroes gain EXP, level up, and keep levels across chapters.',
      'Bosses hold ground until you come close. Choose the moment.',
    ]],
    ['Keyboard', [
      'Arrows / WASD — move cursor      Enter — confirm / select',
      'Tab — cycle heroes               Esc — cancel / undo move',
      '1 / 2 / 3 — menu choices         Space / E — end turn',
      'H — help      P — pause      M — mute',
    ]],
    ['The campaign', [
      'Chapter I: rout the raiders at the ford.',
      'Chapter II: scatter the ash cult in the ruins.',
      'Chapter III: defeat Warlord Kharvane at Kestrel Keep.',
      'Win fast with everyone standing for an S grade.',
    ]],
  ];
  const positions = [[colX[0], py + 96], [colX[1], py + 96], [colX[0], py + 356], [colX[1], py + 356]];
  sections.forEach(([title, lines], i) => {
    const [sx, sy] = positions[i];
    text(title, sx, sy, { size: 18, font: SERIF, weight: 'bold', color: '#d9b45b' });
    lines.forEach((line, j) => {
      text(line, sx, sy + 28 + j * 24, { size: 14.5, color: '#e0d4b8' });
    });
  });
  button(W / 2 - 110, py + ph - 66, 220, 48, 'Close  (H / Esc)',
    () => { G.overlay = null; }, { primary: true, size: 16 });
}

function drawPause() {
  ctx.fillStyle = 'rgba(8,6,12,0.66)';
  ctx.fillRect(0, 0, W, H);
  const pw = 420, ph = 380;
  const px = (W - pw) / 2, py = 160;
  panelBox(px, py, pw, ph, { fill: 'rgba(26,22,34,0.98)' });
  text('PAUSED', W / 2, py + 52, { size: 38, font: SERIF, weight: 'bold', align: 'center', color: '#f2dfae' });
  text(G.chapter.title, W / 2, py + 92, { size: 15, font: SERIF, align: 'center', color: '#b8a888' });
  button(px + 60, py + 124, pw - 120, 50, '▶  Resume  (P)', () => { G.overlay = null; },
    { primary: true, size: 17 });
  button(px + 60, py + 188, pw - 120, 50, '↻  Restart Chapter', () => {
    G.overlay = null;
    retryChapter();
  }, { size: 16 });
  button(px + 60, py + 252, pw - 120, 50, isMuted() ? 'Sound: Off' : 'Sound: On',
    () => toggleMute(), { size: 16 });
  button(px + 60, py + 316, pw - 120, 50, 'Return to Title', () => {
    G.overlay = null;
    G.mode = 'title';
    setMusic('calm');
  }, { size: 16 });
}

function render(t) {
  G.buttons = [];
  ctx.clearRect(0, 0, W, H);
  // backdrop
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#241e2c');
  bg.addColorStop(1, '#171208');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  if (G.mode === 'title') {
    drawTitle(t);
  } else if (G.mode === 'intro') {
    drawIntro(t);
  } else if (G.mode === 'victory') {
    drawVictory(t);
    drawBanner();
  } else if (G.mode === 'defeat') {
    drawDefeat(t);
    drawBanner();
  } else if (G.mode === 'ending') {
    drawEnding(t);
  } else {
    drawTopBar();
    drawBoard(t);
    drawPanel(t);
    drawLogStrip();
    drawMenu();
    drawBanner();
  }
  if (G.overlay === 'help') drawHelp();
  if (G.overlay === 'pause') drawPause();
}

// --- main loop ----------------------------------------------------------------

let lastNow = performance.now();
function frame(now) {
  const dtMs = Math.min(100, now - lastNow);
  lastNow = now;
  if (G.frozenTime === null) {
    G.time += dtMs / 1000;
    // advance transient effects
    for (const f of G.floaters) f.t += dtMs;
    G.floaters = G.floaters.filter((f) => f.t < f.dur);
    for (const p of G.particles) {
      p.life += dtMs;
      const dt = dtMs / 1000;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.gravity * dt;
    }
    G.particles = G.particles.filter((p) => p.life < p.dur);
    for (const p of G.projectiles) p.t += dtMs * G.speed;
    for (const unit of G.units) {
      if (unit.flash > 0) unit.flash = Math.max(0, unit.flash - dtMs / 380);
    }
    if (G.shake > 0) G.shake = Math.max(0, G.shake - dtMs / 45);
    if (G.banner) {
      G.banner.t += dtMs;
      if (G.banner.t >= G.banner.dur) G.banner = null;
    }
  }
  render(G.frozenTime !== null ? G.frozenTime : G.time);
  requestAnimationFrame(frame);
}

canvas.addEventListener('mousemove', (event) => {
  const { mx, my } = tileFromEvent(event);
  G.mouse = { x: mx, y: my };
});

// --- staged scenes for screenshots (?shot=cover|title|combat|keep) ----------
// Deterministic mid-battle states, rendered by the real game code, so the
// dossier screenshots show actual gameplay: ranges, forecasts, abilities.

function place(unit, x, y, hp) {
  unit.x = x; unit.y = y; unit.px = x; unit.py = y;
  if (hp !== undefined) unit.hp = hp;
}
const byName = (name) => G.units.find((u) => u.name === name);

function stageShot(name) {
  if (name === 'title') {
    G.mode = 'title';
    return;
  }
  if (name === 'cover') {
    setupChapter(0);
    G.mode = 'play';
    G.turn = 4;
    place(byName('Bram'), 6, 4, 21);
    byName('Bram').guard = 5;
    place(byName('Sella'), 4, 3, 23);
    place(byName('Ivo'), 4, 6, 17);
    place(byName('Mira'), 3, 4, 24);
    place(byName('Fen'), 5, 5, 19);
    place(byName('Ghor'), 7, 4, 13);
    place(byName('Mada'), 7, 3, 16);
    place(byName('Rusk'), 8, 5, 18);
    byName('Rusk').poison = 2;
    place(byName('Pell'), 9, 2, 21);
    place(byName('Sorn'), 9, 6, 15);
    place(byName('Vessa'), 10, 4, 20);
    place(byName('Tarn'), 8, 1, 22);
    place(byName('Ugg'), 10, 7, 34);
    G.log = [];
    log('Bram holds the bridge under Bulwark guard.', '#7db8ff');
    log('Fen\'s venom is working on Rusk.', '#9ad17a');
    log('Sella sights Mada across the ford — check the forecast.', '#d9b45b');
    selectUnit(byName('Sella'));
    G.cursor = { x: 7, y: 3 };
    G.hover = { x: 7, y: 3 };
    floater(7, 4, '13', '#ffffff', 23);
    G.floaters[0].t = 260;
    burst(7, 4, '#e8e0c8', 12, 90);
    for (const p of G.particles) p.life = p.dur * 0.35;
    return;
  }
  if (name === 'combat') {
    // heroes arrive at chapter II a level stronger
    for (const rec of G.roster) { rec.level = 2; rec.maxHp += 3; rec.atk += 2; rec.hp = rec.maxHp; }
    setupChapter(1);
    G.mode = 'play';
    G.turn = 3;
    place(byName('Ivo'), 6, 4, 19);
    place(byName('Bram'), 5, 5, 29);
    place(byName('Sella'), 4, 6, 21);
    place(byName('Mira'), 7, 6, 24);
    place(byName('Fen'), 8, 5, 22);
    place(byName('Bellow'), 6, 3, 31);
    place(byName('Sister Pyre'), 5, 1, 14);
    place(byName('Brother Ash'), 7, 1, 17);
    place(byName('Mother Ember'), 6, 0, 20);
    place(byName('Karg'), 4, 2, 20);
    place(byName('Dunna'), 8, 2, 26);
    G.log = [];
    log('The rite is almost complete — break it now!', '#ffb35c');
    log('Ivo gathers the ember-fire: Firestorm ready.', '#d9b45b');
    selectUnit(byName('Ivo'));
    G.targetKind = 'ability';
    G.sub = 'target';
    G.cursor = { x: 6, y: 1 };
    G.hover = { x: 6, y: 1 };
    burst(6, 1, '#ff9a3c', 22, 130);
    burst(5, 1, '#ffb35c', 12, 100);
    burst(7, 1, '#ffb35c', 12, 100);
    for (const p of G.particles) p.life = p.dur * 0.3;
    return;
  }
  if (name === 'keep') {
    for (const rec of G.roster) { rec.level = 3; rec.maxHp += 6; rec.atk += 4; rec.def += 1; rec.hp = rec.maxHp; }
    setupChapter(2);
    G.mode = 'play';
    G.turn = 2;
    place(byName('Bram'), 5, 5, 34);
    place(byName('Fen'), 4, 5, 25);
    place(byName('Sella'), 4, 7, 23);
    place(byName('Mira'), 6, 7, 26);
    place(byName('Ivo'), 7, 7, 21);
    place(byName('Portcullis'), 5, 4, 30);
    place(byName('Court Hexer'), 6, 3, 20);
    place(byName('Frost Bowman'), 6, 5, 21);
    G.log = [];
    log('Across the frozen lake — no cover on the ice.', '#a8ccff');
    log('Kharvane waits at the gate under the stolen banner.', '#ff9a8a');
    selectUnit(byName('Bram'));
    G.cursor = { x: 6, y: 1 };
    G.hover = { x: 6, y: 1 };
    return;
  }
  G.mode = 'title';
}

// --- scripted self-test (?test=1) -------------------------------------------
// Drives the real input functions: select, move, menu, attack with forecast
// confirmation, end turn through a full enemy phase. Result lands in
// #test-output and the document title for headless verification.

async function runSelfTest() {
  const out = { steps: [], ok: false };
  const note = (step, value) => out.steps.push(`${step}: ${value}`);
  try {
    G.speed = 8;
    startCampaign();
    beginBattle();
    note('mode', G.mode);
    // Bram marches toward the bridge and waits
    const bram = byName('Bram');
    await clickTile({ x: bram.x, y: bram.y });
    note('selected', G.selected && G.selected.name);
    const dest = [...G.reach.values()].filter((e) => e.stop).sort((a, b) => b.x - a.x || Math.abs(a.y - 4) - Math.abs(b.y - 4))[0];
    await clickTile({ x: dest.x, y: dest.y });
    note('after-move', `${G.sub} at ${bram.x},${bram.y}`);
    await chooseMenuItem(G.menuItems.find((i) => i.id === 'wait'));
    note('bram-acted', bram.acted);
    // Fen teleports next to a raider (test staging) and strikes via forecast
    const fen = byName('Fen');
    const ghor = byName('Ghor');
    place(fen, ghor.x - 1, ghor.y);
    const hpBefore = ghor.hp;
    await clickTile({ x: fen.x, y: fen.y });
    await clickTile({ x: ghor.x, y: ghor.y });
    note('forecast-open', G.sub);
    await confirmPending();
    note('ghor-hp', `${hpBefore}->${ghor.hp}`);
    note('fen-acted', fen.acted);
    // full enemy phase
    await endPlayerTurn();
    note('after-enemy-phase', `turn ${G.turn} phase ${G.phase} mode ${G.mode}`);
    note('heroes-alive', livingHeroes().length);
    // ability: Mira mends Bram if hurt, else just checks targeting exists
    const mira = byName('Mira');
    bram.hp = Math.max(1, bram.hp - 10);
    place(mira, bram.x - 1, bram.y);
    mira.acted = false;
    await clickTile({ x: mira.x, y: mira.y });
    await clickTile({ x: mira.x, y: mira.y }); // open menu
    await chooseMenuItem(G.menuItems.find((i) => i.id === 'ability'));
    note('mend-targeting', G.sub);
    const bramHp = bram.hp;
    await clickTile({ x: bram.x, y: bram.y });
    note('mend-healed', `${bramHp}->${bram.hp}`);
    out.ok = G.mode === 'play' && G.turn === 2 && bram.hp > bramHp;
  } catch (err) {
    out.error = String(err && err.stack || err);
  }
  const el = document.getElementById('test-output');
  el.hidden = false;
  el.textContent = 'TESTRESULT ' + JSON.stringify(out);
  document.title = out.ok ? 'TEST PASS' : 'TEST FAIL';
  console.log('TESTRESULT', JSON.stringify(out));
}

// --- boot -------------------------------------------------------------------

setupChapter(0);
G.mode = 'title';
if (SHOT) {
  // screenshots render full-bleed at exactly 1280x720
  document.body.style.padding = '0';
  document.getElementById('fallback').style.display = 'none';
  stageShot(SHOT);
} else {
  setMusic('calm');
}
window.__bannerfall = { G, clickTile, selectUnit, endPlayerTurn, startCampaign, beginBattle };
requestAnimationFrame(frame);
canvas.focus();
if (params.get('test')) runSelfTest();
