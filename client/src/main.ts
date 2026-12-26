import * as THREE from 'three';
import { mesh, type Geometry } from './engine/mesher.ts';
import { drawAtlas } from './engine/textures.ts';
import { EYE, step, type Player } from './game/player.ts';
import { createTestWorld, SX, SY, SZ } from './game/testworld.ts';

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fc4c9');
scene.fog = new THREE.Fog('#9fc4c9', 30, 80);
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 200);
camera.rotation.order = 'YXZ';

const map = new THREE.CanvasTexture(drawAtlas());
map.magFilter = map.minFilter = THREE.NearestFilter;
map.generateMipmaps = false;
map.colorSpace = THREE.SRGBColorSpace;

function add(g: Geometry, material: THREE.Material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(g.positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(g.uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(g.colors, 3));
  geo.setIndex(g.indices);
  scene.add(new THREE.Mesh(geo, material));
}
const world = createTestWorld();
const { solid, clear } = mesh(world.get, SX, SY, SZ);
add(solid, new THREE.MeshBasicMaterial({ map, vertexColors: true, alphaTest: 0.5 }));
add(clear, new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false }));

const player: Player = { x: 24, y: 4, z: 42, vy: 0, onGround: true };
let yaw = 0, pitch = 0;
const keys = new Set<string>();
const menu = document.getElementById('menu')!;
const jumpButton = document.getElementById('jump')!;
const pauseButton = document.getElementById('pause')!;
const canvas = renderer.domElement;
let running = false;
let stick: { id: number; x: number; y: number; dx: number; dy: number } | null = null;
let look: { id: number; x: number; y: number } | null = null;
let jumpHeld = false;

function setRunning(on: boolean) {
  running = on;
  menu.hidden = on;
  pauseButton.hidden = !on;
  jumpButton.hidden = !on || !matchMedia('(any-pointer: coarse)').matches;
  keys.clear();
  stick = look = null;
  jumpHeld = false;
}
// Mouse capture is optional: iPad Safari has none, so the game starts without it.
function capture() {
  try { Promise.resolve(canvas.requestPointerLock?.()).catch(() => {}); } catch {}
}
function turn(dx: number, dy: number, speed: number) {
  yaw -= dx * speed;
  pitch = Math.max(-1.55, Math.min(1.55, pitch - dy * speed));
}

menu.addEventListener('click', () => { setRunning(true); capture(); });
pauseButton.addEventListener('click', () => { document.exitPointerLock?.(); setRunning(false); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement) setRunning(false); });
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') setRunning(false);
  else if (running) { keys.add(e.code); e.preventDefault(); }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
addEventListener('mousemove', (e) => { if (document.pointerLockElement) turn(e.movementX, e.movementY, 0.0025); });

canvas.addEventListener('pointerdown', (e) => {
  if (!running || document.pointerLockElement) return;
  canvas.setPointerCapture(e.pointerId);
  if (e.pointerType === 'touch' && e.clientX < innerWidth / 2)
    stick ??= { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
  else look ??= { id: e.pointerId, x: e.clientX, y: e.clientY };
});
canvas.addEventListener('pointermove', (e) => {
  if (stick?.id === e.pointerId) {
    stick.dx = (e.clientX - stick.x) / 50;
    stick.dy = (e.clientY - stick.y) / 50;
  } else if (look?.id === e.pointerId) {
    turn(e.clientX - look.x, e.clientY - look.y, 0.006);
    look.x = e.clientX;
    look.y = e.clientY;
  }
});
for (const type of ['pointerup', 'pointercancel'] as const)
  canvas.addEventListener(type, (e) => {
    if (stick?.id === e.pointerId) stick = null;
    if (look?.id === e.pointerId) look = null;
  });
jumpButton.addEventListener('pointerdown', (e) => { jumpButton.setPointerCapture(e.pointerId); jumpHeld = true; });
for (const type of ['pointerup', 'pointercancel'] as const)
  jumpButton.addEventListener(type, () => { jumpHeld = false; });

function resize() {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
  if (running) {
    const push = stick ? Math.hypot(stick.dx, stick.dy) : 0;
    const moving = push > 0.25;
    step(player, {
      forward: axis('KeyW', 'KeyS') || (moving ? -stick!.dy : 0),
      right: axis('KeyD', 'KeyA') || (moving ? stick!.dx : 0),
      jump: keys.has('Space') || jumpHeld,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || push > 1.6,
      yaw,
    }, dt, world.get);
  }
  camera.position.set(player.x, player.y + EYE, player.z);
  camera.rotation.set(pitch, yaw, 0);
  renderer.render(scene, camera);
});
