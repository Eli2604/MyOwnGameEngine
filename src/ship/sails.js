/**
 * The frigate's sails in the wind (its layout: src/ship/frigateLayout.js; the ship that carries
 * them: src/ship/frigateSim.js). Everything here is in the ship's frame (x forward, y up from the
 * waterline, z to port), metres, newtons.
 *
 * Each sail is a sheet of canvas held at its edges:
 *  - a square sail: its head laced along its yard (the yard hoisted to its height, braced round
 *    its mast), its clews (the foot's corners) sheeted to the yardarms of the yard below (a
 *    topsail, a topgallant) or, a course, down to the side; clewlines and buntlines haul the clews
 *    and the foot up to the yard (set < 1: reefed, clewed up; 0: furled on the yard);
 *  - a jib or staysail: its luff along its stay from the tack to the head (hoisted up the stay by
 *    its halyard, hauled down by the downhaul), its clew on its sheets;
 *  - the spanker: its head along the gaff, its luff to the mizzen (hoops), its clew on the boom's
 *    end (the gaff and boom swing with it to leeward as far as the sheet lets them), brailed in to
 *    the mast by its brails.
 *
 * Near the camera a sail is cloth (position-based dynamics, an 8 × 8 grid of nodes: its edges
 * pinned where they are held, each clew on its rope: no farther from where its sheet leads it than
 * the sheet is eased): the wind presses on every panel, so it bellies out to leeward, flaps where
 * the wind runs along it (luffing: head to wind) and is pressed back against the mast when the
 * wind is on its fore side (aback). Far off, the same law on the sail as one flat panel at its
 * corners (no cloth: a fraction of the cost).
 *
 * The wind on a panel: the apparent wind V (the true wind at its height, less the ship's motion
 * there) at an angle of attack α to the panel (sin α = |V·n|/|V|) presses on it with the normal
 * force ½·ρ·|V|²·A·Cn(α) along its normal (towards where the wind goes): Cn rises steeply over the
 * first ~15° (a cambered sail's lift) and levels off at ~1.3 (a flat plate square to the wind: a
 * square sail running free), and a little skin friction along V. Summed over the panels it is the
 * sail's force and moment, and its centre of effort; its share at the edges loads the rigging
 * (src/ship/rigging.js).
 */

export const RHO_AIR = 1.2;

export const SAIL = {
  n: 8, // nodes along each edge of the cloth
  canvas: 2.0, // kg/m²: flax canvas (~0.65) with its bolt ropes, reef bands and the air it carries along
  cnMax: { square: 1.3, triangle: 1.45, gaff: 1.45 },
  alpha0: 0.2, // rad: how fast Cn rises with the angle of attack (Cn = cnMax·(1 − e^(−α/α0)))
  ct: 0.025, // skin friction along the wind
  luff: 0.13, // rad (~7.5°): under this the sail does not fill, it shakes
  flutter: 0.45, // the shaking's force at a luffing panel (× its dynamic pressure)
  iters: 10, // constraint passes a step
  press: 0.4, // the share of the wind's pressure the cloth's shape is worked out under (the force on the ship is all of it: a stiffer cloth for few passes)
  damp: 0.97, // the cloth's velocity kept a sub-step
  fullness: [0.03, 0.025], // the cloth cut fuller than its edges (across, down): its belly
  sub: 1 / 30, // s: the cloth's sub-step
  braceMax: 0.61, // rad (35°): the yards braced up sharp, as far as the shrouds and stays let them
};

const N = SAIL.n;
const NN = N * N;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const lerp3 = (a, b, t, o = [0, 0, 0]) => {
  o[0] = a[0] + (b[0] - a[0]) * t;
  o[1] = a[1] + (b[1] - a[1]) * t;
  o[2] = a[2] + (b[2] - a[2]) * t;
  return o;
};
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Cn(α): the normal force coefficient of a sail at angle of attack α (rad, 0..π/2). */
export function normalCoef(alpha, kind = 'square') {
  return SAIL.cnMax[kind] * (1 - Math.exp(-Math.max(0, alpha) / SAIL.alpha0));
}

// ------------------------------------------------------------------ the rig's state

/**
 * The yards and sails as they stand: every yard's brace (rad about its mast, + swings its port arm
 * forward and its starboard arm aft: braced up for the wind on the port side; the lee braces
 * hauled aft), every sail's set (0 furled
 * .. 1 set), hoist (its yard, or its head up its stay), sheet (how far eased, m). Each moves to its
 * target at its rate (the crew hauling: src/ship/frigateSim.js brace, hoist, sheet, loose, furl).
 */
