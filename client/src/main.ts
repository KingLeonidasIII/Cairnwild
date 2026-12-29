import * as THREE from 'three';
import { mesh, type Geometry } from './engine/mesher.ts';
import { drawAtlas } from './engine/textures.ts';
import { collides, EYE, step, type Player } from './game/player.ts';
import { createWorld, raycast } from './game/world.ts';
import { createLighting } from './engine/lighting.ts';
import { createPhysics } from '../../shared/src/physics.ts';
import { FAR, createFarTerrain } from './engine/far.ts';
import { applyPack } from './engine/pack.ts';
import { createCombat } from './game/combat.ts';
import { createBuilder } from './engine/builder.ts';
import { createHud } from './ui/hud.ts';
import { BLOCKS, isOpaqueCube } from '../../shared/src/blocks.ts';
import { MOODS, createAmbience } from './audio/ambience.ts';
import { CHUNK, HEIGHT, column } from '../../shared/src/worldgen.ts';

import { DAY_SECONDS, MAX_HEALTH, daylight, fallDamage, type Save } from '../../shared/src/rules.ts';
import { connect, createCompany, roomMenu } from './net/remote.ts';
import { readSave, saveMenu, writeSave } from './storage/saves.ts';

async function start() {
const cover = document.createElement('div');
cover.style.cssText = 'position:fixed;inset:0;display:grid;place-content:center;padding:24px;background:#17262b;color:#f3e3bd;z-index:5';
document.body.append(cover);
const tell = (text: string) => { cover.textContent = text; cover.style.display = text ? 'grid' : 'none'; };
tell('');
// a damaged or blocked save must not stop the game; autosave stays off so it is not overwritten
let canSave = true;
const saved = await readSave().catch(() => { canSave = false; return null; });
const RADIUS = 5; // chunks drawn in each direction

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color('#9fc4c9');
scene.fog = new THREE.Fog('#9fc4c9', RADIUS * CHUNK * 0.6, RADIUS * CHUNK);
const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 1400);
camera.rotation.order = 'YXZ';

const atlas = drawAtlas();
await applyPack(atlas);
const map = new THREE.CanvasTexture(atlas);
map.magFilter = map.minFilter = THREE.NearestFilter;
map.generateMipmaps = false;
map.colorSpace = THREE.SRGBColorSpace;

const lighting = createLighting(renderer, scene, map, FAR);
const room = await connect(saved, tell);
if (room) canSave = false; // a room must not overwrite your single-player world
const seed = room?.welcome.seed ?? saved?.seed ?? (Number(new URLSearchParams(location.search).get('seed')) || 1234);
const world = createWorld(seed);
const distant = createFarTerrain(scene, lighting.uniforms);
if (room) world.load(room.welcome.edits);
else if (saved) world.load(saved.edits);

function toMesh(g: Geometry | Record<keyof Geometry, ArrayLike<number>>, material: THREE.Material) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(Float32Array.from(g.positions), 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(Float32Array.from(g.uvs), 2));
  geo.setAttribute('color', new THREE.BufferAttribute(Float32Array.from(g.colors), 3));
  geo.setIndex(new THREE.BufferAttribute(Uint32Array.from(g.indices), 1));
  return new THREE.Mesh(geo, material);
}

const drawn = new Map<string, THREE.Group>();
const offsets: [number, number][] = [];
for (let x = -RADIUS; x <= RADIUS; x++) for (let z = -RADIUS; z <= RADIUS; z++) offsets.push([x, z]);
offsets.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

// blocks still in the air are left out of the landscape until they land
const airborne = new Set<string>();
const falls: { object: THREE.Mesh; key: string; x: number; z: number; from: number; to: number; age: number }[] = [];
// the worker keeps its own copy of the world and is told about every change
const builder = createBuilder(seed, world.save());
world.watch(builder.set);
let center = [0, 0];
const requested = new Set<string>();

