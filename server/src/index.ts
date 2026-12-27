import express from 'express';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { parseSave } from '../../shared/src/rules.ts';
import { IDLE_MS, createRoom, type Member, type Room } from './room.ts';

const app = express();
app.get('/healthz', (_req, res) => { res.send('ok'); });
app.use(express.static(fileURLToPath(new URL('../../client/dist', import.meta.url))));
const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 2 * 1024 * 1024 });
const rooms = new Map<string, Room>();
const sockets = new Map<Member, { close: (code: number) => void }>();
const LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const newCode = () => Array.from({ length: 5 }, () => LETTERS[Math.floor(Math.random() * LETTERS.length)]).join('');

wss.on('connection', (ws) => {
  let room: Room | undefined, me: Member | null = null, code = '';
  const send = (msg: object) => { if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg)); };
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    try {
      const msg = JSON.parse(String(raw));
      if (me && room) return room.handle(me, msg);
      const wanted = /^[A-Z]{5}$/.test(msg.code) ? String(msg.code) : '';
      if (msg.t === 'create') {
        if (rooms.size >= 20) return send({ t: 'error', text: 'The server is full.' });
        const save = msg.save ? parseSave(JSON.stringify(msg.save)) : null;
        code = wanted && !rooms.has(wanted) ? wanted : newCode();
        rooms.set(code, createRoom(code, save?.seed ?? 1 + Math.floor(Math.random() * 1e6), save));
      } else if (msg.t === 'join') code = wanted;
      else return;
      room = rooms.get(code);
      if (!room) return send({ t: 'error', text: 'No room with that code.', missing: true });
      me = room.join(msg.name, send);
      if (!me) return send({ t: 'error', text: 'That room is full.' });
      sockets.set(me, ws);
    } catch {
      send({ t: 'error', text: 'Bad message.' });
    }
  });
  ws.on('close', () => {
    if (!room || !me) return;
    sockets.delete(me);
    room.leave(me);
    const left = room, key = code;
    // empty rooms linger briefly so a reconnect finds them
    setTimeout(() => { if (!left.members.size && rooms.get(key) === left) rooms.delete(key); }, 2 * 60_000);
  });
});
// water and falling blocks
setInterval(() => rooms.forEach((room) => room.tick()), 300);
// idle players are dropped so a forgotten tab does not keep the free service awake
setInterval(() => {
  for (const [member, ws] of sockets) if (Date.now() - member.active > IDLE_MS) ws.close(4000);
}, 30_000);

server.listen(Number(process.env.PORT) || 3000, () => console.log(`Cairnwild on port ${process.env.PORT || 3000}`));
