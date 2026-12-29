import { BLOCKS } from '../../../shared/src/blocks.ts';
import { SEA, type Region } from '../../../shared/src/worldgen.ts';

// fog colour, haze (shorter view), wind pitch and volume, and a call pitch (0 = silent)
export const MOODS: Record<Region, [string, number, number, number, number]> = {
  'frost heights': ['#cfe4ff', 0.25, 900, 0.07, 0], 'pine hollows': ['#8fa89c', 0.3, 420, 0.04, 1400],
  'blossom vale': ['#ffd3e4', 0.05, 600, 0.02, 2600], 'moss terraces': ['#b9d3ea', 0, 500, 0.025, 2200],
  'glimmer marsh': ['#9db58a', 0.4, 260, 0.03, 500], 'rust dunes': ['#f0b47a', 0.15, 750, 0.06, 0],
  'banded mesa': ['#e8a58a', 0.05, 650, 0.05, 900], 'amber savanna': ['#f2d692', 0.05, 550, 0.03, 3600],
  mistwood: ['#9fd0b4', 0.4, 340, 0.03, 1800], ashlands: ['#8a6a66', 0.45, 160, 0.09, 0],
};

export type Material = 'stone' | 'wood' | 'soil' | 'grass' | 'sand' | 'snow' | 'leaves' | 'glass' | 'cloth';
export function materialOf(name: string): Material {
  if (/glass|crystal|ice|lamp|lantern/.test(name)) return 'glass';
  if (/leaves|bloom|reeds|orchid|poppy|wort|bell|glowcap|grass$/.test(name)) return 'leaves';
  if (/trunk|planks|crate|bookshelf|cactus|(amber|silverbark|darkpine) slab/.test(name)) return 'wood';
  if (/turf|thatch|hay/.test(name)) return 'grass';
  if (/sand$|gravel|ash$/.test(name)) return 'sand';
  if (name === 'snow') return 'snow';
  if (name.endsWith('cloth')) return 'cloth';
  return /loam|clay$|peat/.test(name) ? 'soil' : 'stone';
}
// filter pitch, sharpness, length in seconds, loudness, pitch of the body thump (0 = none)
const SOUNDS: Record<Material, [number, number, number, number, number]> = {
  stone: [1900, 1.2, 0.09, 0.5, 130], wood: [800, 2.5, 0.11, 0.55, 190], soil: [420, 0.8, 0.13, 0.6, 80],
  grass: [2600, 0.6, 0.12, 0.28, 0], sand: [3800, 0.5, 0.17, 0.25, 0], snow: [1300, 3, 0.16, 0.45, 0],
  leaves: [4800, 0.8, 0.16, 0.22, 0], glass: [5200, 6, 0.1, 0.35, 0], cloth: [600, 0.5, 0.1, 0.45, 70],
};
interface Listener { x: number; y: number; z: number; vy: number; onGround: boolean }

