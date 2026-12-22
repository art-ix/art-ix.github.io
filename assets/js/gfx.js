// WebGL2 renderer: shadow map, mirror pass, multisampled HDR scene, bloom and
// a final pass where the blast waves bend the picture.
import * as S from './shaders.js';
import { mul, look, ortho } from './math.js';

export const MAX_SPARKS = 1400;
const SOLIDS = 6;

// Rounded cube: three normals per corner, so the bevels shade smoothly.
function cube_mesh(b = 0.11) {
  const pos = [], nor = [], idx = [], id = {};
  const h = 0.5;
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) for (let a = 0; a < 3; a++) {
    const s = [x, y, z];
    id[`${x},${y},${z},${a}`] = pos.length / 3;
    pos.push(...s.map((v, i) => v * (i === a ? h : h - b)));
    nor.push(...s.map((v, i) => (i === a ? v : 0)));
  }
  const tri = (i, j, k) => {
    const P = (n) => pos.slice(n * 3, n * 3 + 3);
    const [p, q, r] = [P(i), P(j), P(k)];
    const u = q.map((v, n) => v - p[n]), v = r.map((w, n) => w - p[n]);
    const c = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const out = c[0] * (p[0] + q[0] + r[0]) + c[1] * (p[1] + q[1] + r[1]) + c[2] * (p[2] + q[2] + r[2]);
    idx.push(...(out > 0 ? [i, j, k] : [i, k, j]));
  };
  const at = (s, a) => id[`${s.join()},${a}`];
  for (let a = 0; a < 3; a++) {
    const u = (a + 1) % 3, v = (a + 2) % 3;
    for (const s of [-1, 1]) { // faces
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => { const t = [0, 0, 0]; t[a] = s; t[u] = p; t[v] = q; return at(t, a); });
      tri(c[0], c[1], c[2]); tri(c[0], c[2], c[3]);
    }
    for (const p of [-1, 1]) for (const q of [-1, 1]) { // edges running along a
      const e = (s, n) => { const t = [0, 0, 0]; t[a] = s; t[u] = p; t[v] = q; return at(t, n); };
      tri(e(-1, u), e(1, u), e(1, v)); tri(e(-1, u), e(1, v), e(-1, v));
    }
  }
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) tri(at([x, y, z], 0), at([x, y, z], 1), at([x, y, z], 2));
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx) };
}

// The same cube without its bevels, for the shadow map and the blurred mirror.
function box_mesh() {
  const pos = [], nor = [], idx = [];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) {
    const u = (a + 1) % 3, v = (a + 2) % 3, n = pos.length / 3;
    for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const c = [0, 0, 0], m = [0, 0, 0]; c[a] = s * 0.5; c[u] = p * 0.5; c[v] = q * 0.5; m[a] = s;
      pos.push(...c); nor.push(...m);
    }
    idx.push(...(s > 0 ? [n, n + 1, n + 2, n, n + 2, n + 3] : [n, n + 2, n + 1, n, n + 3, n + 2]));
  }
  return { pos: new Float32Array(pos), nor: new Float32Array(nor), idx: new Uint16Array(idx) };
}

