// The phone's core: the same styles and colours as on the PC, plus the dots the phone started with.
// The neural orb comes from Open Ultron: see vendor/neural-orb.LICENSE.txt.
window.JarvisCore = (() => {
const STYLES = {
  neural: ["Neural orb", "Glowing dust that reacts to everything. The richest look."],
  dots: ["Dots", "A turning ball of dots with two rings. Light on the battery."],
  web: ["Classic web", "A web of points that bursts into threads when he speaks."],
  reactor: ["Reactor rings", "Spinning rings around a bright core. Clean and simple."],
};
const COLOURS = { cyan: ["Jarvis cyan", "#3fd0e8"], blue: ["Arc blue", "#4f8dff"], gold: ["Gold", "#f2b84b"], white: ["White", "#dff4ff"] };
// While he thinks the core drifts a little toward this colour, and back when he answers.
const THINKING = { "#3fd0e8": "#58a6ff", "#4f8dff": "#8286ff", "#f2b84b": "#ecd65e", "#dff4ff": "#b4ccff" };
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
let gl, flat, nctx, orb = null, Orb = null, orbParams = null, asked = false, mode = "standby", style = "neural", accent = COLOURS.cyan[1], shown = "";
let level = 0, energy = 0, spin = 0, lastFrame = 0;
const speaking = () => mode === "speaking";
const voice = (t) => 0.3 + 0.45 * Math.max(0, Math.sin(t / 95) * Math.sin(t / 240 + 1.3)) + 0.1 * Math.sin(t / 37);
const HUES = [[0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0], [0, 0, 0]];
const rgbOf = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toward = (c, w, k) => c.map((v, i) => Math.round(v + (w[i] - v) * k));
let tint = 0, tinted = accent, tintAt = 0;
function mixHues() {
  const white = [255, 255, 255], base = toward(rgbOf(accent), rgbOf(THINKING[accent] ?? accent), tint);
  tinted = "#" + base.map((v) => v.toString(16).padStart(2, "0")).join("");
  HUES.splice(0, 5, base, toward(base, [40, 90, 200], 0.35), toward(base, white, 0.35), toward(base, white, 0.75), toward(base, [0, 0, 0], 0.3));
}
// Quickly there (an answer often takes only half a second), slowly back, and breathing gently in between.
function tintStep(t) {
  const dt = Math.min(100, t - tintAt), goal = mode === "thinking" ? 0.85 + (still ? 0 : 0.15 * Math.sin(t / 420)) : 0;
  tintAt = t;
  if (Math.abs(goal - tint) < 0.004) { if (tint !== goal) { tint = goal; mixHues(); } return; }
  tint += (goal - tint) * (1 - Math.exp(-dt / (goal ? 110 : 420)));
  mixHues();
}
function paint() {
  const base = rgbOf(accent), white = [255, 255, 255], css = document.documentElement.style;
  mixHues();
  css.setProperty("--cyan", accent); css.setProperty("--rgb", base.join(",")); css.setProperty("--cyan2", `rgb(${toward(base, white, 0.45)})`);
}
const NODE_COUNT = 380;
const NODES = Array.from({ length: NODE_COUNT }, (_, i) => {
  // Points spread evenly over a sphere, pushed in and out a little so it looks organic.
  const y = 1 - (i / (NODE_COUNT - 1)) * 2;
  const r = Math.sqrt(1 - y * y);
  const phi = i * 2.399963;
  const j = 0.82 + Math.random() * 0.36;
  return { x: Math.cos(phi) * r * j, y: y * j, z: Math.sin(phi) * r * j, seed: Math.random() * 1000, hue: Math.floor(Math.random() * HUES.length) };
});
const EDGES = [];
{
  const seen = new Set();
  NODES.forEach((a, i) => {
    NODES.map((b, k) => [k, (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2])
      .filter(([k]) => k !== i)
      .sort((p, q) => p[1] - q[1])
      .slice(0, 3)
      .forEach(([k]) => {
        const key = i < k ? `${i}-${k}` : `${k}-${i}`;
        if (!seen.has(key)) seen.add(key), EDGES.push([i, k]);
      });
  });
}
const unit = () => {
  const v = [Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5];
  const l = Math.hypot(...v) || 1;
  return v.map((n) => n / l);
};
const STRANDS = Array.from({ length: 110 }, () => ({
  dir: unit(),
  bend: unit().map((n) => n * 0.6),
  len: 0.5 + Math.random() * 1.4,
  hue: Math.floor(Math.random() * 5),
  phase: Math.random() * Math.PI * 2,
}));


const DOTS = Array.from({ length: 1100 }, (_, i) => { const y = 1 - (i / 1099) * 2, r = Math.sqrt(1 - y * y), a = i * 2.399963; return [Math.cos(a) * r, y, Math.sin(a) * r, Math.random()]; });

function drawDots(t) {
  const c = nctx, W = flat.width, H = flat.height, k = Math.min(2, devicePixelRatio || 1);
  lastFrame = t;
  energy += ({ standby: 0.15, listening: 0.9, thinking: 0.55, speaking: 0.7 }[mode] - energy) * 0.06;
  spin += still ? 0.0006 : 0.003 + energy * (mode === "thinking" ? 0.02 : 0.006);
  const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.235 * (1 + energy * 0.06 + (speaking() ? Math.sin(t / 90) * 0.025 : 0)), col = (a) => `rgba(${HUES[0]},${a})`;
  c.clearRect(0, 0, W, H);
  const g = c.createRadialGradient(cx, cy, R * 0.2, cx, cy, R * 1.6);
  g.addColorStop(0, col(0.16 + energy * 0.14)); g.addColorStop(1, col(0));
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  const cr = Math.cos(spin), sr = Math.sin(spin), tt = t / 1000;
  for (const [x0, y0, z0, s] of DOTS) {
    const wob = 1 + 0.08 * Math.sin(x0 * 3 + tt * 1.3 + s) * Math.cos(y0 * 4 + tt) + energy * 0.06 * Math.sin(tt * 6 + s * 9);
    const x = (x0 * cr - z0 * sr) * wob, z = (x0 * sr + z0 * cr) * wob, depth = (z + 1.2) / 2.2, sz = (0.6 + depth * 1.4) * k;
    c.fillStyle = `rgba(${HUES[depth > 0.5 ? 3 : 2]},${0.15 + depth * 0.75})`;
    c.beginPath(); c.arc(cx + x * R, cy + y0 * wob * R, sz * 0.56, 0, 6.2832); c.fill();
  }
  c.lineWidth = 2 * k; c.strokeStyle = col(0.5 + energy * 0.4);
  for (const [rad, len, sp] of [[1.32, 1.4, 1], [1.45, 0.8, -0.6]]) {
    const a0 = tt * sp * (0.4 + energy) + (sp > 0 ? 0 : 2);
    c.beginPath(); c.arc(cx, cy, R * rad, a0, a0 + len); c.stroke();
    c.beginPath(); c.arc(cx, cy, R * rad, a0 + Math.PI, a0 + Math.PI + len * 0.6); c.stroke();
  }
}
let orbState = "idle", orbSince = 0, orbPhase = "idle", wakeAt = -Infinity, doneAt = -Infinity;
function drawOrb(t) {
  const phase = mode === "standby" ? "idle" : mode;
  if (phase !== orbPhase) { if (phase === "listening") wakeAt = t; if (orbPhase === "speaking") doneAt = t; orbPhase = phase; }
  const state = Orb.resolveOrbState({ phase, effort: "normal", tools: 0, wakeAt, doneAt, errorAt: -Infinity, now: t });
  if (state !== orbState) { orbState = state; orbSince = t; }
  const dt = lastFrame ? Math.min(0.1, (t - lastFrame) / 1000) : 0;
  lastFrame = t;
  level += ((speaking() ? voice(t) : 0) - level) * 0.25;
  orb.render({ t: t / 1000, dt, params: orbParams.step(state, dt), stateAge: (t - orbSince) / 1000, amp: speaking() ? level : 0, listen: phase === "listening" ? 0.3 + 0.2 * Math.sin(t / 260) : 0, sinceWake: (t - wakeAt) / 1000, sinceDone: (t - doneAt) / 1000, accent: tinted });
}
function drawReactor(t) {
  const dt = Math.min(64, t - lastFrame) / 1000;
  lastFrame = t;
  const W = flat.width;
  const H = flat.height;
  const c = nctx;
  const thinking = mode === "thinking", listening = mode === "listening";
  const target = speaking() ? voice(t) : thinking ? 0.25 : listening ? 0.18 : 0;
  level += (target - level) * 0.22;
  spin += dt * (0.25 + level * 1.5 + (thinking ? 2.2 : 0));
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) * 0.2;
  const [r, g, b] = HUES[0];
  const col = (a) => `rgba(${r},${g},${b},${a})`;
  c.clearRect(0, 0, W, H);
  c.globalCompositeOperation = "lighter";
  const glow = c.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
  glow.addColorStop(0, col(0.22 + level * 0.35));
  glow.addColorStop(0.4, col(0.06 + level * 0.12));
  glow.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);
  // [size, segments, gap, thickness, speed]
  const rings = [[1, 36, 0.35, 0.03, 1], [0.86, 10, 0.16, 0.055, -0.6], [0.71, 24, 0.5, 0.022, 1.4], [0.56, 3, 0.1, 0.045, -1]];
  const bright = 0.45 + level * 0.4 + (listening ? 0.2 : 0);
  for (const [f, n, gap, w, sp] of rings) {
    const rr = R * f * (1 + level * 0.08);
    const step = (Math.PI * 2) / n;
    c.lineWidth = R * w;
    c.strokeStyle = col(bright);
    c.beginPath();
    for (let i = 0; i < n; i++) {
      const a = spin * sp + i * step;
      c.moveTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      c.arc(cx, cy, rr, a, a + step * (1 - gap));
    }
    c.stroke();
  }
  c.lineWidth = Math.max(1, R * 0.006);
  c.strokeStyle = col(0.35);
  c.beginPath();
  for (let i = 0; i < 120; i++) {
    const a = (i / 120) * Math.PI * 2 - spin * 0.15;
    const r1 = R * 1.1;
    const r2 = R * (i % 10 === 0 ? 1.19 : 1.14);
    c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
    c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
  }
  c.stroke();
  if (level > 0.02) {
    const bars = 72;
    c.lineWidth = Math.max(1.5, R * 0.02);
    c.lineCap = "round";
    c.strokeStyle = col(Math.min(0.9, 0.3 + level));
    c.beginPath();
    for (let i = 0; i < bars; i++) {
      const a = (i / bars) * Math.PI * 2 - Math.PI / 2;
      const k = Math.min(i, bars - i); // mirrored, so the ring looks balanced
      const v = 0.5 + 0.5 * Math.sin(t / 110 + k * 0.9);
      const r1 = R * 1.25;
      const r2 = r1 + R * 0.4 * level * (0.25 + v);
      c.moveTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
      c.lineTo(cx + Math.cos(a) * r2, cy + Math.sin(a) * r2);
    }
    c.stroke();
    c.lineCap = "butt";
  }
  const [lr, lg, lb] = HUES[3];
  const cr = R * 0.42 * (1 + level * 0.3);
  const core = c.createRadialGradient(cx, cy, 0, cx, cy, cr);
  core.addColorStop(0, `rgba(${lr},${lg},${lb},${0.5 + level * 0.4})`);
  core.addColorStop(0.5, col(0.25 + level * 0.3));
  core.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = core;
  c.beginPath();
  c.arc(cx, cy, cr, 0, Math.PI * 2);
  c.fill();
  c.globalCompositeOperation = "source-over";
}


function drawWeb(t) {
  const dt = Math.min(64, t - lastFrame) / 1000, W = flat.width, H = flat.height, thinking = mode === "thinking";
  lastFrame = t;
  const target = speaking() ? voice(t) : thinking ? 0.28 : mode === "listening" ? 0.2 : 0;
  level += (target - level) * 0.22;
  energy += (Math.max(target, level) - energy) * 0.05;
  spin += dt * (0.12 + energy * 0.9 + (thinking ? 1.2 : 0));
  const cx = W / 2;
  const cy = H / 2;
  const R = Math.min(W, H) * 0.2 * (1 + level * 0.18);
  const tilt = 0.38 + Math.sin(t / 4000) * 0.12;
  const cs = Math.cos(spin), sn = Math.sin(spin), ct = Math.cos(tilt), st = Math.sin(tilt);
  const project = (x, y, z) => {
    const x1 = x * cs + z * sn;
    const z1 = -x * sn + z * cs;
    const y1 = y * ct - z1 * st;
    const z2 = y * st + z1 * ct;
    const p = 2.8 / (2.8 + z2);
    return [cx + x1 * R * p, cy + y1 * R * p, z2];
  };

  nctx.clearRect(0, 0, W, H);
  nctx.globalCompositeOperation = "lighter";

  // Soft glow behind the web.
  const glow = nctx.createRadialGradient(cx, cy, 0, cx, cy, R * 1.6);
  glow.addColorStop(0, `rgba(${HUES[1]},${0.1 + level * 0.35})`);
  glow.addColorStop(0.5, `rgba(${HUES[0]},${0.04 + level * 0.12})`);
  glow.addColorStop(1, "rgba(0,0,0,0)");
  nctx.fillStyle = glow;
  nctx.fillRect(0, 0, W, H);

  // Move every point (it "breathes" with the voice) and project it to the screen.
  const pts = NODES.map((n) => {
    const push = 1 + level * 0.55 * (0.5 + 0.5 * Math.sin(t / 260 + n.seed)) + 0.025 * Math.sin(t / 900 + n.seed);
    return project(n.x * push, n.y * push, n.z * push);
  });

  // Edges, batched by colour and depth so drawing stays fast.
  const mix = (c) => HUES[0].map((v, i) => Math.round(v + (c[i] - v) * Math.min(1, energy * 1.6)));
  for (let hue = 0; hue < HUES.length; hue++) {
    for (let band = 0; band < 3; band++) {
      nctx.beginPath();
      for (const [a, b] of EDGES) {
        if (NODES[a].hue !== hue) continue;
        const z = (pts[a][2] + pts[b][2]) / 2;
        if ((z > 0.35 ? 0 : z > -0.35 ? 1 : 2) !== band) continue;
        nctx.moveTo(pts[a][0], pts[a][1]);
        nctx.lineTo(pts[b][0], pts[b][1]);
      }
      const [r, g, bl] = mix(HUES[hue]);
      nctx.strokeStyle = `rgba(${r},${g},${bl},${[0.12, 0.28, 0.55][band] * (0.7 + level * 0.8)})`;
      nctx.lineWidth = band === 2 ? 1.2 : 0.8;
      nctx.stroke();
    }
  }

  // Points.
  for (let i = 0; i < pts.length; i++) {
    const [x, y, z] = pts[i];
    const near = (1 - z) / 2;
    const [r, g, b] = mix(HUES[NODES[i].hue]);
    nctx.fillStyle = `rgba(${r},${g},${b},${0.35 + near * 0.6})`;
    const s = (0.8 + near * 1.8) * (W / 900 + 0.6);
    nctx.beginPath(); nctx.arc(x, y, s * 0.56, 0, 6.2832); nctx.fill();
  }

  // Filaments that burst out while Jarvis talks.
  if (energy > 0.03) {
    nctx.lineWidth = 1;
    for (const f of STRANDS) {
      const reach = 1 + f.len * energy * 1.7 * (0.6 + 0.4 * Math.sin(t / 300 + f.phase));
      const [d0, d1, d2] = f.dir;
      const [sx, sy] = project(d0 * 0.95, d1 * 0.95, d2 * 0.95);
      const [qx, qy] = project(d0 * (1 + reach) / 2 + f.bend[0] * energy, d1 * (1 + reach) / 2 + f.bend[1] * energy, d2 * (1 + reach) / 2 + f.bend[2] * energy);
      const [ex, ey, ez] = project(d0 * reach, d1 * reach, d2 * reach);
      const alpha = Math.min(0.75, energy * 0.9) * (0.5 + (1 - ez) / 4);
      const [r, g, b] = HUES[f.hue];
      nctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
      nctx.beginPath();
      nctx.moveTo(sx, sy);
      nctx.quadraticCurveTo(qx, qy, ex, ey);
      nctx.stroke();
      nctx.fillStyle = `rgba(255,255,255,${alpha})`;
      nctx.beginPath(); nctx.arc(ex, ey, 1.3, 0, 6.2832); nctx.fill();
    }
  }

  nctx.globalCompositeOperation = "source-over";
}

// The orb is only fetched when it's chosen. A phone that can't draw it gets the dots.
async function loadOrb() {
  if (asked) return;
  asked = true;
  try { Orb = await import("./vendor/neural-orb.js"); orbParams = new Orb.OrbParams(); orb = Orb.NeuralOrb.create(gl, 36000); } catch {}
  if (!orb) failed = true;
}
let failed = false;
const now = () => (style === "neural" ? (orb && !orb.contextLost ? "neural" : failed || orb ? "dots" : "wait") : style);
// Resizing wipes a canvas, so it's done right before the next drawing: no blinking.
function fit(c) {
  const k = Math.min(2, devicePixelRatio || 1), w = Math.round(c.clientWidth * k), h = Math.round(c.clientHeight * k);
  if (w && h && (c.width !== w || c.height !== h)) { c.width = w; c.height = h; }
  return w > 0;
}
let paused = 0, before = 0, gaps = [];
// A phone that can't keep up with the orb (under about 20 pictures a second) gets the dots, so talking stays smooth.
function keepsUp(t) {
  const gap = t - before;
  before = t;
  if (shown !== "neural" || gap > 1000) return void (gaps = []);
  gaps.push(gap);
  if (gaps.length < 60) return;
  if (gaps.sort((a, b) => a - b)[30] > 50) { failed = true; orb = null; }
  gaps = [];
}
function frame(t) {
  requestAnimationFrame(frame);
  if (!document.hidden) keepsUp(t);
  const kind = now();
  if (document.hidden || kind === "wait") return;
  if (kind !== shown) { shown = kind; gl.hidden = kind !== "neural"; flat.hidden = kind === "neural"; level = energy = 0; lastFrame = t; }
  // Quiet: half the frames are enough and spare the battery.
  if (mode === "standby" && (paused = 1 - paused)) return;
  const c = kind === "neural" ? gl : flat;
  if (!fit(c)) return;
  tintStep(t);
  if (kind === "neural") drawOrb(t); else if (kind === "reactor") drawReactor(t); else if (kind === "web") drawWeb(t); else drawDots(t);
}
return {
  STYLES, COLOURS,
  start(glCanvas, flatCanvas) { gl = glCanvas; flat = flatCanvas; nctx = flat.getContext("2d"); requestAnimationFrame(frame); },
  set(s, c) { style = STYLES[s] ? s : "neural"; accent = (COLOURS[c] ?? COLOURS.cyan)[1]; paint(); if (style === "neural") loadOrb(); },
  mode(m) { mode = m; },
  now,
  colour: () => tinted,
};
})();
