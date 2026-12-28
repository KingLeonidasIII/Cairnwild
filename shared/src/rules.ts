import { BLOCKS, blockId } from './blocks.ts';

export interface Recipe { out: number; count: number; needs: [number, number][] }
const recipe = (out: string, count: number, ...needs: [string, number][]): Recipe =>
  ({ out: blockId(out), count, needs: needs.map(([n, c]) => [blockId(n), c]) });

export const RECIPES: Recipe[] = [
  ...['amber', 'silverbark', 'darkpine'].flatMap((t) =>
    [recipe(`${t} planks`, 4, [`${t} trunk`, 1]), recipe(`${t} slab`, 6, [`${t} planks`, 3])]),
  ...['willow', 'blossom', 'jungle', 'thorn', 'charred'].map((t) => recipe(`${t} planks`, 4, [`${t} trunk`, 1])),
  recipe('cobble', 4, ['gravel', 4]), recipe('mossy cobble', 1, ['cobble', 1], ['tuftgrass', 1]),
  ...['slate', 'chalk', 'basalt'].map((n) => recipe(`polished ${n}`, 4, [n, 4])),
  recipe('chalk brick', 4, ['chalk', 4]), recipe('basalt brick', 4, ['basalt', 4]), recipe('sandstone brick', 4, ['sandstone', 4]),
  recipe('mossy slate brick', 1, ['slate brick', 1], ['tuftgrass', 1]), recipe('white cloth', 1, ['reeds', 3]),
  ...([['red', 'ember poppy'], ['blue', 'marsh orchid'], ['green', 'fern grass'], ['yellow', 'sunwort'], ['black', 'charred trunk']] as const)
    .map(([c, dye]) => recipe(`${c} cloth`, 1, ['white cloth', 1], [dye, 1])),
  recipe('copper block', 1, ['copper vein', 4]), recipe('ember block', 1, ['ember ore', 4]), recipe('crystal block', 1, ['tide crystal', 4]),
  recipe('bookshelf', 1, ['amber planks', 4], ['reeds', 2]), recipe('crate', 1, ['amber planks', 4]), recipe('hay bale', 1, ['dry grass', 6]),
  recipe('slate slab', 6, ['slate', 3]), recipe('slate brick', 4, ['slate', 4]),
  recipe('slate brick slab', 6, ['slate brick', 3]), recipe('sandstone', 1, ['pale sand', 4]),
  recipe('sandstone slab', 6, ['sandstone', 3]), recipe('clay brick', 1, ['clay', 2]),
  recipe('thatch', 1, ['reeds', 4]), recipe('clear glass', 2, ['pale sand', 2], ['ember ore', 1]),
  recipe('amber glass', 1, ['clear glass', 1], ['sunwort', 1]), recipe('teal glass', 1, ['clear glass', 1], ['copper vein', 1]),
  recipe('rose glass', 1, ['clear glass', 1], ['mistbell', 1]), recipe('lantern', 1, ['clear glass', 1], ['ember ore', 1]),
  recipe('crystal lamp', 1, ['clear glass', 1], ['tide crystal', 1]),
];
export const canCraft = (counts: Map<number, number>, r: Recipe) => r.needs.every(([id, n]) => (counts.get(id) ?? 0) >= n);
export function craft(counts: Map<number, number>, r: Recipe): boolean {
  if (!canCraft(counts, r)) return false;
  for (const [id, n] of r.needs) counts.set(id, counts.get(id)! - n);
  counts.set(r.out, (counts.get(r.out) ?? 0) + r.count);
  return true;
}

export const MAX_HEALTH = 20;
/** The first three blocks of a fall are free. */
export const fallDamage = (height: number) => Math.max(0, Math.floor(height - 3));

export const DAY_SECONDS = 600;
/** Brightness of the sky; time runs 0..1, sunrise at 0. */
export const daylight = (time: number) => 0.12 + 0.88 * Math.min(1, Math.max(0, 0.5 + 2 * Math.sin(time * Math.PI * 2)));

export interface Save {
  v: 1; seed: number; time: number;
  edits: Record<string, number[]>; // chunk key -> [index, block, index, block, ...]
  player: { x: number; y: number; z: number; yaw: number; pitch: number; health: number };
  inventory: { counts: [number, number][]; slots: number[]; selected: number; creative: boolean };
}
/** Reads a save from untrusted text; throws if anything is off. */
export function parseSave(text: string): Save {
  const s = JSON.parse(text) as Save;
  const block = (id: number) => Number.isInteger(id) && id >= 0 && id < BLOCKS.length;
  const ok = s?.v === 1 && Number.isFinite(s.seed) && Number.isFinite(s.time)
    && Object.values(s.player).every(Number.isFinite)
    && Object.entries(s.edits).every(([key, list]) => /^-?\d+,-?\d+$/.test(key) && list.length % 2 === 0
      && list.every((v, i) => (i % 2 ? block(v) : Number.isInteger(v) && v >= 0 && v < 16 * 16 * 96)))
    && s.inventory.slots.length === 9 && s.inventory.slots.every(block)
    && s.inventory.counts.every(([id, n]) => block(id) && Number.isInteger(n) && n >= 0);
  if (!ok) throw new Error('not a Cairnwild save');
  return s;
}
