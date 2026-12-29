import * as THREE from 'three';
import { DRAUGHT, HEAL, WEAPONS } from '../../../shared/src/weapons.ts';
import { weaponModel } from '../net/avatar.ts';
import { collides, type GetBlock, type Player } from './player.ts';

interface Options {
  camera: THREE.PerspectiveCamera; scene: THREE.Scene; player: Player; get: GetBlock;
  send?: (m: object) => void; aim: (reach: number) => number | null;
  play: (kind: 'swing' | 'hit' | 'hurt' | 'drink') => void; damage: (amount: number) => void;
}

/** Weapons in first person: switching, swinging, hitting and being hit. */
export function createCombat(o: Options) {
  let weapon = 0, ready = 0, swing = 1, active = false, push = { x: 0, z: 0 };
  const hand = new THREE.Object3D();
  // held small and close, nearer than any wall can be, so it never sinks into blocks
  hand.scale.setScalar(0.35);
  o.scene.add(o.camera);
  o.camera.add(hand);
  const button = (id: string, css: string, press: () => void) => {
    const b = document.createElement('button');
    b.id = id;
    b.hidden = true;
    b.style.cssText = css;
    b.addEventListener('pointerdown', press);
    document.body.append(b);
    return b;
  };
  const hitButton = button('hit', 'right:128px;bottom:56px;width:80px;height:80px;border-radius:50%', () => attack());
  const armButton = button('arm', 'right:128px;bottom:150px;padding:10px 14px', () => select(weapon + 1));
  hitButton.textContent = 'Hit';

  function select(next: number) {
    weapon = next % WEAPONS.length;
    armButton.textContent = WEAPONS[weapon].name;
    hand.clear();
    const model = weaponModel(weapon);
    if (!weapon) model.add(new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.14, 0.4), new THREE.MeshBasicMaterial({ color: WEAPONS[0].color })));
    // drawn in the second pass, so it stays out of reflections and shadows
    model.traverse((part) => part.layers.set(1));
    hand.add(model);
    o.send?.({ t: 'arm', weapon });
  }
  function attack(): boolean {
    const w = WEAPONS[weapon], now = performance.now() / 1000;
    if (!active || now < ready) return false;
    ready = now + w.cooldown;
    swing = 0;
    o.send?.({ t: 'arm', weapon, swing: true });
    if (weapon === DRAUGHT) { o.play('drink'); o.damage(-HEAL); return false; }
    o.play('swing');
    const target = o.aim(w.reach);
    if (target !== null) o.send?.({ t: 'hit', target });
    return target !== null;
  }
  addEventListener('keydown', (e) => {
    if (!active || e.repeat || e.target instanceof HTMLInputElement) return;
    if (e.code === 'KeyF') attack();
    if (e.code === 'KeyG') select(weapon + 1);
  });

  function tick(dt: number, running: boolean, touch: boolean) {
    active = running;
    armButton.hidden = !running;
    hitButton.hidden = !running || !touch;
    hand.visible = running;
    // a quick wind-up and strike; thrusting for the spear, raising for the draught
    swing = Math.min(1, swing + dt / Math.min(0.5, WEAPONS[weapon].cooldown));
    const arc = Math.sin(swing * Math.PI), thrust = weapon === 3;
    hand.position.set(0.42 - arc * (thrust ? 0.2 : 0.3), -0.42 + (weapon === DRAUGHT ? arc * 0.25 : 0), -0.7 - (thrust ? arc * 0.6 : arc * 0.15)).multiplyScalar(0.35);
    hand.rotation.set(thrust ? -1.35 : -0.25 - (weapon === DRAUGHT ? -0.9 : 1.5) * arc, 0, thrust ? 0 : -0.25 + arc * 0.7);
    const nx = o.player.x + push.x * dt, nz = o.player.z + push.z * dt;
    if (!collides(o.get, nx, o.player.y, o.player.z)) o.player.x = nx;
    if (!collides(o.get, o.player.x, o.player.y, nz)) o.player.z = nz;
    push = { x: push.x * Math.max(0, 1 - dt * 8), z: push.z * Math.max(0, 1 - dt * 8) };
  }
  function hurt(m: Record<string, any>) {
    push = { x: m.x, z: m.z };
    if (o.player.onGround) o.player.vy = 4;
    o.damage(m.amount);
    o.play('hurt');
    const flash = document.createElement('div');
    flash.style.cssText = 'position:fixed;inset:0;pointer-events:none;box-shadow:inset 0 0 120px 40px #d0201fb0;transition:opacity .5s';
    document.body.append(flash);
    requestAnimationFrame(() => { flash.style.opacity = '0'; });
    setTimeout(() => flash.remove(), 600);
  }
  select(0);
  return { attack, tick, hurt };
}
