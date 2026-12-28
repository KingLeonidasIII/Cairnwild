import { test } from 'node:test';
import assert from 'node:assert/strict';
import { farMesh } from '../client/src/engine/farmesh.ts';

test('distant land is light, and coarser further out', () => {
  const colors = () => [0.5, 0.5, 0.5];
  const near = farMesh(1234, 0, 0, 4, colors), far = farMesh(1234, 0, 0, 8, colors);
  assert.ok(near.indices.length > far.indices.length);
  assert.ok(far.positions.length / 3 < 8000);
  assert.equal(near.positions.length, near.tint.length);
});
