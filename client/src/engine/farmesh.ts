import { blockId } from '../../../shared/src/blocks.ts';
import { BIOMES, SEA, column } from '../../../shared/src/worldgen.ts';

export const TILE_SIZE = 128;
export type Colors = (block: number) => number[];

const chance = (x: number, z: number) => ((Math.imul(x, 374761393) ^ Math.imul(z, 668265263)) >>> 7) % 1000 / 1000;

/** One square of distant land: a single flat colour per step x step column, with simple trees. */
export function farMesh(seed: number, tx: number, tz: number, step: number, colors: Colors) {
  const positions: number[] = [], tint: number[] = [], indices: number[] = [];
  const quad = (corners: number[][], c: number[]) => {
    const start = positions.length / 3;
    for (const p of corners) { positions.push(p[0], p[1], p[2]); tint.push(c[0], c[1], c[2]); }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  /** Top and four sides of a box; a side is skipped where the neighbour is at least as high. */
  const box = (x: number, z: number, w: number, top: number, floor: number[], c: number[]) => {
    const x1 = x + w, z1 = z + w;
    quad([[x, top, z1], [x1, top, z1], [x1, top, z], [x, top, z]], c);
    if (floor[0] < top) quad([[x1, floor[0], z1], [x1, floor[0], z], [x1, top, z], [x1, top, z1]], c);
    if (floor[1] < top) quad([[x, floor[1], z], [x, floor[1], z1], [x, top, z1], [x, top, z]], c);
    if (floor[2] < top) quad([[x, floor[2], z1], [x1, floor[2], z1], [x1, top, z1], [x, top, z1]], c);
    if (floor[3] < top) quad([[x1, floor[3], z], [x, floor[3], z], [x, top, z], [x1, top, z]], c);
  };

  const n = TILE_SIZE / step, ox = tx * TILE_SIZE, oz = tz * TILE_SIZE;
  const cells: { y: number; h: number; region: keyof typeof BIOMES }[] = [];
  for (let k = -1; k <= n; k++) for (let i = -1; i <= n; i++) {
    const c = column(seed, ox + i * step + step / 2, oz + k * step + step / 2);
    cells.push({ y: c.h < SEA ? SEA + 0.9 : c.h + 1, h: c.h, region: c.region });
  }
  const cell = (i: number, k: number) => cells[i + 1 + (n + 2) * (k + 1)];

  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const { y, h, region } = cell(i, k), biome = BIOMES[region];
    const name = h < SEA ? (region === 'frost heights' ? 'ice' : 'water')
      : h <= SEA + 1 && region !== 'glimmer marsh' && region !== 'ashlands' ? 'pale sand'
      : h > 71 ? 'snow' : h > 66 ? 'slate' : biome.top;
    const x = ox + i * step, z = oz + k * step;
    box(x, z, step, y, [cell(i + 1, k).y, cell(i - 1, k).y, cell(i, k + 1).y, cell(i, k - 1).y], colors(blockId(name)));
    // forests: a few chunky crowns, only on the finer level
    if (step <= 4 && biome.tree && h > SEA + 1 && h < 64 && chance(x, z) < biome.trees * 0.4) {
      const tree = biome.tree === 'cactus' ? 'cactus' : biome.tree === 'charred' ? 'charred trunk' : `${biome.tree} leaves`;
      const thin = tree === 'cactus' || tree === 'charred trunk';
      box(x + (thin ? 1.5 : 0), z + (thin ? 1.5 : 0), thin ? 1 : 4, y + (tree === 'jungle leaves' ? 9 : 5),
        Array(4).fill(thin ? y : y + 2), colors(blockId(tree)));
    }
  }
  return { positions, tint, indices };
}
