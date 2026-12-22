// Tiny synth, silent until the visitor switches it on.
let ac = null, out = null, on = false;
export function set_sound(v) {
  on = v;
  if (on && !ac) {
    ac = new (window.AudioContext || window.webkitAudioContext)();
    out = ac.createDynamicsCompressor();
    const g = ac.createGain(); g.gain.value = 0.5; out.connect(g).connect(ac.destination);
  }
  if (ac) on ? ac.resume() : ac.suspend();
}
function tone(type, f0, f1, len, vol, at = 0) {
  if (!on) return;
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  o.connect(g).connect(out); o.start(t); o.stop(t + len);
}
function noise(len, vol, f0, f1) {
  if (!on) return;
  const t = ac.currentTime, n = Math.floor(ac.sampleRate * len), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  s.buffer = b; f.type = 'lowpass'; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + len);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + len);
  s.connect(f).connect(g).connect(out); s.start(t);
}
const SCALE = [0, 3, 5, 7, 10, 12, 15, 17, 19, 22, 24];
export const sfx = {
  blast() { tone('sine', 150, 32, 0.7, 0.9); noise(0.8, 0.5, 2600, 90); },
  hit(n) { const f = 392 * 2 ** (SCALE[Math.min(n, 10)] / 12); tone('triangle', f, f * 0.98, 0.18, 0.4); noise(0.09, 0.22, 5000, 700); },
  laser() { tone('sawtooth', 1400, 260, 0.13, 0.1); },
  charge() { tone('sine', 60, 420, 1.3, 0.35); },
  paddle() { tone('square', 190, 140, 0.07, 0.12); },
  explode() { tone('sine', 110, 30, 0.45, 0.8); noise(0.45, 0.5, 1800, 120); },
  lost() { tone('sawtooth', 220, 55, 0.5, 0.2); },
  yes() { [523, 659, 784, 1047].forEach((f, i) => tone('triangle', f, f, 0.3, 0.35, i * 0.08)); },
  no() { tone('triangle', 220, 165, 0.22, 0.35); },
};
