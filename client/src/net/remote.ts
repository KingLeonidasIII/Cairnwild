import * as THREE from 'three';
import type { Save } from '../../../shared/src/rules.ts';

export interface Welcome { code: string; seed: number; time: number; creative: boolean; edits: Save['edits']; counts: [number, number][] }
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

/** Other players and the chat box. */
export function createCompany(scene: THREE.Scene, send: (m: object) => void, code: string) {
  const bodies = new Map<number, THREE.Group>();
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

  function body(id: number) {
    let group = bodies.get(id);
    if (group) return group;
    group = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.7, 0.4), new THREE.MeshBasicMaterial({ color: `hsl(${(id * 67) % 360}, 55%, 55%)` }));
    box.position.y = 0.85;
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 48;
    const ctx = canvas.getContext('2d')!;
    ctx.font = '28px system-ui';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.fillText(names.get(id) ?? '', 128, 34);
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas) }));
    label.position.y = 2.1;
    label.scale.set(2.4, 0.45, 1);
    group.add(box, label);
    scene.add(group);
    bodies.set(id, group);
    return group;
  }

  return (msg: Msg) => {
    if (msg.t === 'chat') {
      const line = document.createElement('p');
      line.style.margin = '2px 0';
      line.textContent = `${msg.name}: ${msg.text}`;
      log.append(line);
      while (log.children.length > 6) log.firstChild!.remove();
    } else if (msg.t === 'players') {
      names.clear();
      for (const [id, name] of msg.list) names.set(id, name);
      count.textContent = `${names.size}/8`;
      for (const [id, group] of bodies) if (!names.has(id)) { scene.remove(group); bodies.delete(id); }
    } else if (msg.t === 'moved') {
      const [x, y, z, yaw] = msg.p;
      const group = body(msg.id);
      group.position.set(x, y, z);
      group.rotation.y = yaw;
    }
  };
}
