import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BLOCKS, blockId } from '../shared/src/blocks.ts';
import { mesh } from '../client/src/engine/mesher.ts';
import { step, type Player } from '../client/src/game/player.ts';

const still = { forward: 0, right: 0, jump: false, sprint: false, yaw: 0 };
const floor = (_x: number, y: number) => (y < 0 ? blockId('slate') : 0);

test('registry has 45 blocks plus air, water and flows, with unique names', () => {
  assert.equal(BLOCKS.length, 109);
  assert.equal(new Set(BLOCKS.map((b) => b.name)).size, BLOCKS.length);
});
test('gravity lands the player on the floor', () => {
  const p: Player = { x: 0.5, y: 3, z: 0.5, vy: 0, onGround: false };
  for (let i = 0; i < 120; i++) step(p, still, 1 / 60, floor);
  assert.equal(p.y, 0);
  assert.ok(p.onGround);
});
test('walks up a slab but not a full block', () => {
  for (const [name, height] of [['slate slab', 0.5], ['slate', 0]] as const) {
    const get = (_x: number, y: number, z: number) => (y < 0 ? 9 : y === 0 && z < 0 ? blockId(name) : 0);
    const p: Player = { x: 0.5, y: 0, z: 0.5, vy: 0, onGround: true };
    for (let i = 0; i < 30; i++) step(p, { ...still, forward: 1 }, 1 / 60, get);
    assert.equal(p.y, height);
  }
});
test('a lone cube has six faces and touching cubes hide two', () => {
  const one = mesh((x, y, z) => (x === 0 && y === 0 && z === 0 ? 1 : 0), 1, 1, 1);
  assert.equal(one.solid.indices.length, 36);
  const two = mesh((x, y, z) => (x >= 0 && x < 2 && y === 0 && z === 0 ? 1 : 0), 2, 1, 1);
  assert.equal(two.solid.indices.length, 60);
});
test('a swimmer can climb onto a bank one block above the water', () => {
  const water = blockId('water');
  const get = (_x: number, y: number, z: number) => (y < 0 || (z < 0 && y < 4) ? blockId('slate') : y < 3 ? water : 0);
  const p: Player = { x: 0.5, y: 2, z: 1, vy: 0, onGround: false };
  let out = false;
  for (let i = 0; i < 180; i++) {
    step(p, { ...still, forward: 1, jump: true }, 1 / 60, get);
    out ||= p.z < -0.3 && p.y >= 4;
  }
  assert.ok(out);
});
test('every texture pack entry points at a real tile', async () => {
  const { tileSpecs } = await import('../client/src/engine/pack.ts');
  assert.ok(tileSpecs().length > 80);
  assert.ok(tileSpecs().every(([tile, id]) => BLOCKS[id] && tile >= 0));
});
