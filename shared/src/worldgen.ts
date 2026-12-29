import { blockId as id } from './blocks.ts';

export const CHUNK = 16, HEIGHT = 96, SEA = 34;

interface Biome {
  top: string; under: string; rock: string; // rock lines the caves and patches the stone
  tree?: string; trees: number; plants: [string, number][];
  glow: string; cavern: number; // what lights the caves, and how common big caverns are
}
const b = (top: string, under: string, rock: string, tree: string | undefined, trees: number, plants: [string, number][], glow: string, cavern: number): Biome =>
  ({ top, under, rock, tree, trees, plants, glow, cavern });
export const BIOMES = {
  'frost heights': b('frost turf', 'loam', 'ice', 'silverbark', 0.18, [['frost crystal', 0.003]], 'frost crystal', 0.3),
  'pine hollows': b('moss turf', 'peat', 'mossy slate', 'darkpine', 0.8, [['tuftgrass', 0.05], ['fern grass', 0.04]], 'glowcap', 0.28),
  'blossom vale': b('vale turf', 'loam', 'chalk', 'blossom', 0.25, [['petal bloom', 0.08], ['tuftgrass', 0.08], ['mistbell', 0.02]], 'rose crystal', 0.32),
  'moss terraces': b('moss turf', 'loam', 'slate', 'amber', 0.3, [['tuftgrass', 0.09], ['sunwort', 0.01]], 'glowcap', 0.28),
  'glimmer marsh': b('marsh turf', 'peat', 'clay', 'willow', 0.3, [['marsh orchid', 0.03], ['reeds', 0.07], ['glowcap', 0.008]], 'glowcap', 0.2),
  'rust dunes': b('rust sand', 'sandstone', 'sandstone', 'cactus', 0.08, [['dune grass', 0.02]], 'ember poppy', 0.36),
  'banded mesa': b('red clay', 'ochre clay', 'cream clay', undefined, 0, [['dry grass', 0.025]], 'ember poppy', 0.34),
  'amber savanna': b('savanna turf', 'loam', 'chalk', 'thorn', 0.07, [['dry grass', 0.14]], 'glowcap', 0.36),
  mistwood: b('jungle turf', 'loam', 'mossy slate', 'jungle', 0.9, [['fern grass', 0.22], ['marsh orchid', 0.01]], 'glowcap', 0.34),
  ashlands: b('ash', 'cinder rock', 'cinder rock', 'charred', 0.1, [['ember poppy', 0.01]], 'magma rock', 0.38),
};
export type Region = keyof typeof BIOMES;

