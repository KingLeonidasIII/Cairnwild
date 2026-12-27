import { BLOCKS, blockId, solidHeight } from './blocks.ts';

const FALLING = new Set(['pale sand', 'rust sand', 'gravel', 'snow'].map(blockId));
const SOURCE = blockId('water');
export const FAR = 6; // how many blocks water spreads from where it lands
/** 0 for still water, 1..6 for flowing water, -1 for anything else. */
export const level = (id: number) => (id === SOURCE ? 0 : BLOCKS[id].shape === 'liquid' ? Number(BLOCKS[id].name.slice(5)) : -1);
const flowing = (n: number) => blockId(`flow ${n}`);
const open = (id: number) => BLOCKS[id].shape === 'air' || BLOCKS[id].shape === 'cross' || BLOCKS[id].shape === 'liquid';
const AROUND = [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
const SIDES = [[1, 0], [-1, 0], [0, 1], [0, -1]];

type Get = (x: number, y: number, z: number) => number;
type Set3 = (x: number, y: number, z: number, id: number) => void;

/** Only cells next to a change are looked at, so a quiet world costs nothing. */
type Fall = (x: number, from: number, to: number, z: number, id: number) => void;

export function createPhysics(get: Get, set: Set3, onFall?: Fall) {
  const queue = new Set<string>();
  function wake(x: number, y: number, z: number) {
    for (const [a, b, c] of AROUND) if (y + b > 0 && y + b < 96) queue.add(`${x + a},${y + b},${z + c}`);
  }
  /** What the water in an open cell should become. */
  function water(x: number, y: number, z: number): number {
    if (level(get(x, y + 1, z)) >= 0) return flowing(1);
    let best = FAR + 1, sources = 0;
    for (const [a, c] of SIDES) {
      const n = level(get(x + a, y, z + c));
      if (n < 0) continue;
      if (n === 0) sources++;
      // water spreads sideways only when it cannot keep falling
      const under = get(x + a, y - 1, z + c);
      if (n === 0 || solidHeight(under) || level(under) === 0) best = Math.min(best, n + 1);
    }
    const under = get(x, y - 1, z);
    if (sources > 1 && (solidHeight(under) || level(under) === 0)) return SOURCE;
    return best > FAR ? 0 : flowing(best);
  }
  function tick(limit = 200) {
    const changes = new Map<string, number>();
    let count = 0;
    const falls: Parameters<Fall>[] = [];
    for (const key of queue) {
      if (count++ >= limit) break;
      queue.delete(key);
      const [x, y, z] = key.split(',').map(Number);
      const id = get(x, y, z);
      if (FALLING.has(id)) {
        if (y > 1 && open(get(x, y - 1, z))) {
          let to = y - 1;
          while (to > 1 && open(get(x, to - 1, z))) to--;
          changes.set(key, 0);
          changes.set(`${x},${to},${z}`, id);
          falls.push([x, y, to, z, id]);
        }
      } else if (open(id) && level(id) !== 0 && !changes.has(key)) {
        const next = water(x, y, z);
        // dry air and plants stay as they are
        if (next !== id && (next || level(id) > 0)) changes.set(key, next);
      }
    }
    for (const [key, id] of changes) {
      const [x, y, z] = key.split(',').map(Number);
      set(x, y, z, id);
      wake(x, y, z);
    }
    for (const fall of falls) onFall?.(...fall);
    return changes.size;
  }
  return { wake, tick, get busy() { return queue.size > 0; } };
}