export async function create_gfx(canvas, N, axes) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const packed = !!gl.getExtension('EXT_color_buffer_float'); // allows R11F_G11F_B10F, half the memory traffic
  const hdr = packed || !!gl.getExtension('EXT_color_buffer_half_float');
  gl.getExtension('OES_texture_float_linear');

  // Start every compile before asking about any of them, so the driver can work in parallel.
  function program(vs, fs) {
    const p = gl.createProgram(), shaders = [];
    for (const [t, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) {
      const s = gl.createShader(t); shaders.push(s);
      gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    return { p, shaders };
  }
  function finish({ p, shaders }) {
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error([gl.getProgramInfoLog(p), ...shaders.map((s) => gl.getShaderInfoLog(s))].join('\n'));
    const u = {};
    for (let i = 0, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i < n; i++) {
      const name = gl.getActiveUniform(p, i).name.replace('[0]', '');
      u[name] = gl.getUniformLocation(p, name);
    }
    return { p, u };
  }
  const P = {
    cube: program(S.cubeVS, S.cubeFS), depth: program(S.depthVS, S.depthFS), bg: program(S.fullVS, S.bgFS),
    floor: program(S.floorVS, S.floorFS), dust: program(S.dustVS, S.pointFS), spark: program(S.sparkVS, S.pointFS),
    down: program(S.fullVS, S.downFS), up: program(S.fullVS, S.upFS), final: program(S.fullVS, S.finalFS),
  };
  // Asking for a result too early freezes the page until the driver is done. A fence tells
  // when the queue has got past the compiles, then the extension reports any still running.
  const until = async (done) => { for (let i = 0; i < 400 && !gl.isContextLost() && !done(); i++) await new Promise((r) => setTimeout(r, 15)); };
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), par = gl.getExtension('KHR_parallel_shader_compile');
  gl.flush();
  if (fence) { await until(() => gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED); gl.deleteSync(fence); }
  if (par) await until(() => Object.values(P).every(({ p }) => gl.getProgramParameter(p, par.COMPLETION_STATUS_KHR)));
  for (const k in P) P[k] = finish(P[k]);

  const buf = (target, data, usage) => { const b = gl.createBuffer(); gl.bindBuffer(target, b); gl.bufferData(target, data, usage); return b; };
  const attr = (loc, size, div) => { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0); if (div) gl.vertexAttribDivisor(loc, div); };

  const AB = gl.ARRAY_BUFFER, DYN = gl.DYNAMIC_DRAW;
  const meshes = [cube_mesh(), box_mesh()].map((m) => ({ vb: buf(AB, m.pos, gl.STATIC_DRAW), nb: buf(AB, m.nor, gl.STATIC_DRAW), ib: buf(gl.ELEMENT_ARRAY_BUFFER, m.idx, gl.STATIC_DRAW), n: m.idx.length }));
  function batch(n, axis, stretch) {
    const pos = buf(AB, n * 16, DYN), col = buf(AB, n * 16, DYN), ax = buf(AB, axis, gl.STATIC_DRAW), glow = buf(AB, n * 4, DYN);
    const str = stretch ? buf(AB, n * 12, DYN) : null;
    const vao = meshes.map((m) => {
      const v = gl.createVertexArray(), use = (b, ...a) => { gl.bindBuffer(AB, b); attr(...a); };
      gl.bindVertexArray(v);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ib);
      use(m.vb, 0, 3); use(m.nb, 1, 3); use(pos, 2, 4, 1); use(col, 3, 4, 1); use(ax, 4, 4, 1); use(glow, 5, 1, 1);
      if (str) use(str, 6, 3, 1);
      gl.bindVertexArray(null);
      return v;
    });
    return { vao, pos, col, glow, stretch: str, n };
  }
  const cubes = batch(N, axes, null);
  const up = new Float32Array(SOLIDS * 4); for (let i = 0; i < SOLIDS; i++) up[i * 4 + 1] = 1;
  const solids = batch(SOLIDS, up, true); // laid out by game.js

  const spark_data = [new Float32Array(MAX_SPARKS * 4).fill(-99), new Float32Array(MAX_SPARKS * 4).fill(1), new Float32Array(MAX_SPARKS * 4)];
  const spark_vao = gl.createVertexArray();
  gl.bindVertexArray(spark_vao);
  const spark_buf = spark_data.map((d, i) => { const b = buf(AB, d, DYN); attr(i, 4); return b; });
  const empty = gl.createVertexArray();
  gl.bindVertexArray(null);

  // ------------------------------------------------------------ targets
  const IF = hdr ? gl.RGBA16F : gl.RGBA8, TY = hdr ? gl.HALF_FLOAT : gl.UNSIGNED_BYTE;
  const LF = packed ? gl.R11F_G11F_B10F : IF, LFMT = packed ? gl.RGB : gl.RGBA; // for pictures without alpha
  function target(w, h, depth, light) {
    const t = gl.createTexture(), f = gl.createFramebuffer();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, light ? LF : IF, w, h, 0, light ? LFMT : gl.RGBA, TY, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
    let r = null;
    if (depth) {
      r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r);
      gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r);
    }
    return { t, f, w, h, free() { gl.deleteTexture(t); gl.deleteFramebuffer(f); if (r) gl.deleteRenderbuffer(r); } };
  }
  function multisampled(w, h, want) {
    const n = Math.min(want, gl.getParameter(gl.MAX_SAMPLES));
    const f = gl.createFramebuffer(), c = gl.createRenderbuffer(), d = gl.createRenderbuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    gl.bindRenderbuffer(gl.RENDERBUFFER, c); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, LF, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c);
    gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    const free = () => { gl.deleteFramebuffer(f); gl.deleteRenderbuffer(c); gl.deleteRenderbuffer(d); };
    if (!ok) { free(); return null; }
    return { f, w, h, free };
  }

  const SM = Math.min(window.innerWidth, window.innerHeight) < 600 ? 1024 : 2048;
  const shadow = { t: gl.createTexture(), f: gl.createFramebuffer() };
  gl.bindTexture(gl.TEXTURE_2D, shadow.t);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SM, SM);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.f);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, shadow.t, 0);
  gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);

  let R = null;
  function resize(w, h, samples) {
    w = Math.max(2, Math.round(w)); h = Math.max(2, Math.round(h));
    if (R && R.w === w && R.h === h && R.samples === samples) return;
    if (R) [R.scene, R.ms, R.bg, R.ref, ...R.bloom].forEach((x) => x && x.free());
    canvas.width = w; canvas.height = h;
    const bloom = [];
    for (let i = 0, a = w >> 1, b = h >> 1; i < 6 && a > 4 && b > 4; i++, a >>= 1, b >>= 1) bloom.push(target(a, b, false, true));
    const ms = samples > 1 ? multisampled(w, h, samples) : null, soft = w > 1200 ? 4 : 3;
    R = { w, h, samples, ms, scene: target(w, h, !ms, true), bg: target(Math.max(2, Math.round(w / soft)), Math.max(2, Math.round(h / soft))), ref: target(w >> 1, h >> 1, true), bloom };
  }

  const tex = (unit, t, loc) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(loc, unit); };
  const bind = (t) => { gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.f : null); gl.viewport(0, 0, t ? t.w : R.w, t ? t.h : R.h); };
  const full = () => { gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLES, 0, 3); };
  const upload = (b, d) => { gl.bindBuffer(AB, b); gl.bufferSubData(AB, 0, d); };
  // Tiled phone GPUs otherwise copy these buffers out to memory for nothing.
  const drop = (target, ...a) => gl.invalidateFramebuffer(target, a);
  function draw_cubes(with_solids, plain) {
    const m = plain ? 1 : 0, count = meshes[m].n;
    gl.bindVertexArray(cubes.vao[m]);
    gl.vertexAttrib3f(6, 1, 1, 1);
    gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, N);
    if (with_solids) { gl.bindVertexArray(solids.vao[m]); gl.drawElementsInstanced(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, 0, SOLIDS); }
  }

  let spark_head = 0, spark_new = 0, spark_end = -1; // next slot, how many are new, when the last one dies
  function spark(p, v, birth, life, c, size) {
    const i = spark_head * 4; spark_head = (spark_head + 1) % MAX_SPARKS; spark_new = Math.min(MAX_SPARKS, spark_new + 1); spark_end = Math.max(spark_end, birth + life);
    spark_data[0].set([p[0], p[1], p[2], birth], i);
    spark_data[1].set([v[0], v[1], v[2], life], i);
    spark_data[2].set([c[0], c[1], c[2], size], i);
  }

  function upload_sparks() {
    const from = (spark_head - spark_new + MAX_SPARKS) % MAX_SPARKS, tail = Math.min(spark_new, MAX_SPARKS - from);
    spark_buf.forEach((b, i) => {
      gl.bindBuffer(AB, b);
      gl.bufferSubData(AB, from * 16, spark_data[i], from * 4, tail * 4);
      if (spark_new > tail) gl.bufferSubData(AB, 0, spark_data[i], 0, (spark_new - tail) * 4);
    });
    spark_new = 0;
  }

  // s: everything the frame needs, prepared by main.js
  function render(s) {
    upload(cubes.pos, s.pos); upload(cubes.col, s.col); upload(cubes.glow, s.glow);
    if (s.solids) { upload(solids.pos, s.solids.pos); upload(solids.col, s.solids.col); upload(solids.glow, s.solids.glow); upload(solids.stretch, s.solids.stretch); }
    if (spark_new) upload_sparks();

    const l = s.light, D = s.radius * 3;
    const lview = look([s.at[0] + l.key[0] * D, s.at[1] + l.key[1] * D, s.at[2] + l.key[2] * D], s.at);
    const sm = mul(ortho(s.radius, 0.1, D * 2), lview);

    gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.enable(gl.CULL_FACE); gl.cullFace(gl.BACK);

    // shadow
    gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.f); gl.viewport(0, 0, SM, SM);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(P.depth.p); gl.uniformMatrix4fv(P.depth.u.uVP, false, sm);
    draw_cubes(!!s.solids, true);

    // background, soft enough for a quarter of the resolution
    gl.disable(gl.DEPTH_TEST);
    bind(R.bg); gl.useProgram(P.bg.p);
    let u = P.bg.u;
    gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uAsp, R.w / R.h); gl.uniform1f(u.uFever, s.fever);
    gl.uniform4fv(u.uW, s.world); gl.uniform2fv(u.uC, s.focus); gl.uniform3fv(u.uArena, s.arena); gl.uniform4fv(u.uWav, s.waves);
    full();

    const cube_uniforms = (mirror) => {
      u = P.cube.u; gl.useProgram(P.cube.p);
      gl.uniformMatrix4fv(u.uVP, false, s.vp); gl.uniformMatrix4fv(u.uSM, false, sm);
      gl.uniform1f(u.uMirror, mirror ? 1 : 0); gl.uniform1f(u.uFloor, s.floor.y);
      gl.uniform3f(u.uEye, s.eye[0], mirror ? 2 * s.floor.y - s.eye[1] : s.eye[1], s.eye[2]);
      gl.uniform3fv(u.uKey, l.key); gl.uniform3fv(u.uKeyC, l.keyc); gl.uniform3fv(u.uAmbT, l.top); gl.uniform3fv(u.uAmbB, l.bot); gl.uniform3fv(u.uRim, l.rim);
      gl.uniform3fv(u.uPt, s.point.p); gl.uniform3fv(u.uPtC, s.point.c); gl.uniform1f(u.uPtR, s.point.r);
      gl.uniform1f(u.uEmis, l.emis); gl.uniform1f(u.uDim, s.dim);
      tex(0, shadow.t, u.uShadow);
    };
    const mirror = s.mirror && s.floor.k > 0.02;
    if (mirror) {
      bind(R.ref); gl.enable(gl.DEPTH_TEST); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      cube_uniforms(true); gl.cullFace(gl.FRONT); draw_cubes(!!s.solids, true); gl.cullFace(gl.BACK);
      drop(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT);
    }

    const main = R.ms || R.scene;
    bind({ f: main.f, w: R.w, h: R.h });
    gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    // cubes first; the backdrop and the floor are then only shaded where they show
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    cube_uniforms(false); draw_cubes(!!s.solids);
    gl.depthRange(1, 1); gl.depthMask(false);
    gl.useProgram(P.up.p); gl.uniform1f(P.up.u.uK, 1); tex(0, R.bg.t, P.up.u.uTex); full();

    if (s.floor.k > 0.02) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.disable(gl.CULL_FACE);
      u = P.floor.u; gl.useProgram(P.floor.p);
      gl.uniformMatrix4fv(u.uVP, false, s.vp); gl.uniformMatrix4fv(u.uSM, false, sm);
      gl.uniform3f(u.uO, s.at[0], s.floor.y, s.at[2]); gl.uniform1f(u.uS, s.radius * 2.4);
      gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uK, s.floor.k); gl.uniform1f(u.uGloss, mirror ? s.floor.gloss : 0); gl.uniform1f(u.uUnit, s.radius);
      tex(0, shadow.t, u.uShadow); tex(1, R.bg.t, u.uBg); tex(2, R.ref.t, u.uRef);
      gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disable(gl.BLEND); gl.enable(gl.CULL_FACE);
    }

    gl.depthRange(0, 1);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    u = P.dust.u; gl.useProgram(P.dust.p);
    gl.uniformMatrix4fv(u.uVP, false, s.vp); gl.uniform3fv(u.uO, s.at); gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uR, s.radius);
    gl.uniform1f(u.uPx, R.h * 0.013); gl.uniform4fv(u.uW, s.world);
    gl.bindVertexArray(empty); gl.drawArrays(gl.POINTS, 0, 700);
    if (s.t < spark_end) {
      u = P.spark.u; gl.useProgram(P.spark.p);
      gl.uniformMatrix4fv(u.uVP, false, s.vp); gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uPx, R.h * 1.4);
      gl.bindVertexArray(spark_vao); gl.drawArrays(gl.POINTS, 0, MAX_SPARKS);
    }
    gl.disable(gl.BLEND); gl.depthMask(true); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);

    if (R.ms) {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, R.ms.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, R.scene.f);
      gl.blitFramebuffer(0, 0, R.w, R.h, 0, 0, R.w, R.h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
      drop(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT);
    } else drop(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT);

    // bloom
    gl.useProgram(P.down.p);
    R.bloom.forEach((b, i) => { bind(b); gl.uniform1f(P.down.u.uTh, i ? 0 : s.threshold); tex(0, i ? R.bloom[i - 1].t : R.scene.t, P.down.u.uTex); full(); });
    gl.useProgram(P.up.p); gl.uniform1f(P.up.u.uK, 0.85);
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = R.bloom.length - 1; i > 0; i--) { bind(R.bloom[i - 1]); tex(0, R.bloom[i].t, P.up.u.uTex); full(); }
    gl.disable(gl.BLEND);

    bind(null); u = P.final.u; gl.useProgram(P.final.p);
    tex(0, R.scene.t, u.uTex); tex(1, R.bloom[0].t, u.uBloom);
    gl.uniform1f(u.uAsp, R.w / R.h); gl.uniform1f(u.uT, s.t); gl.uniform1f(u.uBl, s.bloom); gl.uniform1f(u.uCA, s.aberration); gl.uniform4fv(u.uWav, s.waves);
    full();
  }
  return { gl, resize, render, spark, SOLIDS };
}