/** Every sound is synthesized. Browsers only allow audio after a tap, so call start() from one. */
export function createAmbience(get: (x: number, y: number, z: number) => number) {
  let audio: AudioContext | undefined, master: GainNode, echo: GainNode, noise: AudioBuffer;
  let wind: ReturnType<typeof loop>, water: ReturnType<typeof loop>, hum: ReturnType<typeof loop>;
  let muted = localStorage.getItem('cairnwild-muted') === '1';
  let last = { x: 0, z: 0, ground: true, wet: false, fall: 0 }, walked = 0, scan = 0, cave = 0, shore = 0;

  function loop(type: BiquadFilterType, pitch: number) {
    const source = audio!.createBufferSource(), filter = audio!.createBiquadFilter(), gain = audio!.createGain();
    source.buffer = noise;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = pitch;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(master);
    source.start(0, Math.random());
    return { filter, gain };
  }
  function start() {
    if (audio) return void audio.resume();
    audio = new AudioContext();
    master = audio.createGain();
    master.gain.value = muted ? 0 : 1;
    master.connect(audio.destination);
    // a fading delay, turned up underground so caves ring
    echo = audio.createGain();
    echo.gain.value = 0;
    const delay = audio.createDelay(), back = audio.createGain();
    delay.delayTime.value = 0.17;
    back.gain.value = 0.45;
    echo.connect(delay).connect(back).connect(delay);
    delay.connect(master);
    noise = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    wind = loop('bandpass', 500);
    water = loop('lowpass', 900);
    hum = loop('lowpass', 110);
  }
  const envelope = (volume: number, at: number, length: number) => {
    const g = audio!.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(volume, 0.0002), at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, at + length);
    g.connect(master);
    g.connect(echo);
    return g;
  };
  function burst(pitch: number, q: number, length: number, volume: number, delay = 0) {
    const at = audio!.currentTime + delay, source = audio!.createBufferSource(), filter = audio!.createBiquadFilter();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.value = pitch * (0.85 + Math.random() * 0.3);
    filter.Q.value = q;
    source.connect(filter).connect(envelope(volume, at, length));
    source.start(at, Math.random() * 1.5, length + 0.05);
  }
  function tone(from: number, to: number, length: number, volume: number, delay = 0) {
    const at = audio!.currentTime + delay, osc = audio!.createOscillator();
    osc.frequency.setValueAtTime(from, at);
    osc.frequency.exponentialRampToValueAtTime(to, at + length);
    osc.connect(envelope(volume, at, length));
    osc.start(at);
    osc.stop(at + length + 0.05);
  }
  function play(action: 'step' | 'break' | 'place', block: string, away = 0) {
    if (!audio) return;
    const kind = materialOf(block), [pitch, q, length, loud, body] = SOUNDS[kind];
    const volume = loud * (action === 'step' ? 0.35 : 1) / (1 + away * 0.15);
    burst(pitch, q, length, volume);
    if (body) tone(body * 1.4, body * 0.6, length, volume * 0.5);
    if (kind === 'glass' && action !== 'step') for (const f of [2100, 3150, 4300]) tone(f, f * 0.98, 0.25, volume * 0.12, Math.random() * 0.05);
    if (action === 'break') for (let i = 1; i < 4; i++) burst(pitch * (1 + i * 0.2), q, length * 0.7, volume * 0.5, i * 0.045);
  }
  const splash = (volume: number) => {
    burst(900, 0.7, 0.45, volume);
    burst(2800, 0.6, 0.35, volume * 0.5, 0.05);
    for (let i = 0; i < 5; i++) tone(300 + Math.random() * 500, 1200, 0.07, volume * 0.15, 0.1 + Math.random() * 0.4);
  };

  function effect(kind: 'swing' | 'hit' | 'hurt' | 'drink') {
    if (!audio) return;
    if (kind === 'swing') burst(1500, 1.5, 0.16, 0.3);
    if (kind === 'hit') { burst(900, 1, 0.1, 0.8); tone(220, 70, 0.16, 0.6); }
    if (kind === 'hurt') { tone(330, 130, 0.28, 0.5); burst(400, 1, 0.14, 0.5); }
    if (kind === 'drink') for (let i = 0; i < 4; i++) tone(350 + i * 60, 700 + i * 80, 0.09, 0.2, i * 0.12);
  }
  /** Listens to what the player is doing: steps, landings, splashes and swimming. */
  function movement(p: Listener, running: boolean) {
    const cell = (dy: number) => BLOCKS[get(Math.floor(p.x), Math.floor(p.y + dy), Math.floor(p.z))];
    const wet = cell(0.4).shape === 'liquid';
    const moved = Math.min(1, Math.hypot(p.x - last.x, p.z - last.z));
    if (running) {
      walked += moved;
      if (wet !== last.wet) splash(wet ? Math.min(0.6, 0.15 - last.fall * 0.03) : 0.12);
      else if (p.onGround && !last.ground && last.fall < -5) {
        play('place', cell(-0.1).name);
        burst(180, 0.7, 0.2, Math.min(0.8, -last.fall * 0.04));
      } else if (walked > (wet ? 1.8 : 1.6)) {
        walked = 0;
        if (wet) burst(700, 0.8, 0.3, 0.16);
        else if (p.onGround) play('step', cell(-0.1).name);
      }
    }
    last = { x: p.x, z: p.z, ground: p.onGround, wet, fall: p.vy };
  }
  /** Twice-a-second look around: is there a roof overhead, and water close by? */
  function survey(p: Listener) {
    const x = Math.floor(p.x), y = Math.floor(p.y), z = Math.floor(p.z);
    let roof = 0, wet = 0;
    for (let dy = 2; dy < 30; dy++) {
      const b = BLOCKS[get(x, y + dy, z)];
      if (b.shape === 'cube' && b.pattern !== 'leaf') roof++;
    }
    cave = y < SEA + 6 ? Math.min(1, roof / 5) : 0;
    for (let dx = -9; dx <= 9; dx += 3) for (let dz = -9; dz <= 9; dz += 3)
      for (let dy = -3; dy <= 0; dy++)
        if (BLOCKS[get(x + dx, y + dy, z + dz)].shape === 'liquid') {
          const flows = BLOCKS[get(x + dx, y + dy, z + dz)].name !== 'water';
          wet = Math.max(wet, (1 - Math.hypot(dx, dz) / 14) * (flows ? 2 : 1));
        }
    shore = wet;
  }

  function update(region: Region, under: boolean, running: boolean, p: Listener, time: number) {
    if (!audio) return;
    movement(p, running);
    const [, , pitch, volume, call] = MOODS[region], t = audio.currentTime;
    if (t > scan) { scan = t + 0.5; survey(p); }
    const set = (param: AudioParam, value: number) => param.setTargetAtTime(value, t, 0.7);
    const out = running ? (1 - cave) * (under ? 0 : 1) : 0;
    set(wind.filter.frequency, pitch * (1 + Math.sin(t * 0.3) * 0.25 + Math.sin(t * 0.83) * 0.12));
    set(wind.gain.gain, out * volume * (1 + Math.max(0, p.y - 45) * 0.04) * (1 + Math.sin(t * 0.47) * 0.35));
    set(water.filter.frequency, under ? 260 : 900 + Math.sin(t * 2.3) * 300);
    set(water.gain.gain, running ? (under ? 0.3 : shore * 0.05 * (1 + Math.sin(t * 1.7) * 0.4)) : 0);
    set(hum.gain.gain, running ? cave * 0.25 : 0);
    set(echo.gain, under ? 0.1 : cave * 0.7);
    if (!running) return;
    const chance = (perSecond: number) => Math.random() < perSecond / 60;
    if (under) { if (chance(1.5)) tone(250 + Math.random() * 300, 900, 0.12, 0.06); return; }
    if (cave > 0.5) { if (chance(0.35)) tone(1700 + Math.random() * 900, 600, 0.1, 0.09); return; }
    const night = Math.sin(time * Math.PI * 2) < -0.05;
    const warm = !['frost heights', 'ashlands'].includes(region);
    if (night && warm && chance(1.4)) for (let i = 0; i < 4; i++) tone(4300, 4200, 0.03, 0.018, i * 0.055);
    if (night && chance(0.04)) { tone(420, 370, 0.35, 0.06); tone(400, 340, 0.5, 0.06, 0.5); }
    if (!night && call && chance(0.25)) {
      const notes = 1 + Math.floor(Math.random() * 4);
      for (let i = 0; i < notes; i++) tone(call * (0.9 + Math.random() * 0.4), call * (0.7 + Math.random() * 0.7), 0.12, 0.035, i * 0.14);
    }
    if (region === 'glimmer marsh' && night && chance(0.5)) tone(180, 130, 0.18, 0.09);
    if (region === 'ashlands' && chance(1)) burst(2500, 4, 0.05, 0.12);
  }

  const button = document.createElement('button');
  const label = () => (button.textContent = muted ? 'Sound: off' : 'Sound: on');
  button.style.cssText = 'position:static;margin:8px;justify-self:center';
  button.addEventListener('click', (e) => {
    e.stopPropagation();
    muted = !muted;
    localStorage.setItem('cairnwild-muted', muted ? '1' : '0');
    if (audio) master.gain.value = muted ? 0 : 1;
    label();
  });
  label();
  document.getElementById('menu')?.append(button);
  return { start, update, play, effect };
}
