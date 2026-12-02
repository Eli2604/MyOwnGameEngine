/**
 * The Terrain mode's wind (PLAN3 DE): the wind's direction and strength over the terrain, on the map
 * (seen straight down, flat over it) and in the tilted 3D view (at a height over the ground, the
 * arrows tilting with the air's rise and fall), a toggle (🌬 Wind, key W in the Terrain mode):
 *
 *  - arrows on a grid, each as long as its wind is strong against the strongest there and
 *    coloured by its speed (a Beaufort ramp: calm blue, a breeze green, a gale orange and red,
 *    a storm magenta);
 *  - or streamlines: lines that follow the wind from seeds over the terrain, round the hills and the
 *    buildings, through the gaps, coloured by the speed along them, a head at their downwind end.
 *
 * The wind is the simulation's air where it has it (sim/airAt.js: the grid's velocity, sheltered in
 * the lee, faster over the tops and through the gaps, the fans, the tornado's hose), else the
 * weather's at that height (its profile over the ground). Drawn again while the weather runs.
 *
 * The pure parts (sampling, the shapes, the colours) are tested in node (test/weatherLook.test.js);
 * WindOverlay draws them with three.js for the Terrain mode (editor/terrainMode.js).
 */
import * as THREE from 'three';
import { airAt } from '../sim/airAt.js';

/** The wind's colours by speed (m/s): [from, [r, g, b], its name]. */
export const WIND_RAMP = [
  [0, [0.35, 0.55, 0.95], 'Calm, light air (< 2 m/s)'],
  [2, [0.3, 0.8, 0.85], 'Light breeze (2–5)'],
  [5, [0.4, 0.85, 0.35], 'Moderate breeze (5–8)'],
  [8, [0.95, 0.85, 0.25], 'Strong breeze (8–14)'],
  [14, [1, 0.5, 0.15], 'Gale (14–21)'],
  [21, [0.95, 0.15, 0.15], 'Strong gale, storm (21–33)'],
  [33, [0.85, 0.2, 0.95], 'Hurricane force (> 33)'],
];
/** An sRGB colour as the GPU's vertex colours take it (linear). */
const linear = (c) => c.map((v) => Math.pow(v, 2.2));
/** The colour of a wind of speed v (m/s, sRGB): between the ramp's stops. */
export function windColor(v) {
  const R = WIND_RAMP;
  if (!(v > R[0][0])) return R[0][1].slice();
  for (let k = 1; k < R.length; k++)
    if (v <= R[k][0]) {
      const f = (v - R[k - 1][0]) / (R[k][0] - R[k - 1][0]);
      return R[k - 1][1].map((c, j) => c + (R[k][1][j] - c) * f);
    }
  return R[R.length - 1][1].slice();
}

/**
 * The wind at p (the world's metres): the simulation's air where it has it, else the weather's at
 * that height. out: { vx, vy, vz, speed }.
 */
export function windAt(sim, p, out = {}, above = p[1]) {
  const w = sim?.world;
  if (w?.vx) airAt(w, p, out);
  else (out.inside = false), (out.vx = out.vy = out.vz = 0);
  if (!out.inside) {
    const W = sim?.weather ?? {};
    const rad = ((W.windDir ?? 0) * Math.PI) / 180, U = W.windSpeed ?? 0;
    // (the wind's profile over open ground, as the air model lays it on: sim/airAt.js)
    const prof = Math.min(1.3, Math.pow(Math.max(above, 0.05) / 2, 0.2));
    out.vx += Math.cos(rad) * U * prof;
    out.vz += Math.sin(rad) * U * prof;
  }
  out.speed = Math.hypot(out.vx, out.vy, out.vz);
  return out;
}

/**
 * The wind on a grid over a terrain: every `spacing` m across its width × depth (its own frame),
 * `above` m over its ground. ground(lx, lz): the ground's height (its frame); toWorld(x, y, z).
 * → { pts: [{ p: [x, y, z] (world), v: [vx, vy, vz], speed }], max (the strongest) }.
 */
