/**
 * Parachutes on the one cloth, cable and air physics (FEAT-2). Pure: plain arrays, no three.js, no
 * Math.random. Their kinds are data: src/files/rules/chutes.json (a round, a ram-air square, a drogue, a
 * cargo round, the flares' little chutes).
 *
 * The law (both forms): the air relative to the canopy V (the wind where it is, sim/wind.js windAt with its
 * gusts, less the canopy's own motion), its dynamic pressure q = ½·ρ·|V|² (ρ by height: airDensity), the
 * drag q·S·Cd along V and the lift (a round's drive, a ram-air's wing) q·S·Cl across it, in the plane of the
 * canopy's heading and up; the toggles pulled together (a flare: brakes) raise both, one alone turns it. How
 * open it is: the air rammed into its mouth fills it over its inflation distance (fillDist sizes of air: a
 * round opens in ~6 diameters of fall) when the air comes into its mouth, and empties it faster when it does
 * not (turbulence, a downdraught, the air from above or the side: it collapses; on the ground in still air
 * it falls in on itself); it breathes (its pulsing at the Strouhal frequency of its wake).
 *
 *  - Near the eye (kind.near m) the canopy is a cloth net of sim/lines.js (PLAN3 EG/EX/FG, as the sails):
 *    a round's flat circular canopy as a disc of the grid (the cells outside it cut away as made), a
 *    ram-air's span × chord; the ram's pressure inside it pressing each whole panel out along its normal
 *    through net.force (cp·q, filled as above: so it opens from its pack, bellies, breathes, collapses); the
 *    solver's own air drag on its faces; its suspension lines, risers and brake lines cords of the same net
 *    (lines.js addCords: two-way), the risers pinned to the harness at his shoulders; the toggles shorten the
 *    brake lines on their side. What it pulls on him is the risers' tension (the solver's). And as any cloth
 *    of that solver: a round holes it (shoot: roundThroughLines; its leaks let the pressure out), a pull past
 *    its strength tears it (its tear fronts run), a snag (a branch, a roof's edge: env.snags) catches it, the
 *    ground and the voxels stop it. Lift (the drive, the wing) and the brakes' drag are put on its panels by
 *    the law (the single-skin net has no wing section of its own).
 *  - Far off the filled shape: the same law on one point (the canopy's axis lagging the way its lines pull),
 *    no net. Its descent is the near net's (cp is tuned so: test/parachute.test.js).
 *
 *   CHUTE_KINDS, chuteKind(name)          the kinds (S, size, lineLen worked out)
 *   airDensity(y)                         kg/m³ at height y (an exponential atmosphere)
 *   steadyGlide(K, mass?, rho?)           { V, sink, forward } in still air, fully open, with the body's drag
 *   canopyLaw(K, fill, V, rho, heading, brake, out)   the far form's force (N) for the air V relative to it
 *   chuteDrift(v, K, mass, dt, wind, rho, fill?)       a small chute's load falling (the flares): v updated
 *   new Canopy(kind, o)                   its state; .farForce, .stepFar, .toNear, .stepNear, .shoot, .release
 */
import RULES from '../files/rules/chutes.json' with { type: 'json' };
import { makeCloth, stepNet, addCords, sealCloth, roundThroughLines, cellWhole, CLOTHS } from './lines.js';

export const CHUTE_AIR = RULES.air;
export const CHUTE_BODY = RULES.body;
const G = RULES.air.g;

/** The kinds, with their reference area S (m²), size (m: what their filling and breathing scale with) and lines' length (m). */
export const CHUTE_KINDS = {};
for (const [name, k] of Object.entries(RULES.kinds)) {
  const round = k.shape !== 'square';
  const S = round ? (Math.PI * k.D0 * k.D0) / 4 : k.span * k.chord;
  CHUTE_KINDS[name] = { ...k, name, S, size: round ? k.D0 : k.chord, width: round ? k.D0 : k.span, lineLen: k.lines * (round ? k.D0 : k.span), full: k.proj * S, projected: Math.sqrt(k.proj * S) };
}
export const chuteKind = (k) => (typeof k === 'object' && k ? k : CHUTE_KINDS[k] ?? CHUTE_KINDS.round);

/** The air's density (kg/m³) at height y (m over the sea): ρ0·e^(−y/H). */
export const airDensity = (y = 0) => CHUTE_AIR.rho0 * Math.exp(-Math.max(0, y) / CHUTE_AIR.scaleHeight);