async function build(x: number, z: number) {
  const key = `${x},${z}`;
  requested.add(key);
  const { solid, clear } = await builder.chunk(x, z, [...airborne], center[0], center[1], RADIUS + 3);
  requested.delete(key);
  if (Math.max(Math.abs(x - center[0]), Math.abs(z - center[1])) > RADIUS + 1) return;
  discard(key);
  const group = new THREE.Group();
  group.position.set(x * CHUNK, 0, z * CHUNK);
  const ground = toMesh(solid, lighting.solid), glassy = toMesh(clear, lighting.clear);
  ground.layers.enable(2); // casts shadows
  glassy.layers.set(1);
  group.add(ground, glassy);
  scene.add(group);
  drawn.set(key, group);
  lighting.invalidate();
}
function discard(key: string) {
  const group = drawn.get(key);
  if (!group) return;
  group.children.forEach((m) => (m as THREE.Mesh).geometry.dispose());
  scene.remove(group);
  drawn.delete(key);
}

const dirty = new Set<string>();
/** Keeps a couple of jobs waiting at the worker: changed chunks first, then the nearest missing one. */
function stream(px: number, pz: number) {
  const cx = Math.floor(px / CHUNK), cz = Math.floor(pz / CHUNK);
  if (cx !== center[0] || cz !== center[1]) {
    center = [cx, cz];
    world.prune(cx, cz, RADIUS + 2);
  }
  for (const key of drawn.keys()) {
    const [x, z] = key.split(',').map(Number);
    if (Math.max(Math.abs(x - cx), Math.abs(z - cz)) <= RADIUS + 1) continue;
    discard(key);
    dirty.delete(key);
  }
  while (builder.busy < 3) {
    const [changed] = dirty;
    if (changed) {
      dirty.delete(changed);
      const [x, z] = changed.split(',').map(Number);
      build(x, z);
      continue;
    }
    const next = offsets.find(([x, z]) => !drawn.has(`${cx + x},${cz + z}`) && !requested.has(`${cx + x},${cz + z}`));
    if (!next) return;
    build(cx + next[0], cz + next[1]);
  }
}

const player: Player = { ...world.spawn(), vy: 0, onGround: false };
while (collides(world.get, player.x, player.y, player.z)) player.y++;
if (saved && !room) Object.assign(player, { x: saved.player.x, y: saved.player.y, z: saved.player.z });
stream(player.x, player.z);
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

const hud = createHud(atlas, () => { if (running) capture(); });
const touch = matchMedia('(any-pointer: coarse)').matches;
const outline = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(1.01, 1.01, 1.01)),
  new THREE.LineBasicMaterial({ color: '#17262b' }));
outline.layers.set(1); // keeps it out of the water's reflection
scene.add(outline);

