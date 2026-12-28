import { test } from 'node:test';
import assert from 'node:assert/strict';
import { materialOf } from '../client/src/audio/ambience.ts';

test('blocks sound like what they are made of', () => {
  assert.equal(materialOf('slate brick'), 'stone');
  assert.equal(materialOf('amber planks'), 'wood');
  assert.equal(materialOf('moss turf'), 'grass');
  assert.equal(materialOf('clear glass'), 'glass');
  assert.equal(materialOf('pale sand'), 'sand');
});
