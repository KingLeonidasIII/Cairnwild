import { BLOCKS, type Block } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, ATLAS_ROWS } from './mesher.ts';

const hash = (x: number, y: number, s: number) =>
  ((Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263) ^ Math.imul(s, 2246822519)) >>> 13) % 100 / 100;

function pixel(b: Block, x: number, y: number): [string, number, number] {
  const r = hash(x, y, b.id);
  let color = b.color, shade = 0.88 + r * 0.24, alpha = 1;
  if (b.pattern === 'brick' && (y % 4 === 3 || (x + (y >> 2) * 4) % 8 === 7)) shade *= 0.6;
  if (b.pattern === 'planks' && (y % 4 === 3 || x === (y >> 2) * 5 % 16)) shade *= 0.65;
  if (b.pattern === 'bark') shade *= hash(x, 0, b.id) * 0.5 + 0.7;
  if (b.pattern === 'thatch') shade *= hash(x, y >> 3, b.id) * 0.5 + 0.75;
  if (b.pattern === 'leaf' && r < 0.25) shade *= 0.6;
  if (b.pattern === 'ore' && !b.light && hash(x >> 1, y >> 1, b.id) < 0.7) color = '#596070';
  if (b.pattern === 'glass' && x > 0 && y > 0 && x < 15 && y < 15) alpha = b.light ? 1 : x === y ? 0.8 : 0.35;
  if (b.shape === 'liquid') alpha = 0.6;
  if (b.pattern === 'plant') {
    const stem = (x === 4 || x === 8 || x === 11) && y > 4 + (x % 5);
    const head = Math.abs(x - 8) + Math.abs(y - 5) < 4;
    alpha = stem || head ? 1 : 0;
  }
  return [color, shade, alpha];
}

export function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * 16;
  canvas.height = ATLAS_ROWS * 16;
  const ctx = canvas.getContext('2d')!;
  for (const b of BLOCKS.slice(1))
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) {
        const [color, shade, alpha] = pixel(b, x, y);
        const n = parseInt(color.slice(1), 16);
        const ch = (s: number) => Math.min(255, Math.round(((n >> s) & 255) * shade));
        ctx.fillStyle = `rgba(${ch(16)},${ch(8)},${ch(0)},${alpha})`;
        ctx.fillRect((b.id % ATLAS_COLS) * 16 + x, Math.floor(b.id / ATLAS_COLS) * 16 + y, 1, 1);
      }
  return canvas;
}