export function makeRig(L, { set = 1 } = {}) {
  const yards = {};
  for (const Y of Object.values(L.yards)) {
    const m = L.masts.find((q) => q.id === Y.mast);
    yards[Y.id] = { id: Y.id, def: Y, mastX: m.x, brace: 0, braceTarget: 0, braceRate: 0.1, y: Y.y };
  }
  const sails = {};
  for (const S of L.sails) {
    const kind = S.kind === 'square' ? 'square' : S.shape === 'gaff' ? 'gaff' : 'triangle';
    const Y = S.yard ? L.yards[S.yard] : null;
    const ease = kind === 'square' ? 0.06 : kind === 'gaff' ? 2.2 : 1.6;
    sails[S.id] = {
      id: S.id, def: S, kind, mast: S.mast, yard: S.yard ?? null, below: S.below ?? null,
      // (a topsail's and a topgallant's yards are lowered to the cap with them furled; a course's yard stays up)
      hoists: kind === 'triangle' || (Y && Y.lowered !== Y.y),
      set, setTarget: set, setRate: 1 / 25,
      hoist: set > 0 ? 1 : 0, hoistTarget: set > 0 ? 1 : 0, hoistRate: 1 / 30,
      ease, easeTarget: ease, easeRate: 0.4,
      cloth: null,
      // what the wind does to it now
      F: [0, 0, 0], M: [0, 0, 0], ce: centroid(S), q: 0, aoa: 0, luff: 0, backed: false, belly: 0, area: 0, drive: 0, side: 0,
      swing: 0, // the gaff and boom (the spanker): swung to leeward (rad, + to port)
    };
    if (!sails[S.id].hoists) sails[S.id].hoist = sails[S.id].hoistTarget = 1;
  }
  for (const s of Object.values(sails)) if (s.yard && s.hoists) yards[s.yard].y = yardHeight(yards[s.yard], s.hoist);
  return { yards, sails };
}

function centroid(S) {
  const c = Object.values(S.corners);
  return [0, 1, 2].map((k) => c.reduce((a, p) => a + p[k], 0) / c.length);
}

/** A yard's height hoisted `h` of the way from its lowered place up to its own. */
export function yardHeight(Y, h) {
  return Y.def.lowered + (Y.def.y - Y.def.lowered) * clamp(h, 0, 1);
}

/** A point of yard Y's (its rest place, in the layout) where the yard is now: braced round its mast, at its height. */
export function onYard(Y, p, o = [0, 0, 0]) {
  const c = Math.cos(Y.brace), s = Math.sin(Y.brace);
  const rx = p[0] - Y.mastX, rz = p[2];
  o[0] = Y.mastX + rx * c + rz * s;
  o[1] = p[1] + (Y.y - Y.def.y);
  o[2] = -rx * s + rz * c;
  return o;
}

/** The share of a sail spread to the wind (its set, its hoist): 0 furled, 1 all of it. */
export function spread(s) {
  return s.kind === 'triangle' ? Math.min(s.set, s.hoist) : s.set * (s.hoists ? 0.25 + 0.75 * s.hoist : 1);
}

// ------------------------------------------------------------------ where it is held

/**
 * A sail's edges now (yards, stays, sheets as they stand): the cloth's pinned nodes (pin: their
 * places), its clews' ropes ({ i, t: where the sheet leads, r: how far it lets the clew go }), its
 * rest lengths across (by row) and down (by column), and its four corners (a b along the head, c d
 * along the foot) for the flat panel.
 */
