import { BLOCKS, isOpaqueCube } from '../../../shared/src/blocks.ts';
import { CHUNK, HEIGHT } from '../../../shared/src/worldgen.ts';
import type { World } from '../game/world.ts';

const SPAN = CHUNK * 3;
const SIDES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
// leaves never darken anything here: the sun's moving shadows do that
const stopsSky = BLOCKS.map((b) => isOpaqueCube(b.id) && !b.name.endsWith('leaves'));

// an edit replaces a chunk's light list, so it doubles as the key for this cache
const roofs = new WeakMap<object, Int16Array>();
function chunkRoofs(world: World, cx: number, cz: number) {
  const key = world.lights(cx, cz);
  let tops = roofs.get(key);
  if (!tops) {
    tops = new Int16Array(CHUNK * CHUNK);
    for (let x = 0; x < CHUNK; x++) for (let z = 0; z < CHUNK; z++) {
      let y = HEIGHT - 1;
      while (y > 0 && !stopsSky[world.get(cx * CHUNK + x, y, cz * CHUNK + z)]) y--;
      tops[x + CHUNK * z] = y;
    }
    roofs.set(key, tops);
  }
  return tops;
}

/** Brightness 0..1 for one chunk, in chunk-local coordinates: soft daylight plus glowing blocks. */
export function chunkLight(world: World, cx: number, cz: number) {
  const ox = (cx - 1) * CHUNK, oz = (cz - 1) * CHUNK;
  const at = (x: number, y: number, z: number) => x + SPAN * (z + SPAN * y);
  const inside = (x: number, y: number, z: number) => x >= 0 && z >= 0 && y >= 0 && x < SPAN && z < SPAN && y < HEIGHT;

  /** Spreads light outwards, losing one level per block. */
  function flood(queue: number[], passes: (id: number) => boolean, grid: Uint8Array) {
    for (let q = 0; q < queue.length; q += 4) {
      const x = queue[q], y = queue[q + 1], z = queue[q + 2], level = queue[q + 3];
      if (level < 2) continue;
      for (const [a, b, c] of SIDES) {
        const nx = x + a, ny = y + b, nz = z + c;
        if (!inside(nx, ny, nz) || grid[at(nx, ny, nz)] >= level - 1 || !passes(world.get(ox + nx, ny, oz + nz))) continue;
        grid[at(nx, ny, nz)] = level - 1;
        queue.push(nx, ny, nz, level - 1);
      }
    }
  }

  const glow = new Uint8Array(SPAN * SPAN * HEIGHT);
  const lamps: number[] = [];
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
    for (const [x, y, z, level] of world.lights(cx + dx, cz + dz)) {
      glow[at(x - ox, y, z - oz)] = level;
      lamps.push(x - ox, y, z - oz, level);
    }
  flood(lamps, (id) => !isOpaqueCube(id), glow);

  // the highest roof block in every column; everything above it sees the sky
  const tops = new Int16Array(SPAN * SPAN);
  for (let dx = 0; dx < 3; dx++) for (let dz = 0; dz < 3; dz++) {
    const part = chunkRoofs(world, cx + dx - 1, cz + dz - 1);
    for (let x = 0; x < CHUNK; x++) for (let z = 0; z < CHUNK; z++)
      tops[dx * CHUNK + x + SPAN * (dz * CHUNK + z)] = part[x + CHUNK * z];
  }
  // daylight creeps sideways under overhangs from the open cells next to them
  const day = new Uint8Array(SPAN * SPAN * HEIGHT);
  const open: number[] = [];
  for (let x = 0; x < SPAN; x++) for (let z = 0; z < SPAN; z++) {
    let highest = 0;
    for (const [a, , c] of SIDES)
      if ((a || c) && inside(x + a, 0, z + c)) highest = Math.max(highest, tops[x + a + SPAN * (z + c)]);
    for (let y = tops[x + SPAN * z] + 1; y < highest; y++) open.push(x, y, z, 15);
  }
  flood(open, (id) => !stopsSky[id], day);

  const sky = (x: number, y: number, z: number) => {
    const gx = x + CHUNK, gz = z + CHUNK;
    return y > tops[gx + SPAN * gz] ? 1 : Math.max(0.2, (day[at(gx, y, gz)] ?? 15) / 15);
  };
  const lamp = (x: number, y: number, z: number) => Math.min(1, (glow[at(x + CHUNK, y, z + CHUNK)] ?? 0) / 14);
  return Object.assign((x: number, y: number, z: number) => Math.max(sky(x, y, z), lamp(x, y, z)), { sky, lamp });
}
