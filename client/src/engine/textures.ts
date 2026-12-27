import { BLOCKS, blockId, type Block } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, ATLAS_ROWS, EXTRA, TILES } from './mesher.ts';

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
type Px = [color: string, tone: number, alpha: number]; // tone: -2 darkest … 2 lightest

const wrap = (v: number) => ((v % 16) + 16) % 16;
const clamp = (t: number) => Math.max(-2, Math.min(2, t));

/** Fine grain: mostly gentle steps, in short horizontal runs. */
function fine(x: number, y: number, seed: number): number {
  const r = hash(x, y, seed) * 0.55 + hash(wrap(x + (y % 3)) >> 1, y, seed + 11) * 0.45;
  return r < 0.2 ? -1 : r > 0.8 ? 1 : r > 0.5 ? 0.4 : -0.3;
}

/** Rounded cobbles with dark gaps, lit from the top left. Tiles. */
function cobble(x: number, y: number, seed: number): number {
  let best = 99, second = 99, lit = 0, id = 0;
  for (let i = 0; i < 12; i++) {
    let dx = wrap(x - ((i % 3) * 5.33 + ((i / 3) % 2 | 0) * 2.6 + hash(i, 1, seed) * 2.5));
    let dy = wrap(y - (Math.floor(i / 3) * 4 + hash(i, 2, seed) * 2));
    if (dx > 8) dx -= 16;
    if (dy > 8) dy -= 16;
    const d = Math.hypot(dx * 0.85, dy);
    if (d < best) { second = best; best = d; lit = dx + dy; id = i; }
    else if (d < second) second = d;
  }
  if (second - best < 0.75) return -2;
  const stone = hash(id, 3, seed) < 0.4 ? -0.5 : 0.3;
  return clamp(stone + (lit < -1.5 ? 1 : lit > 2 ? -0.8 : 0) + fine(x, y, seed) * 0.4);
}