export function sailAnchors(s, rig, A = null) {
  A ??= { pin: new Float32Array(NN * 3), pinned: new Uint8Array(NN), ropes: [], restH: new Float32Array(N), restV: new Float32Array(N), a: [0, 0, 0], b: [0, 0, 0], c: [0, 0, 0], d: [0, 0, 0] };
  const C = s.def.corners;
  const sp = clamp(s.set, 0, 1);
  A.pinned.fill(0);
  A.ropes.length = 0;
  const setPin = (i, p) => {
    A.pinned[i] = 1;
    A.pin[i * 3] = p[0];
    A.pin[i * 3 + 1] = p[1];
    A.pin[i * 3 + 2] = p[2];
  };
  const t = [0, 0, 0];
  if (s.kind === 'square') {
    const Y = rig.yards[s.yard];
    const B = s.below ? rig.yards[s.below] : Y;
    onYard(Y, C.headL, A.a);
    onYard(Y, C.headR, A.b);
    // the clews: where their sheets hold them (on the yardarms below, or the course's out to the side), hauled up to the yard by the clewlines as it is furled
    const sheetL = onYard(B, C.footL);
    const sheetR = onYard(B, C.footR);
    const upL = lerp3(A.a, A.b, 0.22);
    const upR = lerp3(A.a, A.b, 0.78);
    upL[1] -= 0.6;
    upR[1] -= 0.6;
    lerp3(upL, sheetL, sp, A.c);
    lerp3(upR, sheetR, sp, A.d);
    for (let i = 0; i < N; i++) setPin(i, lerp3(A.a, A.b, i / (N - 1), t));
    A.ropes.push({ i: (N - 1) * N, t: A.c.slice(), r: 0.05 + s.ease * sp }, { i: (N - 1) * N + N - 1, t: A.d.slice(), r: 0.05 + s.ease * sp });
  } else if (s.kind === 'triangle') {
    const h = Math.min(s.hoist, 1);
    lerp3(C.tack, C.head, Math.max(0.08, h), A.a);
    A.b[0] = A.a[0];
    A.b[1] = A.a[1];
    A.b[2] = A.a[2];
    A.c[0] = C.tack[0];
    A.c[1] = C.tack[1];
    A.c[2] = C.tack[2];
    // (handed down the stay, the clew comes down and in with the head)
    lerp3(C.tack, C.clew, Math.max(0.08, h * sp), A.d);
    for (let i = 0; i < N; i++) setPin(i, A.a);
    for (let j = 1; j < N; j++) setPin(j * N, lerp3(A.a, A.c, j / (N - 1), t));
    A.ropes.push({ i: NN - 1, t: A.d.slice(), r: 0.1 + s.ease * sp });
  } else {
    // the spanker: the gaff swung to leeward with the boom (a little less: the vangs), brailed in to the mast
    const th = C.throat;
    const sw = s.swing * 0.8;
    const rot = (p, ang, o) => {
      const c = Math.cos(ang), sn = Math.sin(ang);
      const rx = p[0] - th[0], rz = p[2] - th[2];
      o[0] = th[0] + rx * c + rz * sn;
      o[1] = p[1];
      o[2] = th[2] - rx * sn + rz * c;
      return o;
    };
    const k = Math.max(0.12, sp);
    A.a[0] = th[0];
    A.a[1] = th[1];
    A.a[2] = th[2];
    rot(lerp3(th, C.peak, k), sw, A.b);
    A.c[0] = C.tack[0];
    A.c[1] = C.tack[1];
    A.c[2] = C.tack[2];
    lerp3(C.tack, C.clew, k, A.d);
    for (let i = 0; i < N; i++) setPin(i, lerp3(A.a, A.b, i / (N - 1), t));
    for (let j = 1; j < N; j++) setPin(j * N, lerp3(A.a, A.c, j / (N - 1), t));
    A.ropes.push({ i: NN - 1, t: A.d.slice(), r: 0.1 + s.ease * sp });
  }
  A.side = s.kind !== 'square'; // (held along its luff too: tethered to it)
  // rest lengths: the edges' spans spread over the grid, cut a little full
  const [fh, fv] = SAIL.fullness;
  const top = [0, 0, 0], bot = [0, 0, 0];
  for (let j = 0; j < N; j++) {
    const v = j / (N - 1);
    const w = lerp(dist(A.a, A.b), dist(A.c, A.d), v);
    A.restH[j] = (w / (N - 1)) * (1 + fh);
  }
  for (let i = 0; i < N; i++) {
    const u = i / (N - 1);
    lerp3(A.a, A.b, u, top);
    lerp3(A.c, A.d, u, bot);
    A.restV[i] = (dist(top, bot) / (N - 1)) * (1 + fv);
  }
  return A;
}

// ------------------------------------------------------------------ the cloth

/** The constraints of the grid (once): [i, j, type, index] across (H, by row), down (V, by column), shear (S). */
const CONS = (() => {
  const out = [];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (i < N - 1) out.push([k, k + 1, 0, j]);
      if (j < N - 1) out.push([k, k + N, 1, i]);
      if (i < N - 1 && j < N - 1) {
        out.push([k, k + N + 1, 2, j * N + i]);
        out.push([k + 1, k + N, 2, j * N + i]);
      }
    }
  return out;
})();

