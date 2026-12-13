// Bannerfall: The Ashen Ford — rules engine.
// Pure-ish logic: movement (Dijkstra over terrain costs), attack ranges,
// combat forecasts, experience, and the enemy brain. Rendering and input
// live in main.js; everything here works on plain state objects.

import { COLS, ROWS, TERRAIN, CLASSES } from './data.js';

// Deterministic RNG (mulberry32) so staged screenshots and replays agree.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (x, y) => x + ',' + y;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
export const inBounds = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;

let nextUnitId = 1;

export function makeUnit({ name, cls, side, x, y, boss = false, level = 1, quote = '' }) {
  const base = CLASSES[cls];
  const unit = {
    id: nextUnitId++,
    name, cls, side, x, y, boss, level, quote,
    title: base.title,
    weapon: base.weapon,
    magic: !!base.magic,
    maxHp: base.hp, hp: base.hp,
    atk: base.atk, def: base.def, hit: base.hit, crit: base.crit, mov: base.mov,
    range: [...base.range],
    ability: base.ability || null,
    cooldown: 0,          // turns until the ability is ready again
    poison: 0,            // turns of poison remaining
    guard: 0,             // bonus DEF from Bulwark, cleared next own turn
    exp: 0,
    acted: false,         // has finished this phase
    moved: false,
    alive: true,
    // render-only fields, animated by main.js
    px: x, py: y,         // pixel-space position in tile units
    face: side === 'player' ? 1 : -1,
    flash: 0, lunge: 0, fade: 1, bobSeed: Math.random() * Math.PI * 2,
  };
  // Enemy stat scaling for later chapters arrives via level.
  for (let l = 1; l < level; l++) applyGrowth(unit, true);
  unit.hp = unit.maxHp;
  return unit;
}

export function applyGrowth(unit, silent = false) {
  const g = CLASSES[unit.cls].growth || { hp: 2, atk: 1, def: 0 };
  unit.maxHp += g.hp;
  unit.atk += g.atk;
  unit.def += g.def;
  if (!silent) unit.hp = Math.min(unit.maxHp, unit.hp + g.hp);
  return g;
}

// Award experience; returns true when the unit levels up.
export function gainExp(unit, amount) {
  if (unit.side !== 'player' || !unit.alive) return false;
  unit.exp += amount;
  if (unit.exp >= 100) {
    unit.exp -= 100;
    unit.level += 1;
    applyGrowth(unit);
    return true;
  }
  return false;
}

export function terrainAt(chapter, x, y) {
  return TERRAIN[chapter.tiles[y][x]];
}

export function unitAt(units, x, y) {
  return units.find((u) => u.alive && u.x === x && u.y === y) || null;
}

// Effective attack range from a tile: hills stretch ranged weapons.
export function rangeFrom(unit, chapter, x, y) {
  const [lo, hi] = unit.range;
  const hillBonus = hi >= 2 && chapter.tiles[y][x] === 'h' ? 1 : 0;
  return [lo, hi + hillBonus];
}

export function canHitFrom(unit, chapter, fromX, fromY, target) {
  const [lo, hi] = rangeFrom(unit, chapter, fromX, fromY);
  const d = Math.abs(fromX - target.x) + Math.abs(fromY - target.y);
  return d >= lo && d <= hi;
}

// Dijkstra over the board. Enemy-occupied tiles block passage entirely;
// friendly tiles may be passed through but not stopped on. Returns a Map of
// "x,y" -> { cost, prev } for every tile the unit can end its move on
// (including its start tile at cost 0).
export function reachableTiles(unit, chapter, units) {
  const dist = new Map();
  const startK = key(unit.x, unit.y);
  dist.set(startK, { x: unit.x, y: unit.y, cost: 0, prev: null });
  const frontier = [{ x: unit.x, y: unit.y, cost: 0 }];
  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  while (frontier.length) {
    frontier.sort((a, b) => a.cost - b.cost);
    const cur = frontier.shift();
    const curEntry = dist.get(key(cur.x, cur.y));
    if (!curEntry || cur.cost > curEntry.cost) continue;
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx, ny = cur.y + dy;
      if (!inBounds(nx, ny)) continue;
      const step = terrainAt(chapter, nx, ny).cost;
      if (!isFinite(step)) continue;
      const occupant = unitAt(units, nx, ny);
      if (occupant && occupant.side !== unit.side) continue; // cannot pass foes
      const cost = cur.cost + step;
      if (cost > unit.mov) continue;
      const k = key(nx, ny);
      const known = dist.get(k);
      if (!known || cost < known.cost) {
        dist.set(k, { x: nx, y: ny, cost, prev: key(cur.x, cur.y) });
        frontier.push({ x: nx, y: ny, cost });
      }
    }
  }
  // Friendly-occupied tiles stay in the map (paths may pass through them)
  // but are flagged stop=false: a unit may not end its move there.
  for (const [k, entry] of dist.entries()) {
    entry.stop = k === startK || !unitAt(units, entry.x, entry.y);
  }
  return dist;
}

// Reconstruct the walk path to a reachable tile, start..end inclusive.
export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  while (k) {
    const entry = reach.get(k);
    if (!entry) return [];
    path.unshift({ x: entry.x, y: entry.y });
    k = entry.prev;
  }
  return path;
}

