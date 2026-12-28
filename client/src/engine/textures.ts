import { BLOCKS, blockId, type Block } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, ATLAS_ROWS, EXTRA, TILES } from './mesher.ts';

export const TILE = 16;
type Px = [color: string, tone: number, alpha: number]; // tone: -3 darkest … 2 lightest

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const wrap = (v: number, n = 16) => ((v % n) + n) % n;

// Hand-placed 16x16 pixel art. Digits run from 0 (darkest) to 5 (lightest); all of them tile.
const art = (rows: string) => rows.trim().split(/\s+/);
const COBBLE = art(`
4554104555410455 4433204443320443 3322103333210332 1111004222100211 0455541011045100 4544432004554430 4433321045443320 3432210043333210
1221100032222100 0110455401110045 4104544320455414 5424433210454304 4313322104433203 3202221004322102 2101110001211001 1044100455100440`);
const SOIL = art(`
3342233113342233 2234411332255411 4423322244132233 1155243311324422 3322331142223311 2233114433155322 4411223322233144 2233552211442233
3322233344332211 1144322255113342 2233115533224423 5522443311331122 3311332244225533 2244221133113322 4433335522442211 1122112233334455`);
const GRASS = art(`
3342343243233423 4233224334422332 2344332423343243 3423443342234334 2334233433423422 4243342243344233 3332423324233344 2423334432432323
3344232343324432 4233443234243243 2324324423432334 3443233342334423 3232442334243342 4334323423422433 2243234332334224 3424342244343332`);
const STONE = art(`
3333222233344433 3344433333322233 2233333444333322 3333222333333333 4443333322233344 3332233333344433 2333344433322233 3333333322233333
3222333333333444 3333334443332223 4433322233333333 3333333333444332 2223344433222333 3333322233333344 3444333333322233 3333333444333333`);
const SAND = art(`
4443444434444344 4344443444454443 4444544443444444 3444444444443444 4444344454444445 4544444443444344 4443444444444444 4444445444345444
4344444344444443 4444443444445444 5444344444344444 4443444445444434 4444444434444444 4434454444443445 4444444444544444 3444443444444434`);
const PLANKS = art(`
4455444445554444 3332233333334423 3323333222333333 1111111011111111 4444455544444455 3343333333022333 2233333443033322 1111111111011111
4554444444445554 3333322330333333 3344333320233443 1111111101111111 4444445555444444 3022333333333223 3033344332233333 1011111111111111`);
const BARK = art(`
4310431204310421 4310431204310431 3210421304200431 4320431204310321 4310321104310421 4310420204210421 3200431203200431 4310431204310430
4210431104310421 4310320204320421 4310421304310321 3200431204200431 4310431203100421 4320421204310431 4310431104310420 4210321204310421`);
const LEAF = art(`
44.3314.2554.321 3321.2254432.443 .221454.3221.332 45.1332.111454.2 33224421.4433215 2.113.314332.114 .454.2243221554. 4332155.11.4432.
322.4432.4553221 11.433214432.11. 554.2211.3214454 4332.1.455.13322 221.45544321.2.1 .11433321.1.4453 45.3221..554332. 33.21.4433221.44`);

const from = (map: string[], x: number, y: number) => Number(map[wrap(y)][wrap(x)]) - 3;

function plant(b: Block, x: number, y: number): Px {
  const hole: Px = [b.color, 0, 0], green = '#5b9447';
  if (b.name.endsWith('grass') || b.name === 'reeds') {
    const reeds = b.name === 'reeds';
    for (const base of [2, 5, 8, 11, 13]) {
      const top = (reeds ? 1 : 6) + Math.floor(hash(base, 1, b.id) * 5);
      const lean = reeds ? 0 : Math.round((hash(base, 2, b.id) - 0.5) * ((15 - y) / 3));
      if (x === base + lean && y >= top)
        return [reeds && y < top + 3 ? '#8a5a36' : b.color, y < 9 ? 1 : y < 13 ? 0 : -1, 1];
    }
    return hole;
  }
  if (b.name.endsWith('crystal')) {
    for (const [cx, top, w] of [[4, 7, 2], [8, 2, 2.6], [12, 9, 1.6]])
      if (y >= top && Math.abs(x - cx) <= Math.min(w, (y - top) * 0.7)) return [b.color, x < cx ? 2 : 0, 1];
    return hole;
  }
  if (b.name === 'glowcap') {
    if (y >= 6 && y <= 9 && Math.abs(x - 7.5) < (y - 4) * 1.3) return [b.color, y === 9 ? -1 : x < 7 && y < 8 ? 2 : 0, 1];
    return y > 9 && Math.abs(x - 7.5) < 1.5 ? ['#e8e2c8', x < 8 ? 1 : -1, 1] : hole;
  }
  const d = Math.abs(x - 7.5) + Math.abs(y - 5);
  if (d < 4.5) return d < 1.5 ? ['#ffe58a', 1, 1] : [b.color, x + y < 12 ? 1 : -1, 1];
  const leaf = y >= 11 && y <= 12 && Math.abs(x - 7.5) < 3.5;
  return leaf || ((x === 7 || x === 8) && y > 7) ? [green, x < 8 ? 1 : -1, 1] : hole;
}