/** A cloth laid flat between its edges, a little full to the side the wind is on. */
export function makeCloth(A, windDir = null) {
  const P = new Float32Array(NN * 3);
  const n = cross3(sub3(A.b, A.c), sub3(A.d, A.a));
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  let sg = 1;
  if (windDir) sg = Math.sign(n[0] * windDir[0] + n[1] * windDir[1] + n[2] * windDir[2]) || 1;
  const top = [0, 0, 0], bot = [0, 0, 0];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), v = j / (N - 1);
      lerp3(A.a, A.b, u, top);
      lerp3(A.c, A.d, u, bot);
      const k = (j * N + i) * 3;
      const b = 0.04 * Math.sin(Math.PI * u) * Math.sin(Math.PI * v) * dist(A.a, A.c) * sg;
      for (let q = 0; q < 3; q++) P[k + q] = top[q] + (bot[q] - top[q]) * v + (n[q] / l) * b;
    }
  return { P, Pp: P.slice(), F: new Float32Array(NN * 3), age: 0 };
}

const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const V = [0, 0, 0];
const Cc = [0, 0, 0];

/**
 * The wind on a sail's cloth (its panels' forces into the nodes, the sail's totals into s) and
 * the cloth moved by them for dt (sub-stepped). wind(p, out): the apparent wind at p (ship frame,
 * m/s); g: gravity in the ship's frame; t: the clock (its shaking).
 */
export function stepCloth(s, A, dt, wind, g, t) {
  const cl = s.cloth;
  const P = cl.P, Pp = cl.Pp, F = cl.F;
  const area0 = Math.max(1, quadArea(A));
  const mNode = (SAIL.canvas * area0) / NN;
  // (sub-steps of SAIL.sub, at most three a step: a long step, a coarser cloth)
  const n = Math.min(3, Math.max(1, Math.round(dt / SAIL.sub)));
  let left = dt;
  while (left > 1e-6) {
    const h = dt / n;
    left -= h;
    loadPanels(s, P, F, wind, t + (dt - left), true);
    const damp = SAIL.damp;
    for (let k = 0; k < NN; k++) {
      const o = k * 3;
      if (A.pinned[k]) {
        P[o] = Pp[o] = A.pin[o];
        P[o + 1] = Pp[o + 1] = A.pin[o + 1];
        P[o + 2] = Pp[o + 2] = A.pin[o + 2];
        continue;
      }
      for (let q = 0; q < 3; q++) {
        const vel = (P[o + q] - Pp[o + q]) * damp;
        Pp[o + q] = P[o + q];
        P[o + q] += vel + ((F[o + q] * SAIL.press) / mNode + g[q]) * h * h;
      }
    }
    relax(P, A);
  }
  cl.age += dt;
  measure(s, A, P, wind);
}

/** The constraints: the grid's lengths (stretch hard, compression soft: the cloth wrinkles), the clews on their ropes. */
function relax(P, A) {
  const rH = A.restH, rV = A.restV, pin = A.pinned;
  for (let it = 0; it < SAIL.iters; it++) {
    for (let c = 0; c < CONS.length; c++) {
      const C = CONS[c];
      const a = C[0], b = C[1];
      const wa = pin[a] ? 0 : 1, wb = pin[b] ? 0 : 1;
      if (wa + wb === 0) continue;
      let rest;
      if (C[2] === 0) rest = rH[C[3]];
      else if (C[2] === 1) rest = rV[C[3]];
      else {
        const j = (C[3] / N) | 0, i = C[3] % N;
        const hh = (rH[j] + rH[j + 1]) / 2, vv = (rV[i] + rV[i + 1]) / 2;
        rest = Math.sqrt(hh * hh + vv * vv);
      }
      const oa = a * 3, ob = b * 3;
      const dx = P[ob] - P[oa], dy = P[ob + 1] - P[oa + 1], dz = P[ob + 2] - P[oa + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l < 1e-9) continue;
      let diff = (l - rest) / l;
      if (diff < 0 && C[2] === 2) diff *= 0.25;
      const k = diff / (wa + wb);
      P[oa] += wa * k * dx;
      P[oa + 1] += wa * k * dy;
      P[oa + 2] += wa * k * dz;
      P[ob] -= wb * k * dx;
      P[ob + 1] -= wb * k * dy;
      P[ob + 2] -= wb * k * dz;
    }
    // (long-range tethers: no node farther from the edge it hangs from than the cloth between
    // them: the sail cannot stretch out of its cut however hard the wind and few the passes)
    for (let j = 1; j < N; j++)
      for (let i = 1; i < N; i++) {
        const k = j * N + i;
        if (pin[k]) continue;
        tether(P, k, i, rV[i] * j);
        if (A.side) tether(P, k, j * N, rH[j] * i);
      }
    // (a square sail's foot: no farther from either clew than the cloth along it)
    if (!A.side)
      for (let i = 1; i < N - 1; i++) {
        const k = (N - 1) * N + i;
        tether(P, k, (N - 1) * N, rH[N - 1] * i);
        tether(P, k, N * N - 1, rH[N - 1] * (N - 1 - i));
      }
    for (const R of A.ropes) {
      const o = R.i * 3;
      const dx = P[o] - R.t[0], dy = P[o + 1] - R.t[1], dz = P[o + 2] - R.t[2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l > R.r) {
        const k = R.r / l;
        P[o] = R.t[0] + dx * k;
        P[o + 1] = R.t[1] + dy * k;
        P[o + 2] = R.t[2] + dz * k;
      }
    }
  }
}

