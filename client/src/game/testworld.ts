import { BLOCKS, blockId } from '../../../shared/src/blocks.ts';

export const SX = 48, SY = 16, SZ = 48;

/** Temporary showcase world until terrain generation (milestone 2). */
export function createTestWorld() {
  const data = new Uint8Array(SX * SY * SZ);
  const set = (x: number, y: number, z: number, id: number) => { data[x + SX * (z + SZ * y)] = id; };
  for (let x = 0; x < SX; x++) for (let z = 0; z < SZ; z++)
    for (let y = 0; y < 4; y++) set(x, y, z, blockId(y === 3 ? 'moss turf' : 'slate'));
  BLOCKS.slice(1).forEach((b, i) => set(6 + (i % 12) * 3, 4, 8 + Math.floor(i / 12) * 4, b.id));
  for (let i = 0; i < 6; i++)
    for (let x = 4; x < 8; x++) {
      for (let y = 0; y < Math.floor(i / 2); y++) set(x, 4 + y, 34 - i, blockId('slate brick'));
      set(x, 4 + Math.floor(i / 2), 34 - i, blockId(i % 2 ? 'slate brick' : 'slate brick slab'));
    }
  const get = (x: number, y: number, z: number) => {
    if (x < 0 || z < 0 || x >= SX || z >= SZ || y < 0) return blockId('slate'); // invisible walls
    return y < SY ? data[x + SX * (z + SZ * y)] : 0;
  };
  return { get };
}