/** Its steady glide in still air, fully open: the airspeed V, the sink and the forward speed (m/s), with his body's drag (CdA). */
export function steadyGlide(K, mass, rho = CHUTE_AIR.rho0, CdA = CHUTE_BODY.CdA) {
  K = chuteKind(K);
  const m = mass ?? K.payload;
  const D = K.S * K.Cd + CdA, L = K.S * K.Cl, T = Math.hypot(D, L);
  const V = Math.sqrt((2 * m * G) / (rho * T));
  return { V, sink: (V * D) / T, forward: (V * L) / T };
}

const _e = [0, 0, 0], _R = [0, 0, 0];
/** Across the air V (unit), in the plane of the heading and up, towards up and forward: the lift's way, into out. */
function liftWay(Vh, heading, out) {
  const hx = Math.cos(heading), hz = -Math.sin(heading);
  const a = Vh[0] * hx + Vh[2] * hz, b = Vh[1];
  out[0] = b * hx;
  out[1] = -a;
  out[2] = b * hz;
  const l = Math.hypot(out[0], out[1], out[2]);
  if (l < 1e-6) return (out[0] = hx), (out[1] = 0), (out[2] = hz), out;
  out[0] /= l;
  out[1] /= l;
  out[2] /= l;
  return out;
}

/**
 * The far form's force (N) on a canopy `fill` open (0..1; its breathing in it) for the air V ([x, y, z], m/s,
 * relative to it), at density rho, heading (rad), brake (0..1: both toggles) → out.
 */
export function canopyLaw(K, fill, V, rho, heading = 0, brake = 0, out = [0, 0, 0]) {
  K = chuteKind(K);
  out[0] = out[1] = out[2] = 0;
  const s = Math.hypot(V[0], V[1], V[2]);
  if (s < 1e-6 || !(fill > 0)) return out;
  const q = 0.5 * rho * s * s, f2 = fill * fill;
  const D = q * K.S * K.Cd * (1 + brake * K.brake[0]) * f2, L = q * K.S * K.Cl * (1 + brake * K.brake[1]) * f2;
  const Vh = [V[0] / s, V[1] / s, V[2] / s];
  liftWay(Vh, heading, _e);
  for (let k = 0; k < 3; k++) out[k] = D * Vh[k] + L * _e[k];
  return out;
}

/**
 * A small chute's load falling (a flare's star under its little chute, open): gravity and the canopy's drag
 * for the air relative to it (wind [x, y, z]), its velocity v ([x, y, z]) updated in place; no faster a
 * change than brings it to the air's own speed (stable for any step).
 */
export function chuteDrift(v, K, mass, dt, wind = [0, 0, 0], rho = CHUTE_AIR.rho0, fill = 1) {
  K = chuteKind(K);
  mass ??= K.payload;
  const n = Math.max(1, Math.ceil(dt / 0.02)), h = dt / n;
  const k = (0.5 * rho * K.S * K.Cd * fill * fill) / mass;
  for (let s = 0; s < n; s++) {
    v[1] -= G * h;
    const rx = wind[0] - v[0], ry = (wind[1] ?? 0) - v[1], rz = wind[2] - v[2];
    const r = Math.hypot(rx, ry, rz);
    // (implicit along the air: v moves towards the air's by r·f, f = k·r·h / (1 + k·r·h))
    const f = (k * r * h) / (1 + k * r * h);
    v[0] += rx * f;
    v[1] += ry * f;
    v[2] += rz * f;
  }
  return v;
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const norm3 = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l > 1e-9 ? [a[0] / l, a[1] / l, a[2] / l] : [0, 1, 0];
};
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/**
 * A canopy: its kind, how open it is, its axis (unit: from his harness to it), its breathing, its heading's
 * frame given by its owner; far: the law on one point; near: its net. o: { heading, axis }.
 */
export class Canopy {
  constructor(kind = 'round', o = {}) {
    this.K = chuteKind(kind);
    this.fill = o.fill ?? 0; // (how open: its pressure's share; near, the pressure inside it)
    this.shape = this.fill; // (how open it looks: near, measured from its net)
    this.axis = norm3(o.axis ?? [0, 1, 0]);
    this.phase = 0; // (its breathing's)
    this.net = null;
    this.attached = true;
    this.F = [0, 0, 0]; // (near: the risers' pull on him, the last step's)
    this.lod = 'far';
    this.cost = { steps: 0, ms: 0 };
    this.events = [];
  }

