import { BLOCKS } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, EXTRA } from './mesher.ts';

// How each block is built from the pack's images:  a|b = first that exists, a+b = b drawn over a,
// ~a = keep the light and shade of a but use the block's own colour.
const SPECS: Record<string, string> = {
  'moss turf': 'default_grass', loam: 'default_dirt', clay: 'default_clay', 'pale sand': 'default_sand',
  'rust sand': 'default_desert_sand|~default_sand', gravel: 'default_gravel', snow: 'default_snow', ice: 'default_ice',
  slate: 'default_stone', 'mossy slate': 'default_stone+~default_moss|default_mossycobble', 'slate brick': 'default_stone_brick',
  chalk: '~default_stone', basalt: '~default_stone', 'cinder rock': '~default_cobble', sandstone: 'default_sandstone',
  cobble: 'default_cobble', 'mossy cobble': 'default_mossycobble', 'clay brick': 'default_brick',
  'polished slate': 'default_stone_block', 'polished chalk': '~default_stone_block', 'polished basalt': '~default_stone_block',
  'chalk brick': '~default_stone_brick', 'basalt brick': '~default_stone_brick', 'sandstone brick': 'default_sandstone_brick',
  'mossy slate brick': '~default_stone_brick',
  'amber trunk': 'default_tree', 'amber leaves': '~default_leaves', 'amber planks': 'default_wood',
  'silverbark trunk': 'default_aspen_tree', 'silverbark leaves': '~default_aspen_leaves|~default_leaves', 'silverbark planks': 'default_aspen_wood',
  'darkpine trunk': 'default_pine_tree', 'darkpine leaves': 'default_pine_needles', 'darkpine planks': 'default_pine_wood',
  'jungle trunk': 'default_jungletree', 'jungle leaves': 'default_jungleleaves', 'jungle planks': 'default_junglewood',
  'thorn trunk': 'default_acacia_tree', 'thorn leaves': 'default_acacia_leaves', 'thorn planks': 'default_acacia_wood',
  'willow trunk': '~default_tree', 'willow leaves': '~default_leaves', 'willow planks': '~default_wood',
  'blossom trunk': '~default_tree', 'blossom leaves': '~default_leaves', 'blossom planks': '~default_wood',
  'charred trunk': '~default_tree', 'charred planks': '~default_wood', cactus: 'default_cactus_side',
  'ember ore': 'default_stone+~default_mineral_coal', 'copper vein': 'default_stone+default_mineral_copper',
  'tide crystal': 'default_stone+default_mineral_diamond', 'clear glass': 'default_glass', bookshelf: 'default_bookshelf',
  'copper block': 'default_copper_block', 'crystal block': 'default_diamond_block', 'ember block': '~default_gold_block',
  thatch: 'farming_straw', 'hay bale': '~farming_straw', tuftgrass: 'default_grass_3', 'dry grass': 'default_dry_grass_3',
  'fern grass': 'default_fern_2', reeds: 'default_papyrus', sunwort: 'flowers_dandelion_yellow', mistbell: 'flowers_viola',
  'ember poppy': 'flowers_rose',
};
for (const c of ['white', 'red', 'blue', 'green', 'yellow', 'black']) SPECS[`${c} cloth`] = `wool_${c}`;

/** One entry per atlas tile: block tiles first, then the side or end tiles. */
export function tileSpecs(): [tile: number, block: number, spec: string][] {
  const list: [number, number, string][] = [];
  for (const b of BLOCKS) {
    const turf = b.name.endsWith(' turf');
    const spec = SPECS[b.name] ?? (turf ? '~default_grass' : undefined);
    if (spec) list.push([b.id, b.id, spec]);
  }
  EXTRA.forEach((id, i) => {
    const name = BLOCKS[id].name;
    const spec = name === 'moss turf' ? 'default_dirt+default_grass_side'
      : name.endsWith(' turf') ? 'default_dirt+~default_grass_side'
      : (SPECS[name] ?? '').replace(/(_tree)\b/, '$1_top');
    if (spec) list.push([BLOCKS.length + i, id, spec]);
  });
  return list;
}

const load = (name: string) => new Promise<HTMLImageElement | null>((done) => {
  const image = new Image();
  image.onload = () => done(image);
  image.onerror = () => done(null);
  image.src = `pack/${name}.png`;
});

/** Paints the installed pack over the built-in textures. Without a pack, nothing changes. */
export async function applyPack(atlas: HTMLCanvasElement) {
  const names: string[] = await fetch('pack/list.json').then((r) => r.json()).catch(() => []);
  if (!names.length) return;
  const images = new Map(await Promise.all(names.map(async (n) => [n, await load(n)] as const)));
  const ctx = atlas.getContext('2d')!;
  const tile = document.createElement('canvas');
  tile.width = tile.height = 16;
  const t = tile.getContext('2d', { willReadFrequently: true })!;
  for (const [index, id, spec] of tileSpecs()) {
    const layers = spec.split('+').map((layer) => {
      const found = layer.split('|').find((o) => images.get(o.replace('~', '')));
      return found && { image: images.get(found.replace('~', ''))!, tint: found.startsWith('~') };
    });
    if (!layers[0]) continue;
    t.clearRect(0, 0, 16, 16);
    for (const layer of layers) {
      if (!layer) continue;
      const one = document.createElement('canvas');
      one.width = one.height = 16;
      const o = one.getContext('2d')!;
      // animated textures are tall strips: the first square is one frame
      o.drawImage(layer.image, 0, 0, layer.image.width, layer.image.width, 0, 0, 16, 16);
      if (layer.tint) recolor(o, BLOCKS[id].color);
      t.drawImage(one, 0, 0);
    }
    const x = (index % ATLAS_COLS) * 16, y = Math.floor(index / ATLAS_COLS) * 16;
    ctx.clearRect(x, y, 16, 16);
    ctx.drawImage(tile, x, y);
  }
}

function recolor(ctx: CanvasRenderingContext2D, hex: string) {
  const data = ctx.getImageData(0, 0, 16, 16), p = data.data;
  const lum = (i: number) => p[i] * 0.3 + p[i + 1] * 0.6 + p[i + 2] * 0.1;
  let sum = 0, n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i + 3]) { sum += lum(i); n++; }
  const mean = sum / (n || 1) || 1, c = parseInt(hex.slice(1), 16);
  for (let i = 0; i < p.length; i += 4) {
    const light = lum(i) / mean;
    p[i] = ((c >> 16) & 255) * light;
    p[i + 1] = ((c >> 8) & 255) * light;
    p[i + 2] = (c & 255) * light;
  }
  ctx.putImageData(data, 0, 0);
}
