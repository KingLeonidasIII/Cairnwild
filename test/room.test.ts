import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRoom, MAX_PLAYERS } from '../server/src/room.ts';

test('a room holds eight players', () => {
  const room = createRoom('ABCDE', 1, null);
  for (let i = 0; i < MAX_PLAYERS; i++) assert.ok(room.join('x', () => {}));
  assert.equal(room.join('x', () => {}), null);
});
test('the server applies changes in reach and refuses the rest', () => {
  const room = createRoom('ABCDE', 1, null);
  const me = room.join('a', () => {})!;
  room.handle(me, { t: 'move', p: [0.5, 80, 0.5, 0] });
  room.handle(me, { t: 'set', x: 2, y: 81, z: 0, id: 1 });
  room.handle(me, { t: 'set', x: 40, y: 81, z: 0, id: 1 });
  room.handle(me, { t: 'set', x: 3, y: 81, z: 0, id: 999 });
  assert.equal(room.get(2, 81, 0), 1);
  assert.equal(room.get(40, 81, 0), 0);
  assert.equal(room.get(3, 81, 0), 0);
});