  /** How open it looks (0..1), its breathing in it. */
  get shown() {
    const b = this.K.breathe[0] * Math.sin(this.phase);
    return Math.max(0, Math.min(1.1, this.shape * (1 + b)));
  }

  /** The air coming into its mouth (−1..1) for the air V relative to it (unit), its axis and heading. */
  ram(Vh, heading) {
    const [fw, dn] = this.K.mouth;
    const h = [Math.cos(heading), 0, -Math.sin(heading)];
    const ah = dot3(h, this.axis);
    const hp = norm3([h[0] - ah * this.axis[0], h[1] - ah * this.axis[1], h[2] - ah * this.axis[2]]);
    const m = norm3([-this.axis[0] * dn + hp[0] * fw, -this.axis[1] * dn + hp[1] * fw, -this.axis[2] * dn + hp[2] * fw]);
    return -dot3(m, Vh);
  }

  /** Its fill towards what the air rammed into it holds (dt s, the air V relative to it, leak: the share of it holed or torn). */
  breathe(dt, V, heading, leak = 0) {
    const K = this.K, s = Math.hypot(V[0], V[1], V[2]);
    let target = 0;
    if (s > CHUTE_AIR.vMin) {
      const r = this.ram([V[0] / s, V[1] / s, V[2] / s], heading);
      target = Math.max(0, Math.min(1, (r - CHUTE_AIR.ramFrom) * CHUTE_AIR.ramGain)) * Math.max(0, 1 - CHUTE_AIR.leakGain * leak);
    }
    const up = target > this.fill;
    const rate = up ? (s / (K.fillDist * K.size)) * (1 + 4 * this.fill) : Math.max(s, 4) / (CHUTE_AIR.emptyShare * K.fillDist * K.size);
    this.fill += (target - this.fill) * Math.min(1, dt * rate);
    // (its wake's pulsing: St·V/D)
    this.phase += dt * 2 * Math.PI * K.breathe[1] * Math.max(s, 0.5) / K.projected;
    if (this.phase > 1e4) this.phase -= 2 * Math.PI * 1000;
    return target;
  }

  /* ---------------------------------------------------------------- far: the law on one point */

  /** The far form's force on him (N) for the air V relative to the canopy, at rho, heading, brake. */
  farForce(V, rho, heading, brake, out = [0, 0, 0]) {
    const f = this.fill * Math.sqrt(Math.max(0, 1 + this.K.breathe[0] * Math.sin(this.phase)));
    return canopyLaw(this.K, f, V, rho, heading, brake, out);
  }

  /** The far form's step: its fill, its axis lagging the way its lines pull (its force; furled: trailing in the air). */
  stepFar(dt, V, rho, heading, brake) {
    this.breathe(dt, V, heading, this.leak ?? 0);
    this.shape = this.fill;
    const F = this.farForce(V, rho, heading, brake);
    const want = Math.hypot(...F) > 1 ? norm3(F) : Math.hypot(...V) > CHUTE_AIR.vMin ? norm3(V) : null;
    if (want) {
      const k = Math.min(1, dt / Math.sqrt(Math.max(0.5, this.K.lineLen) / G));
      this.axis = norm3([this.axis[0] + (want[0] - this.axis[0]) * k, this.axis[1] + (want[1] - this.axis[1]) * k, this.axis[2] + (want[2] - this.axis[2]) * k]);
    }
    return F;
  }

  /* ---------------------------------------------------------------- near: the net */

  /** His shoulders (where the risers are on the harness): p his feet, heading, lying (on the ground). */
  static shoulders(p, heading, lying = false) {
    const B = CHUTE_BODY, rx = Math.sin(heading), rz = Math.cos(heading);
    const y = p[1] + (lying ? B.shoulderLying : B.shoulder);
    return [
      [p[0] - rx * B.shoulderHalf, y, p[2] - rz * B.shoulderHalf],
      [p[0] + rx * B.shoulderHalf, y, p[2] + rz * B.shoulderHalf],
    ];
  }

