import * as THREE from 'three';
import { CHUNK } from '../../../shared/src/worldgen.ts';
import { ATLAS_COLS } from './mesher.ts';
import { TILE_SIZE, farMesh } from './farmesh.ts';
import { COMMON } from './lighting.ts';

export const FAR = 768; // how far the low-detail land reaches
const MASK = 128;

export function createFarTerrain(scene: THREE.Scene, uniforms: object, seed: number, atlas: HTMLCanvasElement) {
  // each block's distant colour is the average of its texture, so it matches the pack
  const ctx = atlas.getContext('2d')!, cache = new Map<number, number[]>();
  const colors = (id: number) => {
    let c = cache.get(id);
    if (!c) {
      const data = ctx.getImageData((id % ATLAS_COLS) * 16, Math.floor(id / ATLAS_COLS) * 16, 16, 16).data;
      const sum = [0, 0, 0];
      let n = 0;
      for (let i = 0; i < data.length; i += 4) if (data[i + 3] > 40) { sum[0] += data[i]; sum[1] += data[i + 1]; sum[2] += data[i + 2]; n++; }
      cache.set(id, (c = sum.map((v) => (v / (n || 1) / 255) ** 2.2)));
    }
    return c;
  };

  // marks the chunks drawn in full detail, so the rough land is cut away there
  const pixels = new Uint8Array(MASK * MASK * 4);
  const mask = new THREE.DataTexture(pixels, MASK, MASK);
  mask.wrapS = mask.wrapT = THREE.RepeatWrapping;
  const material = new THREE.ShaderMaterial({
    uniforms: Object.assign({ uMask: { value: mask } }, uniforms),
    vertexShader: `attribute vec3 color; varying vec3 vColor, vWorld;
      void main() { vColor = color; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `${COMMON}
      uniform sampler2D uMask;
      uniform float uFar, uClipY;
      varying vec3 vColor, vWorld;
      void main() {
        if (vWorld.y < uClipY) discard;
        vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
        vec2 chunk = floor((vWorld.xz - n.xz * 0.2) / ${CHUNK}.0);
        if (texture2D(uMask, (chunk + 0.5) / ${MASK}.0).r > 0.5) discard;
        vec3 toEye = cameraPosition - vWorld;
        float dist = length(toEye);
        vec3 light = uAmbient * (n.y * 0.25 + 0.75) + uLightColor * max(dot(n, uLightDir), 0.0) * 0.85 + 0.015;
        vec3 c = vColor * light;
        float fog = uUnder > 0.5 ? 1.0 : smoothstep(uFar * 0.35, uFar, dist);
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
  function update(at: { x: number; z: number }, drawn: Map<string, unknown>) {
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
      const x = cx + dx, z = cz + dz, key = `${x},${z}`, step = Math.hypot(dx, dz) < 2.5 ? 4 : 8;
      if (tiles.get(key)?.step === step) continue;
      if (tiles.has(key)) drop(key);
      const data = farMesh(seed, x, z, step, colors);
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.positions, 3));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(data.tint, 3));
      geometry.setIndex(data.indices);
      const mesh = new THREE.Mesh(geometry, material);
      scene.add(mesh);
      tiles.set(key, { mesh, step });
      return;
    }
  }
  return { update };
}
