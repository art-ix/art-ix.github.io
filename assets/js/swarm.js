// 3025 cubes and the shapes they take. 3025 is the sum of the whole 10 x 10
// multiplication table (55 squared), and also 63 bricks of 48 cubes plus a ball.
import { word_cells } from './logo.js';
import { rng, lin, mix, clamp, smooth } from './math.js';

export const N = 3025;
export const BALL = N - 1;
export const BRICKS = 63, COLS = 9, PER_BRICK = 48;
export const WORD = 0, WALL = 1, NIGHT = 2, TABLE = 3, DAY = 4, CARPET = 5;

const WHITE = lin('#dfe0ea'), PINK = lin('#e91e63'), BLUE = lin('#0a62d0');

export const ARENAS = [
  { name: 'Orbit', tint: lin('#6a5cff'), bricks: ['#2f8fd8', '#8f45d6', '#2f8fd8', '#24b48c'] },
  { name: 'Glacier', tint: lin('#1fb5d8'), bricks: ['#49c8ee', '#2b78d6', '#a6ecff', '#5a62e0'] },
  { name: 'Forge', tint: lin('#ff5a2a'), bricks: ['#d8432b', '#f0a02c', '#a83246', '#e8632c'] },
  { name: 'Nebula', tint: lin('#d03cf0'), bricks: ['#b04be8', '#e84ba6', '#6a4be8', '#4b9be8'] },
  { name: 'Abyss', tint: lin('#0fb890'), bricks: ['#12a08c', '#1c6fb0', '#36d6a0', '#5a48c8'] },
].map((a) => ({ ...a, bricks: a.bricks.map(lin) }));
const EXPLOSIVE = lin('#ff7a1c');

// Low products are cool and small, high ones hot and tall.
const RAMP = ['#38a8ff', '#22cfc0', '#7fe05a', '#ffe14a', '#ffa82e', '#ff663c', '#ff3f6c'].map(lin);
export function heat(p) {
  const x = clamp(Math.sqrt(p) / 10) * (RAMP.length - 1), i = Math.min(RAMP.length - 2, Math.floor(x));
  return [0, 1, 2].map((k) => mix(RAMP[i][k], RAMP[i + 1][k], x - i));
}

// First cube of tower a x b
export const TOWER = [];
{ let k = 0; for (let a = 1; a <= 10; a++) { TOWER[a] = []; for (let b = 1; b <= 10; b++) { TOWER[a][b] = k; k += a * b; } } }
export const PITCH = 2.75, TABLE_FLOOR = -12.5;
export const tower_x = (a) => (a - 5.5) * PITCH;
export const tower_z = (b) => -(b - 5.5) * PITCH;
export const tower_h = (a, b) => Math.ceil((a * b) / 4);
export const brick_x = (i) => ((i % COLS) - 4) * 9;
export const brick_y = (i) => 40 - Math.floor(i / COLS) * 4;

const blank = () => ({ P: new Float32Array(N * 3), C: new Float32Array(N * 3), S: new Float32Array(N).fill(0.95) });
const put = (f, i, p, c) => { f.P.set(p, i * 3); f.C.set(c, i * 3); };

function make_word(two_lines) {
  const f = blank(), cells = [];
  if (two_lines) {
    const a = word_cells('blast'), b = word_cells('waver');
    a.cells.forEach(([x, y]) => cells.push([x - a.width / 2 + 0.5, y + 1.5]));
    b.cells.forEach(([x, y]) => cells.push([x - b.width / 2 + 0.5, y - 12.5]));
  } else {
    const a = word_cells('blastwaver');
    a.cells.forEach(([x, y]) => cells.push([x - a.width / 2 + 0.5, y - 5]));
  }
  const all = [];
  for (const [x, y] of cells) for (let z = -1; z <= 1; z++) all.push([x, y, z, WHITE]);
  // What is left over becomes the two waves of the logo, above and below.
  const left = N - all.length, r1 = two_lines ? 24.5 : 20.5, r2 = two_lines ? 33.5 : 30.5;
  const arc = [];
  for (let x = -45; x <= 45; x++) for (let y = -45; y <= 45; y++) {
    const r = Math.hypot(x, y);
    if (Math.abs(r - r1) < 2 || Math.abs(r - r2) < 2) for (let z = -1; z <= 0; z++) arc.push([x, y, z - 0.5, PINK, Math.atan2(Math.abs(x), Math.abs(y))]);
  }
  arc.sort((a, b) => a[4] - b[4]);
  all.push(...arc.slice(0, left));
  const r = rng(7), order = all.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  order.forEach((k, i) => put(f, i, all[k].slice(0, 3), all[k][3]));
  const reach = Math.max(...arc.slice(0, left).map((c) => Math.abs(c[1])));
  return { ...f, hw: two_lines ? 29 : 52, hh: reach + 2, radius: two_lines ? 48 : 62, floor: -reach - 3 };
}

