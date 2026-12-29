import * as THREE from 'three';
import { createAvatar, weaponModel } from './avatar.ts';
import type { Save } from '../../../shared/src/rules.ts';

export interface Welcome { id: number; code: string; seed: number; time: number; creative: boolean; edits: Save['edits']; counts: [number, number][] }
type Msg = Record<string, any>;
const params = new URLSearchParams(location.search);
const backupKey = (code: string) => `cairnwild-room-${code}`;

/** Menu buttons that reload the page into a room. */
export function roomMenu(menu: HTMLElement) {
  const box = document.createElement('div');
  menu.append(box);
  box.addEventListener('click', (e) => e.stopPropagation());
  const button = (label: string, action: () => void) => {
    const b = document.createElement('button');
    b.textContent = label;
    b.style.cssText = 'position:static;margin:4px;padding:8px 12px;border:1px solid #f3e3bd';
    b.onclick = action;
    box.append(b);
  };
  const go = (query: Record<string, string>) => {
    const name = prompt('Your name', localStorage.getItem('cairnwild-name') ?? '');
    if (name === null) return;
    localStorage.setItem('cairnwild-name', name);
    location.search = String(new URLSearchParams(query));
  };
  if (params.has('room')) button(`Room ${params.get('room')}: leave`, () => { location.search = ''; });
  else {
    button('Host a room with this world', () => go({ host: '1' }));
    button('Join a room', () => {
      const code = prompt('Room code')?.trim().toUpperCase();
      if (code) go({ room: code });
    });
  }
}

/** Resolves once inside a room, or null for single player. Retries while the server wakes. */
export function connect(saved: Save | null, cover: (text: string) => void) {
  const wanted = params.get('room');
  if (!wanted && !params.has('host')) return Promise.resolve(null);
  const backup = wanted ? sessionStorage.getItem(backupKey(wanted)) : null;
  let onMessage: (msg: Msg) => void = () => {};
  return new Promise<{ welcome: Welcome; isHost: boolean; send: (m: object) => void; listen: (f: (m: Msg) => void) => void; keep: (s: Save) => void }>((resolve) => {
    let inside = false;
    const open = () => {
      cover('Waking server… this can take about a minute.');
      const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
      const name = localStorage.getItem('cairnwild-name');
      const send = (m: object) => { if (ws.readyState === 1) ws.send(JSON.stringify(m)); };
      ws.onopen = () => send(wanted ? { t: 'join', code: wanted, name } : { t: 'create', name, save: saved });
      const queued: Msg[] = [];
      onMessage = (m) => queued.push(m);
      ws.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.t === 'welcome') {
          inside = true;
          sessionStorage.setItem(`cairnwild-seen-${msg.code}`, '1');
          cover('');
          history.replaceState(null, '', `?room=${msg.code}`);
          const isHost = !wanted || !!backup;
          resolve({ welcome: msg, isHost, send, listen: (f) => { onMessage = f; queued.splice(0).forEach(f); },
            keep: (s) => { try { if (isHost) sessionStorage.setItem(backupKey(msg.code), JSON.stringify(s)); } catch {} } });
        } else if (msg.t === 'error') {
          // the server restarted: the host puts the room back under the same code
          if (msg.missing && backup) send({ t: 'create', name, code: wanted, save: JSON.parse(backup) });
          // a guest who was here before waits for the host to restore the room
          else if (msg.missing && sessionStorage.getItem(`cairnwild-seen-${wanted}`)) { cover('Waiting for the host to restore the room…'); ws.close(); }
          else { ws.onclose = null; cover(`${msg.text} Reload to try again.`); }
        } else onMessage(msg);
      };
      ws.onclose = (e) => {
        if (e.code === 4000) cover('Disconnected after 10 quiet minutes. Reload to rejoin.');
        else if (inside) { cover('Connection lost. Reconnecting…'); setTimeout(() => location.reload(), 4000); }
        else setTimeout(open, 3000);
      };
    };
    open();
  });
}

