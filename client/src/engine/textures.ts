import { BLOCKS, blockId, type Block } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, ATLAS_ROWS, EXTRA, TILES } from './mesher.ts';

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Smooth noise that repeats every 16 pixels, so neighbouring blocks join up. */
function noise(x: number, y: number, cell: number, seed: number): number {
  const n = 16 / cell, gx = Math.floor(x / cell), gy = Math.floor(y / cell);
  const fx = x / cell - gx, fy = y / cell - gy;
  const at = (i: number, j: number) => hash((gx + i) % n, (gy + j) % n, seed);
  const top = at(0, 0) * (1 - fx) + at(1, 0) * fx, bottom = at(0, 1) * (1 - fx) + at(1, 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

type Px = [color: string, shade: number, alpha: number];
// a few flat tones read better than continuous static
const soft = (x: number, y: number, s: number) =>
  0.86 + Math.round((noise(x, y, 4, s) * 0.7 + noise(x, y, 2, s + 7) * 0.3) * 4) * 0.07;

function plant(b: Block, x: number, y: number): Px {
  const hole: Px = [b.color, 1, 0], stemColor = '#4f7d45';
  if (b.name === 'tuftgrass' || b.name === 'reeds') {
    const reeds = b.name === 'reeds';
    for (const base of [2, 5, 8, 11, 13]) {
      const top = (reeds ? 1 : 6) + Math.floor(hash(base, 1, b.id) * 5);
      const lean = reeds ? 0 : Math.round((hash(base, 2, b.id) - 0.5) * ((15 - y) / 3));
      if (x === base + lean && y >= top) return [reeds && y < top + 3 ? '#7a5534' : b.color, 1.15 - y * 0.02, 1];
    }
    return hole;
  }
  if (b.name === 'glowcap') {
    if (y >= 6 && y <= 9 && Math.abs(x - 7.5) < (y - 4) * 1.3) return [b.color, hash(x, y, 3) < 0.15 ? 1.5 : 1, 1];
    return y > 9 && Math.abs(x - 7.5) < 1.5 ? ['#e8e2c8', 1, 1] : hole;
  }
  const d = Math.abs(x - 7.5) + Math.abs(y - 5);
  if (d < 4.5) return [d < 1.5 ? '#fff3c4' : b.color, d < 3 ? 1.1 : 0.85, 1];
  const leaf = y >= 11 && y <= 12 && Math.abs(x - 7.5) < 3.5;
  return leaf || ((x === 7 || x === 8) && y > 7) ? [stemColor, x === 7 ? 1.1 : 0.85, 1] : hole;
}

function paint(b: Block, x: number, y: number): Px {
  const c = b.color, s = b.id, edge = Math.min(x, y, 15 - x, 15 - y);
  if (b.shape === 'liquid') return [c, 0.9 + noise(x, y * 2 % 16, 4, s) * 0.25, 0.6];
  switch (b.pattern) {
    case 'plant': return plant(b, x, y);
    case 'brick': {
      const row = y >> 2, bx = (x + (row % 2) * 4) % 8;
      if (y % 4 === 3 || bx === 7) return ['#b9b2a4', 0.75, 1];
      return [c, 0.9 + hash((x + (row % 2) * 4) >> 3, row, s) * 0.2 + (y % 4 === 0 ? 0.12 : 0), 1];
    }
    case 'planks': {
      const row = y >> 2;
      if (y % 4 === 3 || x === (row * 7 + 3) % 16) return [c, 0.62, 1];
      return [c, 0.9 + noise((x >> 2) * 4, y, 2, s + row) * 0.22 + (y % 4 === 0 ? 0.08 : 0), 1];
    }
    case 'bark': return [c, 0.65 + hash(x, 0, s) * 0.4 + noise(x, y, 4, s) * 0.2, 1];
    case 'leaf': {
      const n = noise(x, y, 2, s) * 0.6 + hash(x, y, s) * 0.4;
      return [c, n < 0.35 ? 0.62 : n < 0.62 ? 0.92 : 1.15, 1];
    }
    case 'thatch': return [c, 0.7 + hash(x, (y + (x % 3) * 2) >> 2, s) * 0.5, 1];
    case 'glass': {
      if (b.light) return edge < 2 || x === 7 || x === 8 ? ['#4a3a2a', edge === 0 ? 0.8 : 1.1, 1]
        : [c, 1.25 - (Math.abs(x - 7.5) + Math.abs(y - 7.5)) * 0.03, 1];
      if (edge === 0) return [c, 1.05, 0.9];
      const glint = (x + y === 9 || x + y === 11) && x > 1 && y > 1;
      return [c, glint ? 1.3 : 1, glint ? 0.75 : 0.22];
    }
    case 'ore': {
      if (b.light) return edge === 0 ? [c, 0.7, 1] : [c, x + y < 15 === x > y ? 1.2 : 0.95, 1];
      for (const [ox, oy] of [[4, 4], [11, 6], [6, 11], [12, 12]]) {
        const d = Math.abs(x - ox) + Math.abs(y - oy);
        if (d <= 2) return [c, x + y < ox + oy ? 1.3 : 0.9, 1];
        if (d === 3) return ['#596070', 0.65, 1];
      }
      return ['#596070', soft(x, y, s), 1];
    }
    default: return [c, soft(x, y, s) * (hash(x, y, s) < 0.05 ? 0.82 : 1), 1];
  }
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
      px = ring === 7 ? [b.color, 0.8, 1] : ['#c69c6d', ring % 2 ? 0.8 : 1.05, 1];
    }
    const n = parseInt(px[0].slice(1), 16);
    out.set([((n >> 16) & 255) * px[1], ((n >> 8) & 255) * px[1], (n & 255) * px[1], px[2] * 255], (y * 16 + x) * 4);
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
