import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blockId } from '../shared/src/blocks.ts';
import { createPhysics, level } from '../shared/src/physics.ts';

function box() {
  const cells = new Map<string, number>();
  const get = (x: number, y: number, z: number) => cells.get(`${x},${y},${z}`) ?? (y < 10 ? blockId('slate') : 0);
  const set = (x: number, y: number, z: number, id: number) => { cells.set(`${x},${y},${z}`, id); };
  const physics = createPhysics(get, set);
  const run = () => { for (let i = 0; i < 60 && physics.busy; i++) physics.tick(); };
  return { get, set, physics, run };
}
test('sand falls until it lands', () => {
  const { get, set, physics, run } = box();
  set(0, 15, 0, blockId('pale sand'));
  physics.wake(0, 15, 0);
  run();
  assert.equal(get(0, 10, 0), blockId('pale sand'));
  assert.equal(get(0, 15, 0), 0);
});
test('water spreads six blocks and drains when its source is gone', () => {
  const { get, set, physics, run } = box();
  set(0, 10, 0, blockId('water'));
  physics.wake(0, 10, 0);
  run();
  assert.equal(level(get(6, 10, 0)), 6);
  assert.equal(get(7, 10, 0), 0);
  set(0, 10, 0, 0);
  physics.wake(0, 10, 0);
  run();
  assert.equal(get(3, 10, 0), 0);
});
test('a fall is reported once, from start to landing', () => {
  const { set, get } = box();
  const seen: number[][] = [];
  const physics = createPhysics(get, set, (...fall) => seen.push(fall));
  set(0, 15, 0, blockId('snow'));
  physics.wake(0, 15, 0);
  physics.tick();
  assert.deepEqual(seen, [[0, 15, 10, 0, blockId('snow')]]);
});