/** Node k no farther than len from node a (a pinned one). */
function tether(P, k, a, len) {
  const o = k * 3, q = a * 3;
  const dx = P[o] - P[q], dy = P[o + 1] - P[q + 1], dz = P[o + 2] - P[q + 2];
  const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (l <= len || l < 1e-9) return;
  const f = len / l;
  P[o] = P[q] + dx * f;
  P[o + 1] = P[q + 1] + dy * f;
  P[o + 2] = P[q + 2] + dz * f;
}

function quadArea(A) {
  const n = cross3(sub3(A.d, A.a), sub3(A.c, A.b));
  return Math.hypot(n[0], n[1], n[2]) / 2;
}

/**
 * The wind on each panel of the cloth (nodes P): its forces into F (a quarter to each corner node)
 * when `cloth`, and the sail's totals into s: F, M (about the frame's origin), centre of effort,
 * its mean angle of attack, how much of it shakes.
 */
function loadPanels(s, P, F, wind, t, cloth) {
  F.fill(0);
  let fx = 0, fy = 0, fz = 0, mx = 0, my = 0, mz = 0, cw = 0, cx = 0, cy = 0, cz = 0, aA = 0, aw = 0, luffA = 0, qA = 0, nx0 = 0, ny0 = 0, nz0 = 0;
  const kind = s.kind;
  const half = 0.5 * RHO_AIR;
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      const k00 = (j * N + i) * 3, k10 = k00 + 3, k01 = k00 + N * 3, k11 = k01 + 3;
      const d1x = P[k11] - P[k00], d1y = P[k11 + 1] - P[k00 + 1], d1z = P[k11 + 2] - P[k00 + 2];
      const d2x = P[k01] - P[k10], d2y = P[k01 + 1] - P[k10 + 1], d2z = P[k01 + 2] - P[k10 + 2];
      let nx = 0.5 * (d1y * d2z - d1z * d2y), ny = 0.5 * (d1z * d2x - d1x * d2z), nz = 0.5 * (d1x * d2y - d1y * d2x);
      const An = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (An < 1e-6) continue;
      nx /= An;
      ny /= An;
      nz /= An;
      Cc[0] = (P[k00] + P[k10] + P[k01] + P[k11]) / 4;
      Cc[1] = (P[k00 + 1] + P[k10 + 1] + P[k01 + 1] + P[k11 + 1]) / 4;
      Cc[2] = (P[k00 + 2] + P[k10 + 2] + P[k01 + 2] + P[k11 + 2]) / 4;
      wind(Cc, V);
      const w2 = V[0] * V[0] + V[1] * V[1] + V[2] * V[2];
      if (w2 < 1e-4) continue;
      const w = Math.sqrt(w2);
      const vn = (V[0] * nx + V[1] * ny + V[2] * nz) / w;
      const alpha = Math.asin(Math.min(1, Math.abs(vn)));
      const q = half * w2;
      const fn = q * An * normalCoef(alpha, kind) * Math.sign(vn);
      const ft = half * w * An * SAIL.ct;
      const px = fn * nx + ft * V[0], py = fn * ny + ft * V[1], pz = fn * nz + ft * V[2];
      fx += px;
      fy += py;
      fz += pz;
      mx += Cc[1] * pz - Cc[2] * py;
      my += Cc[2] * px - Cc[0] * pz;
      mz += Cc[0] * py - Cc[1] * px;
      const fm = Math.abs(fn) + 1e-9;
      nx0 += fn * nx;
      ny0 += fn * ny;
      nz0 += fn * nz;
      cw += fm;
      cx += Cc[0] * fm;
      cy += Cc[1] * fm;
      cz += Cc[2] * fm;
      aA += alpha * An;
      aw += An;
      qA += q * An;
      if (!cloth) continue;
      let ex = px, ey = py, ez = pz;
      // a panel the wind runs along shakes (luffing): a flutter across it
      if (alpha < SAIL.luff) {
        luffA += An;
        const ph = Math.sin(t * (9 + 0.35 * w) + i * 1.9 + j * 2.7) + 0.5 * Math.sin(t * 23 + i * 3.1 - j * 1.3);
        const f = q * An * SAIL.flutter * (1 - alpha / SAIL.luff) * ph;
        ex += f * nx;
        ey += f * ny;
        ez += f * nz;
      }
      for (const o of [k00, k10, k01, k11]) {
        F[o] += ex / 4;
        F[o + 1] += ey / 4;
        F[o + 2] += ez / 4;
      }
    }
  s.F[0] = fx;
  s.F[1] = fy;
  s.F[2] = fz;
  s.M[0] = mx;
  s.M[1] = my;
  s.M[2] = mz;
  if (cw > 0) {
    s.ce[0] = cx / cw;
    s.ce[1] = cy / cw;
    s.ce[2] = cz / cw;
  }
  s.area = aw;
  s.aoa = aw > 0 ? aA / aw : 0;
  s.q = aw > 0 ? qA / aw : 0;
  // (luffing: its panels at no angle to the wind, or pushed this way and that: a sail that shakes does not draw)
  if (cloth) s.luff = aw > 0 ? Math.max(luffA / aw, 1 - Math.hypot(nx0, ny0, nz0) / Math.max(cw, 1e-9)) : 0;
}

