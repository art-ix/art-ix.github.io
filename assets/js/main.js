import { clamp, cross, dot, look, mix, mix3, mul, norm, persp, project, smooth } from './math.js';
import { create_gfx } from './gfx.js';
import { ARENAS, CARPET, DAY, N, NIGHT, TABLE, TABLE_FLOOR, TOWER, WALL, WORD, PITCH, create_swarm, tower_h, tower_x, tower_z } from './swarm.js';
import { create_game } from './game.js';
import { init_lang, tr } from './i18n.js';
import { set_sound, sfx } from './sound.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const touch = matchMedia('(pointer: coarse)').matches;

// ------------------------------------------------------------------ scenes
const key = (...v) => norm(v);
const LIGHT = {
  brand: { key: key(0.35, 0.7, 0.75), keyc: [1.12, 1.1, 1.12], top: [0.2, 0.25, 0.52], bot: [0.42, 0.06, 0.16], rim: [1.5, 0.2, 0.5], emis: 0.05, bloom: 0.42, thr: 0.95 },
  night: { key: key(-0.4, 0.6, 0.75), keyc: [0.75, 0.85, 1.1], top: [0.1, 0.16, 0.34], bot: [0.05, 0.03, 0.12], rim: [0.2, 0.75, 1.3], emis: 0.42, bloom: 0.8, thr: 0.7 },
  day: { key: key(0.62, 0.85, 0.42), keyc: [1.35, 1.25, 1.1], top: [0.5, 0.47, 0.8], bot: [0.24, 0.16, 0.5], rim: [0.7, 0.5, 0.5], emis: 0.08, bloom: 0.25, thr: 1.0 },
  end: { key: key(-0.55, 0.6, -0.25), keyc: [1.25, 1.05, 1.15], top: [0.3, 0.36, 0.7], bot: [0.4, 0.05, 0.14], rim: [1.5, 0.2, 0.5], emis: 0.08, bloom: 0.45, thr: 0.95 },
};
const SCENE = {
  [WORD]: { world: [1, 0, 0, 0], light: LIGHT.brand, dir: [0, 0.05, 1], floor: 0.85, gloss: 0.55, dim: 1, sway: 0.16 },
  [WALL]: { world: [0, 1, 0, 0], light: LIGHT.night, dir: [0.1, 0.07, 1], floor: 0.9, gloss: 0.7, dim: 1, sway: 0.05 },
  [NIGHT]: { world: [0, 1, 0, 0], light: LIGHT.night, dir: [0, 0, 1], floor: 0, gloss: 0, dim: 0.4, sway: 0.1 },
  [TABLE]: { world: [0, 0, 1, 0], light: LIGHT.day, dir: [-0.62, 0.68, 0.9], floor: 1, gloss: 0.22, dim: 1, sway: 0.1 },
  [DAY]: { world: [0, 0, 1, 0], light: LIGHT.day, dir: [0, 0, 1], floor: 0, gloss: 0, dim: 0.85, sway: 0.1 },
  [CARPET]: { world: [0, 0, 0, 1], light: LIGHT.end, dir: [0.25, 0.75, 0.8], floor: 0, gloss: 0, dim: 1, sway: 0.12 },
};
const FOV = Math.tan((34 * Math.PI) / 360);

// ------------------------------------------------------------------- state
let game = null, swarm = null, gfx = null;
const ptr = { x: innerWidth / 2, y: innerHeight / 2, sx: 0, sy: 0, inside: false };
const tilt = { x: 0, y: 0, x0: null, y0: null, on: false };
let charge = null;
const waves = [], wave_data = new Float32Array(24);
let now = 0, shake = 0, scrolled = scrollY;
let W = innerWidth, V = innerHeight;
let cam = null; // last frame's camera, for picking
const quiz = { a: 7, b: 8, solved: false, peek: null, lift: 0, timer: 0, streak: 0, slip: false };