export function windSamples(sim, { width, depth, spacing = 4, above = 2, ground = () => 0, toWorld = (x, y, z) => [x, y, z], max = 40 } = {}) {
  const sp = Math.max(spacing, Math.max(width, depth) / max);
  const nx = Math.max(1, Math.floor(width / sp)), nz = Math.max(1, Math.floor(depth / sp));
  const pts = [];
  let top = 0;
  const o = {};
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const lx = -width / 2 + (i + 0.5) * (width / nx), lz = -depth / 2 + (k + 0.5) * (depth / nz);
      const p = toWorld(lx, ground(lx, lz) + above, lz);
      windAt(sim, p, o, above);
      pts.push({ p, v: [o.vx, o.vy, o.vz], speed: o.speed });
      top = Math.max(top, o.speed);
    }
  return { pts, max: top, cell: Math.min(width / nx, depth / nz) };
}

/**
 * The arrows' shapes: a shaft (a filled strip: two triangles) and a filled head (a triangle) each, `len` m at the strongest
 * wind (the others by their speed, at least a fifth of it), in the plane of the ground; flat:
 * level (the map), else following the wind's rise and fall (the 3D view). Calm points none.
 * → { lines, lineColors, tris, triColors } (Float32Arrays, 3 per vertex).
 */
export function arrowShapes(S, { len = S.cell * 0.85, flat = true, lift = 0 } = {}) {
  const L = [], LC = [], T = [], TC = [];
  const ref = Math.max(S.max, 1);
  for (const { p, v, speed } of S.pts) {
    if (!(speed > 0.05)) continue;
    const h = Math.hypot(v[0], v[2]);
    if (!(h > 0.02) && flat) continue;
    const s = len * (0.2 + 0.8 * Math.min(1, speed / ref));
    const k = flat ? 1 / h : 1 / speed;
    const d = [v[0] * k, flat ? 0 : v[1] * k, v[2] * k];
    const a = [p[0] - d[0] * s * 0.5, p[1] + lift - d[1] * s * 0.5, p[2] - d[2] * s * 0.5];
    const b = [p[0] + d[0] * s * 0.5, p[1] + lift + d[1] * s * 0.5, p[2] + d[2] * s * 0.5];
    const c = linear(windColor(speed));
    // the head: a third of the arrow, half as wide as it is long; the shaft a filled strip a fifth of
    // the head's width (a line was a pixel wide: lost on the map seen from high up); across the wind in the level
    const hl = s * 0.32, hw = hl * 0.5, sw = hw * 0.2;
    const sx = -d[2], sz = d[0];
    const sl = Math.hypot(sx, sz) || 1;
    const ux = sx / sl, uz = sz / sl;
    const base = [b[0] - d[0] * hl, b[1] - d[1] * hl, b[2] - d[2] * hl];
    const q = (P, w) => [P[0] + ux * w, P[1], P[2] + uz * w];
    T.push(...q(a, sw), ...q(a, -sw), ...q(base, sw), ...q(base, sw), ...q(a, -sw), ...q(base, -sw));
    T.push(...b, ...q(base, hw), ...q(base, -hw));
    for (let k = 0; k < 9; k++) TC.push(...c);
  }
  return { lines: new Float32Array(L), lineColors: new Float32Array(LC), tris: new Float32Array(T), triColors: new Float32Array(TC) };
}

/**
 * Streamlines: from seeds every `seedEvery` m over the terrain, the wind followed (both ways, a
 * midpoint step of `step` m) at `above` m over the ground for at most `steps` steps each way, until
 * it leaves the terrain or falls calm; level (the horizontal wind). Returns the lines as
 * [{ pts: [[x, y, z]…] (world), speeds: […] }].
 */
