export type Shape = 'air' | 'cube' | 'slab' | 'cross' | 'liquid';
export type Pattern = 'noise' | 'brick' | 'planks' | 'bark' | 'leaf' | 'glass' | 'ore' | 'thatch' | 'plant';
export interface Block { id: number; name: string; shape: Shape; color: string; pattern: Pattern; light: number }

export const BLOCKS: Block[] = [{ id: 0, name: 'air', shape: 'air', color: '#000000', pattern: 'noise', light: 0 }];

// Ids are saved in worlds: only ever append to this list.
function add(shape: Shape, pattern: Pattern, list: string, light = 0) {
  for (const entry of list.split(',')) {
    const [name, color] = entry.split(':');
    BLOCKS.push({ id: BLOCKS.length, name, shape, color, pattern, light });
  }
}
add('cube', 'noise', 'moss turf:#5f8a46,frost turf:#a9c4bd,loam:#6b4a35,clay:#9a7b72,pale sand:#d8c99b,rust sand:#b8693f,gravel:#857f7a,snow:#eef3f5');
add('cube', 'noise', 'slate:#596070,mossy slate:#58705c');
add('cube', 'brick', 'slate brick:#666d7c');
add('cube', 'noise', 'chalk:#d9d6cb,basalt:#33323a,sandstone:#c2a46f');
for (const [tree, bark, leaf, plank] of [
  ['amber', '#6e4327', '#d8912f', '#b9783f'],
  ['silverbark', '#b9bbb4', '#8fb59a', '#d5c9ab'],
  ['darkpine', '#3d2c28', '#264f45', '#6f4a3c'],
]) {
  add('cube', 'bark', `${tree} trunk:${bark}`);
  add('cube', 'leaf', `${tree} leaves:${leaf}`);
  add('cube', 'planks', `${tree} planks:${plank}`);
}
add('cube', 'ore', 'ember ore:#ff7a3d,copper vein:#4fc3a1,tide crystal:#59b8ff');
add('cube', 'glass', 'clear glass:#cfe8ee,amber glass:#f0b23e,teal glass:#2fb5ab,rose glass:#e2789a');
add('cube', 'brick', 'clay brick:#a95543');
add('cube', 'thatch', 'thatch:#c9a94e');
add('cube', 'glass', 'lantern:#ffd27a', 14);
add('cube', 'ore', 'crystal lamp:#9fe8ff', 15);
add('cross', 'plant', 'glowcap:#7dffc4', 9);
add('cross', 'plant', 'tuftgrass:#7fae55,sunwort:#f2c53d,mistbell:#a993e8,reeds:#9aa85a');
add('slab', 'noise', 'slate slab:#596070');
add('slab', 'brick', 'slate brick slab:#666d7c');
add('slab', 'noise', 'sandstone slab:#c2a46f');
add('slab', 'planks', 'amber slab:#b9783f,silverbark slab:#d5c9ab,darkpine slab:#6f4a3c');
add('liquid', 'noise', 'water:#3d7fc4');
add('liquid', 'noise', [1, 2, 3, 4, 5, 6].map((n) => `flow ${n}:#3d7fc4`).join(','));

add('cube', 'noise', 'marsh turf:#5f7048,vale turf:#8fbc62,jungle turf:#2f8a3a,savanna turf:#c2ac54');
add('cube', 'noise', 'ash:#57535a,cinder rock:#2b2529,peat:#46382a,ice:#a9d3ee,red clay:#a84f38,ochre clay:#c98a3f,cream clay:#dcc29a');
add('cube', 'noise', 'magma rock:#e8622a', 10);
for (const [tree, bark, leaf] of [['willow', '#6b6248', '#7f9a55'], ['blossom', '#6a4048', '#f0a6c4'], ['jungle', '#5d4a2c', '#1f7d35'], ['thorn', '#8a6b52', '#8f9a3c']]) {
  add('cube', 'bark', `${tree} trunk:${bark}`);
  add('cube', 'leaf', `${tree} leaves:${leaf}`);
}
add('cube', 'bark', 'charred trunk:#2a2224,cactus:#4f8a4c');
add('cross', 'plant', 'dune grass:#c9b36a,dry grass:#9a7446,fern grass:#3f9a48,marsh orchid:#8fd0e8,petal bloom:#ff8fbe,ember poppy:#ff6a3a');
add('cross', 'plant', 'frost crystal:#bfe9ff,rose crystal:#ff9fd8', 11);

add('cube', 'noise', 'cobble:#83858b,mossy cobble:#7f8580,polished slate:#6a7181,polished chalk:#dedbd0,polished basalt:#3d3b45');
add('cube', 'brick', 'chalk brick:#d5d1c4,basalt brick:#46434f,sandstone brick:#c9a86f,mossy slate brick:#66735f');
add('cube', 'planks', 'willow planks:#8d8256,blossom planks:#d68f9a,jungle planks:#a8704a,thorn planks:#b9854f,charred planks:#453c3d');
add('cube', 'noise', 'white cloth:#e6e3dc,red cloth:#b23f3f,blue cloth:#3f63b0,green cloth:#4f8a46,yellow cloth:#dcb23c,black cloth:#2e2d33');
add('cube', 'noise', 'copper block:#c9764a,ember block:#e0662f,crystal block:#5fb4e8,bookshelf:#a9743f,crate:#b0804a,hay bale:#d1ab45');

export const blockId = (name: string): number => {
  const b = BLOCKS.find((b) => b.name === name);
  if (!b) throw new Error(`unknown block ${name}`);
  return b.id;
};
export const isOpaqueCube = (id: number): boolean => {
  const b = BLOCKS[id];
  return b.shape === 'cube' && b.pattern !== 'glass';
};
/** Height of the collision box inside a cell; 0 means walk-through. */
export const solidHeight = (id: number): number =>
  BLOCKS[id].shape === 'cube' ? 1 : BLOCKS[id].shape === 'slab' ? 0.5 : 0;
