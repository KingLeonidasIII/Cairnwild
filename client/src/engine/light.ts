import { isOpaqueCube } from '../../../shared/src/blocks.ts';
import { CHUNK, HEIGHT } from '../../../shared/src/worldgen.ts';
import type { World } from '../game/world.ts';

const SPAN = CHUNK * 3;

/** Brightness 0..1 for one chunk, in chunk-local coordinates: daylight from above plus glowing blocks. */
export function chunkLight(world: World, cx: number, cz: number) {
  const ox = (cx - 1) * CHUNK, oz = (cz - 1) * CHUNK;
  const glow = new Uint8Array(SPAN * SPAN * HEIGHT);
  const queue: number[] = [];
  const spread = (x: number, y: number, z: number, level: number) => {
    if (x < 0 || z < 0 || y < 0 || x >= SPAN || z >= SPAN || y >= HEIGHT) return;
    const i = x + SPAN * (z + SPAN * y);
    if (glow[i] >= level) return;
    glow[i] = level;
    queue.push(x, y, z, level);
  };
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
    for (const [x, y, z, level] of world.lights(cx + dx, cz + dz)) spread(x - ox, y, z - oz, level);
  for (let q = 0; q < queue.length; q += 4) {
    const [x, y, z, level] = queue.slice(q, q + 4);
    if (level < 2) continue;
    for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]])
      if (!isOpaqueCube(world.get(ox + x + a, y + b, oz + z + c))) spread(x + a, y + b, z + c, level - 1);
  }
  const tops = new Map<number, number>();
  const sky = (x: number, y: number, z: number): number => {
    const column = x + 1 + (z + 1) * (CHUNK + 2);
    let top = tops.get(column);
    if (top === undefined) tops.set(column, (top = world.top(cx * CHUNK + x, cz * CHUNK + z)));
    return y > top ? 1 : Math.max(0.3, 0.85 - (top - y) * 0.1);
  };
  const lamp = (x: number, y: number, z: number) => Math.min(1, (glow[x + CHUNK + SPAN * (z + CHUNK + SPAN * y)] ?? 0) / 14);
  return Object.assign((x: number, y: number, z: number) => Math.max(sky(x, y, z), lamp(x, y, z)), { sky, lamp });
}