function paint(b: Block, x: number, y: number): Px {
  const c = b.color, s = b.id, name = b.name, edge = Math.min(x, y, 15 - x, 15 - y);
  const grit = hash(x, y, s);
  // blocks sharing a drawing start at different pixels, so they do not look stamped
  const shifted = (map: string[]) => from(map, x + s * 5, y + s * 3);
  if (b.shape === 'liquid') return [c, from(STONE, x, y * 2), 0.65];
  if (b.shape === 'cross') return plant(b, x, y);
  if (b.pattern === 'glass') {
    if (b.light) return edge < 2 || x === 7 || x === 8 ? ['#54412f', edge === 0 ? -2 : 0, 1]
      : [c, Math.abs(x - (x < 8 ? 4.5 : 10.5)) + Math.abs(y - 7.5) < 4 ? 2 : grit < 0.4 ? 0 : 1, 1];
    if (edge === 0) return [c, x === 0 || y === 0 ? 2 : 0, 0.9];
    const glint = (x + y === 6 && x > 1 && y > 1) || (x + y === 8 && x > 2 && y > 2);
    return [c, glint ? 2 : 0, glint ? 0.8 : 0.14];
  }
  if (b.pattern === 'ore') {
    if (b.light) return edge === 0 ? [c, -2, 1] : [c, from(COBBLE, x, y) + 1, 1];
    for (const [ox, oy] of [[4, 3], [11, 6], [5, 11], [12, 13]]) {
      const dx = x - ox, dy = y - oy;
      if (Math.abs(dx) + Math.abs(dy) <= 2) return [c, dx + dy < 0 ? 2 : dx + dy > 0 ? -1 : 0, 1];
      if (Math.abs(dx - 1) + Math.abs(dy - 1) <= 2) return ['#7d7f84', -2, 1];
    }
    return ['#7d7f84', from(STONE, x, y), 1];
  }
  if (name.startsWith('polished') || /^(copper|ember|crystal) block$/.test(name)) {
    if (edge === 0) return [c, x === 0 || y === 0 ? 2 : -2, 1];
    return [c, from(SAND, x + 3, y) + (x + y === 11 || x + y === 12 ? 1 : 0) - 1 + (name.startsWith('polished') && grit < 0.2 ? -1 : 0), 1];
  }
  if (name.includes('brick')) {
    const big = /slate|basalt|chalk|sandstone/.test(name), h = big ? 8 : 4, w = big ? 16 : 8;
    const row = Math.floor(y / h), moved = x + (row % 2) * (w / 2), bx = moved % w;
    const moss = name.startsWith('mossy') && from(SOIL, x, y + 5) > 0;
    if (y % h === h - 1 || bx === w - 1) return big ? [moss ? '#728c48' : c, -3, 1] : ['#c2b5a8', from(SAND, x, y) - 1, 1];
    const own = hash(Math.floor(moved / w) % (16 / w), row, s) < 0.4 ? -1 : 0;
    const bevel = y % h === 0 || bx === 0 ? 1 : y % h === h - 2 || bx === w - 2 ? -1 : 0;
    return [moss ? '#728c48' : c, own + bevel + (grit < 0.18 ? -1 : grit > 0.85 ? 1 : 0), 1];
  }
  if (name === 'bookshelf') {
    if (edge === 0 || y === 7 || y === 8) return [c, from(PLANKS, x, y), 1];
    const book = (x + (y >> 3) * 3) >> 1;
    if (y % 8 < 1 + Math.floor(hash(book, y >> 3, 9) * 2)) return ['#33241c', -1, 1];
    return [['#b0473d', '#3f709c', '#5f8a42', '#c4943c'][Math.floor(hash(book, y >> 3, 3) * 4)], (x + (y >> 3) * 3) % 2 ? -1 : 1, 1];
  }
  if (name === 'crate') return edge < 2 || x === y || x === y + 1 ? [c, edge === 0 ? -2 : edge === 1 ? 1 : 0, 1] : [c, from(PLANKS, y, x) - 1, 1];
  if (b.pattern === 'planks') return [c, from(PLANKS, x + (s % 4) * 4, y), 1];
  if (b.pattern === 'bark') {
    if (name.startsWith('silverbark')) return (y % 5 === 2 && hash(x >> 2, y, s) < 0.3) || (y % 5 === 3 && hash(x >> 2, y - 1, s) < 0.15)
      ? ['#4a4642', grit < 0.5 ? 0 : 1, 1] : [c, from(SAND, x, y) - (grit < 0.12 ? 1 : 0), 1];
    return [c, from(BARK, x, y + s), 1];
  }
  if (b.pattern === 'leaf') {
    const ch = LEAF[wrap(y + s * 3)][wrap(x + s * 5)];
    return ch === '.' ? [c, -3, 0] : [c, Number(ch) - 3, 1];
  }
  if (name === 'thatch' || name === 'hay bale') {
    if (name === 'hay bale' && (y === 3 || y === 4 || y === 11 || y === 12)) return ['#94503a', y % 8 === 3 ? 1 : -1, 1];
    return [c, from(BARK, x, y) * 0.7, 1];
  }
  if (name.endsWith('cloth')) return [c, ((x + y) % 2 ? -0.5 : 0.3) + (grit < 0.12 ? -0.7 : grit > 0.9 ? 0.6 : 0), 1];
  if (name === 'gravel' || name === 'clay' || name.includes('cobble')) {
    const t = shifted(COBBLE);
    if (name === 'clay') return [c, from(SOIL, x, y) * 0.5, 1];
    return name.startsWith('mossy') && from(SOIL, x + 6, y) > 0 ? ['#749345', t, 1] : [c, t, 1];
  }
  if (name === 'magma rock') return from(COBBLE, x, y) > -1 ? ['#3b2b2b', from(COBBLE, x, y) - 1, 1] : [c, 2, 1];
  if (name.startsWith('sandstone')) return [c, y === 0 ? 2 : y === 4 || y === 10 ? -2 : y === 15 ? -1 : from(SAND, x, y) - 1, 1];
  if (name === 'mossy slate' && from(SOIL, x, y) > 0) return ['#739048', from(GRASS, x, y), 1];
  if (/slate|chalk|basalt|cinder|ice/.test(name)) return [c, from(STONE, x, y) + (grit < 0.1 ? -1 : grit > 0.93 ? 1 : 0), 1];
  if (name.endsWith('turf')) return [c, from(GRASS, x, y) + (grit < 0.07 ? -1 : grit > 0.94 ? 1 : 0), 1];
  if (name.includes('sand') || name === 'snow') return [c, shifted(SAND) * (name === 'snow' ? 0.5 : 1), 1];
  // soil, peat and ash, with a few pale stones
  if (hash(x >> 1, y, s + 4) < 0.035 && !name.includes('clay')) return ['#a89a8c', x % 2 ? -1 : 1, 1];
  return [c, shifted(SOIL), 1];
}

