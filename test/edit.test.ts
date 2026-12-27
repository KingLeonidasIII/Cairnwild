import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockId } from '../shared/src/blocks.ts';
import { createWorld, raycast } from '../client/src/game/world.ts';
import { chunkLight } from '../client/src/engine/light.ts';

test('changes survive a chunk being forgotten', () => {
  const world = createWorld(1);
  world.set(3, 80, 3, blockId('thatch'));
  world.prune(100, 100, 1);
  assert.equal(world.get(3, 80, 3), blockId('thatch'));
});
test('the ray finds a block and the empty cell in front of it', () => {
  const hit = raycast((x) => (x === 3 ? 1 : 0), [0.5, 0.5, 0.5], [1, 0, 0]);
  assert.deepEqual(hit, { cell: [3, 0, 0], before: [2, 0, 0] });
});
test('a lantern lights a shaded spot', () => {
  const world = createWorld(1);
  for (let x = 2; x < 9; x++) for (let z = 2; z < 9; z++) world.set(x, 90, z, blockId('slate'));
  const dark = chunkLight(world, 0, 0)(5, 80, 5);
  world.set(4, 80, 5, blockId('lantern'));
  assert.ok(chunkLight(world, 0, 0)(5, 80, 5) > dark);
});
test('leaves leave no baked shadow underneath', () => {
  const world = createWorld(1);
  for (let x = 2; x < 9; x++) for (let z = 2; z < 9; z++) world.set(x, 90, z, blockId('amber leaves'));
  assert.equal(chunkLight(world, 0, 0).sky(5, 89, 5), 1);
});
