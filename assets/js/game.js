// The playable wall. It plays itself until somebody takes the paddle.
import { ARENAS, BALL, BRICKS, COLS, PER_BRICK, WALL, brick_x, brick_y } from './swarm.js';
import { clamp, lin, rng } from './math.js';

const EXPLOSIVE = lin('#ff6a14'), GOLD = lin('#ffc23a'), CYAN = lin('#68daff');
const HALF_W = 42.5, TOP = 47, PADDLE_Y = -40, PADDLE_HALF = 8.5;

// Names and effects follow the real game's cards.
export const UPGRADES = ['laser', 'multiball', 'fireball', 'wide'];

export function create_game(swarm, fx) {
  const alive = new Uint8Array(BRICKS), boom = new Uint8Array(BRICKS), colour = [];
  const g = {
    balls: [{ x: 0, y: -30, vx: 20, vy: 56 }], paddle: 0, half: PADDLE_HALF, want: 0, user: 0, score: 0, combo: 0, fever: 0, fever_on: 0,
    arena: 0, left: BRICKS, wait: 0, idle: 0, flash: 0, wobble: 0,
    ups: new Set(), quota: 16, offer: null, offer_t: 0, shot: 0, refill: 0,
  };
  const fuse = [], bolts = [];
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
    g.balls = [{ x: g.paddle, y: PADDLE_Y + 4, vx: (r() - 0.5) * 44, vy: 56 }]; g.idle = 0; g.refill = 1;
  }
  function reset() {
    g.ups.clear(); g.quota = 16; g.wait = 0; bolts.length = 0;
    if (g.offer) { g.offer = null; fx.offer(null); }
    build(g.arena); serve();
  }
  function choose(id) {
    if (!UPGRADES.includes(id)) return;
    g.ups.add(id); g.quota = 26; g.offer = null; g.refill = 0; g.user = Math.max(g.user, 1.5);
    fx.offer(null); fx.picked();
  }
  function smash(b, dx, dy, power, t) {
    if (!alive[b]) return;
    alive[b] = 0; g.left--; g.quota--; g.idle = 0; g.combo++;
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

  function brick_at(x, y, mx, my) {
    for (let b = 0; b < BRICKS; b++) {
      if (!alive[b]) continue;
      const px = mx - Math.abs(x - brick_x(b)), py = my - Math.abs(y - brick_y(b));
      if (px > 0 && py > 0) return [b, px, py];
    }
    return null;
  }

  // Returns false when the ball is gone
  function move(ball, dt, t) {
    const speed = g.fever_on > 0 ? 82 : 62 + Math.min(14, g.combo), l = Math.hypot(ball.vx, ball.vy) || 1;
    ball.vx *= speed / l; ball.vy *= speed / l;
    if (Math.abs(ball.vy) < 20) ball.vy = 20 * Math.sign(ball.vy || 1);
    const steps = 3, h = dt / steps;
    for (let n = 0; n < steps; n++) {
      ball.x += ball.vx * h; ball.y += ball.vy * h;
      if (Math.abs(ball.x) > HALF_W - 1) { ball.x = Math.sign(ball.x) * (HALF_W - 1); ball.vx = -Math.sign(ball.x) * Math.abs(ball.vx); }
      if (ball.y > TOP - 1) { ball.y = TOP - 1; ball.vy = -Math.abs(ball.vy); }
      const hit = g.wait <= 0 && brick_at(ball.x, ball.y, 5.1, 2.6);
      if (hit) {
        const [b, px, py] = hit, vx = ball.vx, vy = ball.vy;
        if (g.fever_on <= 0) {
          if (px < py) { ball.vx = Math.sign(ball.x - brick_x(b)) * Math.abs(ball.vx); ball.x += Math.sign(ball.vx) * px; }
          else { ball.vy = Math.sign(ball.y - brick_y(b)) * Math.abs(ball.vy); ball.y += Math.sign(ball.vy) * py; }
        }
        smash(b, vx, vy, 30, t);
        if (g.ups.has('fireball')) for (const o of [b % COLS ? b - 1 : -1, b % COLS < COLS - 1 ? b + 1 : -1]) if (o >= 0 && alive[o]) fuse.push([t + 0.06, o, (o - b) * 9, 3]);
      }
      if (ball.vy < 0 && ball.y < PADDLE_Y + 2 && ball.y > PADDLE_Y - 2 && Math.abs(ball.x - g.paddle) < g.half + 1.4) {
        const a = clamp((ball.x - g.paddle) / g.half, -1, 1) * 1.02;
        ball.vx = Math.sin(a) * speed; ball.vy = Math.cos(a) * speed; ball.y = PADDLE_Y + 2; g.combo = 0;
        fx.paddle();
      }
      if (ball.y < -52) return false;
    }
    const hot = g.fever_on > 0 || g.ups.has('fireball');
    for (let n = 0; n < (hot ? 4 : 2); n++) {
      const c = hot ? [2.2, 0.5 + r() * 0.7, 0.12] : [0.25, 0.75, 1.4];
      fx.spark([ball.x + (r() - 0.5), ball.y + (r() - 0.5), r() - 0.5], [-ball.vx * 0.12 + (r() - 0.5) * 5, -ball.vy * 0.12 + (r() - 0.5) * 5 + 3, 0], 0.32 + r() * 0.3, c, hot ? 2.2 : 1.7);
    }
    return true;
  }

  function step(dt, t) {
    g.user = Math.max(0, g.user - dt); g.flash *= Math.exp(-3 * dt);
    if (g.offer) { // the board waits while the visitor picks a card
      g.offer_t -= dt;
      if (g.offer_t <= 0) choose(g.offer[Math.floor(r() * g.offer.length)]);
      return;
    }
    if (g.fever_on > 0) { g.fever_on -= dt; g.fever = Math.max(0, g.fever_on / 5); }
    for (let i = fuse.length - 1; i >= 0; i--) if (fuse[i][0] <= t) { const [, o, x, y] = fuse.splice(i, 1)[0]; smash(o, x, y, 34, t); }
    if (g.wait > 0) { g.wait -= dt; if (g.wait <= 0) { build((g.arena + 1) % ARENAS.length); g.combo = 0; serve(); } }

    if (g.quota <= 0 && g.wait <= 0 && g.fever_on <= 0 && g.ups.size < UPGRADES.length) {
      const open = UPGRADES.filter((u) => !g.ups.has(u)).sort(() => r() - 0.5).slice(0, 3);
      if (g.user > 0) { g.offer = open; g.offer_t = 9; fx.offer(open); return; }
      choose(open[0]); g.user = 0;
    }

    // attract mode: follow the lowest ball, a little off centre so the angles vary
    const low = g.balls.reduce((a, b) => (b.vy < 0 && (a.vy >= 0 || b.y < a.y) ? b : a));
    if (g.user <= 0) {
      if (low.vy > 0) g.wobble = Math.sin(t * 1.7) * 5.5;
      if (low.vy < 0 || low.y < 0) g.want = low.x + g.wobble;
    }
    g.half += ((g.ups.has('wide') ? 13 : PADDLE_HALF) - g.half) * (1 - Math.exp(-8 * dt));
    g.want = clamp(g.want, -HALF_W + g.half, HALF_W - g.half);
    g.paddle += (g.want - g.paddle) * (1 - Math.exp(-(g.user > 0 ? 26 : 11) * dt));

    g.idle += dt;
    if (g.idle > 7) { g.balls[0].vx += (r() - 0.5) * 40; g.idle = 3; }

    if (g.ups.has('multiball') && g.balls.length < 3 && (g.refill -= dt) <= 0) {
      const b = g.balls[0], d = g.balls.length === 1 ? 26 : -26;
      g.balls.push({ x: b.x, y: b.y, vx: b.vx + d, vy: b.vy }); if (g.balls.length === 3) g.refill = 7;
    }
    if (g.ups.has('laser') && g.wait <= 0 && (g.shot -= dt) <= 0) {
      g.shot = 1.1; for (const s of [-1, 1]) bolts.push({ x: g.paddle + s * (g.half - 1), y: PADDLE_Y + 2 }); fx.laser();
    }
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i]; let gone = false;
      for (let n = 0; n < 3 && !gone; n++) {
        b.y += 46 * dt;
        fx.spark([b.x, b.y, 0], [0, -8, 0], 0.16, [2.6, 0.5, 2.2], 1.5);
        const hit = g.wait <= 0 && brick_at(b.x, b.y, 4.1, 1.6);
        if (hit) { smash(hit[0], 0, 1, 30, t); gone = true; } else if (b.y > TOP) gone = true;
      }
      if (gone) bolts.splice(i, 1);
    }

    g.balls = g.balls.filter((b) => move(b, dt, t));
    if (!g.balls.length) { g.combo = 0; if (g.fever_on <= 0) g.fever *= 0.5; g.flash = 1; fx.lost(); serve(); }
  }

  // paddle, two side rails, top rail, two spare balls
  const solids = {
    pos: new Float32Array(24), col: new Float32Array(24), glow: new Float32Array(6),
    stretch: new Float32Array([17, 1.9, 2.6, 0.5, 97, 0.7, 0.5, 97, 0.7, 88, 0.5, 0.7, 1, 1, 1, 1, 1, 1]),
  };
  function draw_solids(k) {
    const c = g.fever_on > 0 ? GOLD : CYAN, tint = ARENAS[g.arena].tint, f = g.flash, [, b1, b2] = g.balls;
    const rail = [tint[0] + f, tint[1] * (1 - f), tint[2] * (1 - f), k];
    solids.stretch[0] = g.half * 2;
    solids.pos.set([g.paddle, PADDLE_Y, 0, 0, -HALF_W - 0.6, -1.5, 0, 0, HALF_W + 0.6, -1.5, 0, 0, 0, TOP + 0.5, 0, 0]);
    if (b1) solids.pos.set([b1.x, b1.y, 0, b1.y * 0.1], 16);
    if (b2) solids.pos.set([b2.x, b2.y, 0, b2.y * 0.1], 20);
    solids.col.set([c[0], c[1], c[2], k, ...rail, ...rail, ...rail, 1, 1, 1, b1 ? 2 * k : 0, 1, 1, 1, b2 ? 2 * k : 0]);
    solids.glow.set([0.35, 0.9 + f, 0.9 + f, 0.9 + f, 2.2, 2.2]);
    return solids;
  }
  function take(x) { g.want = x; g.user = 3.5; }
  build(0);
  return { g, step, take, draw_solids, reset, choose };
}
