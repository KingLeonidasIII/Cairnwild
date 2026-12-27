import { BLOCKS, solidHeight } from '../../../shared/src/blocks.ts';

export type GetBlock = (x: number, y: number, z: number) => number;
export interface Player { x: number; y: number; z: number; vy: number; onGround: boolean }
export interface Input { forward: number; right: number; jump: boolean; sprint: boolean; yaw: number }

const HALF = 0.3, HEIGHT = 1.7, EPS = 1e-4;
export const EYE = 1.55;

export function collides(get: GetBlock, x: number, y: number, z: number): boolean {
  for (let bx = Math.floor(x - HALF); bx <= Math.floor(x + HALF); bx++)
    for (let by = Math.floor(y); by <= Math.floor(y + HEIGHT); by++)
      for (let bz = Math.floor(z - HALF); bz <= Math.floor(z + HALF); bz++) {
        const h = solidHeight(get(bx, by, bz));
        if (h && y < by + h - EPS) return true;
      }
  return false;
}

export function step(p: Player, input: Input, dt: number, get: GetBlock): void {
  const len = Math.hypot(input.forward, input.right) || 1;
  const wet = BLOCKS[get(Math.floor(p.x), Math.floor(p.y + 0.4), Math.floor(p.z))].shape === 'liquid';
  const speed = (input.sprint ? 7 : 4.5) * (wet ? 0.6 : 1);
  const sin = Math.sin(input.yaw), cos = Math.cos(input.yaw);
  const dx = ((-sin * input.forward + cos * input.right) / len) * speed * dt;
  const dz = ((-cos * input.forward - sin * input.right) / len) * speed * dt;
  if (input.jump && p.onGround) p.vy = 8.4;
  p.vy = Math.max(p.vy - (wet ? 8 : 26) * dt, wet ? -3 : -40);
  if (wet && input.jump) {
    p.vy = 4; // swim up
    // against a ledge with room on top: kick hard enough to clear one block
    const moving = input.forward || input.right;
    const ax = p.x + (dx / (speed * dt)) * 0.4, az = p.z + (dz / (speed * dt)) * 0.4;
    if (moving && collides(get, ax, p.y, az) && !collides(get, ax, Math.floor(p.y) + 2, az)) p.vy = 9;
  }

  for (const [axis, amount] of [['x', dx], ['z', dz]] as const) {
    const next = { x: p.x, y: p.y, z: p.z };
    next[axis] += amount;
    if (!collides(get, next.x, next.y, next.z)) p[axis] = next[axis];
    else if (p.onGround) {
      // walk up slabs without jumping
      const up = Math.floor(p.y * 2 + 1 + EPS) / 2;
      if (!collides(get, next.x, up, next.z)) { p[axis] = next[axis]; p.y = up; }
    }
  }

  p.onGround = false;
  const ny = p.y + p.vy * dt;
  if (!collides(get, p.x, ny, p.z)) p.y = ny;
  else {
    if (p.vy < 0) {
      p.onGround = true;
      const snapped = Math.ceil(ny * 2) / 2 + 0; // + 0 turns -0 into 0 // tops are at whole or half heights
      if (!collides(get, p.x, snapped, p.z)) p.y = snapped;
    }
    p.vy = 0;
  }
}
