import { BLOCKS, isOpaqueCube } from '../../../shared/src/blocks.ts';
import type { GetBlock } from '../game/player.ts';

export const ATLAS_COLS = 8;
// blocks whose faces differ get a second tile after the normal ones
export const EXTRA = BLOCKS.filter((b) => / (turf|trunk)$/.test(b.name)).map((b) => b.id);
export const TILES = BLOCKS.length + EXTRA.length;
export const ATLAS_ROWS = Math.ceil(TILES / ATLAS_COLS);
const LOAM = BLOCKS.findIndex((b) => b.name === 'loam');

export function tileFor(id: number, dy: number): number {
  const i = EXTRA.indexOf(id);
  if (i < 0) return id;
  if (BLOCKS[id].name.endsWith('trunk')) return dy ? BLOCKS.length + i : id;
  return dy > 0 ? id : dy < 0 ? LOAM : BLOCKS.length + i;
}
export interface Geometry { positions: number[]; uvs: number[]; colors: number[]; indices: number[] }

// neighbour direction, shade, four corners (counter-clockwise from outside)
const FACES: [number[], number, number[][]][] = [
  [[1, 0, 0], 0.8, [[1,0,1],[1,0,0],[1,1,0],[1,1,1]]],
  [[-1, 0, 0], 0.8, [[0,0,0],[0,0,1],[0,1,1],[0,1,0]]],
  [[0, 1, 0], 1, [[0,1,1],[1,1,1],[1,1,0],[0,1,0]]],
  [[0, -1, 0], 0.5, [[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],
  [[0, 0, 1], 0.65, [[0,0,1],[1,0,1],[1,1,1],[0,1,1]]],
  [[0, 0, -1], 0.65, [[1,0,0],[0,0,0],[0,1,0],[1,1,0]]],
];
const CROSS = [[[0,0,0],[1,0,1],[1,1,1],[0,1,0]], [[1,0,0],[0,0,1],[0,1,1],[1,1,0]]];
const QUAD_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

function quad(g: Geometry, tile: number, at: number[], corners: number[][], height: number, shade: number, side: boolean) {
  const start = g.positions.length / 3;
  const col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS), inset = 0.01;
  corners.forEach((c, i) => {
    g.positions.push(at[0] + c[0], at[1] + c[1] * height, at[2] + c[2]);
    const u = Math.min(Math.max(QUAD_UV[i][0], inset), 1 - inset);
    const v = Math.min(Math.max(QUAD_UV[i][1] * (side ? height : 1), inset), 1 - inset);
    g.uvs.push((col + u) / ATLAS_COLS, 1 - (row + 1 - v) / ATLAS_ROWS);
    g.colors.push(shade, shade, shade);
  });
  g.indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
}

export function mesh(get: GetBlock, sx: number, sy: number, sz: number) {
  const empty = (): Geometry => ({ positions: [], uvs: [], colors: [], indices: [] });
  const solid = empty(), clear = empty();
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const id = get(x, y, z);
    const b = BLOCKS[id];
    if (b.shape === 'air') continue;
    if (b.shape === 'cross') {
      for (const c of CROSS) {
        quad(solid, id, [x, y, z], c, 1, 1, true);
        quad(solid, id, [x, y, z], [c[1], c[0], c[3], c[2]], 1, 1, true);
      }
      continue;
    }
    const seeThrough = b.shape === 'liquid' || b.pattern === 'glass';
    for (const [d, shade, corners] of FACES) {
      const n = get(x + d[0], y + d[1], z + d[2]);
      const slabTop = b.shape === 'slab' && d[1] === 1;
      if (!slabTop && (isOpaqueCube(n) || (seeThrough && n === id))) continue;
      quad(seeThrough ? clear : solid, tileFor(id, d[1]), [x, y, z], corners, b.shape === 'slab' ? 0.5 : 1,
        b.light ? 1 : shade, d[1] === 0);
    }
  }
  return { solid, clear };
}