/** Other players, their name tags, and the chat box. */
export function createCompany(scene: THREE.Scene, send: (m: object) => void, code: string) {
  type Other = ReturnType<typeof createAvatar> & { tag: THREE.Sprite; goal: THREE.Vector3; yaw: number; swing: number; walk: number };
  const others = new Map<number, Other>();
  const looks = new Map<number, [look: number, weapon: number]>();
  const names = new Map<number, string>();
  const panel = document.createElement('div');
  panel.style.cssText = 'position:fixed;top:56px;left:12px;width:260px;color:#fff;text-shadow:0 1px 2px #000;font-size:14px';
  panel.innerHTML = `<b>Room ${code}</b> <span></span><div></div><input placeholder="Chat, then Return" maxlength="200" style="width:100%;font:inherit">`;
  document.body.append(panel);
  const count = panel.querySelector('span')!, log = panel.querySelector('div')!, input = panel.querySelector('input')!;
  input.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key !== 'Enter') return;
    if (input.value.trim()) send({ t: 'chat', text: input.value });
    input.value = '';
    input.blur();
  });

  function nameTag(name: string) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 56;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#111b1ecc';
    ctx.fillRect(0, 0, 256, 56);
    ctx.font = 'bold 30px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#f6ecd2';
    ctx.fillText(name, 128, 39, 240);
    // no depth test: the tag shows through blocks, and perspective shrinks it with distance
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), depthTest: false, transparent: true }));
    tag.scale.set(1.5, 0.33, 1);
    tag.renderOrder = 20;
    tag.layers.set(1);
    return tag;
  }
  function other(id: number): Other | undefined {
    let p = others.get(id);
    const look = looks.get(id);
    if (p || !look) return p;
    const avatar = createAvatar(look[0]), tag = nameTag(names.get(id) ?? '');
    tag.position.y = 2.4;
    avatar.root.add(tag);
    avatar.held.add(weaponModel(look[1]));
    scene.add(avatar.root);
    p = Object.assign(avatar, { tag, goal: new THREE.Vector3(), yaw: 0, swing: 1, walk: 0 });
    others.set(id, p);
    return p;
  }

  function on(msg: Msg) {
    if (msg.t === 'chat') {
      const line = document.createElement('p');
      line.style.margin = '2px 0';
      line.textContent = `${msg.name}: ${msg.text}`;
      log.append(line);
      while (log.children.length > 6) log.firstChild!.remove();
    } else if (msg.t === 'players') {
      names.clear();
      looks.clear();
      for (const [id, name, look, weapon] of msg.list) { names.set(id, name); looks.set(id, [look, weapon]); }
      count.textContent = `${names.size}/8`;
      for (const [id, p] of others) if (!names.has(id)) { scene.remove(p.root); others.delete(id); }
    } else if (msg.t === 'moved') {
      const fresh = !others.has(msg.id), p = other(msg.id);
      if (!p) return;
      const [x, y, z, yaw] = msg.p;
      p.goal.set(x, y, z);
      p.yaw = yaw;
      if (fresh) p.root.position.copy(p.goal);
    } else if (msg.t === 'arm') {
      const p = other(msg.id), look = looks.get(msg.id);
      if (look) look[1] = msg.weapon;
      if (!p) return;
      p.held.clear();
      p.held.add(weaponModel(msg.weapon));
      if (msg.swing) p.swing = 0;
    }
  }
  function tick(dt: number, camera: THREE.Camera, brightness: number) {
    for (const p of others.values()) {
      const moved = p.root.position.distanceTo(p.goal);
      p.root.position.lerp(p.goal, Math.min(1, dt * 14));
      p.root.rotation.y = p.yaw;
      p.walk += Math.min(moved, 0.3) * 9;
      const stride = moved > 0.02 ? Math.sin(p.walk) * 0.7 : 0;
      p.swing = Math.min(1, p.swing + dt / 0.35);
      p.leftLeg.rotation.x = stride;
      p.rightLeg.rotation.x = -stride;
      p.leftArm.rotation.x = -stride;
      p.rightArm.rotation.x = stride * 0.6 + Math.sin(p.swing * Math.PI) * 2.2;
      p.tag.visible = camera.position.distanceTo(p.root.position) < 48;
      p.root.traverse((part) => {
        const materials = (part as THREE.Mesh).material;
        if (Array.isArray(materials)) for (const m of materials as THREE.MeshBasicMaterial[]) m.color.copy(m.userData.base).multiplyScalar(brightness);
      });
    }
  }
  /** The nearest player the view ray passes through, unless a block is in the way. */
  function aim(from: THREE.Vector3, dir: THREE.Vector3, reach: number, blocked: number): number | null {
    const ray = new THREE.Ray(from, dir), hit = new THREE.Vector3();
    let best = Math.min(reach, blocked), found: number | null = null;
    for (const [id, p] of others) {
      const { x, y, z } = p.root.position;
      if (!ray.intersectBox(new THREE.Box3(new THREE.Vector3(x - 0.45, y, z - 0.45), new THREE.Vector3(x + 0.45, y + 1.9, z + 0.45)), hit)) continue;
      const d = hit.distanceTo(from);
      if (d < best) { best = d; found = id; }
    }
    return found;
  }
  return { on, tick, aim };
}
