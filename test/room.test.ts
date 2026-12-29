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
test('players get different looks, and hits need reach', () => {
  const room = createRoom('ABCDE', 1, null);
  const got: any[] = [];
  const a = room.join('a', () => {})!, b = room.join('b', (m) => got.push(m))!;
  assert.notEqual(a.look, b.look);
  room.handle(a, { t: 'move', p: [0.5, 80, 0.5, 0] });
  room.handle(b, { t: 'move', p: [20, 80, 0.5, 0] });
  room.handle(a, { t: 'hit', target: b.id });
  assert.ok(!got.some((m) => m.t === 'hurt'));
  room.handle(b, { t: 'move', p: [2.5, 80, 0.5, 0] });
  room.handle(a, { t: 'hit', target: b.id });
  assert.equal(got.find((m) => m.t === 'hurt').amount, 1);
});
test('only the host can switch the room to creative', () => {
  const room = createRoom('ABCDE', 1, null);
  const seen: any[] = [];
  const host = room.join('host', (m) => seen.push(m))!, guest = room.join('guest', () => {})!;
  room.handle(guest, { t: 'mode', creative: false });
  assert.ok(!seen.some((m) => m.t === 'mode'));
  room.handle(host, { t: 'mode', creative: false });
  assert.equal(seen.find((m) => m.t === 'mode').creative, false);
});
