import { blockId as id } from './blocks.ts';

export const CHUNK = 16, HEIGHT = 96, SEA = 34;
export type Region = 'terraces' | 'frost' | 'dunes' | 'pines';

// integer hashing only, so every device builds the same world from a seed
function hash(x: number, y: number, z: number, s: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1442695041) ^ Math.imul(s, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mix = (a: number, b: number, t: number) => a + (b - a) * t * t * (3 - 2 * t);
function noise(x: number, y: number, z: number, s: number): number {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), fx = x - ix, fy = y - iy, fz = z - iz;
  const line = (dy: number, dz: number) => mix(hash(ix, iy + dy, iz + dz, s), hash(ix + 1, iy + dy, iz + dz, s), fx);
  return mix(mix(line(0, 0), line(1, 0), fy), mix(line(0, 1), line(1, 1), fy), fz);
}

export function column(seed: number, x: number, z: number): { h: number; region: Region } {
  const at = (scale: number, k: number) => noise(x / scale, 0, z / scale, seed + k);
  const temp = at(220, 1), wet = at(180, 2);
  const region: Region = temp < 0.4 ? 'frost' : temp > 0.57 && wet < 0.5 ? 'dunes' : wet > 0.55 ? 'pines' : 'terraces';
  const frost = Math.min(1, Math.max(0, (0.44 - temp) * 8));
  let h = 24 + at(90, 3) * 26 + at(24, 4) * 7 + frost * at(40, 5) * 18;
  if (region === 'terraces' && h > SEA + 2) h = Math.floor(h / 3) * 3 + Math.max(0, (h % 3) - 2) * 2;
  return { h: Math.floor(h), region };
}

export function generateChunk(seed: number, cx: number, cz: number): Uint8Array {
  const data = new Uint8Array(CHUNK * CHUNK * HEIGHT);
  const index = (x: number, y: number, z: number) => x + CHUNK * (z + CHUNK * y);
  const put = (wx: number, y: number, wz: number, block: number, onlyAir = false) => {
    const x = wx - cx * CHUNK, z = wz - cz * CHUNK;
    if (x < 0 || z < 0 || x >= CHUNK || z >= CHUNK || y < 0 || y >= HEIGHT) return;
    if (!onlyAir || !data[index(x, y, z)]) data[index(x, y, z)] = block;
  };

  for (let x = 0; x < CHUNK; x++) for (let z = 0; z < CHUNK; z++) {
    const wx = cx * CHUNK + x, wz = cz * CHUNK + z;
    const { h, region } = column(seed, wx, wz);
    const shore = h <= SEA + 1, r = hash(wx, 0, wz, seed + 6);
    const top = h < SEA ? (r < 0.3 ? 'clay' : 'gravel') : shore ? 'pale sand'
      : region === 'dunes' ? 'rust sand' : region === 'frost' ? (h > 52 ? 'snow' : 'frost turf')
      : region === 'pines' && r < 0.08 ? 'mossy slate' : 'moss turf';
    const under = region === 'dunes' ? 'sandstone' : shore ? 'gravel' : 'loam';
    for (let y = 0; y <= Math.max(h, SEA); y++) {
      if (y > h) { data[index(x, y, z)] = id('water'); continue; }
      let block = y === h ? top : y > h - 4 ? under : 'slate';
      if (block === 'slate') {
        const o = hash(wx >> 1, y >> 1, wz >> 1, seed + 7);
        if (y < 18 && o < 0.006) block = 'tide crystal';
        else if (y < 30 && o > 0.985) block = 'ember ore';
        else if (y < 45 && o > 0.97 && o < 0.985) block = 'copper vein';
      }
      // tunnels are where two noise fields are both near their middle; keep lake beds sealed
      const tunnel = y > 0 && (!shore || y < h - 4)
        && Math.abs(noise(wx / 18, y / 12, wz / 18, seed + 8) - 0.5) < 0.07
        && Math.abs(noise(wx / 18, y / 12, wz / 18, seed + 9) - 0.5) < 0.07;
      data[index(x, y, z)] = y === 0 ? id('basalt') : tunnel ? 0 : id(block);
    }
    for (let y = 2; y < h - 4; y++)
      if (!data[index(x, y, z)] && data[index(x, y - 1, z)] === id('slate') && hash(wx, y, wz, seed + 10) < 0.03)
        data[index(x, y, z)] = id('glowcap');
    const p = hash(wx, 1, wz, seed + 11);
    if (h >= SEA && data[index(x, h, z)] === id(top)) {
      if (top === 'pale sand' && p < 0.07) put(wx, h + 1, wz, id('reeds'));
      else if (top.endsWith('turf') && p < 0.09)
        put(wx, h + 1, wz, id(region === 'terraces' && p < 0.02 ? (p < 0.01 ? 'sunwort' : 'mistbell') : 'tuftgrass'));
    }
  }

  // one possible tree per 6x6 cell, including cells whose leaves reach in from next door
  for (let gx = Math.floor((cx * CHUNK - 3) / 6); gx * 6 < cx * CHUNK + CHUNK + 3; gx++)
    for (let gz = Math.floor((cz * CHUNK - 3) / 6); gz * 6 < cz * CHUNK + CHUNK + 3; gz++) {
      const wx = gx * 6 + Math.floor(hash(gx, 2, gz, seed) * 4), wz = gz * 6 + Math.floor(hash(gx, 3, gz, seed) * 4);
      const { h, region } = column(seed, wx, wz);
      const chance = { terraces: 0.3, frost: 0.25, pines: 0.8, dunes: 0 }[region];
      if (h <= SEA + 1 || hash(gx, 4, gz, seed) >= chance) continue;
      const tree = region === 'pines' ? 'darkpine' : region === 'frost' ? 'silverbark' : 'amber';
      const tall = (tree === 'amber' ? 4 : 6) + Math.floor(hash(gx, 5, gz, seed) * 2);
      for (let dy = 2; dy <= tall + 2; dy++) {
        const fromTop = tall + 2 - dy;
        const radius = tree === 'darkpine' ? (fromTop === 0 ? 0 : fromTop % 2 ? 1 : 2)
          : tree === 'silverbark' ? (dy < tall - 2 ? 0 : fromTop < 1 ? 0 : 1)
          : dy < tall - 2 ? 0 : fromTop < 2 ? 1 : 2;
        for (let dx = -radius; dx <= radius; dx++) for (let dz = -radius; dz <= radius; dz++)
          if (dx * dx + dz * dz <= radius * radius + 1) put(wx + dx, h + dy, wz + dz, id(`${tree} leaves`), true);
      }
      for (let dy = 1; dy <= tall; dy++) put(wx, h + dy, wz, id(`${tree} trunk`));
    }
  return data;
}
