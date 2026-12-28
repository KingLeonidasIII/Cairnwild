import { test } from 'node:test';
import assert from 'node:assert/strict';
import { farMesh } from '../client/src/engine/farmesh.ts';

test('distant land loses detail in stages', () => {
  const [fine, middle, coarse] = [2, 4, 8].map((step) => farMesh(1234, 0, 0, step));
  assert.ok(fine.indices.length > middle.indices.length && middle.indices.length > coarse.indices.length);
  assert.equal(fine.positions.length / 3, fine.tiles.length);
});
