import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockId } from '../shared/src/blocks.ts';
import { column, generateChunk } from '../shared/src/worldgen.ts';

test('the same seed always builds the same chunk', () => {
  assert.deepEqual(generateChunk(5, 2, -3), generateChunk(5, 2, -3));
  assert.notDeepEqual(generateChunk(5, 2, -3), generateChunk(6, 2, -3));
});
test('the world has four regions, water, trees and glowing caves', () => {
  const regions = new Set<string>();
  for (let x = -1500; x < 1500; x += 25) for (let z = -1500; z < 1500; z += 25) regions.add(column(1234, x, z).region);
  assert.equal(regions.size, 4);
  const seen = new Set<number>();
  for (let cx = -30; cx <= 30; cx += 3) for (let cz = -30; cz <= 30; cz += 3)
    for (const block of generateChunk(1234, cx, cz)) seen.add(block);
  for (const name of ['water', 'glowcap', 'ember ore', 'amber trunk', 'silverbark trunk', 'darkpine trunk'])
    assert.ok(seen.has(blockId(name)), name);
});
