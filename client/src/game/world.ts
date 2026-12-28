import { BLOCKS, blockId, isOpaqueCube } from '../../../shared/src/blocks.ts';
import { CHUNK, HEIGHT, SEA, column, generateChunk } from '../../../shared/src/worldgen.ts';

export type Cell = [number, number, number];
interface Chunk { data: Uint8Array; lights: [number, number, number, number][] }

export function createWorld(seed: number) {
  const chunks = new Map<string, Chunk>();
  // only the player's changes are stored; everything else regrows from the seed
  const edits = new Map<string, Map<number, number>>();
  const bedrock = blockId('basalt');
  const index = (x: number, y: number, z: number) => x + CHUNK * (z + CHUNK * y);

  function findLights(cx: number, cz: number, data: Uint8Array): Chunk['lights'] {
    const lights: Chunk['lights'] = [];
    for (let i = 0; i < data.length; i++) {
      const level = BLOCKS[data[i]].light;
      if (level) lights.push([cx * CHUNK + (i % CHUNK), Math.floor(i / CHUNK / CHUNK), cz * CHUNK + (Math.floor(i / CHUNK) % CHUNK), level]);
    }
    return lights;
  }
  function chunk(cx: number, cz: number): Chunk {
    const key = `${cx},${cz}`;
    let c = chunks.get(key);
    if (!c) {
      const data = generateChunk(seed, cx, cz);
      edits.get(key)?.forEach((id, i) => { data[i] = id; });
      chunks.set(key, (c = { data, lights: findLights(cx, cz, data) }));
    }
    return c;
  }
  // most lookups hit the same chunk as the one before, so remember it
  let lastX = NaN, lastZ = NaN, last: Uint8Array;
  function get(x: number, y: number, z: number): number {
    if (y < 0) return bedrock;
    if (y >= HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
    if (cx !== lastX || cz !== lastZ) {
      last = chunk(cx, cz).data;
      lastX = cx;
      lastZ = cz;
    }
    return last[index(x - cx * CHUNK, y, z - cz * CHUNK)];
  }
  let watcher: ((x: number, y: number, z: number, id: number) => void) | undefined;
  function set(x: number, y: number, z: number, id: number) {
    if (y < 1 || y >= HEIGHT) return;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), key = `${cx},${cz}`;
    const c = chunk(cx, cz), i = index(x - cx * CHUNK, y, z - cz * CHUNK);
    const glows = BLOCKS[id].light || BLOCKS[c.data[i]].light;
    c.data[i] = id;
    watcher?.(x, y, z, id);
    if (!edits.has(key)) edits.set(key, new Map());
    edits.get(key)!.set(i, id);
    // a new array tells the lighting cache that this chunk changed
    c.lights = glows ? findLights(cx, cz, c.data) : c.lights.slice();
  }
  /** First dry column walking east from the origin. */
  function spawn() {
    let x = 0;
    while (x < 4000 && column(seed, x, 0).h <= SEA + 1) x += 4;
    return { x: x + 0.5, y: column(seed, x, 0).h + 1, z: 0.5 };
  }
  /** Forget far chunks to save memory. */
  function prune(cx: number, cz: number, radius: number) {
    lastX = NaN;
    for (const key of chunks.keys()) {
      const [x, z] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > radius) chunks.delete(key);
    }
  }
  /** Highest light-blocking block in a column. */
  function top(x: number, z: number) {
    let y = HEIGHT - 1;
    while (y > 0 && !isOpaqueCube(get(x, y, z))) y--;
    return y;
  }
  const save = () => Object.fromEntries([...edits].map(([key, m]) => [key, [...m].flat()]));
  /** Call before any chunk is used. */
  function load(saved: Record<string, number[]>) {
    for (const [key, list] of Object.entries(saved)) {
      const m = new Map<number, number>();
      for (let i = 0; i < list.length; i += 2) m.set(list[i], list[i + 1]);
      edits.set(key, m);
    }
    chunks.clear();
    lastX = NaN;
  }
  return { watch(f: NonNullable<typeof watcher>) { watcher = f; }, save, load, get, set, spawn, prune, top, lights: (cx: number, cz: number) => chunk(cx, cz).lights };
}
export type World = ReturnType<typeof createWorld>;

/** Walks along the view direction to the first block that can be broken. */
export function raycast(get: (x: number, y: number, z: number) => number, from: Cell, dir: Cell, reach = 6) {
  let before: Cell | null = null;
  for (let t = 0; t <= reach; t += 0.02) {
    const p = from.map((v, i) => v + dir[i] * t) as Cell;
    const cell = p.map(Math.floor) as Cell;
    const shape = BLOCKS[get(...cell)].shape;
    if (shape !== 'air' && shape !== 'liquid' && !(shape === 'slab' && p[1] - cell[1] > 0.5)) return { cell, before };
    if (!before || cell.some((v, i) => v !== before![i])) before = cell;
  }
  return null;
}