  /**
   * Its net made (near the eye): its cloth in the shape it has now (packed: fill 0, laid along its axis over
   * his head; open: spread as far as it is filled), its lines and risers cords of the net, the risers pinned to
   * the harness (H(): { p, heading, lying }, read every step).
   */
  toNear(H) {
    if (this.net || this.K.farOnly) return this.net;
    const K = this.K, round = K.shape !== 'square';
    const h0 = H();
    const cols = round ? K.grid : K.grid[0];
    const sp = K.width / (cols - 1);
    const N = makeCloth({ material: 'nylon', width: K.width, height: round ? K.width : K.chord, spacing: sp, origin: [0, 0, 0], u: [1, 0, 0], v: [0, 0, -1], sub: K.sub ?? 8, damp: 0.3, touch: true, name: K.label, owner: this });
    const rows = N.rows;
    // (its own drag on its faces light: the law gives its pull; the cloth's drag only flaps and blows it about)
    N.M = { ...CLOTHS.nylon, gsm: K.gsm, porous: K.porosity, drag: K.sheetDrag ?? CHUTE_AIR.sheetDrag };
    const ci = (cols - 1) / 2, cj = (rows - 1) / 2;
    const R = K.width / 2;
    const flat = (k) => [((k % cols) - ci) * N.dx, (Math.floor(k / cols) - cj) * N.dy];
    const inside = new Uint8Array(N.cols * rows);
    for (let k = 0; k < cols * rows; k++) {
      const [a, b] = flat(k);
      inside[k] = !round || Math.hypot(a, b) <= R + 0.3 * sp ? 1 : 0;
      N.w0[k] = inside[k] ? 1 / (K.gsm * N.dx * N.dy) : 0;
    }
    // (a round: the disc cut out of the grid as made: no tear, the edge its skirt)
    for (let c = 0; c < N.nc; c++) if (!inside[N.a[c * 2]] || !inside[N.a[c * 2 + 1]]) N.broken[c] = 1;
    const skirt = [];
    for (let k = 0; k < cols * rows; k++) {
      if (!inside[k]) continue;
      const i = k % cols, j = Math.floor(k / cols);
      const edge = !round || i === 0 || j === 0 || i === cols - 1 || j === rows - 1 || !inside[k - 1] || !inside[k + 1] || !inside[k - cols] || !inside[k + cols];
      if (edge) skirt.push(k);
    }
    this.net = N;
    this.inside = inside;
    this.flat = flat;
    this.H = H;
    // its cloth placed: packed along the axis (fill 0) … spread (fill 1)
    // (a ram-air laid out packed even when it is open far off: its cells fill again as it comes near, the filled
    // shape's pull on him meanwhile)
    this.place(h0, round ? this.fill : 0);
    sealCloth(N);
    // the risers: from each shoulder a front and a rear riser up its axis; the lines from the skirt to them
    const sh = Canopy.shoulders(h0.p, h0.heading, h0.lying);
    const up = this.axis;
    const hx = Math.cos(h0.heading), hz = -Math.sin(h0.heading);
    const rp = (side, front) => {
      const s = sh[side];
      return [s[0] + up[0] * K.riser + hx * (front ? 0.1 : -0.1), s[1] + up[1] * K.riser, s[2] + up[2] * K.riser + hz * (front ? 0.1 : -0.1)];
    };
    const riserKind = 'nylon';
    const r0 = addCords(N, [{ a: sh[0], b: rp(0, true), kind: riserKind, length: K.riser }]);
    const shL = r0[0].p[0];
    const r1 = addCords(N, [{ a: sh[1], b: rp(1, true), kind: riserKind, length: K.riser }]);
    const shR = r1[0].p[0];
    const r2 = addCords(N, [
      { a: shL, b: rp(0, false), kind: riserKind, length: K.riser },
      { a: shR, b: rp(1, false), kind: riserKind, length: K.riser },
    ]);
    // risers: [front-left, front-right, rear-left, rear-right]: their tops
    this.risers = [r0[0], r1[0], r2[0], r2[1]];
    this.riserTops = this.risers.map((r) => r.p[r.p.length - 1]);
    this.shoulderPts = [shL, shR];
    const lines = [];
    this.brakes = [[], []];
    for (const k of skirt) {
      const [a, b] = flat(k);
      const front = b >= 0, left = a < 0;
      const top = this.riserTops[(front ? 0 : 2) + (left ? 0 : 1)];
      // (a ram-air's rear lines a little longer: its trim, nose down)
      const len = K.lineLen + (round ? 0 : -b * 0.12);
      lines.push({ a: k, b: top, kind: 'cord', length: len, segs: 2, rear: round ? b < -0.25 * K.width : Math.floor(k / cols) === 0, left });
    }
    const made = addCords(N, lines);
    made.forEach((L, q) => {
      L.rest0 = L.c.map((c) => N.rest[c]);
      if (lines[q].rear && K.stroke > 0) this.brakes[lines[q].left ? 0 : 1].push(L);
    });
    this.lines = made;
    // a ram-air's cells: their air holds its span and chord out (struts across every two points, a little give for
    // its arc), as stiff as it is filled
    this.struts = [];
    if (!round) {
      const pairs = [];
      for (let j = 0; j < rows; j++) for (let i = 0; i + 2 < cols; i++) pairs.push([i + j * cols, i + 2 + j * cols]);
      for (let j = 0; j + 2 < rows; j++) for (let i = 0; i < cols; i++) pairs.push([i + j * cols, i + (j + 2) * cols]);
      const rib = { EA: K.ribEA ?? 400, kgm: 0, breakN: 0 };
      for (const L of addCords(N, pairs.map(([a, b]) => ({ a, b, kind: rib, strut: true, length: Math.hypot(...flat(a).map((u, q) => u - flat(b)[q])) * (K.ribGive ?? 0.995) })))) this.struts.push(L.c[0]);
      this.strutRest = this.struts.map((c) => N.rest[c]);
    }
    N.force = new Float64Array(N.n * 3);
    // the shoulders on the harness
    N.pins.set(shL, { at: () => Canopy.shoulders(this.H().p, this.H().heading, this.H().lying)[0], fixed: false, strength: 0, voxel: false, kind: 'harness', F: 0, last: null });
    N.pins.set(shR, { at: () => Canopy.shoulders(this.H().p, this.H().heading, this.H().lying)[1], fixed: false, strength: 0, voxel: false, kind: 'harness', F: 0, last: null });
    this.cells = [];
    for (let j = 0; j < rows - 1; j++) for (let i = 0; i < cols - 1; i++) if (N.cell0[i + j * (cols - 1)]) this.cells.push(i, j);
    this.nCells = this.cells.length / 2;
    this.nInside = inside.reduce((u, v) => u + v, 0);
    this.lod = 'near';
    this.prevC = null;
    this.fresh = true;
    // (made open, far → near: its pull handed over from the filled shape's over a second and a half)
    this.blend = this.fill > 0.2 ? 0 : 1;
    return N;
  }