// integer hashing only, so every device builds the same world from a seed
function hash(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mix = (a: number, c: number, t: number) => a + (c - a) * t * t * (3 - 2 * t);
function noise(x: number, y: number, z: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const line = (dy: number, dz: number) => mix(hash(ix, iy + dy, iz + dz, s), hash(ix + 1, iy + dy, iz + dz, s), fx);
  return mix(mix(line(0, 0), line(1, 0), fy), mix(line(0, 1), line(1, 1), fy), fz);
}
/** 0 below a, 1 above c, smooth in between. */
const ramp = (v: number, a: number, c: number) => mix(0, 1, Math.min(1, Math.max(0, (v - a) / (c - a))));

/** Neighbouring climates are neighbouring biomes, so snow can never touch a desert. */
function pick(temp: number, wet: number, fire: number): Region {
  if (temp < 0.37) return wet < 0.5 ? 'frost heights' : 'pine hollows';
  if (temp < 0.62) return wet < 0.41 ? 'blossom vale' : wet < 0.6 ? 'moss terraces' : 'glimmer marsh';
  if (wet < 0.48 && fire > 0.66) return 'ashlands';
  return wet < 0.37 ? 'rust dunes' : wet < 0.46 ? 'banded mesa' : wet < 0.57 ? 'amber savanna' : 'mistwood';
}

export function column(seed: number, x: number, z: number): { h: number; region: Region } {
  const at = (scale: number, k: number) => noise(x / scale, 0, z / scale, seed + k);
  const climate = (scale: number, k: number) => 0.5 + (at(scale, k) * 0.8 + at(scale / 5, k + 1) * 0.2 - 0.5) * 1.6;
  const temp = climate(440, 20) + 0.05, wet = climate(380, 22), fire = climate(260, 24);
  // height comes from smooth fields, never from the biome name, so borders have no cliffs
  const land = at(230, 30) * 0.7 + at(80, 31) * 0.3;
  let h = SEA - 8 + land * 28 + (at(28, 32) - 0.5) * 9 + (at(11, 33) - 0.5) * 3;
  const ridge = 1 - Math.abs(at(75, 34) * 2 - 1);
  h += ramp(at(200, 35), 0.5, 0.75) * ridge * ridge * 38;
  const mesa = ramp(temp, 0.58, 0.68) * ramp(wet, 0.33, 0.39) * (1 - ramp(wet, 0.46, 0.53));
  if (mesa && h > SEA + 1) h += mesa * (Math.floor(h / 7) * 7 + ramp(h % 7, 3.5, 6.8) * 7 + 3 - h);
  h += ramp(temp, 0.6, 0.75) * (1 - ramp(wet, 0.32, 0.42)) * (1 - Math.abs(at(17, 36) * 2 - 1)) * 6;
  const marsh = ramp(wet, 0.56, 0.68) * ramp(temp, 0.37, 0.45) * (1 - ramp(temp, 0.55, 0.64));
  h += marsh * (SEA + (at(9, 37) - 0.45) * 5 - h);
  // bending the coordinates keeps rivers from following the noise grid
  const bend = (at(60, 40) - 0.5) * 130, sway = (at(60, 41) - 0.5) * 130;
  const river = Math.abs(noise((x + bend) / 190, 0, (z + sway) / 190, seed + 38) - 0.5);
  if (river < 0.035) h += ramp(0.035 - river, 0, 0.028) * Math.min(0, SEA - 3 - h);
  // a little jitter mixes the surfaces along every border
  const j = (at(6, 39) - 0.5) * 0.07;
  return { h: Math.floor(Math.min(HEIGHT - 16, Math.max(4, h))), region: pick(temp + j, wet - j, fire) };
}

/** The tree growing in one 6x6 cell, if any. The distant view uses this too, so trees never move. */
export function treeIn(seed: number, gx: number, gz: number) {
  const wx = gx * 6 + Math.floor(hash(gx, 2, gz, seed) * 4), wz = gz * 6 + Math.floor(hash(gx, 3, gz, seed) * 4);
  const { h, region } = column(seed, wx, wz);
  const { tree, trees } = BIOMES[region];
  if (!tree || h <= SEA || h > 64 || hash(gx, 4, gz, seed) >= trees) return null;
  const extra = Math.floor(hash(gx, 5, gz, seed) * 3);
  const tall = { amber: 4, silverbark: 6, darkpine: 6, blossom: 4, willow: 5, jungle: 8, thorn: 4, charred: 3, cactus: 1 }[tree]! + extra;
  // leaf radius for each layer, counted down from the crown
  const crown: number[] = { amber: [1, 1, 2, 2], silverbark: [0, 1, 1, 1], darkpine: [0, 1, 2, 1, 2, 1, 2], blossom: [1, 2, 3, 2],
    willow: [2, 3, 3], jungle: [2, 3, 3, 2], thorn: [2, 3], charred: [], cactus: [] }[tree]!;
  return { wx, wz, h, tree, tall, crown };
}

export function generateChunk(seed: number, cx: number, cz: number): Uint8Array {
  const data = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  const index = (x: number, y: number, z: number) => x + CHUNK * (z + CHUNK * y);
  const put = (wx: number, y: number, wz: number, block: number, onlyAir = false) => {
    const x = wx - cx * CHUNK, z = wz - cz * CHUNK;
    if (x < 0 || z < 0 || x >= CHUNK || z >= CHUNK || y < 0 || y >= HEIGHT) return;
    if (!onlyAir || !data[index(x, y, z)]) data[index(x, y, z)] = block;
  };

  // ground heights two blocks beyond the chunk, to keep caves from cutting into nearby lakes
  const R = 2, W = CHUNK + R * 2, heights = new Int16Array(W * W);
  for (let x = 0; x < W; x++) for (let z = 0; z < W; z++)
    heights[x + W * z] = column(seed, cx * CHUNK + x - R, cz * CHUNK + z - R).h;

  for (let x = 0; x < CHUNK; x++) for (let z = 0; z < CHUNK; z++) {
    let lowest = HEIGHT;
    for (let a = 0; a <= R * 2; a++) for (let c = 0; c <= R * 2; c++) lowest = Math.min(lowest, heights[x + a + W * (z + c)]);
    const wx = cx * CHUNK + x, wz = cz * CHUNK + z;
    const { h, region } = column(seed, wx, wz);
    const biome = BIOMES[region];
    const shore = h <= SEA + 1, r = hash(wx, 0, wz, seed + 6);
    const top = h < SEA - 1 ? (r < 0.3 ? 'clay' : 'gravel') : region === 'glimmer marsh' || region === 'ashlands' ? biome.top
      : shore ? 'pale sand' : h > 66 && !['rust dunes', 'banded mesa'].includes(region) ? (h > 71 ? 'snow' : 'slate') : biome.top;
    for (let y = 0; y <= Math.max(h, SEA); y++) {
      const i = index(x, y, z);
      if (y > h) { data[i] = id(y === SEA && region === 'frost heights' ? 'ice' : 'water'); continue; }
      let block = y === h ? top : y > h - 4 ? biome.under : 'slate';
      if (region === 'banded mesa' && y > SEA && y < h)
        block = ['red clay', 'ochre clay', 'red clay', 'cream clay'][Math.floor(y / 3) % 4];
      if (block === 'slate') {
        const o = hash(wx >> 1, y >> 1, wz >> 1, seed + 7);
        if (noise(wx / 13, y / 9, wz / 13, seed + 12) > 0.66) block = biome.rock;
        if (y < 18 && o < 0.006) block = 'tide crystal';
        else if (y < 30 && o > 0.985) block = 'ember ore';
        else if (y < 45 && o > 0.97 && o < 0.985) block = 'copper vein';
      }
      // winding tunnels plus big caverns, both kept away from lake beds
      // next to water, everything from just under its bed up to its surface stays solid
      const roof = (!shore || y < h - 4) && (lowest >= SEA || y > SEA || y < lowest - 3);
      const cave = y > 0 && roof && ((Math.abs(noise(wx / 18, y / 12, wz / 18, seed + 8) - 0.5) < 0.07
        && Math.abs(noise(wx / 18, y / 12, wz / 18, seed + 9) - 0.5) < 0.07)
        || (y < h - 7 && noise(wx / 27, y / 14, wz / 27, seed + 13) > 1 - biome.cavern * 0.8));
      data[i] = y === 0 ? id('basalt') : cave ? 0 : id(block);
    }
    for (let y = 2; y < h - 5; y++) {
      if (data[index(x, y, z)] || !data[index(x, y - 1, z)] || hash(wx, y, wz, seed + 10) >= 0.035) continue;
      if (biome.glow === 'magma rock') data[index(x, y - 1, z)] = id('magma rock');
      else data[index(x, y, z)] = id(biome.glow);
    }
    if (h >= SEA && data[index(x, h, z)] === id(top)) {
      let p = hash(wx, 1, wz, seed + 11);
      for (const [plant, chance] of biome.plants) {
        if (p < chance) { put(wx, h + 1, wz, id(plant)); break; }
        p -= chance;
      }
    }
  }

  // one possible tree per 6x6 cell, including cells whose leaves reach in from next door
  for (let gx = Math.floor((cx * CHUNK - 3) / 6); gx * 6 < cx * CHUNK + CHUNK + 3; gx++)
    for (let gz = Math.floor((cz * CHUNK - 3) / 6); gz * 6 < cz * CHUNK + CHUNK + 3; gz++) {
      const found = treeIn(seed, gx, gz);
      if (!found) continue;
      const { wx, wz, h, tree, tall, crown } = found;
      crown.forEach((radius, layer) => {
        for (let dx = -radius; dx <= radius; dx++) for (let dz = -radius; dz <= radius; dz++) {
          const d = dx * dx + dz * dz;
          if (d > radius * radius + 1) continue;
          const y = h + tall + 1 - layer;
          put(wx + dx, y, wz + dz, id(`${tree} leaves`), true);
          // willows trail strands from their rim
          if (tree === 'willow' && layer === 2 && d >= 5 && hash(wx + dx, 6, wz + dz, seed) < 0.6)
            for (let s = 1; s <= 3; s++) put(wx + dx, y - s, wz + dz, id('willow leaves'), true);
        }
      });
      const trunk = id(tree === 'cactus' ? 'cactus' : `${tree} trunk`);
      for (let dy = 1; dy <= tall; dy++) put(wx, h + dy, wz, trunk);
    }
  return data;
}
