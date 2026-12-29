import { BLOCKS, isOpaqueCube, solidHeight } from '../../shared/src/blocks.ts';
import { DAY_SECONDS, RECIPES, craft, type Save } from '../../shared/src/rules.ts';
import { WEAPONS } from '../../shared/src/weapons.ts';
import { createPhysics } from '../../shared/src/physics.ts';
import { createWorld } from '../../client/src/game/world.ts';

export const MAX_PLAYERS = 8, IDLE_MS = 10 * 60_000;
export interface Member {
  id: number; look: number; weapon: number; struck: number; attacker: string; name: string; pos: number[] | null; counts: Map<number, number>;
  active: number; budget: number; refill: number; send: (msg: object) => void;
}
const clean = (v: unknown, max: number) => String(v ?? '').replace(/[\x00-\x1f]/g, '').trim().slice(0, max);

export function createRoom(code: string, seed: number, save: Save | null, now = Date.now) {
  const world = createWorld(seed);
  if (save) world.load(save.edits);
  let creative = save?.inventory.creative ?? true;
  const started = now() - (save?.time ?? 0.1) * DAY_SECONDS * 1000;
  const members = new Set<Member>();
  let nextId = 1;
  const physics = createPhysics(world.get, (x, y, z, id) => {
    world.set(x, y, z, id);
    all({ t: 'set', x, y, z, id });
  }, (x, from, to, z, id) => all({ t: 'fall', x, from, to, z, id }));
  const all = (msg: object, except?: Member) => members.forEach((m) => { if (m !== except) m.send(msg); });
  const roster = () => all({ t: 'players', list: [...members].map((m) => [m.id, m.name, m.look, m.weapon]) });

  function join(name: unknown, send: Member['send']): Member | null {
    if (members.size >= MAX_PLAYERS) return null;
    const id = nextId++;
    const taken = new Set([...members].map((m) => m.look));
    const look = [0, 1, 2, 3, 4, 5, 6, 7].find((n) => !taken.has(n))!;
    const me: Member = { id, look, weapon: 0, struck: 0, attacker: '', name: clean(name, 16) || `Wanderer ${id}`, pos: null,
      counts: new Map(id === 1 ? save?.inventory.counts : []), active: now(), budget: 20, refill: now(), send };
    members.add(me);
    send({ t: 'welcome', code, id, seed, creative, time: ((now() - started) / 1000 / DAY_SECONDS) % 1,
      edits: world.save(), counts: [...me.counts] });
    for (const m of members) if (m.pos) send({ t: 'moved', id: m.id, p: m.pos });
    roster();
    return me;
  }

  /** Applies one block change if the player is allowed to make it. */
  function trySet(me: Member, x: number, y: number, z: number, id: number): boolean {
    if (![x, y, z, id].every(Number.isInteger) || y < 1 || y >= 96 || !me.pos) return false;
    const b = BLOCKS[id];
    if (!b || b.shape === 'liquid') return false;
    if (Math.hypot(x + 0.5 - me.pos[0], y + 0.5 - me.pos[1] - 1.5, z + 0.5 - me.pos[2]) > 8) return false;
    const before = world.get(x, y, z), old = BLOCKS[before];
    const give = (block: number) => me.counts.set(block, (me.counts.get(block) ?? 0) + 1);
    if (!id) {
      if (old.shape === 'air' || old.shape === 'liquid') return false;
      give(before);
    } else {
      if (old.shape === 'cube' || old.shape === 'slab') return false;
      if (b.shape === 'cross' && !isOpaqueCube(world.get(x, y - 1, z))) return false;
      const height = solidHeight(id);
      const blocked = height && [...members].some(({ pos }) => pos && Math.abs(pos[0] - x - 0.5) < 0.79
        && Math.abs(pos[2] - z - 0.5) < 0.79 && pos[1] < y + height - 0.01 && pos[1] + 1.7 > y);
      if (blocked || (!creative && !me.counts.get(id))) return false;
      if (!creative) me.counts.set(id, me.counts.get(id)! - 1);
    }
    world.set(x, y, z, id);
    all({ t: 'set', x, y, z, id }, me);
    physics.wake(x, y, z);
    const above = world.get(x, y + 1, z);
    if (!id && BLOCKS[above].shape === 'cross') {
      give(above);
      world.set(x, y + 1, z, 0);
      physics.wake(x, y + 1, z);
      all({ t: 'set', x, y: y + 1, z, id: 0 });
    }
    return true;
  }

  /** A hit counts only if the weapon is ready, the target is in reach and no wall is between. */
  function hit(me: Member, id: unknown) {
    const target = [...members].find((m) => m.id === id && m !== me), w = WEAPONS[me.weapon];
    if (!target?.pos || !me.pos || !w.damage || now() - me.struck < w.cooldown * 900) return;
    const [ax, ay, az] = me.pos, [bx, by, bz] = target.pos;
    const flat = Math.hypot(bx - ax, bz - az), away = Math.hypot(flat, by - ay);
    if (away > w.reach + 1) return;
    for (let t = 0.1; t < 0.9; t += 0.1) {
      const b = BLOCKS[world.get(Math.floor(ax + (bx - ax) * t), Math.floor(ay + 1.4 + (by - ay) * t), Math.floor(az + (bz - az) * t))];
      if (b.shape === 'cube') return;
    }
    me.struck = now();
    target.attacker = me.name;
    const push = w.push / (flat || 1);
    target.send({ t: 'hurt', amount: w.damage, x: (bx - ax) * push, z: (bz - az) * push });
    me.send({ t: 'dealt' });
  }

  function handle(me: Member, msg: Record<string, unknown>) {
    // token bucket: 40 messages a second, so one client cannot flood the room
    me.budget = Math.min(60, me.budget + ((now() - me.refill) / 1000) * 40);
    me.refill = now();
    if (me.budget < 1) return;
    me.budget--;
    if (msg.t === 'move') {
      const p = msg.p as number[];
      if (!Array.isArray(p) || p.length !== 4 || !p.every((v) => Number.isFinite(v) && Math.abs(v) < 1e6)) return;
      me.pos = p;
      all({ t: 'moved', id: me.id, p }, me);
    } else if (msg.t === 'set') {
      const { x, y, z, id } = msg as Record<string, number>;
      if (!trySet(me, x, y, z, id)) {
        if ([x, y, z].every(Number.isInteger)) me.send({ t: 'set', x, y, z, id: world.get(x, y, z) });
      }
      me.send({ t: 'inv', counts: [...me.counts] });
      // keeps memory low: chunks regrow from the seed and the stored edits
      world.prune(Math.floor((me.pos?.[0] ?? 0) / 16), Math.floor((me.pos?.[2] ?? 0) / 16), 2);
    } else if (msg.t === 'craft') {
      const r = RECIPES[msg.i as number];
      if (r && !creative) craft(me.counts, r);
      me.send({ t: 'inv', counts: [...me.counts] });
    } else if (msg.t === 'mode') {
      // whoever has been in the room longest is the host
      if (me !== members.values().next().value || typeof msg.creative !== 'boolean') return;
      creative = msg.creative;
      all({ t: 'mode', creative });
      all({ t: 'chat', name: 'Cairnwild', text: `The room is now in ${creative ? 'Creative' : 'Survival'} mode` });
    } else if (msg.t === 'arm') {
      const weapon = msg.weapon as number;
      if (!Number.isInteger(weapon) || !WEAPONS[weapon]) return;
      me.weapon = weapon;
      all({ t: 'arm', id: me.id, weapon, swing: msg.swing === true }, me);
    } else if (msg.t === 'hit') hit(me, msg.target);
    else if (msg.t === 'died') {
      if (me.attacker) all({ t: 'chat', name: 'Cairnwild', text: `${me.attacker} knocked out ${me.name}` });
      me.attacker = '';
    } else if (msg.t === 'chat') {
      const text = clean(msg.text, 200);
      if (text) all({ t: 'chat', name: me.name, text });
    } else return;
    me.active = now();
  }

  return {
    join, handle, members, get: world.get,
    tick() { if (members.size && physics.busy) physics.tick(); },
    leave(me: Member) { members.delete(me); roster(); },
  };
}
export type Room = ReturnType<typeof createRoom>;
