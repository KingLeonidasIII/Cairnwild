import type { Region } from '../../../shared/src/worldgen.ts';

// fog colour, haze (shorter view), wind pitch and volume, and a call pitch (0 = silent)
export const MOODS: Record<Region, [string, number, number, number, number]> = {
  'frost heights': ['#cfe4ff', 0.25, 900, 0.07, 0], 'pine hollows': ['#8fa89c', 0.3, 420, 0.04, 1400],
  'blossom vale': ['#ffd3e4', 0.05, 600, 0.02, 2600], 'moss terraces': ['#b9d3ea', 0, 500, 0.025, 2200],
  'glimmer marsh': ['#9db58a', 0.4, 260, 0.03, 500], 'rust dunes': ['#f0b47a', 0.15, 750, 0.06, 0],
  'banded mesa': ['#e8a58a', 0.05, 650, 0.05, 900], 'amber savanna': ['#f2d692', 0.05, 550, 0.03, 3600],
  mistwood: ['#9fd0b4', 0.4, 340, 0.03, 1800], ashlands: ['#8a6a66', 0.45, 160, 0.09, 0],
};

/** Synthesized wind and wildlife. Browsers only allow sound after a tap, so call start() from one. */
export function createAmbience() {
  let audio: AudioContext | undefined, filter: BiquadFilterNode, gain: GainNode;
  function start() {
    if (audio) return void audio.resume();
    audio = new AudioContext();
    const buffer = audio.createBuffer(1, audio.sampleRate * 2, audio.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    filter = audio.createBiquadFilter();
    gain = audio.createGain();
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(audio.destination);
    source.start();
  }
  function update(region: Region, under: boolean, running: boolean) {
    if (!audio) return;
    const [, , pitch, volume, call] = MOODS[region], t = audio.currentTime;
    filter.type = under ? 'lowpass' : 'bandpass';
    filter.frequency.setTargetAtTime(under ? 220 : pitch * (1 + Math.sin(t * 0.3) * 0.25), t, 1);
    gain.gain.setTargetAtTime(running ? (under ? 0.12 : volume) : 0, t, 0.8);
    if (!running || under || !call || Math.random() > 0.004) return;
    const osc = audio.createOscillator(), level = audio.createGain();
    osc.frequency.setValueAtTime(call, t);
    osc.frequency.exponentialRampToValueAtTime(call * (0.7 + Math.random() * 0.7), t + 0.25);
    level.gain.setValueAtTime(0.04, t);
    level.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(level).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.3);
  }
  return { start, update };
}
