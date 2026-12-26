import { BLOCKS, blockId, type Block } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, ATLAS_ROWS, EXTRA, TILES } from './mesher.ts';

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
type Px = [color: string, tone: number, alpha: number]; // tone: -2 darkest … 2 lightest

const wrap = (v: number) => ((v % 16) + 16) % 16;

/** Small flat shapes on a jittered grid; they wrap, so blocks join up. */
function dabs(x: number, y: number, seed: number, w: number, h: number): number {
  let tone = 0;
  for (let i = 0; i < 16; i++) {
    const r = (k: number) => hash(i, k, seed);
    const left = (i % 4) * 4 + Math.floor(r(1) * 3), top = (i >> 2) * 4 + Math.floor(r(2) * 3);
    const width = w - Math.floor(r(3) * 2), height = h - Math.floor(r(4) * 2);
    if (wrap(x - left) < width && wrap(y - top) < Math.max(1, height)) tone = r(5) < 0.55 ? -1 : 1;
  }
  return tone;
}

/** Rounded stones or leaf clumps, lit from the top left. */
function pebbles(x: number, y: number, seed: number): number {
  let best = 99, second = 99, lit = 0, shade = 0;
  for (let i = 0; i < 16; i++) {
    let dx = wrap(x - ((i % 4) * 4 + hash(i, 1, seed) * 4)), dy = wrap(y - ((i >> 2) * 4 + hash(i, 2, seed) * 4));
    if (dx > 8) dx -= 16;
    if (dy > 8) dy -= 16;
    const d = Math.hypot(dx, dy);
    if (d < best) { second = best; best = d; lit = dx + dy; shade = hash(i, 3, seed) < 0.5 ? 0 : -1; }
    else if (d < second) second = d;
  }
  return second - best < 0.8 ? -2 : shade + (lit < -1.5 ? 1 : 0);
}

function plant(b: Block, x: number, y: number): Px {
  const hole: Px = [b.color, 0, 0], green = '#5b9447';
  if (b.name === 'tuftgrass' || b.name === 'reeds') {
    const reeds = b.name === 'reeds';
    for (const base of [2, 5, 8, 11, 13]) {
      const top = (reeds ? 1 : 6) + Math.floor(hash(base, 1, b.id) * 5);
      const lean = reeds ? 0 : Math.round((hash(base, 2, b.id) - 0.5) * ((15 - y) / 3));
      if (x === base + lean && y >= top)
        return [reeds && y < top + 3 ? '#8a5a36' : b.color, y < 9 ? 1 : y < 13 ? 0 : -1, 1];
    }
    return hole;
  }
  if (b.name === 'glowcap') {
    if (y >= 6 && y <= 9 && Math.abs(x - 7.5) < (y - 4) * 1.3) return [b.color, y === 9 ? -1 : x < 7 && y < 8 ? 2 : 0, 1];
    return y > 9 && Math.abs(x - 7.5) < 1.5 ? ['#e8e2c8', x < 8 ? 1 : -1, 1] : hole;
  }
  const d = Math.abs(x - 7.5) + Math.abs(y - 5);
  if (d < 4.5) return d < 1.5 ? ['#ffe58a', 1, 1] : [b.color, x + y < 12 ? 1 : -1, 1];
  const leaf = y >= 11 && y <= 12 && Math.abs(x - 7.5) < 3.5;
  return leaf || ((x === 7 || x === 8) && y > 7) ? [green, x < 8 ? 1 : -1, 1] : hole;
}