  /** Its cloth laid as it is open (f 0: packed along the axis over his head; 1: spread to its open dome). */
  place(h, f) {
    const N = this.net, K = this.K, ax = this.axis;
    const hx = Math.cos(h.heading), hz = -Math.sin(h.heading);
    // (its frame: e1 across (his right), e2 forward, both square to its axis)
    let e2 = [hx - dot3([hx, 0, hz], ax) * ax[0], -dot3([hx, 0, hz], ax) * ax[1], hz - dot3([hx, 0, hz], ax) * ax[2]];
    e2 = norm3(e2);
    const e1 = norm3([e2[1] * ax[2] - e2[2] * ax[1], e2[2] * ax[0] - e2[0] * ax[2], e2[0] * ax[1] - e2[1] * ax[0]]);
    const sh = Canopy.shoulders(h.p, h.heading, h.lying);
    const base = [(sh[0][0] + sh[1][0]) / 2, (sh[0][1] + sh[1][1]) / 2, (sh[0][2] + sh[1][2]) / 2];
    const R = K.shape === 'square' ? Math.hypot(K.span, K.chord) / 2 : K.width / 2;
    const squeeze = 0.06 + 0.64 * f, along = K.riser + K.lineLen * (0.98 - 0.1 * f);
    for (let k = 0; k < N.cols * N.rows; k++) {
      const [a, b] = this.flat(k);
      const r = Math.hypot(a, b);
      // (packed: the canopy stretched out along its lines, its apex farthest; open: a dome)
      const up = along + (R - r) * (0.9 - 0.55 * f);
      const p = [base[0] + ax[0] * up + (e1[0] * a + e2[0] * b) * squeeze, base[1] + ax[1] * up + (e1[1] * a + e2[1] * b) * squeeze, base[2] + ax[2] * up + (e1[2] * a + e2[2] * b) * squeeze];
      N.x.set(p, k * 3);
      N.px.set(p, k * 3);
    }
  }

