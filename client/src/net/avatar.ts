import * as THREE from 'three';
import { WEAPONS } from '../../../shared/src/weapons.ts';

// eight looks: shirt, trousers, skin, hair. The server gives each player in a room a different one.
const LOOKS = [['#c2473f', '#3b4a6b', '#e8b48c', '#4a2c1a'], ['#3f7fc2', '#4a3b30', '#8d5a3b', '#151515'], ['#4f9a52', '#5a4a6e', '#f1c9a5', '#d9a441'],
  ['#d8a02f', '#2f4f4a', '#b57a54', '#7a3320'], ['#8a55b5', '#33333d', '#f3d3b5', '#e8e2d0'], ['#2fa8a0', '#6b3b3b', '#6b4330', '#20160f'],
  ['#e0752f', '#394a2c', '#d9a07a', '#2f3b57'], ['#d76a9a', '#27364f', '#a9d18e', '#355e3b']];

export function box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) {
  // fixed shade per face, so the shape reads without scene lights
  const materials = [0.8, 0.8, 1, 0.5, 0.65, 0.9].map((shade) => {
    const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(shade) });
    m.userData.base = m.color.clone();
    return m;
  });
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), materials);
  mesh.position.set(x, y, z);
  return mesh;
}

export function weaponModel(index: number) {
  const g = new THREE.Object3D(), c = WEAPONS[index].color, wood = '#6e4a2c';
  if (index === 1) g.add(box(0.06, 0.14, 0.06, wood, 0, 0.02), box(0.08, 0.3, 0.03, c, 0, 0.24));
  if (index === 2) g.add(box(0.06, 0.18, 0.06, wood), box(0.24, 0.05, 0.07, '#4a3b30', 0, 0.11), box(0.1, 0.62, 0.04, c, 0, 0.44), box(0.04, 0.56, 0.05, '#ffd27a', 0, 0.44));
  if (index === 3) g.add(box(0.05, 1.3, 0.05, c, 0, 0.35), box(0.1, 0.22, 0.04, '#aeb6bd', 0, 1.1));
  if (index === 4) g.add(box(0.07, 0.75, 0.07, wood, 0, 0.25), box(0.36, 0.24, 0.24, c, 0, 0.68));
  if (index === 5) g.add(box(0.16, 0.18, 0.16, c, 0, 0.08), box(0.07, 0.08, 0.07, '#cfe8ee', 0, 0.21), box(0.09, 0.04, 0.09, wood, 0, 0.26));
  return g;
}

export function createAvatar(look: number) {
  const [shirt, legs, skin, hair] = LOOKS[look % 8];
  const root = new THREE.Object3D();
  const limb = (color: string, x: number, y: number, w: number) => {
    const joint = new THREE.Object3D();
    joint.position.set(x, y, 0);
    joint.add(box(w, 0.66, 0.22, color, 0, -0.33));
    root.add(joint);
    return joint;
  };
  const leftLeg = limb(legs, -0.12, 0.66, 0.22), rightLeg = limb(legs, 0.12, 0.66, 0.22);
  const leftArm = limb(shirt, -0.34, 1.3, 0.18), rightArm = limb(shirt, 0.34, 1.3, 0.18);
  const head = box(0.42, 0.42, 0.42, skin, 0, 1.54);
  root.add(box(0.48, 0.66, 0.26, shirt, 0, 0.99), head, box(0.45, 0.13, 0.45, hair, 0, 1.75),
    box(0.07, 0.06, 0.02, '#1d2230', -0.1, 1.56, -0.22), box(0.07, 0.06, 0.02, '#1d2230', 0.1, 1.56, -0.22));
  // every look also has its own extra, so players differ in silhouette and not only in colour
  const extras = [[], [box(0.46, 0.08, 0.66, legs, 0, 1.8, -0.1)], [box(0.34, 0.42, 0.18, '#7a5534', 0, 1.02, 0.23)],
    [box(0.1, 0.22, 0.1, '#eee3c4', -0.16, 1.9), box(0.1, 0.22, 0.1, '#eee3c4', 0.16, 1.9)],
    [box(0.46, 0.1, 0.46, '#f0c440', 0, 1.86), box(0.1, 0.1, 0.1, '#f0c440', 0, 1.95, -0.16)],
    [box(0.04, 0.3, 0.04, '#888888', 0, 1.95), box(0.11, 0.11, 0.11, '#ff5a4a', 0, 2.13)],
    [box(0.46, 0.11, 0.05, '#7fe4ff', 0, 1.57, -0.23)], [box(0.56, 0.7, 0.05, '#8b2f55', 0, 1, 0.18)]];
  root.add(...extras[look % 8]);
  const held = new THREE.Object3D();
  held.position.y = -0.62;
  held.rotation.x = -Math.PI / 2;
  rightArm.add(held);
  return { root, leftLeg, rightLeg, leftArm, rightArm, held };
}