/** After a step: how far the cloth bellies out of the plane of its edges, downwind (m); aback or not. */
function measure(s, A, P, wind) {
  const n = cross3(sub3(A.b, A.c), sub3(A.d, A.a));
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  wind(s.ce, V);
  // (its normal: a square sail's + towards the bow, as it fills from aft (− aback); a fore-and-aft sail's to leeward)
  const sg = s.kind === 'square' ? Math.sign(n[0]) || 1 : Math.sign(n[0] * V[0] + n[1] * V[1] + n[2] * V[2]) || 1;
  const nn = [(sg * n[0]) / l, (sg * n[1]) / l, (sg * n[2]) / l];
  let best = 0;
  const top = [0, 0, 0], bot = [0, 0, 0], q = [0, 0, 0];
  // the cloth's depth out of the flat sail between its corners
  for (let j = 1; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      if (A.pinned[k]) continue;
      lerp3(A.a, A.b, i / (N - 1), top);
      lerp3(A.c, A.d, i / (N - 1), bot);
      lerp3(top, bot, j / (N - 1), q);
      const d = (P[k * 3] - q[0]) * nn[0] + (P[k * 3 + 1] - q[1]) * nn[1] + (P[k * 3 + 2] - q[2]) * nn[2];
      if (Math.abs(d) > Math.abs(best)) best = d;
    }
  s.belly = best;
  finish(s);
}

function finish(s) {
  s.drive = s.F[0];
  s.side = s.F[2];
  const f = Math.hypot(s.F[0], s.F[2]);
  s.backed = s.kind === 'square' && f > 50 && s.F[0] < -0.15 * f;
}

// ------------------------------------------------------------------ far off: one flat panel

/**
 * The sail as one flat panel between its corners (far from the camera, or no cloth): the same law
 * on it as on a panel of cloth. A jib, a staysail, the spanker swings to leeward about its luff as
 * far as its sheet lets it (it weathercocks: it only fills once the wind is farther round than
 * that).
 */
