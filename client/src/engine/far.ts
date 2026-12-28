import * as THREE from 'three';
import { CHUNK } from '../../../shared/src/worldgen.ts';
import { blockId } from '../../../shared/src/blocks.ts';
import { ATLAS_COLS, ATLAS_ROWS, tileFor } from './mesher.ts';
import { TILE_SIZE } from './farmesh.ts';
import type { Builder } from './builder.ts';
import { COMMON } from './lighting.ts';

export const FAR = 768; // how far the low-detail land reaches
const MASK = 128;

export function createFarTerrain(scene: THREE.Scene, uniforms: object) {
  const water = tileFor(blockId('water'), 1);
  // marks the chunks drawn in full detail, so the rough land is cut away there
  const pixels = new Uint8Array(MASK * MASK * 4);
  const mask = new THREE.DataTexture(pixels, MASK, MASK);
  mask.wrapS = mask.wrapT = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uMask: { value: mask } }, uniforms),
    vertexShader: `attribute float tile; varying float vTile; varying vec3 vWorld;
      void main() { vTile = tile; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON}
      uniform sampler2D map, uMask;
      uniform float uFar, uClipY;
      varying float vTile;
      varying vec3 vWorld;
      void main() {
        if (vWorld.y < uClipY || uUnder > 0.5) discard;
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        vec2 chunk = floor((vWorld.xz - n.xz * 0.2) / ${CHUNK}.0);
        if (texture2D(uMask, (chunk + 0.5) / ${MASK}.0).r > 0.5) discard;

        // the same texture as up close, repeated once per block
        vec2 at = abs(n.y) > 0.5 ? vec2(vWorld.x, -vWorld.z) : vec2(abs(n.x) > 0.5 ? vWorld.z : vWorld.x, vWorld.y - 0.001);
        float id = floor(vTile + 0.5);
        vec2 cell = vec2(mod(id, ${ATLAS_COLS}.0), floor(id / ${ATLAS_COLS}.0));
        vec2 inner = clamp(fract(at), 0.01, 0.99);
        vec2 size = vec2(${ATLAS_COLS}.0, ${ATLAS_ROWS}.0);
        vec2 uv = vec2((cell.x + inner.x) / size.x, 1.0 - (cell.y + 1.0 - inner.y) / size.y);
        // capped so the smallest mip level never mixes neighbouring tiles
        vec4 tex = textureGrad(map, uv, clamp(dFdx(at), -0.5, 0.5) / size, clamp(dFdy(at), -0.5, 0.5) / size);

        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        // identical light to the near terrain, so there is no seam in brightness
        vec3 light = uAmbient * mix(vec3(0.75, 0.65, 0.55), vec3(1.0), n.y * 0.5 + 0.5)
          + uLightColor * max(dot(n, uLightDir), 0.0) + 0.015;
        vec3 c = tex.rgb * light;
        if (abs(id - ${water}.0) < 0.5 && n.y > 0.5) {
          vec3 V = toEye / dist;
          float fresnel = 0.04 + 0.96 * pow(1.0 - max(V.y, 0.0), 4.0);
          vec3 deep = vec3(0.015, 0.09, 0.14) * (uAmbient * 2.0 + uLightColor * 0.4);
          c = mix(deep, sky(reflect(-V, n)), clamp(fresnel * 1.5 + 0.1, 0.0, 1.0));
        }
        float fog = uUnder > 0.5 ? 1.0 : smoothstep(uFar * 0.5, uFar, dist);
        c = mix(c, sky(normalize(vec3(-toEye.x, 0.03 * dist, -toEye.z))), fog);
        gl_FragColor = finish(c, 1.0);
      }`,
  });

  const tiles = new Map<string, { mesh: THREE.Mesh; step: number }>();
  const reach = Math.ceil(FAR / TILE_SIZE);
  const offsets: [number, number][] = [];
  for (let x = -reach; x <= reach; x++) for (let z = -reach; z <= reach; z++)
    if (Math.hypot(x, z) <= reach + 0.5) offsets.push([x, z]);
  offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  let shown = '';

  function drop(key: string) {
    const old = tiles.get(key)!;
    scene.remove(old.mesh);
    old.mesh.geometry.dispose();
    tiles.delete(key);
  }

  /** Call every frame: refreshes the cut-out and builds at most one missing tile. */
  function update(at: { x: number; z: number }, drawn: Map<string, unknown>, builder: Builder) {
    const now = [...drawn.keys()].join(';');
    if (now !== shown) {
      shown = now;
      pixels.fill(0);
      for (const key of drawn.keys()) {
        const [x, z] = key.split(',').map(Number);
        pixels[((((z % MASK) + MASK) % MASK) * MASK + (((x % MASK) + MASK) % MASK)) * 4] = 255;
      }
      mask.needsUpdate = true;
    }
    const cx = Math.floor(at.x / TILE_SIZE), cz = Math.floor(at.z / TILE_SIZE);
    for (const key of tiles.keys()) {
      const [x, z] = key.split(',').map(Number);
      if (Math.hypot(x - cx, z - cz) > reach + 1.5) drop(key);
    }
    for (const [dx, dz] of offsets) {
      const x = cx + dx, z = cz + dz, key = `${x},${z}`, away = Math.hypot(dx, dz);
      // detail halves in stages: nearly block sized, then coarser, then coarsest
      const step = away < 1.5 ? 2 : away < 3.5 ? 4 : 8;
      if (tiles.get(key)?.step === step) continue;
      // one distant tile at a time, and never ahead of nearby land
      if (pending || builder.busy > 1) return;
      pending = true;
      builder.far(x, z, step).then((data) => { pending = false; add(key, step, data); });
      return;
    }
  }
  let pending = false;
  function add(key: string, step: number, data: { positions: Float32Array; tiles: Float32Array; indices: Uint32Array }) {
      if (tiles.has(key)) drop(key);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
      geometry.setAttribute('tile', new THREE.BufferAttribute(data.tiles, 1));
      geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
      const mesh = new THREE.Mesh(geometry, material);
      mesh.layers.set(1); // left out of the water reflection to save drawing time
      scene.add(mesh);
      tiles.set(key, { mesh, step });
  }
  return { update };
}