// Every tile a unit could strike from a given position (for range paint).
export function strikeTiles(unit, chapter, fromX, fromY, rangeOverride = null) {
  const [lo, hi] = rangeOverride || rangeFrom(unit, chapter, fromX, fromY);
  const tiles = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const d = Math.abs(x - fromX) + Math.abs(y - fromY);
      if (d >= lo && d <= hi) tiles.push({ x, y });
    }
  }
  return tiles;
}

// The combat forecast both sides of an exchange, before dice are rolled.
// attacker stands at (ax, ay) — usually its current tile, sometimes the
// tile it is about to move to.
export function forecast(attacker, defender, chapter, ax = attacker.x, ay = attacker.y) {
  const defTerrain = terrainAt(chapter, defender.x, defender.y);
  const atkTerrain = terrainAt(chapter, ax, ay);
  const strike = (att, def, attTile, defTile) => {
    const defBonus = terrainAt(chapter, defTile.x, defTile.y).def;
    const avoid = terrainAt(chapter, defTile.x, defTile.y).avoid;
    const hillHit = att.range[1] >= 2 && chapter.tiles[attTile.y][attTile.x] === 'h' ? 10 : 0;
    const guardDef = def.guard || 0;
    const effectiveDef = att.magic
      ? Math.floor((def.def + guardDef) / 2) + defBonus
      : def.def + guardDef + defBonus;
    return {
      damage: Math.max(1, att.atk - effectiveDef),
      hit: clamp(att.hit + hillHit - avoid, 5, 100),
      crit: clamp(att.crit - Math.floor(avoid / 4), 0, 100),
    };
  };
  const mine = strike(attacker, defender, { x: ax, y: ay }, defender);
  const counterPossible = canHitFrom(defender, chapter, defender.x, defender.y, { x: ax, y: ay });
  const theirs = counterPossible
    ? strike(defender, attacker, defender, { x: ax, y: ay })
    : null;
  return {
    damage: mine.damage, hit: mine.hit, crit: mine.crit,
    kills: mine.damage >= defender.hp,
    counter: theirs,
    counterKills: !!theirs && theirs.damage >= attacker.hp,
    defenderTerrain: defTerrain.name,
    attackerTerrain: atkTerrain.name,
  };
}

export function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// Roll one strike. Returns { hit, crit, damage }.
export function rollStrike(rng, fc) {
  if (rng() * 100 >= fc.hit) return { hit: false, crit: false, damage: 0 };
  const crit = rng() * 100 < fc.crit;
  return { hit: true, crit, damage: crit ? fc.damage * 2 : fc.damage };
}

// --- enemy brain ------------------------------------------------------------
// Score every (destination, target) pair the unit can reach this turn and
// take the best; otherwise advance on the nearest hero, preferring cover.
// Bosses hold their ground until a hero comes within `aggro` tiles or the
// boss has taken damage. Returns { moveTo, target|null }.
export function chooseEnemyAction(unit, chapter, units, rng) {
  const heroes = units.filter((u) => u.alive && u.side === 'player');
  if (!heroes.length) return { moveTo: { x: unit.x, y: unit.y }, target: null };
  const nearest = Math.min(...heroes.map((h) => manhattan(unit, h)));
  if (unit.boss && unit.hp >= unit.maxHp && nearest > 5) {
    return { moveTo: { x: unit.x, y: unit.y }, target: null, holding: true };
  }
  const reach = reachableTiles(unit, chapter, units);
  let best = null;
  for (const dest of reach.values()) {
    if (!dest.stop) continue;
    for (const hero of heroes) {
      if (!canHitFrom(unit, chapter, dest.x, dest.y, hero)) continue;
      const fc = forecast(unit, hero, chapter, dest.x, dest.y);
      const expected = (fc.damage * fc.hit) / 100;
      let score = expected * 3;
      if (fc.kills) score += 60;                       // finish them
      if (hero.hp <= hero.maxHp * 0.4) score += 8;     // press the wounded
      if (hero.cls === 'cleric') score += 6;           // kill the healer
      if (hero.cls === 'mage') score += 4;
      if (fc.counter) score -= (fc.counter.damage * fc.counter.hit) / 100 * 2.2;
      if (fc.counterKills) score -= 45;                // do not suicide
      score += terrainAt(chapter, dest.x, dest.y).def * 2;
      score += terrainAt(chapter, dest.x, dest.y).avoid / 10;
      score += rng() * 1.5;                            // a little unpredictability
      if (!best || score > best.score) {
        best = { score, moveTo: { x: dest.x, y: dest.y }, target: hero };
      }
    }
  }
  if (best && best.score > -20) return best;
  // No worthwhile attack: close the distance, favouring defensive ground.
  let advance = null;
  for (const dest of reach.values()) {
    if (!dest.stop) continue;
    const d = Math.min(...heroes.map((h) => Math.abs(h.x - dest.x) + Math.abs(h.y - dest.y)));
    const terr = terrainAt(chapter, dest.x, dest.y);
    const score = -d * 4 + terr.def * 1.5 + terr.avoid / 12 + rng() * 0.8;
    if (!advance || score > advance.score) {
      advance = { score, moveTo: { x: dest.x, y: dest.y }, target: null };
    }
  }
  return advance || { moveTo: { x: unit.x, y: unit.y }, target: null };
}