export function flatSail(s, A, wind, ease = s.ease) {
  const ar = quadArea(A);
  s.area = ar;
  if (ar < 0.5) return zero(s);
  const c = [(A.a[0] + A.b[0] + A.c[0] + A.d[0]) / 4, (A.a[1] + A.b[1] + A.c[1] + A.d[1]) / 4, (A.a[2] + A.b[2] + A.c[2] + A.d[2]) / 4];
  wind(c, V);
  const w2 = V[0] * V[0] + V[1] * V[1] + V[2] * V[2];
  if (w2 < 1e-4) return zero(s);
  let n;
  let alpha;
  let q = 0.5 * RHO_AIR * w2;
  if (s.kind === 'square') {
    n = cross3(sub3(A.b, A.c), sub3(A.d, A.a));
    const l = Math.hypot(n[0], n[1], n[2]);
    n = n.map((x) => x / l);
    const vn = (V[0] * n[0] + V[1] * n[1] + V[2] * n[2]) / Math.sqrt(w2);
    alpha = Math.asin(Math.min(1, Math.abs(vn)));
    if (vn < 0) n = n.map((x) => -x);
  } else {
    // about its luff (tack to head): the wind across it, the sail streaming within its sheet's swing
    const e = sub3(A.a, A.c);
    const el = Math.hypot(e[0], e[1], e[2]);
    for (let k = 0; k < 3; k++) e[k] /= el;
    const vd = V[0] * e[0] + V[1] * e[1] + V[2] * e[2];
    const Vp = [V[0] - vd * e[0], V[1] - vd * e[1], V[2] - vd * e[2]];
    const vp = Math.hypot(Vp[0], Vp[1], Vp[2]);
    if (vp < 1e-3) return zero(s);
    const ch = sub3(A.d, A.c);
    const cd = ch[0] * e[0] + ch[1] * e[1] + ch[2] * e[2];
    for (let k = 0; k < 3; k++) ch[k] -= cd * e[k];
    const cl = Math.hypot(ch[0], ch[1], ch[2]) || 1;
    for (let k = 0; k < 3; k++) ch[k] /= cl;
    // the angle from the chord (aft along the centreline) round to where the wind goes
    const side = cross3(e, ch);
    const ang = Math.atan2(Vp[0] * side[0] + Vp[1] * side[1] + Vp[2] * side[2], Vp[0] * ch[0] + Vp[1] * ch[1] + Vp[2] * ch[2]);
    const swingMax = Math.atan2(ease, cl * 0.9);
    alpha = Math.max(0, Math.abs(ang) - swingMax);
    if (alpha > Math.PI / 2) alpha = Math.PI - alpha;
    const sg = Math.sign(ang) || 1;
    const sw = sg * Math.min(Math.abs(ang), swingMax);
    // the chord swung, its normal to leeward
    const chs = ch.map((x, k) => x * Math.cos(sw) + side[k] * Math.sin(sw));
    n = cross3(e, chs).map((x) => x * sg);
    q = 0.5 * RHO_AIR * vp * vp;
    s.swing = sg * Math.min(Math.abs(ang), swingMax) * Math.sign(e[1] || 1);
  }
  const fn = q * ar * normalCoef(alpha, s.kind);
  const w = Math.sqrt(w2);
  const ft = 0.5 * RHO_AIR * w * ar * SAIL.ct;
  s.F[0] = fn * n[0] + ft * V[0];
  s.F[1] = fn * n[1] + ft * V[1];
  s.F[2] = fn * n[2] + ft * V[2];
  s.ce[0] = c[0];
  s.ce[1] = c[1];
  s.ce[2] = c[2];
  s.M[0] = c[1] * s.F[2] - c[2] * s.F[1];
  s.M[1] = c[2] * s.F[0] - c[0] * s.F[2];
  s.M[2] = c[0] * s.F[1] - c[1] * s.F[0];
  s.aoa = alpha;
  s.q = q;
  s.luff = alpha < SAIL.luff ? 1 - alpha / SAIL.luff : 0;
  s.belly = 0;
  finish(s);
  return s;
}

function zero(s) {
  s.F[0] = s.F[1] = s.F[2] = 0;
  s.M[0] = s.M[1] = s.M[2] = 0;
  s.aoa = 0;
  s.q = 0;
  s.luff = 0;
  s.belly = 0;
  s.drive = s.side = 0;
  s.backed = false;
  return s;
}

/**
 * One step of a sail: its edges where the rig has them now, then the wind on it: cloth (near) or
 * a flat panel (far). Furled: nothing. Returns s.
 */