function target() {
  const d = camera.getWorldDirection(new THREE.Vector3());
  return raycast(world.get, [camera.position.x, camera.position.y, camera.position.z], [d.x, d.y, d.z]);
}
/** Redraws the edited chunk at once and its neighbours over the next frames. */
function changed(x: number, z: number) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  const local = [x - cx * CHUNK, z - cz * CHUNK];
  let around = local.some((v) => v === 0 || v === CHUNK - 1);
  for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
    around ||= world.lights(cx + dx, cz + dz).length > 0;
  build(cx, cz);
  if (around)
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
      if ((dx || dz) && drawn.has(`${cx + dx},${cz + dz}`)) dirty.add(`${cx + dx},${cz + dz}`);
}
/** Marks a chunk for redrawing later, plus its neighbour when the cell is on the border. */
function touched(x: number, z: number) {
  for (const [dx, dz] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const key = `${Math.floor((x + dx) / CHUNK)},${Math.floor((z + dz) / CHUNK)}`;
    if (drawn.has(key)) dirty.add(key);
  }
}
function drop(x: number, from: number, to: number, z: number, id: number) {
  const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
  if (!drawn.has(`${cx},${cz}`)) return;
  const object = toMesh(mesh((i, j, k) => (i || j || k ? 0 : id), 1, 1, 1).solid, lighting.solid);
  object.position.set(x, from, z);
  object.layers.enable(2);
  scene.add(object);
  const key = `${x},${to},${z}`;
  airborne.add(key);
  falls.push({ object, key, x: cx, z: cz, from, to, age: 0 });
  build(cx, cz);
}
/** Moves falling blocks, speeding up like real gravity. */
function animateFalls(dt: number) {
  for (let i = falls.length - 1; i >= 0; i--) {
    const f = falls[i];
    f.age += dt;
    const y = f.from - 13 * f.age * f.age;
    f.object.position.y = Math.max(f.to, y);
    if (y > f.to) continue;
    airborne.delete(f.key);
    // the falling cube stays until the landscape that includes it has arrived
    build(f.x, f.z).then(() => { scene.remove(f.object); f.object.geometry.dispose(); });
    const [bx, by, bz] = f.key.split(',').map(Number);
    ambience.play('place', BLOCKS[world.get(bx, by, bz)].name, Math.hypot(bx - player.x, bz - player.z));
    falls.splice(i, 1);
  }
}
// in a room the server runs the physics
const physics = room ? null : createPhysics(world.get, (x, y, z, id) => {
  world.set(x, y, z, id);
  touched(x, z);
}, drop);
let physicsWait = 0;
function breakBlock() {
  const hit = target();
  if (!hit || hit.cell[1] < 1) return;
  const [x, y, z] = hit.cell;
  ambience.play('break', BLOCKS[world.get(x, y, z)].name);
  hud.collect(world.get(x, y, z));
  world.set(x, y, z, 0);
  room?.send({ t: 'set', x, y, z, id: 0 });
  // plants cannot float
  const above = world.get(x, y + 1, z);
  if (BLOCKS[above].shape === 'cross') {
    hud.collect(above);
    world.set(x, y + 1, z, 0);
  }
  physics?.wake(x, y, z);
  physics?.wake(x, y + 1, z);
  changed(x, z);
}
function placeBlock() {
  const hit = target(), id = hud.held();
  if (!hit || !id) return;
  // placing on a plant replaces it
  const cell = BLOCKS[world.get(...hit.cell)].shape === 'cross' ? hit.cell : hit.before;
  if (!cell) return;
  const [x, y, z] = cell;
  if (y < 1 || y >= HEIGHT) return;
  if (BLOCKS[id].shape === 'cross' && !isOpaqueCube(world.get(x, y - 1, z))) return;
  const previous = world.get(x, y, z);
  world.set(x, y, z, id);
  if (collides(world.get, player.x, player.y, player.z)) return world.set(x, y, z, previous);
  hud.used(id);
  ambience.play('place', BLOCKS[id].name);
  physics?.wake(x, y, z);
  room?.send({ t: 'set', x, y, z, id });
  changed(x, z);
}
function openBag() {
  hud.toggle();
  keys.clear();
  if (hud.open) document.exitPointerLock?.();
}

