import { BLOCKS, isOpaqueCube } from '../../../shared/src/blocks.ts';
import type { GetBlock } from '../game/player.ts';

export const ATLAS_COLS = 8;
// blocks whose faces differ get a second tile after the normal ones
export const EXTRA = BLOCKS.filter((b) => / (turf|trunk)$/.test(b.name)).map((b) => b.id);
export const TILES = BLOCKS.length + EXTRA.length;
export const ATLAS_ROWS = Math.ceil(TILES / ATLAS_COLS);
const LOAM = BLOCKS.findIndex((b) => b.name === 'loam');

export function tileFor(id: number, dy: number): number {
  if (BLOCKS[id].shape === 'liquid') return BLOCKS.findIndex((b) => b.name === 'water');
  const i = EXTRA.indexOf(id);
  if (i < 0) return id;
  if (BLOCKS[id].name.endsWith('trunk')) return dy ? BLOCKS.length + i : id;
  return dy > 0 ? id : dy < 0 ? LOAM : BLOCKS.length + i;
}
export interface Geometry { positions: number[]; uvs: number[]; colors: number[]; indices: number[] }

// neighbour direction, base shade (the sun does the shading), four corners (counter-clockwise from outside)
const FACES: [number[], number, number[][]][] = [
  [[1, 0, 0], 1, [[1,0,1],[1,0,0],[1,1,0],[1,1,1]]],
  [[-1, 0, 0], 1, [[0,0,0],[0,0,1],[0,1,1],[0,1,0]]],
  [[0, 1, 0], 1, [[0,1,1],[1,1,1],[1,1,0],[0,1,0]]],
  [[0, -1, 0], 1, [[0,0,0],[1,0,0],[1,0,1],[0,0,1]]],
  [[0, 0, 1], 1, [[0,0,1],[1,0,1],[1,1,1],[0,1,1]]],
  [[0, 0, -1], 1, [[1,0,0],[0,0,0],[0,1,0],[1,1,0]]],
];
const CROSS = [[[0,0,0],[1,0,1],[1,1,1],[0,1,0]], [[1,0,0],[0,0,1],[0,1,1],[1,1,0]]];
const QUAD_UV = [[0, 0], [1, 0], [1, 1], [0, 1]];

function quad(g: Geometry, tile: number, at: number[], corners: number[][], height: number | number[], shade: number, side: boolean, lv: number[] | number[][], ao = [1, 1, 1, 1]) {
  const start = g.positions.length / 3;
  const col = tile % ATLAS_COLS, row = Math.floor(tile / ATLAS_COLS), inset = 0.01;
  corners.forEach((c, i) => {
    const h = Array.isArray(height) ? height[i] : height;
    // one level for the whole face, or one per corner
    const [day, lamp] = (Array.isArray(lv[0]) ? lv[i] : lv) as number[];
    g.positions.push(at[0] + c[0], at[1] + c[1] * h, at[2] + c[2]);
    const u = Math.min(Math.max(QUAD_UV[i][0], inset), 1 - inset);
    const v = Math.min(Math.max(QUAD_UV[i][1] * (side ? h : 1), inset), 1 - inset);
    g.uvs.push((col + u) / ATLAS_COLS, 1 - (row + 1 - v) / ATLAS_ROWS);
    g.colors.push(shade * ao[i] * day, shade * ao[i] * lamp, 0);
  });
  // split along the other diagonal when needed, so shadows look even
  const order = ao[0] + ao[2] < ao[1] + ao[3] ? [1, 2, 3, 1, 3, 0] : [0, 1, 2, 0, 2, 3];
  g.indices.push(...order.map((i) => start + i));
}

/** Ambient occlusion: darken a corner by how many solid blocks crowd it. */
function occlusion(get: GetBlock, at: number[], d: number[], corners: number[][]): number[] {
  const [a, b] = [0, 1, 2].filter((i) => !d[i]);
  return corners.map((c) => {
    const solid = (da: number, db: number) => {
      const p = [at[0] + d[0], at[1] + d[1], at[2] + d[2]];
      p[a] += da;
      p[b] += db;
      return Number(isOpaqueCube(get(p[0], p[1], p[2])));
    };
    const u = c[a] * 2 - 1, v = c[b] * 2 - 1;
    const s1 = solid(u, 0), s2 = solid(0, v);
    return [0.42, 0.6, 0.78, 1][s1 && s2 ? 0 : 3 - s1 - s2 - solid(u, v)];
  });
}

