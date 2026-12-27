import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockId } from '../shared/src/blocks.ts';
import { RECIPES, craft, fallDamage, parseSave, type Save } from '../shared/src/rules.ts';
import { createWorld } from '../client/src/game/world.ts';

test('a save round-trips the changed blocks, and bad files are refused', () => {
  const world = createWorld(3);
  world.set(-4, 70, 9, blockId('lantern'));
  const save: Save = { v: 1, seed: 3, time: 0.5, edits: world.save(), player: { x: 1, y: 2, z: 3, yaw: 0, pitch: 0, health: 20 },
    inventory: { counts: [[1, 2]], slots: Array(9).fill(0), selected: 0, creative: false } };
  const copy = createWorld(3);
  copy.load(parseSave(JSON.stringify(save)).edits);
  assert.equal(copy.get(-4, 70, 9), blockId('lantern'));
  assert.throws(() => parseSave('{"v":1}'));
  assert.throws(() => parseSave(JSON.stringify({ ...save, edits: { '0,0': [1, 999] } })));
});
test('crafting uses ingredients; short falls are safe', () => {
  const counts = new Map([[blockId('amber trunk'), 1]]);
  assert.ok(craft(counts, RECIPES[0]));
  assert.equal(counts.get(blockId('amber planks')), 4);
  assert.ok(!craft(counts, RECIPES[0]));
  assert.equal(fallDamage(3), 0);
  assert.equal(fallDamage(8), 5);
});