function paint(b: Block, x: number, y: number): Px {
  const c = b.color, s = b.id, edge = Math.min(x, y, 15 - x, 15 - y), stone = '#6b7280';
  if (b.shape === 'liquid') return [c, dabs(x, y, s, 5, 1) > 0 ? 1 : 0, 0.65];
  switch (b.pattern) {
    case 'plant': return plant(b, x, y);
    case 'brick': {
      const row = y >> 2, bx = (x + (row % 2) * 4) % 8, id = ((x + (row % 2) * 4) >> 3) % 2;
      if (y % 4 === 3 || bx === 7) return ['#c4bcae', -1, 1];
      const base = hash(id, row, s) < 0.3 ? -1 : 0;
      return [c, base + (y % 4 === 0 ? 1 : y % 4 === 2 || bx === 6 ? -1 : 0), 1];
    }
    case 'planks': {
      const row = y >> 2, joint = (row * 7 + 3) % 16;
      if (y % 4 === 3 || x === joint) return [c, -2, 1];
      if (y % 4 === 0) return [c, 1, 1];
      return [c, hash((x + row * 5) >> 2, y, s) < 0.25 ? -1 : 0, 1];
    }
    case 'bark': {
      const col = [1, 0, -2, 0, 1, -1, -2, 0, 1, -1, 0, -2, 1, 0, -1, -2][x];
      return [c, hash(x, (y + x * 3) >> 3, s) < 0.2 ? Math.max(-2, col - 1) : col, 1];
    }
    case 'leaf': return [c, pebbles(x, y, s) + (hash(x >> 1, y >> 1, s) < 0.15 ? 1 : 0), 1];
    case 'thatch': return [c, x % 3 === 0 ? -1 : hash(x, (y + x * 5) >> 2, s) < 0.35 ? 1 : 0, 1];
    case 'glass': {
      if (b.light) {
        if (edge < 2 || x === 7 || x === 8) return ['#4d3d33', edge === 0 ? -1 : 1, 1];
        return [c, Math.abs(x - (x < 8 ? 4.5 : 10.5)) + Math.abs(y - 7.5) < 4 ? 2 : 0, 1];
      }
      if (edge === 0) return [c, x === 0 || y === 0 ? 2 : 0, 0.9];
      const glint = (x + y === 6 && x > 1 && y > 1) || (x + y === 8 && x > 2 && y > 2) || (x + y === 23 && x > 9);
      return [c, glint ? 2 : 0, glint ? 0.85 : 0.18];
    }
    case 'ore': {
      if (b.light) return edge === 0 ? [c, -2, 1] : [c, Math.abs(x - 7.5) + Math.abs(y - 7.5) < 4 ? 2 : x > y ? 0 : 1, 1];
      for (const [ox, oy] of [[4, 4], [11, 5], [6, 11], [12, 12]]) {
        const d = Math.abs(x - ox) + Math.abs(y - oy) * 1.4;
        if (d <= 2.5) return [c, x + y < ox + oy ? 2 : x + y > ox + oy + 1 ? -1 : 0, 1];
        if (d <= 3.5) return [stone, -2, 1];
      }
      return [stone, dabs(x, y, s, 4, 2), 1];
    }
  }
  if (b.name === 'gravel') return [c, pebbles(x, y, s), 1];
  if (b.name === 'basalt') return [c, x % 5 === 4 ? -2 : x % 5 === 0 ? 1 : dabs(x, y, s, 2, 3), 1];
  if (b.name.startsWith('sandstone')) return [c, y === 0 || y === 6 ? 1 : y === 5 || y === 11 || y === 15 ? -1 : 0, 1];
  if (b.name === 'mossy slate' && dabs(x, y, s + 9, 5, 4) > 0) return ['#6d9455', dabs(x, y, s, 2, 1), 1];
  if (b.name.includes('slate')) return [c, dabs(x, y, s, 5, 2), 1];
  if (b.name.includes('sand') || b.name === 'snow' || b.name === 'chalk')
    return [c, hash(x, y, s) < 0.07 ? -1 : dabs(x, y, s, 3, 1) > 0 ? 1 : 0, 1];
  return [c, dabs(x, y, s, b.name.endsWith('turf') ? 2 : 3, 2), 1];
}

/** RGBA pixels of one 16x16 tile. */
export function tilePixels(tile: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(16 * 16 * 4);
  const b = BLOCKS[tile < BLOCKS.length ? tile : EXTRA[tile - BLOCKS.length]];
  const loam = BLOCKS[blockId('loam')];
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    let px: Px;
    if (tile < BLOCKS.length) px = paint(b, x, y);
    else if (b.name.endsWith('turf'))
      px = y < 3 + Math.floor(hash(x, 0, b.id) * 3) ? paint(b, x, y) : paint(loam, x, y);
    else {
      const ring = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));
      px = ring === 7 ? [b.color, x < y ? 0 : -1, 1] : ['#cfa574', ring % 2 ? -1 : 1, 1];
    }
    // shadows lean blue and highlights lean yellow, which keeps colours lively
    const [, tone, alpha] = px;
    const light = [0.68, 0.84, 1, 1.12, 1.25][Math.max(-2, Math.min(2, tone)) + 2];
    const n = parseInt(px[0].slice(1), 16);
    out.set([((n >> 16) & 255) * light + tone * 3, ((n >> 8) & 255) * light + tone * 2,
      (n & 255) * light - tone * 4, alpha * 255], (y * 16 + x) * 4);
  }
  return out;
}

export function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * 16;
  canvas.height = ATLAS_ROWS * 16;
  const ctx = canvas.getContext('2d')!;
  for (let t = 1; t < TILES; t++) {
    const image = ctx.createImageData(16, 16);
    image.data.set(tilePixels(t));
    ctx.putImageData(image, (t % ATLAS_COLS) * 16, Math.floor(t / ATLAS_COLS) * 16);
  }
  return canvas;
}