function make_wall() {
  const f = blank();
  for (let b = 0; b < BRICKS; b++) for (let k = 0; k < PER_BRICK; k++) {
    put(f, b * PER_BRICK + k, [brick_x(b) + (k % 8) - 3.5, brick_y(b) + (Math.floor(k / 8) % 3) - 1, Math.floor(k / 24) - 0.5], WHITE);
  }
  put(f, BALL, [0, -30, 0], WHITE);
  f.S[BALL] = 2.1;
  return { ...f, hw: 45, hh: 50, radius: 66, floor: -50 };
}

function make_drift(seed, quiet, bright, near) {
  const f = blank(), r = rng(seed);
  f.orbit = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) {
    const a = r() * 6.2832, d = mix(near, 125, r() ** 0.7), z = mix(-130, 45, r());
    f.orbit.set([a, d, z], i * 3);
    // mostly close to the background, so text on top stays readable
    const big = r() < 0.06, set = big ? bright : quiet;
    put(f, i, [Math.cos(a) * d, Math.sin(a) * d, z], set[Math.floor(r() * set.length)]);
    f.S[i] = big ? 3.4 + r() * 2.4 : 0.5 + r() * 1.3;
  }
  return { ...f, hw: 24, hh: 46, radius: 95, floor: -60 };
}

function make_table() {
  const f = blank();
  for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) for (let k = 0; k < a * b; k++) {
    put(f, TOWER[a][b] + k, [tower_x(a) + (k & 1) - 0.5, TABLE_FLOOR + 0.5 + (k >> 2), tower_z(b) + 0.5 - ((k >> 1) & 1)], heat(a * b));
  }
  return { ...f, hw: 20.5, hh: 22.5, radius: 27, floor: TABLE_FLOOR };
}

// Every tower lies down as its own a x b rectangle. Offsets 0, 1, 3, 6, 10...
// make the hundred rectangles tile a 55 x 55 square exactly.
function make_carpet() {
  const f = blank(), T = (n) => (n * (n - 1)) / 2;
  for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) for (let k = 0; k < a * b; k++) {
    const x = T(a) + (k % a), z = T(b) + Math.floor(k / a), t = (x + z) / 108, odd = (a + b) & 1;
    const c = [0, 1, 2].map((n) => mix(PINK[n], BLUE[n], smooth(0.12, 0.88, t)) * (odd ? 0.42 : 1.05) + (odd ? 0 : 0.012));
    put(f, TOWER[a][b] + k, [(x - 27) * 1.08, 0, (z - 27) * 1.08], c);
  }
  return { ...f, hw: 38, hh: 25, radius: 48, floor: -8 };
}

