import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockId } from '../shared/src/blocks.ts';
import { column, generateChunk } from '../shared/src/worldgen.ts';

test('the same seed always builds the same chunk', () => {
  assert.deepEqual(generateChunk(5, 2, -3), generateChunk(5, 2, -3));
  assert.notDeepEqual(generateChunk(5, 2, -3), generateChunk(6, 2, -3));
});
test('the world has ten regions, water, trees and glowing caves', () => {
  const regions = new Set<string>();
  for (let x = -4000; x < 4000; x += 40) for (let z = -4000; z < 4000; z += 40) regions.add(column(1234, x, z).region);
  assert.equal(regions.size, 10);
  const seen = new Set<number>();
  for (let cx = -30; cx <= 30; cx += 3) for (let cz = -30; cz <= 30; cz += 3)
    for (const block of generateChunk(1234, cx, cz)) seen.add(block);
  for (const name of ['water', 'glowcap', 'ember ore', 'amber trunk', 'silverbark trunk', 'darkpine trunk'])
    assert.ok(seen.has(blockId(name)), name);
});
test('snow never borders hot biomes and biome borders have no cliffs', () => {
  const cold = ['frost heights', 'pine hollows'];
  const hot = ['rust dunes', 'banded mesa', 'amber savanna', 'mistwood', 'ashlands'];
  for (let z = -900; z <= 900; z += 90) {
    let last = column(7, -1500, z);
    for (let x = -1499; x < 1500; x++) {
      const next = column(7, x, z);
      assert.ok(!(cold.includes(last.region) && hot.includes(next.region)) && !(hot.includes(last.region) && cold.includes(next.region)));
      if (next.region !== last.region) assert.ok(Math.abs(next.h - last.h) <= 10, `step of ${next.h - last.h}`);
      last = next;
    }
  }
});
test('lakes are never cut open into standing walls of water', () => {
  const water = blockId('water');
  let checked = 0;
  for (let cx = -24; cx <= 24; cx += 2) for (let cz = -24; cz <= 24; cz += 2) {
    const data = generateChunk(1234, cx, cz);
    const at = (x: number, y: number, z: number) => data[x + 16 * (z + 16 * y)];
    for (let y = 1; y <= 34; y++) for (let x = 1; x < 15; x++) for (let z = 1; z < 15; z++) {
      if (at(x, y, z) !== water) continue;
      checked++;
      for (const [a, c] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.notEqual(at(x + a, y, z + c), 0, `open side at chunk ${cx},${cz}`);
    }
  }
  assert.ok(checked > 1000);
});