// ------------------------------------------------------------------ blasts
function ray(cx, cy) {
  const nx = (cx / W) * 2 - 1 - cam.ox, ny = 1 - (cy / V) * 2 - cam.oy, m = cam.view;
  const x = nx * (W / V) * FOV, y = ny * FOV;
  return norm([m[0] * x + m[1] * y - m[2], m[4] * x + m[5] * y - m[6], m[8] * x + m[9] * y - m[10]]);
}
function hit_plane(d, n, k) { // dot(n, p) = k
  const t = (k - dot(n, cam.eye)) / dot(n, d);
  return t > 0 && t < 4000 ? [cam.eye[0] + d[0] * t, cam.eye[1] + d[1] * t, cam.eye[2] + d[2] * t] : null;
}
function world_point(cx, cy) {
  const d = ray(cx, cy);
  if (cam.form === CARPET) return hit_plane(d, [0, 1, 0], 0);
  if (cam.form === TABLE) return hit_plane(d, cam.dir, 0);
  return hit_plane(d, [0, 0, 1], 0);
}
function ripple(cx, cy, k) {
  if (calm) return;
  if (waves.length > 5) waves.shift();
  waves.push({ x: cx, y: cy, r: 0, k });
}
function blast(cx, cy, k = 1) {
  if (!cam) return;
  const p = world_point(cx, cy);
  if (p) {
    const unit = swarm.forms[cam.form].radius / 62;
    swarm.blast(p, calm ? 0.25 * k : k, unit);
    if (!calm) for (let i = 0; i < 90 * k; i++) {
      const a = Math.random() * 6.283, b = Math.random() * 2 - 1, v = (30 + Math.random() * 90) * unit, q = Math.sqrt(1 - b * b);
      gfx.spark(p, [Math.cos(a) * q * v, Math.sin(a) * q * v, b * v], now, 0.5 + Math.random() * 0.9, [2.4, 1 + Math.random(), 0.9 + Math.random()], (0.7 + Math.random()) * unit);
    }
  }
  ripple(cx, cy, k);
  if (!calm) shake = Math.max(shake, 0.5 * k);
  sfx.blast();
  knock(cx, cy, k);
}
// The same wave nudges the text it passes
function knock(cx, cy, k) {
  if (calm) return;
  for (const e of document.querySelectorAll('[data-j] > *')) {
    const r = e.getBoundingClientRect();
    if (r.bottom < 0 || r.top > V) continue;
    const dx = r.left + r.width / 2 - cx, dy = r.top + r.height / 2 - cy, d = Math.hypot(dx, dy) || 1, f = (22 * k) / (1 + d / 500);
    e.animate([{ translate: '0 0' }, { translate: `${(dx / d) * f}px ${(dy / d) * f}px`, offset: 0.25, easing: 'ease-in-out' }, { translate: `${(-dx / d) * f * 0.25}px ${(-dy / d) * f * 0.25}px`, offset: 0.6 }, { translate: '0 0' }], { duration: 620, delay: (d / V) * 620, easing: 'ease-out' });
  }
}