export function create_swarm(two_lines, calm) {
  const forms = [
    make_word(two_lines), make_wall(),
    make_drift(11, ['#16306e', '#2a2470', '#123a5e'].map(lin), ['#2f8fd8', '#8f45d6', '#24b48c', '#ff647c'].map(lin), 52),
    make_table(),
    make_drift(23, ['#5a4ad6', '#4a3bc0', '#6a5be6'].map(lin), ['#ffd43b', '#ff8a2e', '#3fd9a0', '#38b6ff'].map(lin), 58),
    make_carpet(),
  ];
  const r = rng(3);
  const pos = new Float32Array(N * 4), col = new Float32Array(N * 4), glow = new Float32Array(N), axes = new Float32Array(N * 4);
  const vel = new Float32Array(N * 3), spin = new Float32Array(N), rnd = new Float32Array(N * 3);
  const free = new Float32Array(N); // seconds a cube has been flying loose, 0 = bound
  for (let i = 0; i < N; i++) {
    const u = r() * 2 - 1, a = r() * 6.2832, s = Math.sqrt(1 - u * u);
    axes.set([s * Math.cos(a), s * Math.sin(a), u, r()], i * 4);
    const v = r() * 2 - 1, b = r() * 6.2832, q = Math.sqrt(1 - v * v);
    rnd.set([q * Math.cos(b), q * Math.sin(b), v], i * 3);
    const f = forms[0], burst = calm ? 0 : 1;
    pos.set([f.P[i * 3] * (1 - burst) + rnd[i * 3] * 9 * burst, f.P[i * 3 + 1] * (1 - burst) + rnd[i * 3 + 1] * 9 * burst, f.P[i * 3 + 2] * (1 - burst) + rnd[i * 3 + 2] * 9 * burst, r() * 6 * burst], i * 4);
    col.set([f.C[i * 3], f.C[i * 3 + 1], f.C[i * 3 + 2], burst ? 0.2 : 0.95], i * 4);
  }

  const blasts = [];
  // A shell of force that travels outwards from a point
  function blast(p, strength, unit) {
    if (blasts.length > 5) blasts.shift();
    blasts.push({ p, k: strength, unit, r: 0 });
  }

  const T = [0, 0, 0];
  function shape(id, i, t, st) {
    const f = forms[id], j = i * 3;
    let x = f.P[j], y = f.P[j + 1], z = f.P[j + 2];
    if (id === WORD) z += Math.sin(Math.sqrt(x * x + y * y) * 0.16 - t * 1.7) * 0.7;
    else if (id === NIGHT || id === DAY) {
      const a = f.orbit[j] + t * (id === DAY ? -0.02 : 0.03) * (1.4 - f.orbit[j + 1] / 125);
      x = Math.cos(a) * f.orbit[j + 1]; y = Math.sin(a) * f.orbit[j + 1];
      z = ((f.orbit[j + 2] + 130 + t * (id === DAY ? 1.5 : 4)) % 175) - 130;
    } else if (id === CARPET) {
      const d = Math.sqrt(x * x + z * z);
      y = Math.sin(d * 0.3 - t * 2.1) * 1.5 * Math.exp(-d * 0.018) + Math.sin(x * 0.13 + t * 0.7) * Math.cos(z * 0.11 - t * 0.5) * 1.1;
    } else if (id === TABLE && i >= st.pick0 && i < st.pick1) y += st.lift;
    T[0] = x; T[1] = y; T[2] = z;
  }

  // a, b: neighbouring shapes, s: how far the page has scrolled between them
  function update(dt, t, st) {
    const { a, b, s, hover, hover_r } = st;
    for (let i = blasts.length - 1; i >= 0; i--) {
      const w = blasts[i]; w.r += dt * 78 * w.unit;
      if (w.r > 190 * w.unit) blasts.splice(i, 1);
    }
    const fa = forms[a], fb = forms[b], K = calm ? 90 : 62, D = calm ? 19 : 9.5, ease = 1 - Math.exp(-7 * dt), cool = Math.exp(-2.6 * dt);
    const id_flat = a === CARPET || b === CARPET;
    const wall_live = (a === WALL && s < 0.5) || (b === WALL && s > 0.5);
    for (let i = 0; i < N; i++) {
      const j = i * 3, q = i * 4;
      if (free[i] > 0) {
        if (!wall_live) free[i] = 0;
        else {
          free[i] += dt;
          vel[j + 1] -= 62 * dt;
          pos[q] += vel[j] * dt; pos[q + 1] += vel[j + 1] * dt; pos[q + 2] += vel[j + 2] * dt; pos[q + 3] += spin[i] * dt;
          if (pos[q + 1] < -49.4 && vel[j + 1] < 0) { pos[q + 1] = -49.4; vel[j + 1] *= -0.42; vel[j] *= 0.7; spin[i] *= 0.6; }
          col[q + 3] *= free[i] > 1.1 ? Math.exp(-5 * dt) : 1;
          glow[i] *= Math.exp(-1.6 * dt);
          continue;
        }
      }
      if (st.ball && i === BALL) {
        pos[q] = st.ball.x; pos[q + 1] = st.ball.y; pos[q + 2] = 0; pos[q + 3] += dt * 6;
        col[q] = col[q + 1] = col[q + 2] = 1; col[q + 3] += (2.1 - col[q + 3]) * ease; glow[i] = st.ball.fever ? 3.2 : 2.2;
        continue;
      }
      const e = smooth(0, 1, clamp(s * 1.7 - axes[q + 3] * 0.7));
      let x, y, z;
      if (e < 0.999) { shape(a, i, t, st); x = T[0]; y = T[1]; z = T[2]; }
      if (e > 0.001) { shape(b, i, t, st); if (e < 0.999) { x = mix(x, T[0], e); y = mix(y, T[1], e); z = mix(z, T[2], e); } else { x = T[0]; y = T[1]; z = T[2]; } }
      const mid = calm ? 0 : Math.sin(Math.PI * e);
      if (mid > 0.001) { const g = mid * 26; x += rnd[j] * g; y += rnd[j + 1] * g; z += rnd[j + 2] * g; }

      if (st.charge) { // held down: the cubes gather and swirl around the finger
        const c = st.charge, dx = x - c.p[0], dy = y - c.p[1], w = c.k * Math.exp(-Math.hypot(dx, dy) / (95 * c.unit)) * 0.97;
        const a = t * (2.2 + axes[q + 3] * 2) + i, R = (5 + 9 * axes[q + 3]) * c.unit;
        x = mix(x, c.p[0] + Math.cos(a) * R, w); y = mix(y, c.p[1] + Math.sin(a) * R * (id_flat ? 0.4 : 1), w); z = mix(z, c.p[2] + Math.sin(a * 0.7 + i) * R, w);
        glow[i] = Math.max(glow[i], w * w * 0.3);
      }

      let ax = (x - pos[q]) * K - vel[j] * D, ay = (y - pos[q + 1]) * K - vel[j + 1] * D, az = (z - pos[q + 2]) * K - vel[j + 2] * D;
      const want = e * 6.2832 * (i & 1 ? 1 : -1);
      let da = want - pos[q + 3]; da -= 6.28318 * Math.round(da / 6.28318);
      let as = da * 40 - spin[i] * 6;

      for (const w of blasts) {
        const dx = pos[q] - w.p[0], dy = pos[q + 1] - w.p[1], dz = pos[q + 2] - w.p[2];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.01, h = (d - w.r) / (7 * w.unit);
        if (h > -1 && h < 1) {
          const f = (1 - h * h) * w.k * Math.exp(-d / (75 * w.unit)), g = (f * 900 * w.unit) / d;
          ax += dx * g + rnd[j] * f * 260 * w.unit; ay += dy * g + rnd[j + 1] * f * 260 * w.unit; az += dz * g + (f * 500 + rnd[j + 2] * 260 * f) * w.unit;
          as += f * 260 * rnd[j];
          glow[i] = Math.min(0.42, glow[i] + Math.min(f, 0.8) * dt * 7);
        }
      }
      if (hover) {
        const dx = pos[q] - hover[0], dy = pos[q + 1] - hover[1], d2 = dx * dx + dy * dy, R2 = hover_r * hover_r;
        if (d2 < R2) { const f = (1 - d2 / R2) * 420; az += f; as += f * 0.05 * rnd[j + 1]; glow[i] = Math.max(glow[i], (1 - d2 / R2) * 0.22); }
      }
      vel[j] += ax * dt; vel[j + 1] += ay * dt; vel[j + 2] += az * dt; spin[i] += as * dt;
      pos[q] += vel[j] * dt; pos[q + 1] += vel[j + 1] * dt; pos[q + 2] += vel[j + 2] * dt; pos[q + 3] += spin[i] * dt;

      let m = 1;
      if (st.dim_others && (i < st.pick0 || i >= st.pick1)) m = st.dim_others;
      const lit = i >= st.pick0 && i < st.pick1 ? 0.75 : 0;
      for (let k = 0; k < 3; k++) col[q + k] += (mix(mix(fa.C[j + k], fb.C[j + k], e) * m, 0.9, lit) - col[q + k]) * ease;
      col[q + 3] += (mix(fa.S[i], fb.S[i], e) - col[q + 3]) * ease;
      const base = i >= st.pick0 && i < st.pick1 ? st.pick_glow : 0;
      glow[i] = base + (glow[i] - base) * cool;
    }
  }
  return { forms, pos, col, glow, axes, vel, spin, free, rnd, blast, update };
}