  /** The net's centroid (its cloth's points), its shape's share of open (its projected area across its axis), the leak (cells gone). */
  measure() {
    const N = this.net, x = N.x, cols = N.cols;
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (let k = 0; k < cols * N.rows; k++) if (this.inside[k] && N.w0[k] > 0) (cx += x[k * 3]), (cy += x[k * 3 + 1]), (cz += x[k * 3 + 2]), n++;
    const c = n ? [cx / n, cy / n, cz / n] : [0, 0, 0];
    let ax = 0, ay = 0, az = 0, whole = 0;
    const T = this.cells;
    for (let q = 0; q < T.length; q += 2) {
      const i = T[q], j = T[q + 1];
      if (!cellWhole(N, i, j)) continue;
      whole++;
      const a = (i + j * cols) * 3, b = a + 3, d = a + cols * 3, e = d + 3;
      // (the cell's area vector: half the cross of its diagonals)
      const ux = x[e] - x[a], uy = x[e + 1] - x[a + 1], uz = x[e + 2] - x[a + 2];
      const vx = x[d] - x[b], vy = x[d + 1] - x[b + 1], vz = x[d + 2] - x[b + 2];
      ax += 0.5 * (uy * vz - uz * vy);
      ay += 0.5 * (uz * vx - ux * vz);
      az += 0.5 * (ux * vy - uy * vx);
    }
    const proj = Math.hypot(ax, ay, az);
    const full = this.K.full;
    return { c, area: [ax, ay, az], full, shape: Math.min(1.1, proj / full), leak: this.nCells ? 1 - whole / this.nCells : 0 };
  }