/** RGBA pixels of one 16x16 tile. */
export function tilePixels(tile: number): Uint8ClampedArray {
  const out = new Uint8ClampedArray(TILE * TILE * 4);
  const b = BLOCKS[tile < BLOCKS.length ? tile : EXTRA[tile - BLOCKS.length]];
  const loam = BLOCKS[blockId('loam')];
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    let px: Px;
    if (tile < BLOCKS.length) px = paint(b, x, y);
    else if (b.name.endsWith('turf')) {
      const hang = 3 + Math.floor(hash(x, 0, b.id) * 2) + (hash(x, 1, b.id) < 0.25 ? 2 : 0);
      px = y < hang ? paint(b, x, y) : paint(loam, x, y);
      if (y === hang) px = [px[0], -3, 1];
    } else {
      const ring = Math.floor(Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5)));
      px = ring === 7 ? [b.color, from(BARK, x + y, 0), 1] : ['#c2975f', ring % 2 ? -1 : hash(x, y, 2) < 0.2 ? 0 : 1, 1];
    }
    // stone reads better as a near-neutral grey than as blue
    if (/slate|cobble/.test(b.name) || px[0] === '#7d7f84') {
      const v = parseInt(px[0].slice(1), 16);
      if (((v >> 16) & 255) <= (v & 255)) {
        const g = Math.round(((v >> 16) & 255) * 0.3 + ((v >> 8) & 255) * 0.6 + (v & 255) * 0.1);
        px = [`#${[g + 3, g + 1, g - 1].map((c) => c.toString(16).padStart(2, '0')).join('')}`, px[1], px[2]];
      }
    }
    const tone = Math.max(-3, Math.min(2, px[1])), n = parseInt(px[0].slice(1), 16), light = 1 + tone * (tone < 0 ? 0.135 : 0.12);
    out.set([((n >> 16) & 255) * light + tone * 3, ((n >> 8) & 255) * light + tone,
      (n & 255) * light - tone * 2, px[2] * 255], (y * TILE + x) * 4);
  }
  return out;
}

export function drawAtlas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_COLS * TILE;
  canvas.height = ATLAS_ROWS * TILE;
  const ctx = canvas.getContext('2d')!;
  for (let t = 1; t < TILES; t++) {
    const image = ctx.createImageData(TILE, TILE);
    image.data.set(tilePixels(t));
    ctx.putImageData(image, (t % ATLAS_COLS) * TILE, Math.floor(t / ATLAS_COLS) * TILE);
  }
  return canvas;
}
