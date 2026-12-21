// The playable wall. It plays itself until somebody takes the paddle.
import { ARENAS, BALL, BRICKS, COLS, PER_BRICK, WALL, brick_x, brick_y } from './swarm.js';
import { clamp, lin, rng } from './math.js';

const EXPLOSIVE = lin('#ff6a14'), GOLD = lin('#ffc23a'), CYAN = lin('#68daff');
const HALF_W = 42.5, TOP = 47, PADDLE_Y = -40, PADDLE_HALF = 8.5;

export function create_game(swarm, fx) {
  const alive = new Uint8Array(BRICKS), boom = new Uint8Array(BRICKS), colour = [];
  const g = {
    x: 0, y: -30, vx: 20, vy: 56, paddle: 0, want: 0, user: 0, score: 0, combo: 0, fever: 0, fever_on: 0,
    arena: 0, left: BRICKS, wait: 0, idle: 0, flash: 0, wobble: 0,
  };
  const fuse = [];
  const r = rng(99);

  function build(arena) {
    g.arena = arena; g.left = BRICKS; fuse.length = 0;
    const A = ARENAS[arena], f = swarm.forms[WALL];
    boom.fill(0);
    for (let n = 0; n < 6; n++) boom[Math.floor(r() * BRICKS)] = 1;
    for (let b = 0; b < BRICKS; b++) {
      alive[b] = 1;
      const row = Math.floor(b / COLS), c = boom[b] ? EXPLOSIVE : A.bricks[(row + ((b % COLS) * (arena + 1)) % 3) % 4];
      colour[b] = c;
      for (let k = 0; k < PER_BRICK; k++) {
        const i = b * PER_BRICK + k, v = 0.86 + 0.28 * swarm.axes[i * 4 + 3];
        f.C.set([c[0] * v, c[1] * v, c[2] * v], i * 3);
      }
    }
    for (let i = 0; i < BALL; i++) if (swarm.free[i] > 0) { swarm.free[i] = 0; swarm.vel.fill(0, i * 3, i * 3 + 3); }
  }
  function serve() {
    g.x = g.paddle; g.y = PADDLE_Y + 4; g.vx = (r() - 0.5) * 44; g.vy = 56; g.idle = 0;
  }
  function smash(b, dx, dy, power, t) {
    if (!alive[b]) return;
    alive[b] = 0; g.left--; g.idle = 0; g.combo++;
    const mult = g.fever_on > 0 ? 2 : 1;
    g.score += 10 * mult * Math.min(10, g.combo);
    if (g.fever_on <= 0) { g.fever = Math.min(1, g.fever + 0.045); if (g.fever >= 1) { g.fever_on = 5; fx.fever(); } }
    const bx = brick_x(b), by = brick_y(b), l = Math.hypot(dx, dy) || 1;
    for (let k = 0; k < PER_BRICK; k++) {
      const i = b * PER_BRICK + k, j = i * 3;
      const ox = swarm.pos[i * 4] - bx, oy = swarm.pos[i * 4 + 1] - by, s = 0.5 + swarm.axes[i * 4 + 3];
      swarm.vel[j] = ox * 5 + (dx / l) * power * s + swarm.rnd[j] * 14;
      swarm.vel[j + 1] = oy * 7 + (dy / l) * power * s + 10 + swarm.rnd[j + 1] * 14;
      swarm.vel[j + 2] = 14 + 26 * s + swarm.rnd[j + 2] * 16;
      swarm.spin[i] = swarm.rnd[j] * 16;
      swarm.glow[i] = 0.8; swarm.free[i] = 0.001;
    }
    const c = colour[b];
    for (let n = 0; n < 14; n++) {
      const a = r() * 6.283, v = 20 + r() * 46;
      fx.spark([bx + (r() - 0.5) * 7, by, 1.5], [Math.cos(a) * v, Math.sin(a) * v, r() * 30], 0.35 + r() * 0.6, [c[0] * 3 + 0.4, c[1] * 3 + 0.4, c[2] * 3 + 0.4], 0.7 + r() * 0.8);
    }
    if (boom[b]) {
      fx.explode([bx, by, 0]);
      for (let o = 0; o < BRICKS; o++) {
        const ex = brick_x(o) - bx, ey = brick_y(o) - by;
        if (alive[o] && Math.hypot(ex, ey * 1.6) < 12) fuse.push([t + 0.05 + r() * 0.1, o, ex, ey]);
      }
    } else fx.hit(g.combo);
    if (!g.left) { g.wait = 1.5; fx.clear([0, 20, 0]); }
  }

  function step(dt, t) {
    g.user = Math.max(0, g.user - dt); g.flash *= Math.exp(-3 * dt);
    if (g.fever_on > 0) { g.fever_on -= dt; g.fever = Math.max(0, g.fever_on / 5); }
    for (let i = fuse.length - 1; i >= 0; i--) if (fuse[i][0] <= t) { const [, o, x, y] = fuse.splice(i, 1)[0]; smash(o, x, y, 34, t); }
    if (g.wait > 0) { g.wait -= dt; if (g.wait <= 0) { build((g.arena + 1) % ARENAS.length); g.combo = 0; serve(); fx.arena(); } }

    // attract mode: follow the ball, a little off centre so the angles vary
    if (g.user <= 0) {
      if (g.vy > 0) g.wobble = Math.sin(t * 1.7) * 5.5;
      g.want = g.vy < 0 || g.y < 0 ? g.x + g.wobble : g.want;
    }
    g.want = clamp(g.want, -HALF_W + PADDLE_HALF, HALF_W - PADDLE_HALF);
    g.paddle += (g.want - g.paddle) * (1 - Math.exp(-(g.user > 0 ? 26 : 11) * dt));

    g.idle += dt;
    if (g.idle > 7) { g.vx += (r() - 0.5) * 40; g.idle = 3; }
    const speed = (g.fever_on > 0 ? 82 : 62 + Math.min(14, g.combo)), l = Math.hypot(g.vx, g.vy) || 1;
    g.vx *= speed / l; g.vy *= speed / l;
    if (Math.abs(g.vy) < 20) g.vy = 20 * Math.sign(g.vy || 1);
    const steps = 3, h = dt / steps;
    for (let n = 0; n < steps; n++) {
      g.x += g.vx * h; g.y += g.vy * h;
      if (Math.abs(g.x) > HALF_W - 1) { g.x = Math.sign(g.x) * (HALF_W - 1); g.vx = -Math.sign(g.x) * Math.abs(g.vx); fx.wall(); }
      if (g.y > TOP - 1) { g.y = TOP - 1; g.vy = -Math.abs(g.vy); fx.wall(); }
      if (g.wait <= 0) for (let b = 0; b < BRICKS; b++) {
        if (!alive[b]) continue;
        const px = 5.1 - Math.abs(g.x - brick_x(b)), py = 2.6 - Math.abs(g.y - brick_y(b));
        if (px <= 0 || py <= 0) continue;
        const vx = g.vx, vy = g.vy;
        if (g.fever_on <= 0) {
          if (px < py) { g.vx = Math.sign(g.x - brick_x(b)) * Math.abs(g.vx); g.x += Math.sign(g.vx) * px; }
          else { g.vy = Math.sign(g.y - brick_y(b)) * Math.abs(g.vy); g.y += Math.sign(g.vy) * py; }
        }
        smash(b, vx, vy, 30, t);
        break;
      }
      if (g.vy < 0 && g.y < PADDLE_Y + 2 && g.y > PADDLE_Y - 2 && Math.abs(g.x - g.paddle) < PADDLE_HALF + 1.4) {
        const a = clamp((g.x - g.paddle) / PADDLE_HALF, -1, 1) * 1.02;
        g.vx = Math.sin(a) * speed; g.vy = Math.cos(a) * speed; g.y = PADDLE_Y + 2; g.combo = 0;
        fx.paddle([g.x, PADDLE_Y + 1, 0]);
      }
      if (g.y < -52) { g.combo = 0; if (g.fever_on <= 0) g.fever *= 0.5; g.flash = 1; fx.lost(); serve(); }
    }
    const tail = g.fever_on > 0;
    for (let n = 0; n < (tail ? 5 : 2); n++) {
      const c = tail ? [2.2, 0.5 + r() * 0.7, 0.12] : [0.25, 0.75, 1.4];
      fx.spark([g.x + (r() - 0.5), g.y + (r() - 0.5), (r() - 0.5)], [-g.vx * 0.12 + (r() - 0.5) * 5, -g.vy * 0.12 + (r() - 0.5) * 5 + 3, 0], 0.32 + r() * 0.3, c, tail ? 2.3 : 1.7);
    }
  }

  const solids = { pos: new Float32Array(24), col: new Float32Array(24), glow: new Float32Array(6) };
  function draw_solids(k) {
    const c = g.fever_on > 0 ? GOLD : CYAN, tint = ARENAS[g.arena].tint;
    solids.pos.set([g.paddle, PADDLE_Y, 0, 0, -HALF_W - 0.6, -1.5, 0, 0, HALF_W + 0.6, -1.5, 0, 0, 0, TOP + 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const f = g.flash;
    solids.col.set([c[0], c[1], c[2], k, tint[0] + f, tint[1] * (1 - f), tint[2] * (1 - f), k, tint[0] + f, tint[1] * (1 - f), tint[2] * (1 - f), k, tint[0] + f, tint[1], tint[2], k, 0, 0, 0, 0, 0, 0, 0, 0]);
    solids.glow.set([0.35, 0.9 + f, 0.9 + f, 0.9 + f, 0, 0]);
    return solids;
  }
  function take(x) { g.want = x; g.user = 3.5; }
  build(0);
  return { g, step, take, draw_solids, build, serve };
}
