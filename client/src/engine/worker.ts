// Builds landscape meshes in the background, so drawing never waits for them.
import { createWorld, type World } from '../game/world.ts';
import { CHUNK, HEIGHT } from '../../../shared/src/worldgen.ts';
import { chunkLight } from './light.ts';
import { mesh, type Geometry } from './mesher.ts';
import { farMesh } from './farmesh.ts';

let world: World, seed = 0;
const pack = (g: Geometry) => ({
  positions: new Float32Array(g.positions), uvs: new Float32Array(g.uvs), colors: new Float32Array(g.colors), indices: new Uint32Array(g.indices),
});

onmessage = ({ data: m }: MessageEvent) => {
  if (m.t === 'init') {
    seed = m.seed;
    world = createWorld(seed);
    world.load(m.edits);
  } else if (m.t === 'set') world.set(m.x, m.y, m.z, m.id);
  else if (m.t === 'chunk') {
    const hidden = new Set<string>(m.hidden), ox = m.x * CHUNK, oz = m.z * CHUNK;
    const built = mesh((x, y, z) => (hidden.size && hidden.has(`${ox + x},${y},${oz + z}`) ? 0 : world.get(ox + x, y, oz + z)),
      CHUNK, HEIGHT, CHUNK, chunkLight(world, m.x, m.z));
    const solid = pack(built.solid), clear = pack(built.clear);
    world.prune(m.cx, m.cz, m.keep);
    postMessage({ job: m.job, solid, clear }, { transfer: [...Object.values(solid), ...Object.values(clear)].map((a) => a.buffer) });
  } else if (m.t === 'far') {
    const data = farMesh(seed, m.x, m.z, m.step);
    const out = { positions: new Float32Array(data.positions), tiles: new Float32Array(data.tiles), indices: new Uint32Array(data.indices) };
    postMessage({ job: m.job, ...out }, { transfer: Object.values(out).map((a) => a.buffer) });
  }
};