function plant(b: Block, x: number, y: number): Px {
  const hole: Px = [b.color, 0, 0], green = '#5b9447';
  if (b.name.endsWith('grass') || b.name === 'reeds') {
    const reeds = b.name === 'reeds';
    for (const base of [2, 5, 8, 11, 13]) {
      const top = (reeds ? 1 : 6) + Math.floor(hash(base, 1, b.id) * 5);
      const lean = reeds ? 0 : Math.round((hash(base, 2, b.id) - 0.5) * ((15 - y) / 3));
      if (x === base + lean && y >= top)
        return [reeds && y < top + 3 ? '#8a5a36' : b.color, y < 9 ? 1 : y < 13 ? 0 : -1, 1];
    }
    return hole;
  }
  if (b.name.endsWith('crystal')) {
    for (const [cx, top, w] of [[4, 7, 2], [8, 2, 2.6], [12, 9, 1.6]])
      if (y >= top && Math.abs(x - cx) <= Math.min(w, (y - top) * 0.7)) return [b.color, x < cx ? 2 : 0, 1];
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
  const c = b.color, s = b.id, edge = Math.min(x, y, 15 - x, 15 - y), stone = '#77797d';
  if (b.shape === 'liquid') return [c, fine(x >> 2, y, s), 0.65];
  switch (b.pattern) {
    case 'plant': return plant(b, x, y);
    case 'brick': {
      // slate bricks are big dressed blocks; clay bricks are small
      const big = b.name.startsWith('slate'), h = big ? 8 : 4;
      const row = Math.floor(y / h), bx = (x + (row % 2) * (big ? 8 : 4)) % (big ? 16 : 8);
      if (y % h === h - 1 || bx === (big ? 15 : 7)) return big ? [c, -2, 1] : ['#b7aa9d', fine(x, y, s), 1];
      const own = hash(((x + (row % 2) * 4) >> 3) % 2, row, s) - 0.5;
      const bevel = y % h === 0 || bx === 0 ? 1 : y % h === h - 2 ? -0.8 : 0;
      return [c, clamp(own + bevel + fine(x, y, s) * 0.7), 1];
    }
    case 'planks': {
      const row = y >> 2, joint = (row * 7 + 3) % 16;
      if (y % 4 === 3) return [c, -2, 1];
      if (x === joint) return [c, -1.3, 1];
      const run = hash(wrap(x + row * 5) >> 2, y, s) - 0.5;
      return [c, clamp(run * 1.6 + (y % 4 === 0 ? 0.6 : 0) + (hash(row, 0, s) - 0.5)), 1];
    }
    case 'bark': {
      if (b.name.startsWith('silverbark')) {
        const mark = hash((x + y * 5 % 16) >> 2, y >> 1, s) < 0.13 && y % 2 === 0;
        return mark ? ['#4a4743', fine(x, y, s), 1] : [c, fine(x, y, s) * 0.6 + 0.4, 1];
      }
      const wx = wrap(x + (noiseStep(y, s) - 1));
      const ridge = [0.8, 0, -1.6, 0.3, 1, -0.4, -1.8, 0, 0.8, -0.2, -1.5, 0.4, 1, 0, -0.6, -1.7][wx];
      return [c, clamp(ridge + fine(x, y, s) * 0.5), 1];
    }
    case 'leaf': return [c, clamp(cobble(x, y, s) * 0.5 + fine(x, y, s)), 1];
    case 'thatch': return [c, clamp(fine(y, x, s) + (y % 8 === 7 ? -1.5 : 0)), 1];
    case 'glass': {
      if (b.light) {
        if (edge < 2 || x === 7 || x === 8) return ['#54463a', edge === 0 ? -1 : fine(x, y, s), 1];
        return [c, Math.abs(x - (x < 8 ? 4.5 : 10.5)) + Math.abs(y - 7.5) < 4 ? 2 : 0.4, 1];
      }
      if (edge === 0) return [c, x === 0 || y === 0 ? 1.5 : 0, 0.85];
      const glint = (x + y === 7 && x > 1 && y > 1) || (x + y === 23 && x > 9);
      return [c, glint ? 2 : 0, glint ? 0.75 : 0.16];
    }
    case 'ore': {
      if (b.light) return edge === 0 ? [c, -2, 1] : [c, Math.abs(x - 7.5) + Math.abs(y - 7.5) < 4 ? 1.5 : fine(x, y, s), 1];
      for (const [ox, oy] of [[4, 4], [11, 5], [6, 11], [12, 12]]) {
        const d = Math.abs(x - ox) + Math.abs(y - oy) * 1.4;
        if (d <= 2.5) return [c, x + y < ox + oy ? 1.5 : x + y > ox + oy + 1 ? -1 : 0, 1];
        if (d <= 3.5) return [stone, -1.3, 1];
      }
      return [stone, fine(x, y, s), 1];
    }
  }
  if (b.name === 'gravel') return [c, cobble(x, y, s), 1];
  if (b.name === 'mossy slate') {
    const t = cobble(x, y, s), moss = hash(x >> 1, y >> 1, s) < (t < -1 ? 0.55 : 0.18) && hash(x, y, s + 2) < 0.85;
    return [moss ? '#788a50' : stone, moss ? fine(x, y, s) : t, 1];
  }
  if (b.name.startsWith('slate') || b.name === 'basalt') return [c, fine(x, y, s), 1];
  if (b.name.startsWith('sandstone'))
    return [c, y === 0 ? 1 : y === 5 || y === 11 || y === 15 ? -1 : fine(x, y, s) * 0.6, 1];
  if (b.name === 'snow' || b.name === 'chalk') return [c, fine(x, y, s) * 0.45, 1];
  // soil, sand and turf: speckled, with a few pale grits in the soil
  if ((b.name === 'loam' || b.name === 'clay') && hash(x, y, s + 4) < 0.05) return ['#b9a38c', fine(x, y, s), 1];
  const wild = hash(x, y, s + 9);
  return [c, clamp(fine(x, y, s) + (wild < 0.1 ? -1 : wild > 0.92 ? 0.8 : 0)), 1];
}

const noiseStep = (y: number, seed: number) => Math.floor(hash(y >> 2, 0, seed) * 3);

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
    // muted colours: pull each one a little toward grey, then step it gently
    const [, tone, alpha] = px;
    const n = parseInt(px[0].slice(1), 16);
    const rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    const grey = rgb[0] * 0.3 + rgb[1] * 0.6 + rgb[2] * 0.1;
    const keep = b.light || b.pattern === 'plant' ? 1 : b.name.includes('slate') && b.name !== 'mossy slate' ? 0.4 : 0.82;
    const [r, g, bl] = rgb.map((v) => (grey + (v - grey) * keep) * (1 + tone * 0.11));
    out.set([r + tone * 2, g + tone, bl - tone, alpha * 255], (y * 16 + x) * 4);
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