  /**
   * The near form's step (dt s; after he has moved): the ram's pressure on its panels and the law's lift and
   * brakes into net.force, the toggles on the brake lines, the solver's step; → the risers' pull on him (N).
   * ctx: { windAt(p, out), rho, heading, toggles: [left, right] (0..1), ground(x, z, from) → y, solid, snags,
   * capsules, t, g }.
   */
  stepNear(dt, ctx) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const N = this.net, K = this.K, x = N.x, cols = N.cols;
    const H = this.H();
    if (this.fresh) {
      // (made moving with him: every point at his speed)
      this.fresh = false;
      const v = ctx.v ?? [0, 0, 0], h = dt / N.sub;
      for (let k = 0; k < N.n; k++) for (let q = 0; q < 3; q++) N.px[k * 3 + q] = x[k * 3 + q] - v[q] * h;
    }
    const M = this.measure();
    const sh = Canopy.shoulders(H.p, H.heading, H.lying);
    const hm = [(sh[0][0] + sh[1][0]) / 2, (sh[0][1] + sh[1][1]) / 2, (sh[0][2] + sh[1][2]) / 2];
    if (this.attached) this.axis = norm3(sub3(M.c, hm));
    const vc = this.prevC ? [(M.c[0] - this.prevC[0]) / dt, (M.c[1] - this.prevC[1]) / dt, (M.c[2] - this.prevC[2]) / dt] : (ctx.v ?? [0, 0, 0]).slice();
    this.prevC = M.c;
    const W = ctx.windAt(M.c, [0, 0, 0]);
    const V = [W[0] - vc[0], W[1] - vc[1], W[2] - vc[2]];
    const s = Math.hypot(V[0], V[1], V[2]);
    this.leak = M.leak;
    // the pressure inside it (its fill), breathing
    this.breathe(dt, V, H.heading, M.leak);
    this.shape = M.shape;
    const q = 0.5 * ctx.rho * s * s;
    if (this.blend < 1) this.blend = Math.min(1, this.blend + dt / 1.5);
    const pIn = K.cp * q * this.fill * (1 + K.breathe[0] * Math.sin(this.phase));
    const F = N.force;
    F.fill(0);
    const T = this.cells;
    let Px = 0, Py = 0, Pz = 0;
    for (let qq = 0; qq < T.length; qq += 2) {
      const i = T[qq], j = T[qq + 1];
      if (!cellWhole(N, i, j)) continue;
      const ka = i + j * cols, kb = ka + 1, kd = ka + cols, ke = kd + 1;
      const a = ka * 3, b = kb * 3, d = kd * 3, e = ke * 3;
      const ux = x[e] - x[a], uy = x[e + 1] - x[a + 1], uz = x[e + 2] - x[a + 2];
      const vx = x[d] - x[b], vy = x[d + 1] - x[b + 1], vz = x[d + 2] - x[b + 2];
      // (the panel's area vector, outwards: pressed out by the air inside, a quarter to each corner)
      const fx = 0.125 * pIn * (uy * vz - uz * vy), fy = 0.125 * pIn * (uz * vx - ux * vz), fz = 0.125 * pIn * (ux * vy - uy * vx);
      for (const k of [a, b, d, e]) (F[k] += fx), (F[k + 1] += fy), (F[k + 2] += fz);
      (Px += 4 * fx), (Py += 4 * fy), (Pz += 4 * fz);
    }
    // its pull in the air: the law (drag along V, lift across it, the brakes) for the area its shape shows the
    // air (its open area across V: a canopy collapsed, lying, side-on to a gust shows little), in place of what
    // the shell's pressure sums to (that only shapes it: the rest of it stays on the panels)
    const tl = ctx.toggles?.[0] ?? 0, tr = ctx.toggles?.[1] ?? 0, brake = Math.min(tl, tr);
    const nIn = this.nInside;
    if (s > 1e-3) {
      // (a round, a bluff body: its area across the air; a ram-air, a wing: its planform)
      const seen = K.shape === 'square' ? M.shape : Math.abs(M.area[0] * V[0] + M.area[1] * V[1] + M.area[2] * V[2]) / s / M.full;
      this.seen = Math.min(1.1, seen);
      const f = Math.sqrt(this.seen * Math.max(0, 1 + K.breathe[0] * Math.sin(this.phase)));
      canopyLaw(K, f * Math.sqrt(this.blend), V, ctx.rho, H.heading, brake, _R);
      const cx = _R[0] - Px, cy = _R[1] - Py, cz = _R[2] - Pz;
      for (let k = 0; k < cols * N.rows; k++) if (this.inside[k]) (F[k * 3] += cx / nIn), (F[k * 3 + 1] += cy / nIn), (F[k * 3 + 2] += cz / nIn);
    }
    // a ram-air keeps flying where it points: its stabilisers and its nose turn it into its heading (a spring and
    // a damper on its yaw about its axis: its chord, trailing edge to nose, onto the heading)
    if (K.shape === 'square' && this.attached) {
      let lx = 0, lz = 0;
      for (let i = 0; i < cols; i++) {
        const a = (i + (N.rows - 1) * cols) * 3, b = i * 3;
        lx += x[a] - x[b];
        lz += x[a + 2] - x[b + 2];
      }
      const yaw = Math.atan2(-lz, lx);
      const e = Math.atan2(Math.sin(H.heading - yaw), Math.cos(H.heading - yaw));
      const rate = this.yawPrev == null ? 0 : Math.atan2(Math.sin(yaw - this.yawPrev), Math.cos(yaw - this.yawPrev)) / dt;
      this.yawPrev = yaw;
      const om = K.yawHz * 2 * Math.PI, acc = om * om * e - 2 * om * rate;
      for (let k = 0; k < cols * N.rows; k++) {
        if (!this.inside[k]) continue;
        // (about the vertical through its middle: up × r)
        const rx = x[k * 3] - M.c[0], rz = x[k * 3 + 2] - M.c[2];
        const m = 1 / N.w0[k];
        F[k * 3] += m * acc * rz;
        F[k * 3 + 2] -= m * acc * rx;
      }
    }
    // (no point pushed faster than the air in a small step: light cloth in a gale stays stable)
    const h = dt / N.sub, lim = Math.max(2, s) / h;
    for (let k = 0; k < cols * N.rows; k++) {
      const w = N.w0[k];
      if (!(w > 0)) continue;
      const f = Math.hypot(F[k * 3], F[k * 3 + 1], F[k * 3 + 2]) * w;
      if (f > lim) {
        const r = lim / f;
        F[k * 3] *= r;
        F[k * 3 + 1] *= r;
        F[k * 3 + 2] *= r;
      }
    }
    // (the ribs as stiff as the cells are full; opening, held back by its slider coming down the lines: K.slider s)
    if (this.struts.length) {
      this.sliderT = (this.sliderT ?? 0) + dt;
      const sl = Math.min(1, this.sliderT / (K.slider ?? 2.5));
      // (its ribs let out as the slider comes down: from packed to their span)
      this.struts.forEach((c, q) => {
        N.rest[c] = this.strutRest[q] * (0.06 + 0.94 * sl);
        N.comp[c] = N.rest[c] / ((K.ribEA ?? 400) * Math.max(1e-4, this.fill * this.fill));
      });
    }
    // the toggles: the brake lines shortened on their side
    if (K.stroke > 0)
      for (let side = 0; side < 2; side++) {
        const pull = side === 0 ? tl : tr;
        for (const L of this.brakes[side]) {
          const len0 = L.rest0.reduce((u, v) => u + v, 0);
          const k = Math.max(0.5, 1 - (pull * K.stroke) / len0);
          L.c.forEach((c, q) => (N.rest[c] = L.rest0[q] * k));
        }
      }
    stepNet(N, dt, {
      g: ctx.g ?? G,
      ground: ctx.ground ?? null,
      floor: -Infinity,
      solid: ctx.solid ?? null,
      snags: ctx.snags ?? [],
      capsules: ctx.capsules ?? [],
      windOn: true,
      windAt: (p, out) => ctx.windAt(p, out),
      t: ctx.t ?? 0,
    });
    N.voxels = !!ctx.solid;
    // the risers' pull on him: their tension at the shoulders, along them
    const out = [0, 0, 0];
    if (this.attached)
      for (const r of this.risers) {
        const c = r.c[0];
        if (N.broken[c]) continue;
        const i = N.a[c * 2] * 3, j = N.a[c * 2 + 1] * 3;
        const dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2];
        const l = Math.hypot(dx, dy, dz) || 1;
        out[0] += (N.T[c] * dx) / l;
        out[1] += (N.T[c] * dy) / l;
        out[2] += (N.T[c] * dz) / l;
      }
    this.F = out;
    for (const ev of N.events.splice(0)) this.events.push(ev);
    if (N.snagged?.size && !this.snagged) {
      this.snagged = true;
      this.events.push({ type: 'canopySnagged' });
    }
    // (a step gone wrong, a NaN: back to the filled shape)
    const Fl = Math.hypot(out[0], out[1], out[2]);
    if (!Number.isFinite(Fl) || !Number.isFinite(x[0]) || Fl > (ctx.maxPull ?? Infinity)) {
      this.F = [0, 0, 0];
      this.toFar();
    }
    this.cost.steps++;
    if (t0) this.cost.ms += performance.now() - t0;
    return this.F;
  }

  /** Its net dropped (far off): the filled shape from here, as open as the net was. */
  toFar() {
    if (!this.net) return;
    if (this.attached) this.shape = Math.min(1, this.fill);
    this.net = null;
    this.lod = 'far';
    this.prevC = null;
  }

  /** A round through it (from, unit d, maxT m): holes its cloth (near; far: a share of its cloth gone). → hits. */
  shoot(from, d, maxT = 50, tool = 'round') {
    if (this.net) return roundThroughLines({ lines: [this.net], lineTier: 'high' }, from, d, maxT, tool);
    this.leak = Math.min(1, (this.leak ?? 0) + 0.01);
    return 1;
  }

  /** Let go of him (his release, a riser unhooked; cut away): it is no longer on the harness. */
  release() {
    if (!this.attached) return;
    this.attached = false;
    if (this.net) for (const k of this.shoulderPts) this.net.pins.delete(k);
    this.F = [0, 0, 0];
  }

  /** What the renderer draws of its net: the points, its whole cells' corners (quads: a, b, d, e), its cords' point pairs. */
  drawn() {
    const N = this.net;
    if (!N) return null;
    const quads = [], segs = [];
    const T = this.cells, cols = N.cols;
    for (let q = 0; q < T.length; q += 2) {
      const i = T[q], j = T[q + 1];
      if (!cellWhole(N, i, j)) continue;
      const a = i + j * cols;
      quads.push(a, a + 1, a + cols, a + cols + 1);
    }
    for (const L of [...this.risers, ...this.lines]) for (const c of L.c) if (!N.broken[c]) segs.push(N.a[c * 2], N.a[c * 2 + 1]);
    return { x: N.x, quads, segs };
  }
}