export function streamlines(sim, { width, depth, seedEvery = 8, step = 1, steps = 40, above = 2, ground = () => 0, toWorld = (x, y, z) => [x, y, z], toLocal = (x, y, z) => [x, y, z], maxSeeds = 160 } = {}) {
  const se = Math.max(seedEvery, Math.sqrt((width * depth) / maxSeeds));
  const out = [];
  const o = {};
  const inside = (lx, lz) => Math.abs(lx) <= width / 2 && Math.abs(lz) <= depth / 2;
  // the wind at a point of the terrain (its frame): where (the world), the wind (the world's), its speed
  const dirAt = (lx, lz) => {
    const p = toWorld(lx, ground(lx, lz) + above, lz);
    windAt(sim, p, o, above);
    return { p, vx: o.vx, vz: o.vz, speed: Math.hypot(o.vx, o.vz) };
  };
  // (the terrain's frame is a turn and a shift of the world's: the world's +x and +z in it)
  const w0 = toWorld(0, 0, 0), l0 = toLocal(...w0);
  const ex = toLocal(w0[0] + 1, w0[1], w0[2]), ez = toLocal(w0[0], w0[1], w0[2] + 1);
  const toLocalDir = (vx, vz) => [vx * (ex[0] - l0[0]) + vz * (ez[0] - l0[0]), vx * (ex[2] - l0[2]) + vz * (ez[2] - l0[2])];
  const trace = (lx, lz, sgn) => {
    const pts = [], speeds = [];
    for (let n = 0; n < steps && inside(lx, lz); n++) {
      const A = dirAt(lx, lz);
      pts.push(A.p);
      speeds.push(A.speed);
      if (A.speed < 0.05) break;
      const [ax, az] = toLocalDir(A.vx, A.vz);
      const mx = lx + (sgn * ax * step * 0.5) / A.speed, mz = lz + (sgn * az * step * 0.5) / A.speed;
      const B = dirAt(mx, mz);
      if (B.speed < 0.05) break;
      const [bx, bz] = toLocalDir(B.vx, B.vz);
      lx += (sgn * bx * step) / B.speed;
      lz += (sgn * bz * step) / B.speed;
    }
    return { pts, speeds };
  };
  const nx = Math.max(1, Math.floor(width / se)), nz = Math.max(1, Math.floor(depth / se));
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const lx = -width / 2 + (i + 0.5) * (width / nx), lz = -depth / 2 + (k + 0.5) * (depth / nz);
      const back = trace(lx, lz, -1), fwd = trace(lx, lz, 1);
      const pts = [...back.pts.slice(1).reverse(), ...fwd.pts], speeds = [...back.speeds.slice(1).reverse(), ...fwd.speeds];
      if (pts.length >= 2) out.push({ pts, speeds });
    }
  return out;
}

/** The streamlines as line segments (coloured by the speed along them) and a head at each line's downwind end. */
export function streamShapes(lines, { lift = 0, head = 0.8 } = {}) {
  const L = [], LC = [], T = [], TC = [];
  for (const { pts, speeds } of lines) {
    for (let k = 1; k < pts.length; k++) {
      const a = pts[k - 1], b = pts[k];
      L.push(a[0], a[1] + lift, a[2], b[0], b[1] + lift, b[2]);
      LC.push(...linear(windColor(speeds[k - 1])), ...linear(windColor(speeds[k])));
    }
    const b = pts[pts.length - 1], a = pts[pts.length - 2];
    const dx = b[0] - a[0], dz = b[2] - a[2], dl = Math.hypot(dx, dz) || 1;
    const ux = dx / dl, uz = dz / dl, c = linear(windColor(speeds[speeds.length - 1]));
    T.push(b[0] + ux * head, b[1] + lift, b[2] + uz * head, b[0] - uz * head * 0.5, b[1] + lift, b[2] + ux * head * 0.5, b[0] + uz * head * 0.5, b[1] + lift, b[2] - ux * head * 0.5);
    TC.push(...c, ...c, ...c);
  }
  return { lines: new Float32Array(L), lineColors: new Float32Array(LC), tris: new Float32Array(T), triColors: new Float32Array(TC) };
}

/** The wind's legend: the speeds' colours seen there, its strongest. → [[colour, label]…]. */
export function windLegend(maxSpeed) {
  return WIND_RAMP.filter((r, k) => k === 0 || r[0] <= Math.max(maxSpeed, 0.01) || k === 1).map(([, c, label]) => [c, label]);
}

/** The arrows (or streamlines) over the terrain, in the view's root (the world's frame). */
export class WindOverlay {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.visible = false;
    root.add(this.group);
    this.lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false, fog: false }));
    this.heads = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.95, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false }));
    for (const o of [this.lines, this.heads]) {
      o.renderOrder = 9;
      o.frustumCulled = false;
      this.group.add(o);
    }
  }
  /** Seen straight down: on top of everything; tilted: hidden behind the hills. */
  setTop(top) {
    for (const o of [this.lines, this.heads]) o.material.depthTest = !top;
  }
  draw(shapes) {
    const set = (g, p, c) => {
      g.setAttribute('position', new THREE.BufferAttribute(p, 3));
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      g.computeBoundingSphere();
    };
    set(this.lines.geometry, shapes.lines, shapes.lineColors);
    set(this.heads.geometry, shapes.tris, shapes.triColors);
  }
  show(on) {
    this.group.visible = !!on;
  }
  dispose() {
    this.lines.geometry.dispose();
    this.heads.geometry.dispose();
  }
}
