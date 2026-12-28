import { blockId } from '../../../shared/src/blocks.ts';
import { BIOMES, SEA, column, treeIn } from '../../../shared/src/worldgen.ts';
import { tileFor } from './mesher.ts';

export const TILE_SIZE = 128;

/** One square of distant land in step x step columns. Each vertex names the texture tile it shows. */
export function farMesh(seed: number, tx: number, tz: number, step: number) {
  const positions: number[] = [], tiles: number[] = [], indices: number[] = [];
  const quad = (corners: number[][], tile: number) => {
    const start = positions.length / 3;
    for (const p of corners) { positions.push(p[0], p[1], p[2]); tiles.push(tile); }
    indices.push(start, start + 1, start + 2, start, start + 2, start + 3);
  };
  /** The four sides of a column between two heights, skipped where the neighbour hides them. */
  const sides = (x: number, z: number, w: number, top: number, floor: number[], block: number, under = block) => {
    const x1 = x + w, z1 = z + w;
    const faces = [[x1, z1, x1, z], [x, z, x, z1], [x, z1, x1, z1], [x1, z, x, z]];
    faces.forEach(([ax, az, bx, bz], i) => {
      const wall = (low: number, high: number, tile: number) =>
        low < high && quad([[ax, low, az], [bx, low, bz], [bx, high, bz], [ax, high, az]], tile);
      // like up close: the surface block on top, plain soil or stone below it
      wall(Math.max(floor[i], top - 1), top, tileFor(block, 0));
      wall(floor[i], top - 1, tileFor(under, 0));
    });
  };
  const top = (x: number, z: number, w: number, y: number, block: number) =>
    quad([[x, y, z + w], [x + w, y, z + w], [x + w, y, z], [x, y, z]], tileFor(block, 1));

  const n = TILE_SIZE / step, ox = tx * TILE_SIZE, oz = tz * TILE_SIZE;
  const cells: { y: number; h: number; region: keyof typeof BIOMES }[] = [];
  for (let k = -1; k <= n; k++) for (let i = -1; i <= n; i++) {
    const c = column(seed, ox + i * step + (step >> 1), oz + k * step + (step >> 1));
    cells.push({ y: c.h < SEA ? SEA + 1 : c.h + 1, h: c.h, region: c.region });
  }
  const cell = (i: number, k: number) => cells[i + 1 + (n + 2) * (k + 1)];

  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
    const { y, h, region } = cell(i, k), biome = BIOMES[region];
    const name = h < SEA ? (region === 'frost heights' ? 'ice' : 'water')
      : h <= SEA + 1 && region !== 'glimmer marsh' && region !== 'ashlands' ? 'pale sand'
      : h > 71 ? 'snow' : h > 66 ? 'slate' : biome.top;
    const x = ox + i * step, z = oz + k * step;
    top(x, z, step, y, blockId(name));
    sides(x, z, step, y, [cell(i + 1, k).y, cell(i - 1, k).y, cell(i, k + 1).y, cell(i, k - 1).y],
      blockId(name), blockId(h > 66 ? 'slate' : biome.under));
  }

  // the very same trees as up close; far out only a single crown for each
  for (let gx = Math.ceil(ox / 6); gx * 6 < ox + TILE_SIZE; gx++)
    for (let gz = Math.ceil(oz / 6); gz * 6 < oz + TILE_SIZE; gz++) {
      const tree = treeIn(seed, gx, gz);
      // the coarsest level keeps every other tree
      if (!tree || (step === 8 && (gx + gz) % 2)) continue;
      const { wx, wz, h, tall, crown } = tree;
      const trunk = blockId(tree.tree === 'cactus' ? 'cactus' : `${tree.tree} trunk`);
      if (step < 8) sides(wx, wz, 1, h + tall + 1, Array(4).fill(h + 1), trunk);
      if (!crown.length) { top(wx, wz, 1, h + tall + 1, trunk); continue; }
      const leaves = blockId(`${tree.tree} leaves`);
      const layers = step === 2 ? crown.map((r, layer) => [r, h + tall + 2 - layer, 1])
        : [[Math.max(...crown), h + tall + 2, crown.length]];
      for (const [r, y, depth] of layers) {
        top(wx - r, wz - r, r * 2 + 1, y, leaves);
        sides(wx - r, wz - r, r * 2 + 1, y, Array(4).fill(y - depth), leaves);
      }
    }
  return { positions, tiles, indices };
}