function setRunning(on: boolean) {
  running = on;
  menu.hidden = on;
  pauseButton.hidden = !on;
  bagButton.hidden = !on;
  jumpButton.hidden = !on || !touch;
  hud.show(on, touch);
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

const ambience = createAmbience(world.get);
menu.addEventListener('click', () => { ambience.start(); setRunning(true); capture(); });
pauseButton.addEventListener('click', () => { document.exitPointerLock?.(); setRunning(false); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !hud.open) setRunning(false); });
addEventListener('keydown', (e) => {
  if (e.code === 'Escape') return hud.open ? hud.toggle(false) : setRunning(false);
  if (!running || e.target instanceof HTMLInputElement) return;
  e.preventDefault();
  if (e.code === 'KeyE') return openBag();
  if (hud.open) return;
  if (e.code === 'KeyQ') breakBlock();
  else if (e.code === 'KeyR') placeBlock();
  else if (/^Digit[1-9]$/.test(e.code)) hud.select(Number(e.code.slice(5)) - 1);
  else keys.add(e.code);
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());
addEventListener('mousemove', (e) => { if (document.pointerLockElement) turn(e.movementX, e.movementY, 0.0025); });

addEventListener('wheel', (e) => { if (running && !hud.open) hud.select(hud.selected + Math.sign(e.deltaY)); });
addEventListener('contextmenu', (e) => e.preventDefault());
addEventListener('mousedown', (e) => {
  if (!document.pointerLockElement) return;
  if (e.button === 0 && !combat.attack()) breakBlock();
  if (e.button === 2) placeBlock();
});
document.getElementById('break')!.addEventListener('pointerdown', breakBlock);
document.getElementById('place')!.addEventListener('pointerdown', placeBlock);
const bagButton = document.createElement('button');
bagButton.textContent = 'Blocks';
bagButton.style.cssText = 'top:12px;left:12px;padding:8px 14px';
bagButton.hidden = true;
document.body.append(bagButton);
bagButton.addEventListener('click', openBag);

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

if (saved && !room) {
  ({ yaw, pitch } = saved.player);
  hud.restore(saved.inventory);
}
if (room) {
  hud.restore({ ...hud.state(), creative: room.welcome.creative, counts: room.welcome.counts });
  document.getElementById('mode')!.hidden = true;
}
let health = (!room && saved?.player.health) || MAX_HEALTH;
let time = room?.welcome.time ?? saved?.time ?? 0.1;
let peak = player.y, rest = 0, sinceSave = 0;
const hearts = document.createElement('div');
hearts.id = 'hearts';
hearts.style.cssText = 'position:fixed;bottom:60px;left:50%;transform:translateX(-50%);color:#ff6f61;text-shadow:0 1px 2px #000;pointer-events:none;white-space:nowrap';
document.body.append(hearts);

const current = (): Save => ({
  v: 1, seed, time, edits: world.save(), inventory: hud.state(),
  player: { x: player.x, y: player.y, z: player.z, yaw, pitch, health },
});
const autosave = () => { if (canSave) writeSave(current()).catch(() => {}); };
roomMenu(menu);
let company: ReturnType<typeof createCompany> | null = null;
if (room) {
  company = createCompany(scene, room.send, room.welcome.code);
  room.listen((msg) => {
    if (msg.t === 'set') {
      world.set(msg.x, msg.y, msg.z, msg.id);
      touched(msg.x, msg.z);
    } else if (msg.t === 'fall') {
      drop(msg.x, msg.from, msg.to, msg.z, msg.id);
    } else if (msg.t === 'inv') hud.restore({ ...hud.state(), counts: msg.counts });
    else if (msg.t === 'hurt') combat.hurt(msg);
    else if (msg.t === 'dealt') ambience.effect('hit');
    else if (msg.t === 'mode') hud.restore({ ...hud.state(), creative: msg.creative });
    else {
      // only the host gets the mode button
      if (msg.t === 'players') document.getElementById('mode')!.hidden = msg.list[0]?.[0] !== room.welcome.id;
      company!.on(msg);
    }
  });
  // runs after the menu has flipped its own mode
  document.getElementById('mode')!.addEventListener('click', () => room.send({ t: 'mode', creative: hud.creative }));
  document.getElementById('craft')!.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button');
    if (b) room.send({ t: 'craft', i: Number(b.dataset.r) });
  }, true);
  let sent = '';
  setInterval(() => room.keep(current()), 5000);
  setInterval(() => {
    const p = [player.x, player.y, player.z, yaw].map((v) => Math.round(v * 100) / 100);
    if (String(p) !== sent) { sent = String(p); room.send({ t: 'move', p }); }
  }, 100);
}
saveMenu(menu, current, () => { canSave = false; });
document.addEventListener('visibilitychange', () => { if (document.hidden) autosave(); });
pauseButton.addEventListener('click', autosave);