export function stepSail(s, rig, dt, wind, g, t, near) {
  s.anchors = sailAnchors(s, rig, s.anchors);
  const A = s.anchors;
  if (spread(s) < 0.03) {
    s.cloth = null;
    s.area = 0;
    return zero(s);
  }
  if (!near) {
    s.cloth = null;
    return flatSail(s, A, wind);
  }
  if (!s.cloth) {
    wind(s.ce, V);
    s.cloth = makeCloth(A, V);
    s.clothAcc = SAIL.sub;
  }
  // (the cloth moves at most SAIL.sub's rate: at 60 frames a second, every other frame; its forces held between)
  s.clothAcc = (s.clothAcc ?? 0) + dt;
  if (s.clothAcc < SAIL.sub - 1e-6) return s;
  stepCloth(s, A, s.clothAcc, wind, g, t);
  s.clothAcc = 0;
  // the spanker's gaff and boom follow its clew to leeward
  if (s.kind === 'gaff') {
    const P = s.cloth.P;
    const k = (NN - 1) * 3;
    const C = s.def.corners;
    s.swing = Math.atan2(P[k + 2] - C.tack[2], -(P[k] - C.tack[0]));
  } else if (s.kind === 'triangle') {
    const P = s.cloth.P;
    const k = (NN - 1) * 3;
    s.swing = Math.atan2(P[k + 2] - A.c[2], -(P[k] - A.c[0]));
  }
  return s;
}

/** A node of a sail's cloth (i across from the luff / port yardarm, j down from the head), or its flat place. */
export function clothNode(s, i, j, o = [0, 0, 0]) {
  const k = (j * N + i) * 3;
  if (s.cloth) {
    o[0] = s.cloth.P[k];
    o[1] = s.cloth.P[k + 1];
    o[2] = s.cloth.P[k + 2];
    return o;
  }
  const A = s.anchors;
  if (!A) return null;
  const u = i / (N - 1), v = j / (N - 1);
  const top = lerp3(A.a, A.b, u);
  const bot = lerp3(A.c, A.d, u);
  return lerp3(top, bot, v, o);
}

/**
 * The sail's surface resampled onto another grid (nu × nv, row-major from the head: the drawing's,
 * render/frigate.js sailGrid): bilinear over the cloth's nodes (far: a gentle belly over the flat
 * panel, to leeward). Into out (Float32Array nu·nv·3).
 */
export function resampleSail(s, nu, nv, out) {
  const A = s.anchors;
  const P = s.cloth?.P ?? null;
  const tmp = [0, 0, 0], a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], d = [0, 0, 0];
  let nrm = null;
  if (!P && A) {
    nrm = cross3(sub3(A.b, A.c), sub3(A.d, A.a));
    const l = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
    const sg = s.F[0] * nrm[0] + s.F[1] * nrm[1] + s.F[2] * nrm[2] >= 0 ? 1 : -1;
    nrm = nrm.map((x) => (x / l) * sg);
  }
  const depth = A ? 0.08 * Math.min(1, Math.hypot(s.F[0], s.F[2]) / Math.max(1, s.q * s.area * 0.8)) * Math.max(dist(A.a, A.b), dist(A.c, A.d)) : 0;
  for (let jj = 0; jj < nv; jj++)
    for (let ii = 0; ii < nu; ii++) {
      const o = (jj * nu + ii) * 3;
      const u = ii / (nu - 1), v = jj / (nv - 1);
      if (P) {
        const x = u * (N - 1), y = v * (N - 1);
        const i0 = Math.min(N - 2, Math.floor(x)), j0 = Math.min(N - 2, Math.floor(y));
        const fu = x - i0, fv = y - j0;
        node(P, i0, j0, a);
        node(P, i0 + 1, j0, b);
        node(P, i0, j0 + 1, c);
        node(P, i0 + 1, j0 + 1, d);
        for (let q = 0; q < 3; q++) out[o + q] = (a[q] * (1 - fu) + b[q] * fu) * (1 - fv) + (c[q] * (1 - fu) + d[q] * fu) * fv;
      } else if (A) {
        lerp3(A.a, A.b, u, a);
        lerp3(A.c, A.d, u, b);
        lerp3(a, b, v, tmp);
        const bell = depth * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12));
        for (let q = 0; q < 3; q++) out[o + q] = tmp[q] + nrm[q] * bell;
      }
    }
  return out;
}

function node(P, i, j, o) {
  const k = (j * N + i) * 3;
  o[0] = P[k];
  o[1] = P[k + 1];
  o[2] = P[k + 2];
  return o;
}

/** The brace a square-rigger's yards want for the apparent wind from `gamma` rad off the bow (+ from starboard): a sailor's rule (the lee yardarms hauled aft: sharp up close-hauled, square before the wind). */
export function braceFor(gamma) {
  const g = Math.abs(gamma);
  const deg = (g * 180) / Math.PI;
  const b = clamp(((180 - deg) * 0.44 * Math.PI) / 180, 0, SAIL.braceMax);
  return -Math.sign(gamma || 1) * b;
}
