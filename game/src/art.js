// Bannerfall: The Ashen Ford — every pixel is drawn in code.
// Terrain tiles, unit figures and portraits are layered vector shapes with
// ink outlines; a per-tile hash keeps decoration stable between frames.

import { CLASSES } from './data.js';

export function hash2(x, y, salt = 0) {
  let h = (x * 374761393 + y * 668265263 + salt * 974634211) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

const INK = 'rgba(24,18,14,0.85)';

function ink(ctx, width = 1.6) {
  ctx.strokeStyle = INK;
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

// Ground palettes per chapter mood.
const PALETTES = {
  meadow: { a: '#7fa653', b: '#749c4b', fleck: '#8fb45f', dark: '#648a3e' },
  ember:  { a: '#6e5a4a', b: '#655040', fleck: '#7d6852', dark: '#52402f' },
  snow:   { a: '#cfdce8', b: '#c2d2e2', fleck: '#e6eef6', dark: '#a9bfd4' },
};

function groundBase(ctx, ch, x, y, px, py, s) {
  const pal = PALETTES[ch.palette] || PALETTES.meadow;
  ctx.fillStyle = (x + y) % 2 === 0 ? pal.a : pal.b;
  ctx.fillRect(px, py, s, s);
  // soft mottling so the board does not read as flat checkerboard
  for (let i = 0; i < 3; i++) {
    const hx = px + hash2(x, y, i * 3 + 1) * s;
    const hy = py + hash2(x, y, i * 3 + 2) * s;
    const r = 7 + hash2(x, y, i * 3 + 3) * 12;
    const grad = ctx.createRadialGradient(hx, hy, 0, hx, hy, r);
    grad.addColorStop(0, i % 2 ? pal.fleck + '55' : pal.dark + '44');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(hx, hy, r, 0, Math.PI * 2); ctx.fill();
  }
}

function grassTufts(ctx, ch, x, y, px, py, s) {
  const pal = PALETTES[ch.palette] || PALETTES.meadow;
  ctx.strokeStyle = pal.dark;
  ctx.lineWidth = 1.4;
  for (let i = 0; i < 5; i++) {
    const gx = px + 6 + hash2(x, y, 40 + i) * (s - 12);
    const gy = py + 10 + hash2(x, y, 60 + i) * (s - 16);
    ctx.beginPath();
    ctx.moveTo(gx, gy);
    ctx.quadraticCurveTo(gx - 2, gy - 5, gx - 3.5, gy - 7);
    ctx.moveTo(gx + 2, gy);
    ctx.quadraticCurveTo(gx + 2.5, gy - 6, gx + 4.5, gy - 8);
    ctx.stroke();
  }
  if (hash2(x, y, 99) > 0.72 && ch.palette === 'meadow') {
    // a few wildflowers for the ford meadow
    const fx = px + 12 + hash2(x, y, 100) * (s - 24);
    const fy = py + 14 + hash2(x, y, 101) * (s - 28);
    ctx.fillStyle = hash2(x, y, 102) > 0.5 ? '#f2d16b' : '#e8e3f2';
    for (let p = 0; p < 5; p++) {
      const a = (p / 5) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(fx + Math.cos(a) * 3, fy + Math.sin(a) * 3, 2.4, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#c98a2d';
    ctx.beginPath(); ctx.arc(fx, fy, 2, 0, Math.PI * 2); ctx.fill();
  }
}

function pineTree(ctx, cx, baseY, h, tone) {
  ctx.fillStyle = '#4e3423';
  ctx.fillRect(cx - 2, baseY - h * 0.16, 4, h * 0.16);
  const layers = [[0.52, 0], [0.4, 0.3], [0.27, 0.58]];
  for (const [wFrac, yFrac] of layers) {
    const w = h * wFrac;
    const yBase = baseY - h * 0.12 - h * yFrac;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, yBase);
    ctx.quadraticCurveTo(cx - w * 0.18, yBase - h * 0.3, cx, yBase - h * 0.42);
    ctx.quadraticCurveTo(cx + w * 0.18, yBase - h * 0.3, cx + w / 2, yBase);
    ctx.quadraticCurveTo(cx, yBase + h * 0.07, cx - w / 2, yBase);
    ctx.fillStyle = tone;
    ctx.fill();
    ink(ctx, 1.2);
  }
}

function deadTree(ctx, cx, baseY, h) {
  ctx.strokeStyle = '#2c2119';
  ctx.lineCap = 'round';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx + 2, baseY - h * 0.5, cx - 2, baseY - h); ctx.stroke();
  ctx.lineWidth = 2.4;
  const branches = [[-1, 0.55, 0.42], [1, 0.7, 0.36], [-1, 0.85, 0.3], [1, 0.42, 0.3]];
  for (const [dir, yFrac, len] of branches) {
    const by = baseY - h * yFrac;
    ctx.beginPath();
    ctx.moveTo(cx, by);
    ctx.quadraticCurveTo(cx + dir * h * len * 0.6, by - h * 0.1, cx + dir * h * len, by - h * 0.22);
    ctx.stroke();
  }
  ctx.lineCap = 'butt';
}

function stoneBlock(ctx, x, y, w, h, tone) {
  ctx.fillStyle = tone;
  ctx.fillRect(x, y, w, h);
  ink(ctx, 1.1);
}

// Draw one terrain tile. `t` is seconds for water/ember animation.
export function drawTile(ctx, ch, x, y, px, py, s, t) {
  const kind = ch.tiles[y][x];
  groundBase(ctx, ch, x, y, px, py, s);
  const cx = px + s / 2, cy = py + s / 2;

  switch (kind) {
    case '.':
      grassTufts(ctx, ch, x, y, px, py, s);
      break;
    case ',': {
      ctx.fillStyle = ch.palette === 'snow' ? '#b7c7d8' : '#b49a6e';
      ctx.fillRect(px, py + s * 0.18, s, s * 0.64);
      ctx.fillStyle = 'rgba(90,70,45,0.35)';
      for (let i = 0; i < 6; i++) {
        const sx = px + hash2(x, y, 200 + i) * s;
        const sy = py + s * 0.24 + hash2(x, y, 220 + i) * s * 0.52;
        ctx.beginPath(); ctx.ellipse(sx, sy, 3.5, 2, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(90,70,45,0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(px, py + s * 0.36); ctx.lineTo(px + s, py + s * 0.36);
      ctx.moveTo(px, py + s * 0.64); ctx.lineTo(px + s, py + s * 0.64);
      ctx.stroke();
      break;
    }
    case 'f': {
      grassTufts(ctx, ch, x, y, px, py, s);
      const tone = ch.palette === 'snow' ? '#3d5c50' : '#2f5d3a';
      const tone2 = ch.palette === 'snow' ? '#4a6e5e' : '#3a6e45';
      pineTree(ctx, px + s * 0.28, py + s * 0.82, s * 0.72, tone);
      pineTree(ctx, px + s * 0.72, py + s * 0.78, s * 0.6, tone2);
      pineTree(ctx, cx, py + s * 0.95, s * 0.82, tone);
      if (ch.palette === 'snow') {
        ctx.fillStyle = 'rgba(240,246,252,0.85)';
        ctx.beginPath(); ctx.ellipse(cx, py + s * 0.2, 7, 3.4, 0, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'T': {
      ctx.fillStyle = 'rgba(40,30,22,0.25)';
      ctx.beginPath(); ctx.ellipse(cx, py + s * 0.86, s * 0.34, 6, 0, 0, Math.PI * 2); ctx.fill();
      deadTree(ctx, px + s * 0.36, py + s * 0.9, s * 0.78);
      deadTree(ctx, px + s * 0.72, py + s * 0.86, s * 0.58);
      if (hash2(x, y, 7) > 0.5) { // drifting ember
        const ex = px + ((hash2(x, y, 8) * s + t * 9) % s);
        const ey = py + s * 0.7 - ((t * 13 + hash2(x, y, 9) * 30) % (s * 0.55));
        ctx.fillStyle = 'rgba(255,150,60,0.9)';
        ctx.beginPath(); ctx.arc(ex, ey, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'h': {
      const grad = ctx.createRadialGradient(cx, cy - 4, 4, cx, cy, s * 0.55);
      grad.addColorStop(0, ch.palette === 'snow' ? '#eef4fa' : '#93b25e');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.ellipse(cx, cy + 4, s * 0.52, s * 0.42, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(70,90,45,0.55)';
      ctx.lineWidth = 1.6;
      for (const r of [0.34, 0.22]) {
        ctx.beginPath();
        ctx.ellipse(cx, cy + 3, s * r, s * r * 0.72, 0, Math.PI * 1.05, Math.PI * 1.95);
        ctx.stroke();
      }
      ctx.fillStyle = '#8d8578';
      for (const [ox, oy, r] of [[-14, 12, 5], [13, 15, 4], [2, -13, 3.4]]) {
        ctx.beginPath();
        ctx.moveTo(cx + ox - r, cy + oy + r * 0.6);
        ctx.lineTo(cx + ox - r * 0.3, cy + oy - r);
        ctx.lineTo(cx + ox + r, cy + oy - r * 0.2);
        ctx.lineTo(cx + ox + r * 0.7, cy + oy + r * 0.7);
        ctx.closePath(); ctx.fill(); ink(ctx, 1.1);
      }
      grassTufts(ctx, ch, x, y, px, py, s);
      break;
    }
    case 'w': {
      const grad = ctx.createLinearGradient(px, py, px, py + s);
      grad.addColorStop(0, '#3d7ea6');
      grad.addColorStop(1, '#2c648c');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, s, s);
      ctx.strokeStyle = 'rgba(210,238,250,0.65)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      for (let i = 0; i < 3; i++) {
        const wy = py + 12 + i * 19 + Math.sin(t * 1.6 + x * 1.3 + i * 2.1) * 2.4;
        const wx = px + 8 + ((hash2(x, y, 300 + i) * 22 + t * 7) % 26);
        ctx.beginPath();
        ctx.moveTo(wx, wy);
        ctx.quadraticCurveTo(wx + 7, wy - 3.4, wx + 14, wy);
        ctx.quadraticCurveTo(wx + 21, wy + 3.4, wx + 28, wy);
        ctx.stroke();
      }
      ctx.lineCap = 'butt';
      break;
    }
    case 'i': {
      const grad = ctx.createLinearGradient(px, py, px + s, py + s);
      grad.addColorStop(0, '#b9d6e8');
      grad.addColorStop(1, '#93bcd8');
      ctx.fillStyle = grad;
      ctx.fillRect(px, py, s, s);
      ctx.strokeStyle = 'rgba(240,250,255,0.8)';
      ctx.lineWidth = 1.3;
      for (let i = 0; i < 3; i++) {
        const sx = px + 8 + hash2(x, y, 400 + i) * (s - 26);
        const sy = py + 10 + hash2(x, y, 420 + i) * (s - 20);
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 12, sy + 5);
        ctx.lineTo(sx + 20, sy + 2);
        ctx.stroke();
      }
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.beginPath(); ctx.ellipse(cx - 8, cy - 12, 16, 5, -0.4, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'b': {
      // water under, planks over
      ctx.fillStyle = '#2c648c';
      ctx.fillRect(px, py, s, s);
      ctx.fillStyle = '#8a6a44';
      ctx.fillRect(px, py + s * 0.14, s, s * 0.72);
      for (let i = 0; i < 5; i++) {
        const bx = px + 3 + i * (s - 6) / 5;
        ctx.fillStyle = i % 2 ? '#96754c' : '#7d5f3c';
        ctx.fillRect(bx, py + s * 0.16, (s - 6) / 5 - 2, s * 0.68);
        ink(ctx, 1);
      }
      ctx.fillStyle = '#5d452a';
      ctx.fillRect(px, py + s * 0.1, s, 5);
      ctx.fillRect(px, py + s * 0.86, s, 5);
      for (const ox of [6, s - 10]) {
        ctx.fillStyle = '#4e3820';
        ctx.fillRect(px + ox, py + s * 0.04, 5, 14);
        ctx.fillRect(px + ox, py + s * 0.82, 5, 14);
      }
      break;
    }
    case 'F':
    case 'c': {
      ctx.fillStyle = kind === 'F' ? '#9a8f7c' : '#98a2b0';
      ctx.fillRect(px + 3, py + 3, s - 6, s - 6);
      ctx.strokeStyle = 'rgba(70,60,45,0.5)';
      ctx.lineWidth = 1.2;
      for (let i = 1; i < 3; i++) {
        ctx.beginPath();
        ctx.moveTo(px + 3, py + 3 + i * (s - 6) / 3);
        ctx.lineTo(px + s - 3, py + 3 + i * (s - 6) / 3);
        ctx.stroke();
      }
      if (kind === 'F') {
        // corner towers + a little banner
        for (const [ox, oy] of [[5, 5], [s - 15, 5], [5, s - 15], [s - 15, s - 15]]) {
          stoneBlock(ctx, px + ox, py + oy, 10, 10, '#7e7260');
          ctx.fillStyle = '#6b5f4e';
          ctx.fillRect(px + ox - 1, py + oy - 3, 12, 4);
        }
        ctx.strokeStyle = '#3a2e20';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(cx, py + 8); ctx.lineTo(cx, py + 26); ctx.stroke();
        const wave = Math.sin(t * 3 + x) * 2;
        ctx.fillStyle = ch.palette === 'snow' ? '#5e1f24' : '#3e6fb0';
        ctx.beginPath();
        ctx.moveTo(cx, py + 8);
        ctx.quadraticCurveTo(cx + 9, py + 10 + wave, cx + 17, py + 13 + wave);
        ctx.quadraticCurveTo(cx + 9, py + 16 + wave, cx, py + 19);
        ctx.closePath(); ctx.fill(); ink(ctx, 1.1);
      }
      break;
    }
    case 'v': {
      grassTufts(ctx, ch, x, y, px, py, s);
      const hx = px + s * 0.2, hy = py + s * 0.42, hw = s * 0.6, hh = s * 0.4;
      ctx.fillStyle = '#e3d3ae';
      ctx.fillRect(hx, hy, hw, hh); ink(ctx, 1.4);
      ctx.fillStyle = '#a4553a';
      ctx.beginPath();
      ctx.moveTo(hx - 5, hy + 2);
      ctx.lineTo(cx, hy - s * 0.3);
      ctx.lineTo(hx + hw + 5, hy + 2);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.4);
      ctx.fillStyle = '#5d452a';
      ctx.fillRect(cx - 5, hy + hh - 16, 10, 16);
      ctx.fillStyle = '#f2d16b';
      ctx.fillRect(hx + 6, hy + 7, 8, 8);
      ctx.fillRect(hx + hw - 14, hy + 7, 8, 8);
      ink(ctx, 1);
      break;
    }
    case 'm': {
      ctx.fillStyle = ch.palette === 'snow' ? '#8fa3b8' : '#7d7a72';
      ctx.beginPath();
      ctx.moveTo(px + 2, py + s - 4);
      ctx.lineTo(cx - 6, py + 8);
      ctx.lineTo(cx + 4, py + s * 0.42);
      ctx.lineTo(cx + 14, py + 16);
      ctx.lineTo(px + s - 2, py + s - 4);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.6);
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(cx - 13, py + 22);
      ctx.lineTo(cx - 6, py + 8);
      ctx.lineTo(cx + 1, py + 24);
      ctx.lineTo(cx - 4, py + 20);
      ctx.lineTo(cx - 8, py + 26);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.18)';
      ctx.beginPath();
      ctx.moveTo(cx + 4, py + s * 0.42);
      ctx.lineTo(cx + 14, py + 16);
      ctx.lineTo(px + s - 2, py + s - 4);
      ctx.lineTo(cx + 8, py + s - 4);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'r': {
      ctx.fillStyle = 'rgba(60,48,38,0.3)';
      ctx.beginPath(); ctx.ellipse(cx, py + s * 0.84, s * 0.36, 7, 0, 0, Math.PI * 2); ctx.fill();
      // two broken pillars and a fallen lintel
      for (const [ox, hgt] of [[0.26, 0.62], [0.7, 0.44]]) {
        const bx = px + s * ox, by = py + s * 0.86;
        ctx.fillStyle = '#b3a58c';
        ctx.fillRect(bx - 6, by - s * hgt, 12, s * hgt); ink(ctx, 1.3);
        ctx.fillStyle = '#c4b69c';
        ctx.fillRect(bx - 8, by - s * hgt - 5, 16, 6); ink(ctx, 1.2);
        ctx.strokeStyle = 'rgba(80,68,50,0.6)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(bx - 2, by - s * hgt + 4);
        ctx.lineTo(bx - 2, by - 3);
        ctx.moveTo(bx + 3, by - s * hgt + 4);
        ctx.lineTo(bx + 3, by - 3);
        ctx.stroke();
      }
      ctx.save();
      ctx.translate(cx, py + s * 0.8);
      ctx.rotate(0.16);
      ctx.fillStyle = '#a3967c';
      ctx.fillRect(-18, -5, 36, 10); ink(ctx, 1.2);
      ctx.restore();
      break;
    }
    case 's':
    case 'S': {
      const tone = kind === 's' ? 'rgba(70,56,44,0.5)' : 'rgba(150,175,200,0.55)';
      ctx.strokeStyle = tone;
      ctx.lineWidth = 1.6;
      for (let i = 0; i < 3; i++) {
        const wy = py + 16 + i * 16;
        ctx.beginPath();
        ctx.moveTo(px + 8, wy);
        ctx.quadraticCurveTo(cx, wy - 6, px + s - 8, wy);
        ctx.stroke();
      }
      if (kind === 's' && hash2(x, y, 55) > 0.45) {
        const ex = px + ((hash2(x, y, 56) * s + t * 11) % s);
        const ey = py + s * 0.75 - ((t * 16 + hash2(x, y, 57) * 36) % (s * 0.6));
        ctx.fillStyle = 'rgba(255,140,50,0.95)';
        ctx.beginPath(); ctx.arc(ex, ey, 2, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,200,110,0.5)';
        ctx.beginPath(); ctx.arc(ex, ey, 4.2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    default:
      grassTufts(ctx, ch, x, y, px, py, s);
  }
  // board grid line, kept subtle
  ctx.strokeStyle = 'rgba(30,24,18,0.16)';
  ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, s - 1, s - 1);
}

// --- unit figures -----------------------------------------------------------

function limb(ctx, x1, y1, x2, y2, width, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
  ctx.lineCap = 'butt';
}

function weaponFor(ctx, cls, hx, hy, face, t, colors) {
  const f = face;
  switch (cls) {
    case 'knight':
    case 'warlord': {
      // longsword held point-up
      limb(ctx, hx, hy, hx + f * 3, hy - 10, 4.4, '#5d452a');
      ctx.fillStyle = '#d7dee8';
      ctx.beginPath();
      ctx.moveTo(hx + f * 1, hy - 9);
      ctx.lineTo(hx + f * 6, hy - 30);
      ctx.lineTo(hx + f * 9, hy - 8);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.2);
      ctx.fillStyle = colors.trim;
      ctx.fillRect(hx - 5, hy - 10, 13, 3.4);
      break;
    }
    case 'archer':
    case 'bowman': {
      ctx.strokeStyle = '#6b4a2a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(hx + f * 2, hy - 8, 17, f > 0 ? -1.25 : Math.PI - 1.9, f > 0 ? 1.25 : Math.PI + 1.9, f < 0);
      ctx.stroke();
      const topX = hx + f * 2 + Math.cos(f > 0 ? -1.25 : Math.PI + 1.25) * 17;
      const botX = hx + f * 2 + Math.cos(f > 0 ? 1.25 : Math.PI - 1.25) * 17;
      ctx.strokeStyle = 'rgba(240,235,220,0.9)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(topX, hy - 8 - 16);
      ctx.lineTo(hx - f * 4, hy - 8);
      ctx.lineTo(botX, hy - 8 + 16);
      ctx.stroke();
      // nocked arrow
      limb(ctx, hx - f * 4, hy - 8, hx + f * 18, hy - 8, 1.8, '#c9b458');
      ctx.fillStyle = '#d7dee8';
      ctx.beginPath();
      ctx.moveTo(hx + f * 22, hy - 8);
      ctx.lineTo(hx + f * 16, hy - 11);
      ctx.lineTo(hx + f * 16, hy - 5);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'mage':
    case 'hexer': {
      limb(ctx, hx, hy + 6, hx + f * 5, hy - 26, 3.6, '#4e3423');
      const glow = 0.75 + Math.sin(t * 4) * 0.25;
      const orbColor = cls === 'mage' ? '255,140,50' : '170,110,220';
      const grad = ctx.createRadialGradient(hx + f * 6, hy - 30, 0, hx + f * 6, hy - 30, 13);
      grad.addColorStop(0, `rgba(${orbColor},${0.85 * glow})`);
      grad.addColorStop(1, `rgba(${orbColor},0)`);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(hx + f * 6, hy - 30, 13, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = cls === 'mage' ? '#ffb35c' : '#c79ae8';
      ctx.beginPath(); ctx.arc(hx + f * 6, hy - 30, 5, 0, Math.PI * 2); ctx.fill();
      ink(ctx, 1.1);
      break;
    }
    case 'cleric': {
      limb(ctx, hx, hy + 4, hx + f * 4, hy - 18, 3.6, '#6b4a2a');
      ctx.fillStyle = '#e8c85a';
      ctx.beginPath(); ctx.arc(hx + f * 5, hy - 23, 7, 0, Math.PI * 2); ctx.fill(); ink(ctx, 1.3);
      ctx.strokeStyle = '#fff3c4';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(hx + f * 5, hy - 28); ctx.lineTo(hx + f * 5, hy - 18);
      ctx.moveTo(hx + f * 5 - 4, hy - 23); ctx.lineTo(hx + f * 5 + 4, hy - 23);
      ctx.stroke();
      break;
    }
    case 'rogue': {
      for (const sgn of [1, -1]) {
        const bx = hx + f * sgn * 2, by = hy + (sgn > 0 ? 0 : 5);
        ctx.fillStyle = '#cfd8e2';
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + f * 13, by - 5);
        ctx.lineTo(bx + f * 3, by + 4);
        ctx.closePath(); ctx.fill(); ink(ctx, 1.1);
      }
      break;
    }
    case 'raider': {
      limb(ctx, hx, hy + 4, hx + f * 6, hy - 22, 4, '#5d452a');
      ctx.fillStyle = '#aeb9c6';
      ctx.beginPath();
      ctx.moveTo(hx + f * 4, hy - 26);
      ctx.quadraticCurveTo(hx + f * 19, hy - 24, hx + f * 17, hy - 10);
      ctx.quadraticCurveTo(hx + f * 10, hy - 14, hx + f * 5, hy - 12);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.3);
      break;
    }
    case 'brute': {
      limb(ctx, hx, hy + 8, hx + f * 10, hy - 26, 7, '#6b4a2a');
      ctx.fillStyle = '#7d5f3c';
      ctx.beginPath(); ctx.ellipse(hx + f * 12, hy - 30, 8, 11, f * 0.4, 0, Math.PI * 2); ctx.fill();
      ink(ctx, 1.4);
      break;
    }
    default:
      break;
  }
}

// Draw a unit figure centred at cx with feet at feetY. `scale` 1 ≈ one tile.
// opts: { dim, t, flash } — dim greys out a unit that has already acted.
export function drawUnitFigure(ctx, unit, cx, feetY, scale, t, opts = {}) {
  const colors = CLASSES[unit.cls].colors;
  const big = unit.cls === 'brute' ? 1.22 : unit.boss ? 1.12 : 1;
  const s = scale * big;
  const bob = Math.sin(t * 2.4 + unit.bobSeed) * 1.1 * s;
  const face = unit.face || 1;
  const lungeX = (unit.lunge || 0) * face * 9 * s;
  const x = cx + lungeX;
  const baseY = feetY + bob * 0.3;

  ctx.save();
  if (opts.dim) ctx.globalAlpha = 0.62;
  if (unit.fade !== undefined && unit.fade < 1) ctx.globalAlpha *= Math.max(0, unit.fade);

  // ground shadow
  ctx.fillStyle = 'rgba(20,16,10,0.32)';
  ctx.beginPath();
  ctx.ellipse(cx, feetY + 2 * s, 17 * s, 5.5 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // team ring under the feet
  ctx.strokeStyle = unit.side === 'player' ? 'rgba(90,170,255,0.95)' : 'rgba(255,90,80,0.95)';
  ctx.lineWidth = 2.4 * s;
  ctx.beginPath();
  ctx.ellipse(cx, feetY + 2 * s, 18 * s, 6 * s, 0, 0, Math.PI * 2);
  ctx.stroke();

  const hipY = baseY - 17 * s;
  const shoulderY = baseY - 36 * s;
  const headCY = baseY - 47 * s;
  const headR = 10.5 * s;

  // cloak / cape behind the body
  if (['knight', 'mage', 'cleric', 'warlord', 'hexer'].includes(unit.cls)) {
    const sway = Math.sin(t * 2 + unit.bobSeed) * 2 * s;
    ctx.fillStyle = colors.cloth;
    ctx.beginPath();
    ctx.moveTo(x - face * 4 * s, shoulderY - 2 * s);
    ctx.quadraticCurveTo(x - face * 17 * s, baseY - 22 * s, x - face * 15 * s + sway, baseY - 2 * s);
    ctx.lineTo(x + face * 2 * s, baseY - 3 * s);
    ctx.quadraticCurveTo(x - face * 6 * s, baseY - 24 * s, x + face * 5 * s, shoulderY);
    ctx.closePath(); ctx.fill(); ink(ctx, 1.3 * s);
  }
  // warlord's stolen banner on his back
  if (unit.boss && unit.cls === 'warlord') {
    limb(ctx, x - face * 9 * s, baseY - 8 * s, x - face * 11 * s, baseY - 74 * s, 2.6 * s, '#3a2e20');
    const wave = Math.sin(t * 3.2) * 2.4 * s;
    ctx.fillStyle = '#5e1f24';
    ctx.beginPath();
    ctx.moveTo(x - face * 11 * s, baseY - 74 * s);
    ctx.quadraticCurveTo(x - face * 24 * s, baseY - 70 * s + wave, x - face * 30 * s, baseY - 62 * s + wave);
    ctx.quadraticCurveTo(x - face * 22 * s, baseY - 58 * s + wave, x - face * 11 * s, baseY - 56 * s);
    ctx.closePath(); ctx.fill(); ink(ctx, 1.3 * s);
    ctx.fillStyle = '#d9b45b';
    ctx.beginPath();
    ctx.arc(x - face * 18 * s, baseY - 65 * s + wave * 0.6, 3.4 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // legs and boots
  limb(ctx, x - 4 * s, hipY, x - 6 * s, baseY - 3 * s, 6 * s, colors.cloth);
  limb(ctx, x + 4 * s, hipY, x + 7 * s, baseY - 3 * s, 6 * s, colors.cloth);
  ctx.fillStyle = '#3a2a1c';
  ctx.fillRect(x - 10 * s, baseY - 4.5 * s, 9 * s, 4.5 * s);
  ctx.fillRect(x + 3 * s, baseY - 4.5 * s, 9.5 * s, 4.5 * s);

  // torso: tunic / armour with a belt and chest trim
  ctx.fillStyle = colors.main;
  ctx.beginPath();
  ctx.moveTo(x - 10 * s, shoulderY);
  ctx.quadraticCurveTo(x, shoulderY - 4 * s, x + 10 * s, shoulderY);
  ctx.lineTo(x + 8 * s, hipY + 3 * s);
  ctx.quadraticCurveTo(x, hipY + 6 * s, x - 8 * s, hipY + 3 * s);
  ctx.closePath(); ctx.fill(); ink(ctx, 1.6 * s);
  ctx.fillStyle = colors.trim;
  ctx.fillRect(x - 8.4 * s, hipY - 1 * s, 16.8 * s, 3.6 * s);
  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.beginPath();
  ctx.ellipse(x - 3 * s, shoulderY + 8 * s, 4.5 * s, 8 * s, 0.25, 0, Math.PI * 2);
  ctx.fill();
  if (unit.cls === 'knight' || unit.cls === 'warlord') {
    // breastplate ridge + pauldron
    ctx.strokeStyle = 'rgba(240,245,250,0.55)';
    ctx.lineWidth = 1.6 * s;
    ctx.beginPath();
    ctx.moveTo(x, shoulderY + 2 * s);
    ctx.lineTo(x, hipY - 2 * s);
    ctx.stroke();
    ctx.fillStyle = '#aeb9c6';
    ctx.beginPath(); ctx.arc(x - face * 10 * s, shoulderY + 2 * s, 6 * s, 0, Math.PI * 2); ctx.fill();
    ink(ctx, 1.3 * s);
  }

  // back arm
  limb(ctx, x - face * 8 * s, shoulderY + 4 * s, x - face * 13 * s, hipY + 1 * s, 5.4 * s, colors.main);
  ctx.fillStyle = colors.skin;
  ctx.beginPath(); ctx.arc(x - face * 13 * s, hipY + 2 * s, 3.4 * s, 0, Math.PI * 2); ctx.fill();

  // knight's greatshield on the back arm
  if (unit.cls === 'knight') {
    const sx = x - face * 15 * s, sy = shoulderY + 4 * s;
    ctx.fillStyle = '#8d99aa';
    ctx.beginPath();
    ctx.moveTo(sx - 8 * s, sy);
    ctx.lineTo(sx + 8 * s, sy);
    ctx.lineTo(sx + 7 * s, sy + 18 * s);
    ctx.quadraticCurveTo(sx, sy + 27 * s, sx - 7 * s, sy + 18 * s);
    ctx.closePath(); ctx.fill(); ink(ctx, 1.6 * s);
    ctx.fillStyle = colors.main;
    ctx.beginPath();
    ctx.moveTo(sx - 5.5 * s, sy + 3 * s);
    ctx.lineTo(sx + 5.5 * s, sy + 3 * s);
    ctx.lineTo(sx + 4.8 * s, sy + 16 * s);
    ctx.quadraticCurveTo(sx, sy + 22 * s, sx - 4.8 * s, sy + 16 * s);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = colors.trim;
    ctx.beginPath(); ctx.arc(sx, sy + 10 * s, 3.6 * s, 0, Math.PI * 2); ctx.fill();
  }

  // head
  ctx.fillStyle = colors.skin;
  ctx.beginPath(); ctx.arc(x, headCY, headR, 0, Math.PI * 2); ctx.fill();
  ink(ctx, 1.5 * s);
  // eyes, looking toward facing
  ctx.fillStyle = '#241a12';
  ctx.beginPath(); ctx.arc(x + face * 3.4 * s, headCY + 0.5 * s, 1.5 * s, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(x + face * 7.6 * s, headCY + 0.5 * s, 1.3 * s, 0, Math.PI * 2); ctx.fill();
  // determined brow + mouth
  ctx.strokeStyle = '#241a12';
  ctx.lineWidth = 1.3 * s;
  ctx.beginPath();
  ctx.moveTo(x + face * 1.6 * s, headCY - 3 * s);
  ctx.lineTo(x + face * 5 * s, headCY - 2.2 * s);
  ctx.moveTo(x + face * 6.2 * s, headCY - 3 * s);
  ctx.lineTo(x + face * 9.4 * s, headCY - 2.4 * s);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x + face * 3.6 * s, headCY + 5.6 * s);
  ctx.lineTo(x + face * 7.4 * s, headCY + 5.2 * s);
  ctx.stroke();
  // cheek blush for the heroes, war-paint for raiders
  if (unit.side === 'player') {
    ctx.fillStyle = 'rgba(240,140,110,0.4)';
    ctx.beginPath(); ctx.ellipse(x - face * 4 * s, headCY + 4 * s, 3 * s, 2 * s, 0, 0, Math.PI * 2); ctx.fill();
  } else if (unit.cls === 'raider' || unit.cls === 'bowman') {
    ctx.strokeStyle = 'rgba(150,40,40,0.8)';
    ctx.lineWidth = 2 * s;
    ctx.beginPath();
    ctx.moveTo(x - face * 7 * s, headCY + 2 * s);
    ctx.lineTo(x + face * 2 * s, headCY + 5 * s);
    ctx.stroke();
  }

  // hair / headgear per class
  ctx.fillStyle = colors.hair;
  switch (unit.cls) {
    case 'knight': {
      ctx.fillStyle = '#aeb9c6';
      ctx.beginPath();
      ctx.arc(x, headCY - 1 * s, headR + 1.2 * s, Math.PI * 1.02, Math.PI * 1.98);
      ctx.lineTo(x + headR, headCY - 2 * s);
      ctx.lineTo(x - headR, headCY - 2 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.4 * s);
      // plume
      ctx.fillStyle = '#3e6fb0';
      ctx.beginPath();
      ctx.moveTo(x - 2 * s, headCY - headR - 2 * s);
      ctx.quadraticCurveTo(x - 14 * s, headCY - headR - 7 * s, x - 17 * s, headCY - headR + 4 * s);
      ctx.quadraticCurveTo(x - 8 * s, headCY - headR + 1 * s, x + 2 * s, headCY - headR - 1 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.1 * s);
      break;
    }
    case 'warlord': {
      ctx.fillStyle = '#3c3f46';
      ctx.beginPath();
      ctx.arc(x, headCY - 1 * s, headR + 1.6 * s, Math.PI * 1.0, Math.PI * 2.0);
      ctx.lineTo(x + headR, headCY - 1 * s);
      ctx.lineTo(x - headR, headCY - 1 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.4 * s);
      // horns
      ctx.fillStyle = '#e3d3ae';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + dir * headR * 0.85, headCY - headR * 0.7);
        ctx.quadraticCurveTo(x + dir * (headR + 9 * s), headCY - headR - 4 * s, x + dir * (headR + 11 * s), headCY - headR - 13 * s);
        ctx.quadraticCurveTo(x + dir * (headR + 3 * s), headCY - headR - 6 * s, x + dir * headR * 0.55, headCY - headR * 0.45);
        ctx.closePath(); ctx.fill(); ink(ctx, 1.2 * s);
      }
      ctx.fillStyle = '#d9b45b';
      ctx.fillRect(x - headR, headCY - 4 * s, headR * 2, 2.6 * s);
      break;
    }
    case 'archer': {
      ctx.beginPath();
      ctx.arc(x, headCY - 2 * s, headR + 0.6 * s, Math.PI * 0.95, Math.PI * 2.05);
      ctx.quadraticCurveTo(x + headR * 0.4, headCY - headR * 0.35, x, headCY - headR * 0.5);
      ctx.quadraticCurveTo(x - headR * 0.5, headCY - headR * 0.3, x - headR, headCY - 1 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.2 * s);
      // ponytail
      limb(ctx, x - face * 8 * s, headCY - 6 * s, x - face * 13 * s, headCY + 12 * s, 4.6 * s, colors.hair);
      // headband
      ctx.fillStyle = colors.trim;
      ctx.fillRect(x - headR, headCY - 5.4 * s, headR * 2, 3 * s);
      break;
    }
    case 'mage': {
      // pointed hat
      ctx.fillStyle = colors.cloth;
      ctx.beginPath();
      ctx.moveTo(x - headR - 4 * s, headCY - 4 * s);
      ctx.quadraticCurveTo(x - 2 * s, headCY - headR - 16 * s, x + 7 * s, headCY - headR - 21 * s);
      ctx.quadraticCurveTo(x + 4 * s, headCY - headR - 8 * s, x + headR + 4 * s, headCY - 4 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.4 * s);
      ctx.fillStyle = colors.trim;
      ctx.fillRect(x - headR - 3 * s, headCY - 7 * s, (headR + 3 * s) * 2, 3.4 * s);
      // fringe
      ctx.fillStyle = colors.hair;
      ctx.beginPath();
      ctx.arc(x, headCY - 3 * s, headR * 0.92, Math.PI * 1.08, Math.PI * 1.92);
      ctx.quadraticCurveTo(x, headCY - headR * 0.55, x - headR * 0.9, headCY - 3 * s);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'cleric': {
      ctx.beginPath();
      ctx.arc(x, headCY - 1 * s, headR + 0.8 * s, Math.PI * 0.9, Math.PI * 2.1);
      ctx.lineTo(x + headR * 0.95, headCY + 9 * s);
      ctx.quadraticCurveTo(x + headR * 0.55, headCY + 2 * s, x + headR * 0.7, headCY - 4 * s);
      ctx.quadraticCurveTo(x, headCY - headR * 0.62, x - headR * 0.7, headCY - 4 * s);
      ctx.quadraticCurveTo(x - headR * 0.55, headCY + 2 * s, x - headR * 0.95, headCY + 9 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.2 * s);
      // dawn circlet
      ctx.strokeStyle = '#e8c85a';
      ctx.lineWidth = 2.2 * s;
      ctx.beginPath();
      ctx.arc(x, headCY - 3 * s, headR * 0.94, Math.PI * 1.12, Math.PI * 1.88);
      ctx.stroke();
      ctx.fillStyle = '#f2d16b';
      ctx.beginPath(); ctx.arc(x, headCY - headR - 1 * s, 2.8 * s, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'rogue':
    case 'hexer': {
      // hood
      ctx.fillStyle = colors.cloth;
      ctx.beginPath();
      ctx.arc(x - face * 1 * s, headCY - 1 * s, headR + 3.4 * s, Math.PI * 0.78, Math.PI * 2.14);
      ctx.quadraticCurveTo(x + headR * 0.7, headCY + 8 * s, x + 2 * s, headCY + 11 * s);
      ctx.lineTo(x - headR - 2 * s, headCY + 8 * s);
      ctx.closePath(); ctx.fill(); ink(ctx, 1.4 * s);
      // re-draw the face inside the hood opening
      ctx.fillStyle = colors.skin;
      ctx.beginPath(); ctx.arc(x + face * 2 * s, headCY + 1 * s, headR * 0.8, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#241a12';
      ctx.beginPath(); ctx.arc(x + face * 5 * s, headCY + 1 * s, 1.5 * s, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(x + face * 8.6 * s, headCY + 1 * s, 1.3 * s, 0, Math.PI * 2); ctx.fill();
      if (unit.cls === 'rogue') {
        // face scarf
        ctx.fillStyle = colors.trim;
        ctx.beginPath();
        ctx.ellipse(x + face * 3 * s, headCY + 7 * s, 7.6 * s, 3.6 * s, 0, 0, Math.PI * 2);
        ctx.fill(); ink(ctx, 1.1 * s);
      }
      break;
    }
    case 'brute': {
      ctx.beginPath();
      ctx.arc(x, headCY - 3 * s, headR * 0.9, Math.PI * 1.05, Math.PI * 1.95);
      ctx.quadraticCurveTo(x, headCY - headR * 0.5, x - headR * 0.85, headCY - 3 * s);
      ctx.closePath(); ctx.fill();
      // tusks
      ctx.fillStyle = '#e8e0c8';
      for (const dir of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + face * 4 * s + dir * 4.6 * s, headCY + 7 * s);
        ctx.lineTo(x + face * 4 * s + dir * 5.6 * s, headCY + 1.5 * s);
        ctx.lineTo(x + face * 4 * s + dir * 7.4 * s, headCY + 7 * s);
        ctx.closePath(); ctx.fill(); ink(ctx, 1 * s);
      }
      break;
    }
    default: {
      // raiders & bowmen: wild hair
      ctx.beginPath();
      ctx.arc(x, headCY - 2 * s, headR + 0.8 * s, Math.PI * 0.92, Math.PI * 2.08);
      for (let i = 0; i < 5; i++) {
        const hx = x + headR - i * (headR * 2 / 5);
        ctx.lineTo(hx - headR / 5, headCY - headR * 0.28 - (i % 2) * 2.4 * s);
        ctx.lineTo(hx - headR * 2 / 5, headCY - 4 * s);
      }
      ctx.closePath(); ctx.fill(); ink(ctx, 1.2 * s);
      if (unit.cls === 'raider') {
        ctx.strokeStyle = '#8d99aa';
        ctx.lineWidth = 3 * s;
        ctx.beginPath();
        ctx.arc(x, headCY - 3.4 * s, headR * 0.96, Math.PI * 1.1, Math.PI * 1.9);
        ctx.stroke();
      }
    }
  }

  // front arm + weapon
  const handX = x + face * 12 * s;
  const handY = shoulderY + 13 * s;
  limb(ctx, x + face * 8 * s, shoulderY + 4 * s, handX, handY, 5.6 * s, colors.main);
  ctx.fillStyle = colors.skin;
  ctx.beginPath(); ctx.arc(handX, handY, 3.6 * s, 0, Math.PI * 2); ctx.fill();
  weaponFor(ctx, unit.cls, handX, handY, face, t, colors);

  // quiver for archers
  if (unit.cls === 'archer' || unit.cls === 'bowman') {
    ctx.save();
    ctx.translate(x - face * 9 * s, shoulderY + 8 * s);
    ctx.rotate(face * 0.5);
    ctx.fillStyle = '#6b4a2a';
    ctx.fillRect(-3.4 * s, -4 * s, 6.8 * s, 17 * s);
    ink(ctx, 1.1 * s);
    ctx.strokeStyle = '#c9b458';
    ctx.lineWidth = 1.6 * s;
    for (const ox of [-2, 0.5, 3]) {
      ctx.beginPath();
      ctx.moveTo(ox * s, -4 * s);
      ctx.lineTo(ox * s, -11 * s);
      ctx.stroke();
    }
    ctx.restore();
  }

  // hit flash: a red wash over the figure's silhouette area
  if (unit.flash > 0) {
    ctx.fillStyle = `rgba(255,70,50,${Math.min(0.45, unit.flash * 0.6)})`;
    ctx.beginPath();
    ctx.ellipse(x, baseY - 30 * s, 17 * s, 31 * s, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// A bigger bust portrait for the side panel, reusing the figure painter.
export function drawPortrait(ctx, unit, x, y, w, h, t) {
  const colors = CLASSES[unit.cls].colors;
  const grad = ctx.createLinearGradient(x, y, x, y + h);
  grad.addColorStop(0, unit.side === 'player' ? '#2c4258' : '#4a2a2e');
  grad.addColorStop(1, '#1c1a20');
  ctx.fillStyle = grad;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fill();
  // halo disc behind the head
  ctx.fillStyle = colors.trim + '33';
  ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.42, h * 0.34, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = colors.trim + '88';
  ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x + w / 2, y + h * 0.42, h * 0.34, 0, Math.PI * 2); ctx.stroke();
  ctx.save();
  roundRect(ctx, x, y, w, h, 8);
  ctx.clip();
  const ghost = { ...unit, flash: 0, lunge: 0, fade: 1 };
  drawUnitFigure(ctx, ghost, x + w / 2, y + h + h * 0.16, h / 62, t, {});
  ctx.restore();
  ctx.strokeStyle = 'rgba(217,180,91,0.65)';
  ctx.lineWidth = 1.6;
  roundRect(ctx, x, y, w, h, 8);
  ctx.stroke();
}