/** Fall damage, slow healing and respawning. */
function updateHealth(dt: number) {
  const wet = BLOCKS[world.get(Math.floor(player.x), Math.floor(player.y + 0.4), Math.floor(player.z))].shape === 'liquid';
  if (player.onGround && !hud.creative) {
    const hurt = fallDamage(peak - player.y);
    if (hurt) { health -= hurt; rest = 0; }
  }
  peak = player.onGround || wet || hud.creative ? player.y : Math.max(peak, player.y);
  rest += dt;
  if (health < MAX_HEALTH && rest > 6) { health++; rest = 4; }
  if (health <= 0) {
    room?.send({ t: 'died' });
    Object.assign(player, world.spawn(), { vy: 0 });
    while (collides(world.get, player.x, player.y, player.z)) player.y++;
    peak = player.y;
    health = MAX_HEALTH;
  }
}

// coordinates, counted from the spawn point
const origin = world.spawn();
const coords = document.createElement('div');
coords.id = 'coords';
coords.style.cssText = 'position:fixed;top:calc(12px + env(safe-area-inset-top));left:112px;padding:8px 14px;border-radius:14px;background:#111b1ee0;color:#f6ecd2;font-weight:600;font-variant-numeric:tabular-nums;pointer-events:none';
document.body.append(coords);
const combat = createCombat({
  camera, scene, player, get: world.get, send: room?.send, play: ambience.effect,
  aim: (reach) => {
    const dir = camera.getWorldDirection(new THREE.Vector3()), block = target();
    const wall = block ? camera.position.distanceTo(new THREE.Vector3(...block.cell).addScalar(0.5)) : Infinity;
    return company?.aim(camera.position, dir, reach, wall) ?? null;
  },
  damage: (amount) => { health = Math.min(MAX_HEALTH, health - amount); if (amount > 0) rest = 0; },
});
let last = performance.now();
renderer.setAnimationLoop((now: number) => {
  const dt = Math.max(0, Math.min((now - last) / 1000, 0.05));
  last = now;
  const axis = (a: string, b: string) => Number(keys.has(a)) - Number(keys.has(b));
  if (running && !hud.open) {
    const push = stick ? Math.hypot(stick.dx, stick.dy) : 0;
    const moving = push > 0.25;
    step(player, {
      forward: axis('KeyW', 'KeyS') || (moving ? -stick!.dy : 0),
      right: axis('KeyD', 'KeyA') || (moving ? stick!.dx : 0),
      jump: keys.has('Space') || jumpHeld,
      sprint: keys.has('ShiftLeft') || keys.has('ShiftRight') || push > 1.6,
      yaw,
    }, dt, world.get);
    updateHealth(dt);
    physicsWait += dt;
    if (physicsWait > 0.2) { physicsWait = 0; physics?.tick(); }
    time = (time + dt / DAY_SECONDS) % 1;
    sinceSave += dt;
    if (sinceSave > 10) { sinceSave = 0; autosave(); }
  }
  coords.hidden = !running;
  coords.textContent = 'X ' + (Math.floor(player.x) - Math.floor(origin.x)) + '   Z ' + (Math.floor(player.z) - Math.floor(origin.z));
  combat.tick(dt, running && !hud.open, touch);
  company?.tick(dt, camera, Math.max(0.2, daylight(time)));
  animateFalls(dt);
  stream(player.x, player.z);
  distant.update(player, drawn, builder);
  camera.position.set(player.x, player.y + EYE, player.z);
  camera.rotation.set(pitch, yaw, 0);
  const aim = running ? target() : null;
  outline.visible = !!aim;
  if (aim) outline.position.set(aim.cell[0] + 0.5, aim.cell[1] + 0.5, aim.cell[2] + 0.5);
  hearts.textContent = (hud.creative && !room) || !running ? '' : '◆'.repeat(Math.max(0, Math.ceil(health / 2))) + '◇'.repeat(10 - Math.max(0, Math.ceil(health / 2)));
  const eye = world.get(Math.floor(camera.position.x), Math.floor(camera.position.y), Math.floor(camera.position.z));
  const { region } = column(seed, Math.floor(player.x), Math.floor(player.z));
  const under = BLOCKS[eye].shape === 'liquid';
  ambience.update(region, under, running, player, time);
  lighting.render(camera, time, now / 1000, under, [MOODS[region][0], MOODS[region][1]]);
});
}
start();
