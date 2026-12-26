import { blockId } from '../../../shared/src/blocks.ts';
import { CHUNK, HEIGHT, SEA, column, generateChunk } from '../../../shared/src/worldgen.ts';

export function createWorld(seed: number) {
  const chunks = new Map<string, Uint8Array>();
  const bedrock = blockId('basalt');
  function get(x: number, y: number, z: number): number {
    if (y < 0) return bedrock;
    if (y >= HEIGHT) return 0;
    const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK), key = `${cx},${cz}`;
    let data = chunks.get(key);
    if (!data) chunks.set(key, (data = generateChunk(seed, cx, cz)));
    return data[x - cx * CHUNK + CHUNK * (z - cz * CHUNK + CHUNK * y)];
  }
  /** First dry column walking east from the origin. */
  function spawn() {
    let x = 0;
    while (x < 4000 && column(seed, x, 0).h <= SEA + 1) x += 4;
    return { x: x + 0.5, y: column(seed, x, 0).h + 1, z: 0.5 };
  }
  /** Forget far chunks to save memory; they regenerate from the seed. */
  function prune(cx: number, cz: number, radius: number) {
    for (const key of chunks.keys()) {
      const [x, z] = key.split(',').map(Number);
      if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) > radius) chunks.delete(key);
    }
  }
  return { get, spawn, prune };
}