/** Averages the open cells around each corner, so light fades without block-shaped steps. */
function smooth(get: GetBlock, lit: (x: number, y: number, z: number) => number[], at: number[], d: number[], corners: number[][]) {
  const [a, b] = [0, 1, 2].filter((i) => !d[i]);
  return corners.map((c) => {
    let day = 0, lamp = 0, n = 0;
    for (const du of [0, c[a] * 2 - 1]) for (const dv of [0, c[b] * 2 - 1]) {
      const p = [at[0] + d[0], at[1] + d[1], at[2] + d[2]];
      p[a] += du;
      p[b] += dv;
      if ((du || dv) && isOpaqueCube(get(p[0], p[1], p[2]))) continue;
      const [s, l] = lit(p[0], p[1], p[2]);
      day += s;
      lamp += l;
      n++;
    }
    return [day / n, lamp / n];
  });
}

/** Surface height at one corner of a water block, shared with its neighbours so the slope joins up. */
function waterHeight(get: GetBlock, x: number, y: number, z: number, dx: number, dz: number): number {
  let sum = 0, n = 0;
  for (const [a, c] of [[0, 0], [dx, 0], [0, dz], [dx, dz]]) {
    const b = BLOCKS[get(x + a, y, z + c)];
    if (b.shape === 'liquid') {
      if (b.name === 'water' || BLOCKS[get(x + a, y + 1, z + c)].shape === 'liquid') return 1;
      sum += 1 - Number(b.name.slice(5)) * 0.13;
      n++;
    } else if (b.shape === 'air' || b.shape === 'cross') {
      sum += 0.12;
      n++;
    }
  }
  return sum / n;
}

export function mesh(get: GetBlock, sx: number, sy: number, sz: number, light?: { sky: GetBlock; lamp: GetBlock }) {
  // vertex colours are linear, so square the level to keep the steps even on screen
  const lit = (x: number, y: number, z: number) => (light ? [light.sky(x, y, z) ** 2, light.lamp(x, y, z) ** 2] : [1, 1]);
  const empty = (): Geometry => ({ positions: [], uvs: [], colors: [], indices: [] });
  const solid = empty(), clear = empty();
  for (let y = 0; y < sy; y++) for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) {
    const id = get(x, y, z);
    const b = BLOCKS[id];
    if (b.shape === 'air') continue;
    if (b.shape === 'cross') {
      for (const c of CROSS) {
        quad(solid, id, [x, y, z], c, 1, 1, true, b.light ? [1, 1] : lit(x, y, z));
        quad(solid, id, [x, y, z], [c[1], c[0], c[3], c[2]], 1, 1, true, b.light ? [1, 1] : lit(x, y, z));
      }
      continue;
    }
    // lamps look like glass but are solid, or you would see one through another
    const seeThrough = b.shape === 'liquid' || (b.pattern === 'glass' && !b.light);
    const liquid = b.shape === 'liquid';
    const covered = liquid && BLOCKS[get(x, y + 1, z)].shape === 'liquid';
    for (const [d, shade, corners] of FACES) {
      const n = get(x + d[0], y + d[1], z + d[2]);
      const slabTop = b.shape === 'slab' && d[1] === 1;
      let hidden = !slabTop && (isOpaqueCube(n) || (seeThrough && n === id));
      let tall: number | number[] = b.shape === 'slab' ? 0.5 : 1;
      if (liquid) {
        // never draw a wall between two water blocks
        if (BLOCKS[n].shape === 'liquid') hidden = true;
        else if (!covered) {
          tall = corners.map((c) => waterHeight(get, x, y, z, c[0] * 2 - 1, c[2] * 2 - 1));
          if (d[1] === 1 && tall.some((h) => h < 1)) hidden = false;
        }
      }
      // leaves have gaps: keep what is behind them, and one face between two leaf blocks
      if (BLOCKS[n].pattern === 'leaf') hidden = b.pattern === 'leaf' && d[0] + d[1] + d[2] < 0;
      if (hidden) continue;
      // the water surface also needs an underside, seen when diving
      if (liquid && d[1] === 1) {
        const h = Array.isArray(tall) ? [...tall].reverse() : tall;
        quad(clear, tileFor(id, 1), [x, y, z], [...corners].reverse(), h, 1, false, lit(x, y + 1, z));
      }
      quad(seeThrough ? clear : solid, tileFor(id, d[1]), [x, y, z], corners, tall,
        b.light ? 1 : shade, d[1] === 0,
        b.light ? [1, 1] : slabTop ? lit(x, y, z)
          : b.shape === 'cube' && !seeThrough ? smooth(get, lit, [x, y, z], d, corners) : lit(x + d[0], y + d[1], z + d[2]),
        b.shape === 'cube' && !b.light && !seeThrough ? occlusion(get, [x, y, z], d, corners) : undefined);
    }
  }
  return { solid, clear };
}