// ------------------------------------------------------------------ layout
const items = [...document.querySelectorAll('[data-form]')].map((el) => ({ el, form: +el.dataset.form, field: el.classList.contains('more') }));
// Reading the layout every frame is slow, so sizes are kept and only the scroll offset moves.
let stale = true, read_at = 0;
function read_layout() {
  stale = false; read_at = now;
  const top = scrollY; measure.doc = root.scrollHeight;
  for (const it of items) { const r = it.el.getBoundingClientRect(); it.box = { x: r.left, y: r.top + top, w: r.width, h: r.height }; }
}
function measure() {
  if (stale || now - read_at > 1) read_layout();
  const top = scrollY, doc = measure.doc;
  for (const it of items) {
    const b = it.box, r = { left: b.x, top: b.y - top, bottom: b.y - top + b.h, width: b.w, height: b.h };
    if (it.field) {
      it.lo = r.top + top + V * 0.5; it.hi = Math.max(it.lo, r.bottom + top - V * 0.5);
      it.rect = { x: 0, y: 0, w: W, h: V };
    } else {
      // a scene stays put for a while around its centre before it starts to change
      const c = Math.min(r.top + top + r.height / 2, doc - V / 2);
      it.lo = c - V * 0.08; it.hi = c + V * 0.24;
      it.rect = { x: r.left, y: r.top, w: r.width, h: r.height };
    }
  }
}
// The carpet lies flat, so its near corner looms larger than its size suggests.
// Fit its real corners into w x h pixels, for every angle the camera can sway to.
let carpet = { id: '' };
function fit_carpet(w, h) {
  const id = `${w | 0} ${h | 0} ${V} ${tilt.on}`;
  if (carpet.id === id) return carpet;
  const s = SCENE[CARPET], k = calm ? 0 : s.sway * (tilt.on ? 1.5 : touch ? 0 : 1), sx = calm ? 0 : k + 0.05, sy = calm ? 0 : k * 0.6 + 0.02;
  const n = norm(s.dir), pts = [];
  for (const [i, j] of [[0, 0], [-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    const z = norm([n[0] + i * sx, n[1] + j * sy, n[2]]), x = norm([z[2], 0, -z[0]]), y = cross(z, x);
    for (const a of [-30, 30]) for (const b of [-3, 3]) for (const c of [-30, 30]) { const p = [a, b, c]; pts.push([dot(x, p), dot(y, p), dot(z, p)]); }
  }
  let dist = 200, cx = 0, cy = 0;
  for (let i = 0; i < 12; i++) {
    const at = (q) => pts.map((p) => (p[q] / (dist - p[2]) / FOV) * (V / 2)), xs = at(0), ys = at(1);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    cx = (x0 + x1) / 2; cy = (y0 + y1) / 2;
    dist = Math.max(60, dist * Math.max((x1 - x0) / w, (y1 - y0) / h));
  }
  return (carpet = { id, dist, cx, cy });
}
function item_view(it) {
  const f = swarm.forms[it.form], s = SCENE[it.form], r = it.rect;
  if (it.form === CARPET) {
    const c = fit_carpet(Math.max(r.w, 40), Math.max(r.h, 40));
    return { dist: c.dist, ox: ((r.x + r.w / 2 - c.cx) / W) * 2 - 1, oy: 1 - ((r.y + r.h / 2 + c.cy) / V) * 2, dir: norm(s.dir), s, f };
  }
  const dist = Math.max((f.hw * V) / Math.max(r.w, 40), (f.hh * V) / Math.max(r.h, 40)) / FOV;
  return { dist, ox: ((r.x + r.w / 2) / W) * 2 - 1, oy: 1 - ((r.y + r.h / 2) / V) * 2, dir: norm(s.dir), s, f };
}
function mix_light(a, b, t) {
  const o = {};
  for (const k in a) o[k] = Array.isArray(a[k]) ? mix3(a[k], b[k], t) : mix(a[k], b[k], t);
  o.key = norm(o.key);
  return o;
}

// ------------------------------------------------------------------ labels
const labels = $('labels'), axis = [];
for (let n = 1; n <= 10; n++) for (const side of [0, 1]) {
  const e = document.createElement('span'); e.textContent = n; labels.append(e);
  axis.push({ e, p: side ? [tower_x(1) - PITCH, TABLE_FLOOR, tower_z(n)] : [tower_x(n), TABLE_FLOOR, tower_z(1) + PITCH] });
}
const chip = document.createElement('span'); chip.className = 'chip'; labels.append(chip);
function place(e, p, centre_y) {
  const q = project(cam.vp, p);
  e.style.display = 'block';
  e.style.transform = `translate(${((q[0] + 1) / 2) * W}px, ${((1 - q[1]) / 2) * V}px) translate(-50%, ${centre_y})`;
}
let labels_on = false;
function draw_labels(show) {
  if (!show) { if (labels_on) { labels.querySelectorAll('span').forEach((e) => { e.style.display = 'none'; }); labels_on = false; } return; }
  labels_on = true;
  axis.forEach((l) => place(l.e, l.p, '-50%'));
  const [a, b] = quiz.peek || [quiz.a, quiz.b], open = a === quiz.a && b === quiz.b && !quiz.solved;
  const text = `${a} × ${b} = ${open ? '?' : a * b}`;
  if (chip.textContent !== text) chip.textContent = text;
  place(chip, [tower_x(a), TABLE_FLOOR + tower_h(a, b) + 1.2 + quiz.lift, tower_z(b)], '-100%');
}

// ------------------------------------------------------------------- frame
const quality = { level: 0, sum: 0, n: 0 };
const LEVELS = [{ s: 1, ms: touch ? 2 : 4, mirror: true }, { s: 0.8, ms: 2, mirror: true }, { s: 0.65, ms: 2, mirror: false }, { s: 0.5, ms: 1, mirror: false }];
function resize() {
  const c = $('gl'); W = c.clientWidth || innerWidth; V = c.clientHeight || innerHeight;
  const q = LEVELS[quality.level], dpr = Math.min(devicePixelRatio || 1, touch ? 1.75 : 2) * q.s;
  const cap = Math.min(1, 2560 / (W * dpr));
  stale = true;
  // past 1.5 pixels per point two samples look the same as four
  gfx.resize(W * dpr * cap, V * dpr * cap, dpr * cap >= 1.5 ? Math.min(2, q.ms) : q.ms);
}
function watch_speed(ms) {
  if (ms > 250 || document.hidden) return;
  quality.sum += ms; quality.n++;
  if (quality.n < 50) return;
  const avg = quality.sum / quality.n; quality.sum = quality.n = 0;
  if (avg > 21 && quality.level < LEVELS.length - 1) {
    quality.level = Math.min(LEVELS.length - 1, quality.level + (avg > 40 ? 2 : 1)); quality.sum = 0; quality.n = -10; // let the change settle
    try { sessionStorage.setItem('level', quality.level); } catch { /* private mode */ }
    resize();
  }
}

let last = 0, seen = 0, moving = 0;
function frame(ms) {
  requestAnimationFrame(frame);
  if (!last) { last = ms; return; }
  // 120 Hz phones: full rate while scrolling, 60 otherwise, to spare the battery
  if (scrollY !== seen) { seen = scrollY; moving = ms; }
  if (touch && ms - moving > 300 && ms - last < 9.5) return;
  watch_speed(ms - last);
  const dt = Math.min(0.034, (ms - last) / 1000); last = ms;
  tick(dt);
}
function tick(dt) {
  now += dt;
  const t = calm ? 0 : now;
  measure();

  // where are we between two scenes
  const at = scrollY + V / 2;
  let i = 0;
  while (i < items.length - 1 && at > items[i + 1].hi) i++;
  let A = items[i], B = items[Math.min(i + 1, items.length - 1)];
  if (at < A.hi || i === items.length - 1) B = A;
  if (at >= B.lo && B !== A) A = B;
  const s = A === B ? 0 : smooth(0.12, 0.88, (at - A.hi) / Math.max(1, B.lo - A.hi));
  const va = item_view(A), vb = item_view(B);

  const aim = tilt.on ? [tilt.x, tilt.y] : touch ? [0, 0] : [(ptr.x / W) * 2 - 1, 1 - (ptr.y / V) * 2];
  ptr.sx += (aim[0] - ptr.sx) * (1 - Math.exp(-4 * dt));
  ptr.sy += (aim[1] - ptr.sy) * (1 - Math.exp(-4 * dt));
  shake *= Math.exp(-4.5 * dt);
  const sway = calm ? 0 : mix(va.s.sway, vb.s.sway, s) * (tilt.on ? 1.5 : 1);
  const drift = calm ? 0 : Math.sin(now * 0.4) * 0.05;
  let dir = mix3(va.dir, vb.dir, s);
  dir = norm([dir[0] - ptr.sx * sway + drift, dir[1] - ptr.sy * sway * 0.6 + (calm ? 0 : Math.cos(now * 0.33) * 0.02), dir[2]]);
  const dist = Math.exp(mix(Math.log(va.dist), Math.log(vb.dist), s));
  const j = shake * shake * 0.03 * dist;
  const jolt = [Math.sin(now * 61) * j, Math.sin(now * 53 + 1) * j, 0];
  const eye = [dir[0] * dist + jolt[0], dir[1] * dist + jolt[1], dir[2] * dist];
  const ox = mix(va.ox, vb.ox, s), oy = mix(va.oy, vb.oy, s);
  const V4 = look(eye, jolt), vp = mul(persp(1 / FOV, W / V, dist * 0.06, dist * 3 + 260, ox, oy), V4);
  const form = s < 0.5 ? A.form : B.form;
  cam = { eye, view: V4, vp, ox, oy, dir, form, s };
  const near_form = (id) => (A.form === id ? 1 - s : 0) + (B.form === id && A !== B ? s : 0);

  // the wall
  const wall = near_form(WALL);
  if (wall > 0.85) { if (!calm || game.g.user > 0) game.step(dt, now); else game.g.fever = 0; }
  else if (wall < 0.05 && (game.g.left < 63 || game.g.ups.size)) game.reset();
  if (charge) { charge.t += dt; charge.p = world_point(charge.x, charge.y) || charge.p; shake = Math.max(shake, 0.22 * charged()); }

  // the tower in question
  const table = near_form(TABLE), [pa, pb] = quiz.peek || [quiz.a, quiz.b];
  quiz.lift += ((quiz.solved ? 2.2 : 0.9 + (calm ? 0 : Math.sin(now * 3) * 0.35)) * table - quiz.lift) * (1 - Math.exp(-8 * dt));

  const p = ptr.inside && !touch ? world_point(ptr.x, ptr.y) : null;
  swarm.update(dt, t, {
    a: A.form, b: B.form, s,
    ball: wall > 0.85 ? { x: game.g.balls[0].x, y: game.g.balls[0].y, fever: game.g.fever_on > 0 } : null,
    charge: charge && charge.p && charged() > 0 ? { p: charge.p, k: charged(), unit: swarm.forms[form].radius / 62 } : null,
    pick0: table > 0.5 ? TOWER[pa][pb] : -1, pick1: table > 0.5 ? TOWER[pa][pb] + pa * pb : -1,
    lift: quiz.lift, pick_glow: 0.16, dim_others: table > 0.5 ? 0.72 : 0,
    hover: form === WORD && s === 0 && !calm ? p : null, hover_r: 11,
  });

  // waves on screen
  const moved = scrollY - scrolled; scrolled = scrollY;
  wave_data.fill(0);
  for (let n = waves.length - 1; n >= 0; n--) {
    const w = waves[n]; w.r += dt * 1.55; w.y -= moved;
    const k = w.k * Math.max(0, 1 - w.r / 2.6) ** 1.6;
    if (k <= 0) { waves.splice(n, 1); continue; }
    wave_data.set([((w.x / W) * 2 - 1) * (W / V), 1 - (w.y / V) * 2, w.r, k], n * 4);
  }

  const light = mix_light(va.s.light, vb.s.light, s), radius = mix(va.f.radius, vb.f.radius, s);
  const arena = ARENAS[game.g.arena].tint, ball_on = wall > 0.85;
  game.tint = mix3(game.tint || arena, arena, 1 - Math.exp(-3 * dt));
  gfx.render({
    t: calm ? 20 : now, vp, eye, at: [0, 0, 0], radius, light,
    pos: swarm.pos, col: swarm.col, glow: swarm.glow, solids: wall > 0.02 ? game.draw_solids(smooth(0.3, 1, wall)) : null,
    world: va.s.world.map((v, n) => mix(v, vb.s.world[n], s)), focus: [ox * (W / V), oy], arena: game.tint,
    fever: calm ? 0 : clamp(game.g.fever_on) * wall, waves: wave_data,
    floor: { y: mix(va.f.floor, vb.f.floor, s), k: va.s.floor * (1 - smooth(0, 0.35, s)) + vb.s.floor * smooth(0.65, 1, s), gloss: mix(va.s.gloss, vb.s.gloss, s) },
    dim: mix(va.s.dim, vb.s.dim, s), mirror: LEVELS[quality.level].mirror,
    point: ball_on ? { p: [game.g.balls[0].x, game.g.balls[0].y, 3], c: game.g.fever_on > 0 ? [2.6, 1.1, 0.3] : [0.7, 1.5, 2.4], r: 11 }
      : { p: p ? [p[0], p[1] + (form === CARPET ? 7 : 0), p[2] + (form === CARPET ? 0 : 9)] : [0, 0, 1e4], c: form === TABLE ? [0, 0, 0] : [2.4, 0.6, 1], r: 12 },
    bloom: light.bloom, threshold: light.thr, aberration: calm ? 0 : 0.006 + shake * 0.05,
  });
  draw_labels(table > 0.93);
  const fade = A.form === WORD && A !== B ? 1 - smooth(0.02, 0.3, s) : form === WORD ? 1 : 0;
  if (fade !== hero_fade) { hero_fade = fade; hero_text.style.opacity = fade; }
  hud(wall);
}

const hero_text = document.querySelector('.hero-text'); let hero_fade = 1;
const shown = {};
const set_text = (id, v) => { if (shown[id] !== v) { shown[id] = v; $(id).textContent = v; } };
let hud_on = true;
const styled = new Map();
function put_style(id, prop, v) { const key = id + prop; if (styled.get(key) !== v) { styled.set(key, v); $(id).style[prop] = v; } }
function hud(k) {
  const g = game.g, el = $('wall'), show = k > 0.02;
  if (show !== hud_on) { hud_on = show; el.classList.toggle('away', !show); }
  if (!show) return;
  set_text('score', g.score.toLocaleString('en-US'));
  set_text('combo', g.combo > 1 ? `×${g.combo}` : '');
  set_text('arena', ARENAS[g.arena].name);
  put_style('fever', 'transform', `scaleX(${g.fever.toFixed(3)})`);
  // line the readout up with the board, wherever the camera puts it
  const box = items.find((it) => it.form === WALL).rect, r = { left: box.x, top: box.y }, o = smooth(0.7, 1, k).toFixed(3), a = project(cam.vp, [-43, 48, 0]), b = project(cam.vp, [43, 48, 0]);
  // between scenes the board can be far wider than the screen, and a readout that
  // followed it out there would make phones zoom the whole page out
  const inside = (nx) => clamp(((nx + 1) / 2) * W, box.x, box.x + box.w);
  const x0 = inside(a[0]), x1 = inside(b[0]), y = ((1 - Math.max(a[1], b[1])) / 2) * V;
  put_style('hud', 'width', `${Math.round(x1 - x0)}px`);
  put_style('hud', 'translate', `${(x0 - r.left).toFixed(1)}px calc(${(y - r.top).toFixed(1)}px - 100% - 8px)`);
  for (const id of ['hud', 'steer', 'ups']) put_style(id, 'opacity', o);
  set_text('ups', [...g.ups].map((u) => tr.cards[u][0]).join(' + '));
  const sy = (y) => `${(((1 - project(cam.vp, [0, y, 0])[1]) / 2) * V - r.top).toFixed(1)}px`;
  put_style('ups', 'translate', `0 ${sy(-44.5)}`); put_style('steer', 'translate', `0 ${sy(-14)}`);
  if (!g.offer) return;
  const q0 = project(cam.vp, [-40, 10, 0]), q1 = project(cam.vp, [40, 10, 0]), qx = inside(q0[0]);
  put_style('cards', 'width', `${Math.round(inside(q1[0]) - qx)}px`);
  put_style('cards', 'translate', `${(qx - r.left).toFixed(1)}px ${(((1 - q0[1]) / 2) * V - r.top).toFixed(1)}px`);
}

function show_cards(ids) {
  const c = $('cards');
  c.replaceChildren(...(ids || []).map((id) => {
    const e = document.createElement('button'), b = document.createElement('b'), t = document.createElement('span');
    e.type = 'button'; e.className = id; [b.textContent, t.textContent] = tr.cards[id];
    e.append(b, t); e.onclick = () => game.choose(id); return e;
  }));
  if (ids) $('steer').classList.add('off');
}

// -------------------------------------------------------------------- quiz
const invite = () => (root.classList.contains('gl') ? tr.say_start : tr.say_flat);
function options(a, b) {
  const p = a * b, near = [a * (b - 1), a * (b + 1), (a - 1) * b, (a + 1) * b, p + 2, p - 2, p + 10].filter((v) => v > 0 && v !== p);
  const set = [...new Set(near)].sort(() => Math.random() - 0.5).slice(0, 3);
  return [...set, p].sort((x, y) => x - y);
}
function ask(a, b, say) {
  clearTimeout(quiz.timer);
  Object.assign(quiz, { a, b, solved: false, peek: null, slip: false });
  $('ask').textContent = `${a} × ${b} = ?`;
  if (say) $('say').textContent = say;
  $('answers').replaceChildren(...options(a, b).map((v) => {
    const e = document.createElement('button'); e.type = 'button'; e.textContent = v; e.onclick = (ev) => answer(v, e, ev); return e;
  }));
}
function answer(v, btn) {
  if (quiz.solved) return;
  const { a, b } = quiz;
  if (v !== a * b) { quiz.slip = true; quiz.streak = 0; btn.className = 'no'; btn.disabled = true; $('say').textContent = tr.no(v, a, b); sfx.no(); return; }
  quiz.solved = true; quiz.peek = null;
  btn.className = 'yes'; $('ask').textContent = `${a} × ${b} = ${v}`; if (!quiz.slip) quiz.streak++;
  $('say').textContent = quiz.streak > 1 ? tr.streak(quiz.streak) : tr.yes(a, b);
  sfx.yes();
  if (!calm) $('fox').animate([{ transform: 'none' }, { transform: 'translateY(-34px) rotate(-10deg) scale(1.08)', offset: 0.35 }, { transform: 'translateY(0) rotate(5deg) scale(1.08,.9)', offset: 0.7 }, { transform: 'none' }], { duration: 620, easing: 'ease-out' });
  if (cam && cam.form === TABLE) {
    const q = project(cam.vp, [tower_x(a), TABLE_FLOOR + tower_h(a, b), tower_z(b)]);
    blast(((q[0] + 1) / 2) * W, ((1 - q[1]) / 2) * V, Math.min(1.5, 0.6 + 0.15 * quiz.streak));
  }
  quiz.timer = setTimeout(() => {
    const had_focus = $('answers').contains(document.activeElement);
    ask(2 + Math.floor(Math.random() * 9), 2 + Math.floor(Math.random() * 9), invite());
    if (had_focus) $('answers').firstChild.focus({ preventScroll: true });
  }, 3200);
}
function tower_at(cx, cy) {
  const d = ray(cx, cy); let best = null, near = Infinity;
  for (let a = 1; a <= 10; a++) for (let b = 1; b <= 10; b++) {
    const x = tower_x(a), z = tower_z(b), lo = [x - 1.35, TABLE_FLOOR, z - 1.35], hi = [x + 1.35, TABLE_FLOOR + tower_h(a, b), z + 1.35];
    let t0 = 0, t1 = Infinity;
    for (let k = 0; k < 3; k++) { const p = (lo[k] - cam.eye[k]) / d[k], q = (hi[k] - cam.eye[k]) / d[k]; t0 = Math.max(t0, Math.min(p, q)); t1 = Math.min(t1, Math.max(p, q)); }
    if (t0 <= t1 && t0 < near) { near = t0; best = [a, b]; }
  }
  return best;
}

// ------------------------------------------------------------------- input
const charged = () => (charge ? smooth(0, 1.2, charge.t) : 0);
let swallow = false, charge_from = null;
function listen() {
  addEventListener('pointermove', (e) => { ptr.x = e.clientX; ptr.y = e.clientY; ptr.inside = true; }, { passive: true });
  document.addEventListener('pointerleave', () => { ptr.inside = false; });
  addEventListener('resize', resize);
  const ro = new ResizeObserver(() => { stale = true; });
  ro.observe(document.body); items.forEach((it) => ro.observe(it.el));
  addEventListener('load', () => { stale = true; });
  addEventListener('click', (e) => {
    if (swallow) { swallow = false; return; }
    if (e.target.closest('a, button')) return;
    if (e.target.closest('#table') && cam.form === TABLE) {
      const t = tower_at(e.clientX, e.clientY);
      if (t) { ask(t[0], t[1], tr.peek(t[0], t[1])); sfx.paddle(); return; }
    }
    blast(e.clientX, e.clientY, cam.form === WALL ? 0.5 : 1);
  });

  // press and hold on the logo or the finale to charge a bigger blast
  let press = 0;
  const cancel = () => { clearTimeout(press); charge = null; };
  addEventListener('pointerdown', (e) => {
    swallow = false; cancel();
    if (calm || e.button || !e.target.closest('.hero, .end') || e.target.closest('a, button')) return;
    const at = { x: e.clientX, y: e.clientY };
    press = setTimeout(() => { charge = { ...at, t: 0, p: world_point(at.x, at.y) }; sfx.charge(); }, 220);
    charge_from = at;
  });
  addEventListener('pointermove', (e) => {
    if (charge) { charge.x = e.clientX; charge.y = e.clientY; } else if (charge_from && Math.hypot(e.clientX - charge_from.x, e.clientY - charge_from.y) > 10) clearTimeout(press);
  }, { passive: true });
  addEventListener('pointerup', () => {
    clearTimeout(press); charge_from = null;
    if (!charge) return;
    const k = 1 + 1.3 * charged(), { x, y } = charge;
    charge = null; swallow = true; setTimeout(() => { swallow = false; }, 60);
    blast(x, y, k); if (navigator.vibrate) navigator.vibrate(Math.round(18 * k));
  });
  addEventListener('pointercancel', cancel); addEventListener('blur', cancel);
  addEventListener('contextmenu', (e) => { if (charge) e.preventDefault(); });

  // phones have no hovering pointer, so the scene follows the tilt instead
  if (touch && !calm) addEventListener('deviceorientation', (e) => {
    if (e.gamma === null || e.beta === null) return;
    const flat = innerWidth > innerHeight, gx = flat ? e.beta : e.gamma, gy = flat ? e.gamma : e.beta;
    if (tilt.x0 === null) { tilt.x0 = gx; tilt.y0 = gy; }
    // the resting angle drifts towards however the phone is held now
    tilt.x0 += (gx - tilt.x0) * 0.004; tilt.y0 += (gy - tilt.y0) * 0.004;
    tilt.x = clamp((gx - tilt.x0) / 22, -1, 1); tilt.y = clamp((gy - tilt.y0) / 22, -1, 1); tilt.on = true;
  });

  const wall = $('wall');
  const steer = (e) => { if (!cam || cam.form !== WALL) return; const p = hit_plane(ray(e.clientX, e.clientY), [0, 0, 1], 0); if (p) { game.take(p[0]); $('steer').classList.add('off'); } };
  wall.addEventListener('pointermove', steer); wall.addEventListener('pointerdown', steer);
  wall.addEventListener('keydown', (e) => {
    const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return;
    e.preventDefault(); game.take(clamp(game.g.want + d * 9, -34, 34)); $('steer').classList.add('off');
  });
  const table = $('table');
  if (!touch) {
    table.addEventListener('pointermove', (e) => { if (cam && cam.form === TABLE && !quiz.solved) quiz.peek = tower_at(e.clientX, e.clientY); });
    table.addEventListener('pointerleave', () => { quiz.peek = null; });
  }
}

// ------------------------------------------------------------------- start
async function start() {
  const c = $('gl');
  const two_lines = innerWidth < innerHeight * 0.95;
  swarm = create_swarm(two_lines, calm);
  gfx = await create_gfx(c, N, swarm.axes); // the plain page stays up and usable meanwhile
  if (!gfx) throw new Error('WebGL2 is not available');
  root.classList.add('gl'); // the canvas needs a size before the first frame
  const at_screen = (p) => { const q = project(cam.vp, p); return [((q[0] + 1) / 2) * W, ((1 - q[1]) / 2) * V]; };
  game = create_game(swarm, {
    spark: (p, v, life, col, size) => gfx.spark(p, v, now, life, col, size),
    hit: (n) => sfx.hit(n), paddle: () => sfx.paddle(), laser: () => sfx.laser(), picked: () => sfx.yes(), offer: show_cards,
    lost() { sfx.lost(); if (!calm) shake = 0.5; },
    fever() { ripple(...at_screen([0, 0, 0]), 0.8); sfx.yes(); },
    explode(p) { ripple(...at_screen(p), 0.35); if (!calm) shake = Math.max(shake, 0.35); sfx.explode(); },
    clear(p) { ripple(...at_screen(p), 1); if (!calm) shake = 0.8; sfx.blast(); },
  });
  c.addEventListener('webglcontextlost', () => { root.classList.remove('gl'); draw_labels(false); });
  try { quality.level = clamp(+sessionStorage.getItem('level') || 0, 0, LEVELS.length - 1); } catch { /* private mode */ }
  resize(); listen();
  requestAnimationFrame(frame);
  if (!calm) setTimeout(() => { if (cam && cam.form === WORD) ripple(cam.ox * W / 2 + W / 2, (1 - cam.oy) * V / 2, 1.1); }, 120);
  // orientation changes the logo between one and two lines
  addEventListener('resize', () => { if ((innerWidth < innerHeight * 0.95) !== two_lines) location.reload(); });
}

init_lang(() => ask(quiz.a, quiz.b, invite()));
$('sound').addEventListener('click', (e) => {
  const on = e.currentTarget.getAttribute('aria-pressed') !== 'true';
  e.currentTarget.setAttribute('aria-pressed', on); e.currentTarget.dataset.t = on ? 'sound_on' : 'sound_off';
  e.currentTarget.textContent = tr[e.currentTarget.dataset.t]; set_sound(on); if (on) sfx.yes();
});
start().catch((err) => { root.classList.remove('gl'); console.warn(err); }).then(() => { if (!quiz.solved) $('say').textContent = invite(); });
