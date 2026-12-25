/**
 * The frigate's sails in the wind (its layout: src/vehicles/ship/frigateLayout.js; the ship that carries
 * them: src/vehicles/ship/frigateSim.js). Everything here is in the ship's frame (x forward, y up from the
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
 * The force on the ship is the sailing model's: the sail as one flat panel at its corners
 * (flatSail), the same whether its cloth is simulated or not, × what is left of it (torn, its lines
 * gone: src/vehicles/ship/frigateSim.js).
 *
 * Its cloth is a net of the one line simulation (sim/lines.js makeCloth, PLAN3 FG: no solver of
 * its own), a grid of points in the ship's frame (8 × 8 on the low tiers, finer on the better ones:
 * src/files/rules/sailNet.json, FEAT-100; gridOf): its edges pinned where they are held,
 * each clew tethered to where its sheet leads it (no farther than the sheet is eased), its lengths
 * the sail's cut as it is spread now (clewed up, reefed, handed down: shorter), gravity given in
 * her frame (she heels), and the wind as an outer force on every point (net.force: the pressure on
 * each panel by its angle, loadNet): so it bellies out to leeward, shakes where the wind runs
 * along it (luffing: head to wind), flogs with a sheet gone and is pressed back against the mast
 * when the wind is on its fore side (aback). And as any cloth of that solver: a round holes it
 * (shotThroughSails), a blade slits it (bladeThroughSails), its threads part past their strength
 * (a weak or a holed sail in a gale: s.torn, it drives less), wet it is heavier (s.wet). A hole
 * or a slit widens under the wind's load thread by thread from its ends (PLAN3 GD: the solver's tear
 * fronts, sim/lines.js tearFront), faster in a gale and in wet, old or burning canvas, stopped by its
 * reef bands and bolt ropes, slowed by its seams (and a gale's gust splits a sound one where it bellies most;
 * shot, a ram's jib boom, the kraken's arms tear it where they press: FEAT-201, sim/rigForceSinks.js rigTear,
 * gustTear, shotThroughSail, sparThroughSails, limbOnSails); torn right across it blows out (s.blownOut: the
 * rags flog, what no longer hangs between its head and its clews draws nothing: s.rent). By
 * distance (stepSail's lod): simulated near, laid as it fills and swayed by the drawing farther
 * off, no net far off.
 *
 * The wind on a panel: the apparent wind V (the true wind at its height, less the ship's motion
 * there) at an angle of attack α to the panel (sin α = |V·n|/|V|) presses on it with the normal
 * force ½·ρ·|V|²·A·Cn(α) along its normal (towards where the wind goes): Cn rises steeply over the
 * first ~15° (a cambered sail's lift) and levels off at ~1.3 (a flat plate square to the wind: a
 * square sail running free), and a little skin friction along V. Summed over the panels it is the
 * sail's force and moment, and its centre of effort; its share at the edges loads the rigging
 * (src/vehicles/ship/rigging.js).
 */

import { makeCloth, setPin, stepNet, part, cellWhole, clothHit, roundThroughLines, sweepCut, seamCloth, clothHeld, CLOTHS } from '../../sim/lines.js';
import { contactAt, contactRim } from '../../sim/rigForces.js';
import { rigTear } from '../../sim/rigForceSinks.js';
import { tuned } from '../../rig/rigTuning.js';
import { halfBreadth, stemX, sternX, DECK_Y, BREAKS } from './frigateLayout.js';
import NET_RULES from '../../files/rules/sailNet.json' with { type: 'json' };

export const RHO_AIR = 1.2;

// its numbers: public/examples/rigs/frigate.rig.json, rig frigate's tuning 'sail.*' (PLAN3 HH, FEAT-206; live: the Rig workbench's Tuning)
export const SAIL = tuned('frigate#frigate', {}, { group: 'sail' });

// its net's size by the quality tier (FEAT-100): src/files/rules/sailNet.json
export const SAIL_NET = NET_RULES;
const NONE = { grid: SAIL.n, points: NET_RULES.none.points };
/** The tier's { grid, points } (world.lineTier; none set: node, the tests: the rig file's sail.n, 8 × 8 as it was). */
export const sailNetTier = (tier) => NET_RULES.tiers[tier] ?? NONE;
/** A sail's grid (points along each edge of its cloth): its net's, else the one it is to have (s.gridWant: its ship's tier). */
export const gridOf = (s) => s.net?.cols ?? (s.grid ??= s.gridWant ?? NONE.grid);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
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
 * target at its rate (the crew hauling: src/vehicles/ship/frigateSim.js brace, hoist, sheet, loose, furl).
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
      cloth: null, // { P: its net's points } while it has one (net: sim/lines.js)
      net: null,
      lod: 'still',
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
 * places), its clews' ropes ({ i, t: where the sheet leads, r: how far it lets the clew go }), and
 * its four corners (a b along the head, c d along the foot) for the flat panel and the net's cut.
 */
export function sailAnchors(s, rig, A = null) {
  // (A.n: its grid, the sail's: a sail made again at another tier's grid has its anchors made again too)
  const N = gridOf(s), NN = N * N;
  if (A && A.n !== N) A = null;
  A ??= { n: N, pin: new Float32Array(NN * 3), pinned: new Uint8Array(NN), ropes: [], a: [0, 0, 0], b: [0, 0, 0], c: [0, 0, 0], d: [0, 0, 0] };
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
  A.side = s.kind !== 'square'; // (held along its luff too)
  return A;
}

// ------------------------------------------------------------------ the cloth: a net of the one line simulation

const hash = (k) => {
  let x = (k * 2654435761) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 2246822519) >>> 0;
  x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
};
const seedOf = (id) => {
  let h = 7;
  for (let k = 0; k < id.length; k++) h = (h * 31 + id.charCodeAt(k)) >>> 0;
  return h % 9973;
};
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const V = [0, 0, 0];
const Cc = [0, 0, 0];

/**
 * A sail's net (sim/lines.js makeCloth: the one solver's cloth, N × N points in the ship's frame):
 * laid as it fills (fillSail), its edges pinned where they are held, its clews tethered to where
 * their sheets lead, its lengths the sail's cut (shapeNet). net.force: the wind on it (loadNet);
 * net.look: its drawing (render/hangingCloth.js 'sail').
 */
export function makeSailNet(s, A) {
  // (its grid: its anchors', made at the sail's: gridOf)
  const N = A.n, NN = N * N;
  s.grid = N;
  // (touch: its mast, its yards and her hull push it back, sailColliders)
  const net = makeCloth({ material: 'sailcloth', width: N - 1, height: N - 1, spacing: 1, touch: true, sub: 3, damp: SAIL.netDamp, name: `the ${s.id}`, owner: s });
  net.sail = s.id;
  net.look = { kind: 'sail', sail: s.kind, reefs: s.kind === 'square' ? (s.def.reefs ?? (s.below ? 3 : 2)) : s.kind === 'gaff' ? 2 : 0, seed: seedOf(s.id) };
  net.force = new Float64Array(NN * 3);
  net.tether = new Float64Array(NN).fill(Infinity);
  net.home = new Float64Array(NN * 3);
  net.swayK = 6; // (a sail's sway, not a curtain's: render/hangingCloth.js)
  net.pins.clear();
  for (let k = 0; k < NN; k++) if (A.pinned[k]) setPin(net, k, [A.pin[k * 3], A.pin[k * 3 + 1], A.pin[k * 3 + 2]], { kind: 'lacing' });
  fillSail(s, A, net.x);
  net.px.set(net.x);
  net.rest0.set(net.x);
  net._key = '';
  // (the order its cloth splits in when it is torn: seams from the foot up, then across: tearTo)
  const seed = seedOf(s.id);
  const order = [];
  for (let i = 0; i < N - 1; i++) for (let j = 1; j < N; j++) order.push([i + j * (N - 1), hash(seed + i * 131) * 4 + (N - 1 - j) / N + hash(seed + i * 17 + j * 71) * 0.6]);
  for (let i = 0; i < N; i++) for (let j = 0; j < N - 1; j++) order.push([net.downStart + i + j * N, 2.2 + 3 * hash(seed + 977 + i * 29 + j * 53)]);
  order.sort((a, b) => a[1] - b[1]);
  net.tearOrder = order.map((o) => o[0]);
  net.tornTo = 0;
  // (where a tear stops: its bolt ropes round its edges, its reef bands across it, where they are drawn:
  // render/hangingCloth.js sailTexture; a tear across its cloths crosses a seam every ~0.6 m: slower)
  const L = net.look;
  net.reefRows = [];
  for (let r = 0; r < L.reefs; r++) net.reefRows.push(Math.round((L.sail === 'gaff' ? 0.86 - 0.12 * r : 0.15 + 0.12 * r) * (N - 1)));
  seamCloth(net, { rows: [0, N - 1, ...net.reefRows], cols: [0, N - 1], strength: 1 });
  for (let c = net.downStart; c < net.structEnd; c++) if (!net.tough[c]) net.tough[c] = SAIL.seams;
  return net;
}

/** The net's lengths, stiffness, strength and weight as the sail is spread now (its edges' spans over the grid, cut a little full). */
function shapeNet(s, net, A) {
  const key = `${dist(A.a, A.b).toFixed(2)}|${dist(A.c, A.d).toFixed(2)}|${dist(A.a, A.c).toFixed(2)}|${dist(A.b, A.d).toFixed(2)}|${s.strength ?? 1}`;
  if (net._key === key) return;
  net._key = key;
  const N = net.cols, NN = N * N;
  const M = CLOTHS.sailcloth;
  const area = Math.max(1, quadArea(A));
  // (a thread's share of the cloth: the sail's mean cell)
  const cell = Math.sqrt(area) / (N - 1);
  const str = M.strength * SAIL.sewn * (s.strength ?? 1) * SAIL.press * cell;
  net.dx = Math.max(0.05, (dist(A.a, A.b) + dist(A.c, A.d)) / 2 / (N - 1));
  net.dy = Math.max(0.05, (dist(A.a, A.c) + dist(A.b, A.d)) / 2 / (N - 1));
  // the flat sail between its corners: every thread's length there (a jib's cells are not square: its diagonals as they lie), cut a little full
  const X = (net._flat ??= new Float64Array(NN * 3));
  const top = [0, 0, 0], bot = [0, 0, 0], p = [0, 0, 0];
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      lerp3(A.a, A.b, i / (N - 1), top);
      lerp3(A.c, A.d, i / (N - 1), bot);
      lerp3(top, bot, j / (N - 1), p);
      X.set(p, (j * N + i) * 3);
    }
  const len = (a, b) => Math.hypot(X[a * 3] - X[b * 3], X[a * 3 + 1] - X[b * 3 + 1], X[a * 3 + 2] - X[b * 3 + 2]);
  const [fh, fv] = SAIL.fullness;
  const fd = (fh + fv) / 2;
  let c = 0;
  // across (by row), down (by column), the diagonals, the bending pairs: as makeCloth numbers them
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N - 1; i++, c++) {
      const k = j * N + i;
      net.rest[c] = len(k, k + 1) * (1 + fh);
      net.comp[c] = Math.max(net.rest[c], 0.02) / (M.stretch * cell);
      // (the head and the foot: their bolt ropes; a reef band: its doubled strip)
      net.strength[c] = str * (j === 0 || j === N - 1 ? SAIL.boltRope : net.reefRows?.includes(j) ? SAIL.band : 1);
    }
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N; i++, c++) {
      const k = j * N + i;
      net.rest[c] = len(k, k + N) * (1 + fv);
      net.comp[c] = Math.max(net.rest[c], 0.02) / (M.stretch * cell);
      net.strength[c] = str * (i === 0 || i === N - 1 ? SAIL.boltRope : 1);
    }
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      const k = j * N + i;
      for (let q = 0; q < 2; q++, c++) {
        net.rest[c] = (q ? len(k + 1, k + N) : len(k, k + N + 1)) * (1 + fd);
        net.comp[c] = (10 * Math.max(net.rest[c], 0.02)) / (M.stretch * cell);
        net.strength[c] = str * 0.7;
      }
    }
  for (let j = 0; j < N; j++) for (let i = 0; i < N - 2; i++, c++) net.rest[c] = len(j * N + i, j * N + i + 2) * 0.6;
  for (let j = 0; j < N - 2; j++) for (let i = 0; i < N; i++, c++) net.rest[c] = len(j * N + i, (j + 2) * N + i) * 0.6;
  // its weight: the canvas with its bolt ropes and reef bands, shared over the points
  const mNode = (SAIL.canvas * area) / NN;
  for (let k = 0; k < NN; k++) net.w0[k] = 1 / mNode;
}

/** The net held where the rig has it now: its pinned edges, its clews within their sheets' reach, its cut; wet as the sail is. */
function holdNet(s, net, A) {
  for (const [k, P] of net.pins) {
    const o = k * 3;
    P.at[0] = A.pin[o];
    P.at[1] = A.pin[o + 1];
    P.at[2] = A.pin[o + 2];
  }
  net.tether.fill(Infinity);
  // (a sheet or a tack parted: the clew flies, the sail flogs: src/vehicles/ship/parts.js)
  if (!s.flogging)
    for (const R of A.ropes) {
      net.tether[R.i] = R.r;
      net.home[R.i * 3] = R.t[0];
      net.home[R.i * 3 + 1] = R.t[1];
      net.home[R.i * 3 + 2] = R.t[2];
    }
  shapeNet(s, net, A);
  if ((s.wet ?? 0) > 0 || net.wetNow != null) net.wetNow = s.wet ?? 0;
  // (burning: its canvas weaker as it chars, a tear runs the faster; sim/lines.js strengthLeft)
  net.weak = Math.min(0.9, (s.burn ?? 0) * SAIL.burnWeak);
}

/**
 * The sail as it fills, with no simulation (into x, N × N × 3): between its edges, bellied to
 * leeward by how hard it draws (aback: the other way); a jib's, a staysail's, the spanker's leech
 * swung out as far as its sheet lets it. The swaying sails' shape (mid distance) and the laid
 * shape of a new net.
 */
export function fillSail(s, A, x) {
  let nrm = cross3(sub3(A.b, A.c), sub3(A.d, A.a));
  const l = Math.hypot(nrm[0], nrm[1], nrm[2]) || 1;
  const sg = s.F[0] * nrm[0] + s.F[1] * nrm[1] + s.F[2] * nrm[2] >= 0 ? 1 : -1;
  nrm = nrm.map((q) => (q / l) * sg);
  const full = Math.min(1, Math.hypot(s.F[0], s.F[2]) / Math.max(1, s.q * s.area * 0.8));
  const depth = (0.03 + 0.07 * full) * Math.max(dist(A.a, A.b), dist(A.c, A.d));
  const top = [0, 0, 0], bot = [0, 0, 0];
  const N = A.n;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const u = i / (N - 1), v = j / (N - 1);
      lerp3(A.a, A.b, u, top);
      lerp3(A.c, A.d, u, bot);
      const k = (j * N + i) * 3;
      if (A.pinned[k / 3]) {
        x[k] = A.pin[k];
        x[k + 1] = A.pin[k + 1];
        x[k + 2] = A.pin[k + 2];
        continue;
      }
      const bell = depth * Math.sin(Math.PI * u) * Math.sin(Math.PI * Math.min(1, v * 0.85 + 0.12));
      for (let q = 0; q < 3; q++) x[k + q] = top[q] + (bot[q] - top[q]) * v + nrm[q] * bell;
    }
  return x;
}

function quadArea(A) {
  const n = cross3(sub3(A.d, A.a), sub3(A.c, A.b));
  return Math.hypot(n[0], n[1], n[2]) / 2;
}

/**
 * The wind on each panel of a sail's net into net.force (N a point: a quarter of a panel's to each
 * of its corners, × SAIL.press): the apparent wind at the panel pressing along its normal by its
 * angle (Cn(α)), a little friction along it, and where it runs along the cloth (α under SAIL.luff)
 * a flutter across it: the sail shakes. A panel cut or torn open catches nothing. → the share of
 * the sail shaking (s.shake).
 */
function loadNet(s, net, wind, t) {
  const P = net.x, F = net.force;
  F.fill(0);
  const kind = s.kind;
  const half = 0.5 * RHO_AIR;
  let aw = 0, luffA = 0;
  const rent = net.torn > 0;
  // (blown out: the pieces no longer held between its head and its clews flog: PLAN3 GD)
  const spans = s.blownOut ? net._held?.spans : null;
  const N = net.cols;
  for (let j = 0; j < N - 1; j++)
    for (let i = 0; i < N - 1; i++) {
      if (rent && !cellWhole(net, i, j)) continue;
      const flog = spans ? !spans[i + j * (N - 1)] : false;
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
      const fn = q * An * normalCoef(alpha, kind) * Math.sign(vn) * (flog ? SAIL.flogs : 1);
      const ft = half * w * An * SAIL.ct;
      let ex = fn * nx + ft * V[0], ey = fn * ny + ft * V[1], ez = fn * nz + ft * V[2];
      aw += An;
      // a panel the wind runs along shakes (luffing): a flutter across it
      if (alpha < SAIL.luff || flog) {
        luffA += An;
        const ph = Math.sin(t * (9 + 0.35 * w) + i * 1.9 + j * 2.7) + 0.5 * Math.sin(t * 23 + i * 3.1 - j * 1.3);
        const f = q * An * SAIL.flutter * (flog ? 1.5 : 1 - alpha / SAIL.luff) * ph;
        ex += f * nx;
        ey += f * ny;
        ez += f * nz;
      }
      ex *= SAIL.press / 4;
      ey *= SAIL.press / 4;
      ez *= SAIL.press / 4;
      F[k00] += ex;
      F[k00 + 1] += ey;
      F[k00 + 2] += ez;
      F[k10] += ex;
      F[k10 + 1] += ey;
      F[k10 + 2] += ez;
      F[k01] += ex;
      F[k01 + 1] += ey;
      F[k01 + 2] += ez;
      F[k11] += ex;
      F[k11 + 1] += ey;
      F[k11 + 2] += ez;
    }
  s.shake = aw > 0 ? luffA / aw : 0;
}

// (floor: a piece torn right off falls to the sea, under her waterline: out of sight; capsules, boxes: her rig
// and her hull as the cloth meets them, sailColliders)
const NET_ENV = { gv: null, windOn: false, t: 0, floor: -3, capsules: [], boxes: [] };

/**
 * What her sails' cloth meets (her frame; FEAT-241): her masts' pieces and her yards as braced now (capsules: a
 * sail pressed aback lies against its mast, it does not pass through it), and her hull to her decks (upright
 * boxes, 3 m along her: a torn piece falls on her deck or down her side, not through her). Set for her sails'
 * nets before they are stepped (src/vehicles/ship/frigateSim.js). → the colliders.
 */
export function sailColliders(ship) {
  const L = ship.L, lost = ship.mastLost ?? {};
  const C = (ship._sailCaps ??= []);
  let n = 0;
  const cap = (ax, ay, az, bx, by, bz, r) => {
    const c = (C[n++] ??= { a: [0, 0, 0], b: [0, 0, 0], r: 0, m: 0 });
    c.a[0] = ax, c.a[1] = ay, c.a[2] = az, c.b[0] = bx, c.b[1] = by, c.b[2] = bz, c.r = r;
  };
  for (const m of L?.masts ?? []) if (!lost[m.id]) for (const pt of m.parts) cap(pt.a[0], pt.a[1], pt.a[2], pt.b[0], pt.b[1], pt.b[2], pt.r0);
  for (const Y of Object.values(L?.yards ?? {})) {
    if (lost[Y.mast]) continue;
    const st = ship.yards?.[Y.id];
    const br = st?.brace ?? 0, y = st?.y ?? Y.y, h = Y.length / 2;
    cap(Y.x - Math.sin(br) * h, y, -Math.cos(br) * h, Y.x + Math.sin(br) * h, y, Math.cos(br) * h, Y.radius);
  }
  C.length = n;
  NET_ENV.capsules = C;
  NET_ENV.boxes = HULL_BOXES();
  return NET_ENV;
}
let _hull = null;
const HULL_BOXES = () =>
  (_hull ??= (() => {
    const out = [], x0 = sternX(DECK_Y.upper), x1 = stemX(DECK_Y.upper), bottom = -2;
    for (let x = x0; x < x1 - 0.5; x += 3) {
      const xm = Math.min(x + 1.5, (x + x1) / 2), along = Math.min(1.5, (x1 - x) / 2);
      const deck = xm < BREAKS.quarterdeck || xm > BREAKS.forecastle ? DECK_Y.quarterdeck : DECK_Y.upper;
      const hb = halfBreadth(xm, deck);
      if (!(hb > 0.3)) continue;
      out.push({ c: [xm, (deck + bottom) / 2, 0], yaw: Math.PI / 2, half: [along, (deck - bottom) / 2, hb], m: 0 });
    }
    return out;
  })());

/**
 * A sail's net stepped for dt: held where the rig has it, the wind on its panels, the one solver's
 * step (sim/lines.js stepNet: gravity in the ship's frame, g; `sub` small steps), then what the
 * step did to it: threads parted under the load (a weak or a holed sail in a gale) are the sail
 * torn (s.torn: it drives that much less). wind(p, out): the apparent wind at p (ship frame).
 */
export function stepSailNet(s, A, dt, wind, g, t, sub = 3) {
  const net = s.net;
  net.sub = sub;
  net.asleep = false;
  loadNet(s, net, wind, t);
  NET_ENV.gv = g;
  NET_ENV.t = t;
  stepNet(net, dt, NET_ENV);
  if (net.events.length) {
    for (const e of net.events) if (e.type === 'clothTorn') s.rips = (s.rips ?? 0) + 1;
    net.events.length = 0;
  }
  tornOf(s, net);
  measure(s, A, net.x, wind);
}

/** What of the net's cloth has gone (its threads parted: cut, torn, burnt) as the sail's `torn`. */
function tornOf(s, net) {
  if (net._tv === net.version) return;
  net._tv = net.version;
  let gone = 0;
  const N = net.cols, B = net.broken, sh = net.structEnd, n1 = N - 1;
  const open = (i, j) => {
    if (i < 0 || j < 0 || i >= n1 || j >= n1) return;
    const q = sh + 2 * (i + j * n1);
    if (!B[q]) (B[q] = 1), (net.why[q] = 2);
    if (!B[q + 1]) (B[q + 1] = 1), (net.why[q + 1] = 2);
  };
  // (a thread gone: the cloth either side of it opens: its cells' diagonals go with it)
  for (let c = 0; c < net.structEnd; c++) {
    if (!B[c]) continue;
    gone++;
    if (c < net.downStart) {
      const i = c % n1, j = (c / n1) | 0;
      open(i, j - 1);
      open(i, j);
    } else {
      const k = c - net.downStart, i = k % N, j = (k / N) | 0;
      open(i - 1, j);
      open(i, j);
    }
  }
  net.gone = gone;
  const share = Math.min(0.9, gone / (net.tearOrder.length * SAIL.rags));
  if (share > (s.torn ?? 0) + 1e-9) s.torn = share;
  // (what of it still hangs between its head and its clews draws; the rest flogs: torn across, it blows out)
  const H = clothHeld(net);
  if (H && H.cells) {
    const draws = (H.spanned + SAIL.flogs * (H.whole - H.spanned)) / H.cells;
    s.rent = Math.max(0, Math.min(0.95, 1 - draws));
    if (H.across && !s.blownOut) {
      s.blownOut = true;
      s.rips = (s.rips ?? 0) + 1;
    }
  }
}

/**
 * The net as torn as the sail is (s.torn: shot through, split in a breeze, flogged to rags,
 * burning: src/vehicles/ship/damage.js, shipParts.js): its seams opened from the foot up, then across,
 * until that share of its threads is gone (burning: burnt away). A sail mended: its net made again.
 */
function tearTo(s, net) {
  const want = Math.round(Math.min(0.9, s.torn ?? 0) * net.tearOrder.length * SAIL.rags);
  tornOf(s, net);
  // (mended, src/vehicles/ship/damage.js repair: less torn than its net: → true, a new net)
  if ((net.gone ?? 0) >= want) return (net.gone ?? 0) > want + 3 && (s.torn ?? 0) < 0.89;
  const why = (s.burn ?? 0) > 0 ? 'fire' : 'load';
  let gone = net.gone ?? 0;
  for (const c of net.tearOrder) {
    if (gone >= want) break;
    if (net.broken[c]) continue;
    part(net, c, why);
    gone++;
  }
  net.events.length = 0;
  net._tv = -1;
  tornOf(s, net);
  net.tornTo = s.torn ?? 0;
  return false;
}

/**
 * Tear a sail by `share` more of its cloth (ENG-133: a shot through it, a blast, a breeze splitting
 * it, flogging, its fire): the threads of its net parted in its tear order (why: 'load', 'fire',
 * 'cut'), the net made if it has none (far off: coarse, not stepped, kept as the record), and its
 * torn read back from the net (tornOf): no torn of its own beside the cloth's. → s.torn.
 */
export function tearSail(s, share, why = 'load', rig = null) {
  if (!(share > 0)) return s.torn ?? 0;
  const net = sailNet(s, rig);
  if (!net) return s.torn ?? 0;
  // (what is owed of it in threads: a breeze splits it a little a step, a thread at a time)
  const L = net.tearOrder.length * SAIL.rags;
  s._owe = (s._owe ?? 0) + share * L;
  let k = Math.floor(s._owe);
  if (k <= 0) return s.torn ?? 0;
  s._owe -= k;
  tornOf(s, net);
  k = Math.min(k, Math.max(0, Math.round(0.9 * L) - (net.gone ?? 0)));
  for (const c of net.tearOrder) {
    if (k <= 0) break;
    if (net.broken[c]) continue;
    part(net, c, why);
    k--;
  }
  net.events.length = 0;
  net._tv = -1;
  tornOf(s, net);
  net.tornTo = s.torn ?? 0;
  return s.torn ?? 0;
}

/** The sail's net, made if it has none (far off: coarse, not stepped, the record of its damage), as torn as the sail is; null if it is gone (rig: its ship's, for a sail not stepped yet). */
export function sailNet(s, rig = null) {
  const A = s.anchors ?? (rig ? (s.anchors = sailAnchors(s, rig)) : null);
  if (!A || s.lost) return s.net ?? null;
  if (!s.net) {
    s.net = makeSailNet(s, A);
    s.cloth = { P: s.net.x, n: s.net.cols };
    s.clothAcc = SAIL.sub;
    s.lod = s.net.lod = 'still';
    tearTo(s, s.net);
  }
  return s.net;
}

/** The sail's torn read from its net now (its fire burning threads away): → s.torn. */
export function readTorn(s) {
  if (s.net) tornOf(s, s.net);
  return s.torn ?? 0;
}

// ------------------------------------------------------------------ what tears it (FEAT-201: sim/rigForceSinks.js rigTear)

/**
 * The line load (N/m) in a sail's cloth as the wind presses on it now: its pressure (the panel's force over its
 * area, flatSail: the sailing model's, whole) at the gust's peak (gust: × the wind's speed, sim/wind.js gustAt)
 * held by its belly's curve (a membrane's hoop load p·R: R the radius of a cloth cut SAIL.fullness fuller than
 * its span, over its shorter span as it is spread now: reefed, the shorter), × SAIL.gustPeak (how it fills
 * with a snap). A reefed sail's span is shorter: it bears less (why sailors reef in a gale).
 */
export function sailClothLoad(s, A = s.anchors, gust = 1) {
  if (!A || !(s.area > 0.5)) return 0;
  const p = Math.hypot(s.F[0], s.F[1], s.F[2]) / s.area;
  const w = (dist(A.a, A.b) + dist(A.c, A.d)) / 2, h = (dist(A.a, A.c) + dist(A.b, A.d)) / 2;
  const L = Math.min(w, h);
  // (a cloth a share f longer than its span sags b = L·√(3f/8) between its edges; its curve's radius L²/8b + b/2)
  const [fh, fv] = SAIL.fullness;
  const beta = Math.sqrt((3 * (fh + fv)) / 16);
  const R = L * (1 / (8 * beta) + beta / 2);
  return p * gust * gust * SAIL.gustPeak * R;
}

/** The node of a sail's net (or any cloth's) nearest the segment a → b within r: → { k, d, t } or null (qwen2.5-coder:7b's, reviewed). */
export function nodeNearSegment(x, n, a, b, r) {
  if (r < 0) return null;
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const ez = b[2] - a[2];
  const ll = ex * ex + ey * ey + ez * ez;
  let minDist = Infinity;
  let nearestNode = null;
  for (let k = 0; k < n; k++) {
    const dx = x[3 * k] - a[0];
    const dy = x[3 * k + 1] - a[1];
    const dz = x[3 * k + 2] - a[2];
    const dot = dx * ex + dy * ey + dz * ez;
    const t = ll > 0 ? Math.max(0, Math.min(1, dot / ll)) : 0;
    const closestX = a[0] + t * ex;
    const closestY = a[1] + t * ey;
    const closestZ = a[2] + t * ez;
    const dist = Math.sqrt((x[3 * k] - closestX) ** 2 + (x[3 * k + 1] - closestY) ** 2 + (x[3 * k + 2] - closestZ) ** 2);
    if (dist < minDist) {
      minDist = dist;
      nearestNode = { k, d: dist, t };
    }
  }
  return minDist <= r ? nearestNode : null;
}

let _limb = new Float64Array(96);
let _lay = new Float64Array(64 * 3);
const cellOf = (s) => Math.sqrt(Math.max(1, s.area || quadArea(s.anchors))) / (gridOf(s) - 1);
const nodeAt = (net, k) => [net.x[k * 3], net.x[k * 3 + 1], net.x[k * 3 + 2]];

/**
 * A contact pressing on a sail with F N at pos (its frame): sim/rigForceSinks.js rigTear on its net's threads
 * (made if it has none), its load over the sail's own cloth (SAIL.sewn, an old sail's s.strength: the net's
 * threads are the bare sailcloth's), what parted read as its torn. why: what did it (noted on the sail).
 * → rigTear's { q, strength, over, parted, held }, or null (no net).
 */
export function tearSailAt(s, rig, contact, F, pos, why = 'load', k = 1) {
  const net = sailNet(s, rig);
  if (!net || !(F > 0)) return null;
  const r = rigTear(net, contact, F / (SAIL.sewn * (s.strength ?? 1)), pos, { k });
  if (r.parted) {
    // (heard as the sail's rips; its torn read from its cloth; far off its net kept as the record)
    for (const e of net.events) if (e.type === 'clothTorn') s.rips = (s.rips ?? 0) + 1;
    net.events.length = 0;
    net._tv = -1;
    net._front = undefined;
    tornOf(s, net);
    net.tornTo = Math.max(net.tornTo ?? 0, s.torn ?? 0);
    s.tears = (s.tears ?? 0) + r.parted;
    s.tornBy = why;
  }
  return r;
}

/**
 * The gust's load on a sail set (sailClothLoad) against its cloth: over it, the threads at its middle (where it
 * bellies most) part (tearSailAt, 'gale'); from there the tear runs on by its own fronts near the eye, or by
 * src/vehicles/ship/parts.js's splitting far off. Not a stiff breeze's, not a reefed sail's (its span shorter).
 */
function gustTear(s, rig, A, gust) {
  if (gust == null) return null;
  const q = (s.clothLoad = sailClothLoad(s, A, gust));
  // (under its sound cloth's strength: a hole or a slit in it is its tear fronts' to run on, not this)
  if (q < CLOTHS.sailcloth.strength * SAIL.sewn * (s.strength ?? 1)) return null;
  const net = sailNet(s, rig);
  if (!net) return null;
  const c = cellOf(s);
  const N = net.cols, mid = (N >> 1) * N + (N >> 1);
  const r = (_gustC.size[0] = c / 2);
  return tearSailAt(s, rig, _gustC, q * 2 * Math.PI * r, nodeAt(net, mid), 'gale');
}
const _gustC = { shape: 'sphere', size: [0.5] };

/**
 * A ball's way a → b (her frame) through the sail it strikes (src/vehicles/ship/damage.js rigStruck): its contact
 * (round shot: a sphere of its calibre; chain or bar shot, ball.kind 'chain': SAIL.chainShot, a slit) pressed on the
 * cloth where it goes through (or its nearest node within a cell) with the force of it going through (m·v² over
 * its width: its momentum over the time it takes to pass). → tearSailAt's answer, or null (it missed the cloth).
 */
export function shotThroughSail(s, rig, a, b, ball) {
  if (!ball || s.lost) return null;
  const net = sailNet(s, rig);
  if (!net) return null;
  const c = ball.kind === 'chain' ? SAIL.chainShot : { shape: 'sphere', size: [(ball.d ?? 0.12) / 2] };
  const H = clothHit(net, a, b);
  const pos = H ? H.pos : (() => {
    const n = nodeNearSegment(net.x, net.n, a, b, cellOf(s));
    return n ? nodeAt(net, n.k) : null;
  })();
  if (!pos) return null;
  const v2 = ball.v ? ball.v[0] ** 2 + ball.v[1] ** 2 + ball.v[2] ** 2 : 0;
  const F = ((ball.m ?? 5) * v2) / Math.max(0.02, contactAt(c).width);
  return tearSailAt(s, rig, c, F, pos, ball.kind === 'chain' ? 'chain' : 'shot');
}

/**
 * Her bowsprit and jib boom driven into another ship's sails (a ram, a stem fouled in his side:
 * src/ai/commanders/naval.js): each spar (a sphere of its end's radius) pressed on the node of each of his
 * sails' cloth it reaches with F N. → the threads parted.
 */
export function sparThroughSails(from, to, F) {
  const S = from.L?.spars;
  if (!S || !(F > 0)) return 0;
  let parted = 0;
  for (const sp of [S.bowsprit, S.jibBoom]) {
    if (!sp) continue;
    const a = to.toShip(from.toWorld(sp.a)), b = to.toShip(from.toWorld(sp.b));
    for (const s of Object.values(to.sails)) {
      if (s.lost || spread(s) < 0.03) continue;
      // (nowhere near it: the spar's way past its middle farther than its size)
      if (nodeNearSegment(s.ce, 1, a, b, 14) === null) continue;
      const net = sailNet(s, to.rig);
      if (!net) continue;
      const n = nodeNearSegment(net.x, net.n, a, b, sp.r1 + cellOf(s) / 2);
      if (!n) continue;
      parted += tearSailAt(s, to.rig, { shape: 'sphere', size: [sp.r1] }, F, nodeAt(net, n.k), 'ram')?.parted ?? 0;
    }
  }
  return parted;
}

/**
 * A creature's limb on her sails (the kraken's arms: sim/kraken.js): its points (pts, the world's, n of them,
 * every `step`th tried) within r of a sail's cloth press on it with F N by its contact (at scale k). → parted.
 */
export function limbOnSails(ship, pts, n, r, contact, F, k = 1, step = 2) {
  if (!(F > 0)) return 0;
  let parted = 0, m = 0;
  // (its points in her frame, once; and only those over her deck within her rig's reach)
  const P = (_limb.length < n * 3 ? (_limb = new Float64Array(n * 3)) : _limb);
  const p = [0, 0, 0];
  for (let i = 0; i < n; i += step) {
    ship.toShip([pts[i * 3], pts[i * 3 + 1], pts[i * 3 + 2]], p);
    if (p[1] < 2 || Math.abs(p[0]) > 40 || Math.abs(p[2]) > 16) continue;
    P[m * 3] = p[0], P[m * 3 + 1] = p[1], P[m * 3 + 2] = p[2], m++;
  }
  if (!m) return 0;
  // (a sound sail's cloth holds what is under its strength: no net made, nothing looked for)
  const holds = F / contactRim(contact, k) < CLOTHS.sailcloth.strength;
  for (const s of Object.values(ship.sails)) {
    if (s.lost || spread(s) < 0.03 || !s.anchors || (holds && !s.net)) continue;
    const A = s.anchors, reach = r + cellOf(s) / 2;
    // (within its corners' reach of its middle)
    const R2 = (Math.max(dist(A.a, A.d), dist(A.b, A.c)) / 2 + reach + 2) ** 2;
    let x = null;
    for (let i = 0; i < m; i++) {
      const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      if ((q[0] - s.ce[0]) ** 2 + (q[1] - s.ce[1]) ** 2 + (q[2] - s.ce[2]) ** 2 > R2) continue;
      // (its cloth where it is: its net's, or laid as it fills, no net made for a look)
      x ??= s.net ? s.net.x : fillSail(s, A, _lay.length < A.n * A.n * 3 ? (_lay = new Float64Array(A.n * A.n * 3)) : _lay);
      const hit = nodeNearSegment(x, s.net ? s.net.n : A.n * A.n, q, q, reach);
      if (!hit) continue;
      const net = sailNet(s, ship.rig);
      if (net) parted += tearSailAt(s, ship.rig, contact, F, nodeAt(net, hit.k), 'grip', k)?.parted ?? 0;
      break;
    }
  }
  return parted;
}

/**
 * A round or a ball from a → b (the ship's frame) through her sails' nets: a hole where it goes
 * through the cloth (kept in the net's grid: drawn there), the threads round it weakened (it
 * splits from there in a breeze). r: the hole's radius (m). → the sails holed (ids).
 */
export function shotThroughSails(sails, a, b, r = 0.08, tool = 'round') {
  const out = [];
  const d = sub3(b, a);
  const len = Math.hypot(d[0], d[1], d[2]);
  if (len < 1e-6) return out;
  for (let k = 0; k < 3; k++) d[k] /= len;
  for (const s of Object.values(sails)) {
    const net = s.net;
    if (!net) continue;
    const H = clothHit(net, a, b);
    if (!H) continue;
    const n0 = net.holes?.length ?? 0;
    roundThroughLines({ lines: [net], lineTier: 'ultra' }, a, d, len, tool);
    if (net.holes?.length > n0 || net.holes?.length) net.holes[net.holes.length - 1].r = r;
    // (the cell it went through: its threads weakened)
    const c = net.cols, i = H.i, j = H.j;
    for (const q of [i + j * (c - 1), i + (j + 1) * (c - 1), net.downStart + i + j * c, net.downStart + i + 1 + j * c]) if (!net.broken[q]) net.dmg[q] = Math.min(0.9, net.dmg[q] + Math.min(0.9, 0.15 + 9 * r));
    net.events.length = 0;
    net._front = undefined; // (where a tear can start: sim/lines.js frontOf)
    s.holed = (s.holed ?? 0) + 1;
    out.push(s.id);
  }
  return out;
}

/** A blade's stroke through her sails' nets (its edge a0 → b0 swept to a1 → b1, the ship's frame): a slit. → threads cut. */
export function bladeThroughSails(sails, a0, b0, a1, b1, tool = 'blade') {
  let cut = 0;
  for (const s of Object.values(sails)) {
    if (!s.net) continue;
    const n = sweepCut(s.net, a0, b0, a1, b1, tool);
    if (n) tornOf(s, s.net);
    cut += n;
  }
  return cut;
}

/** The sail's net let go (furled, far off, lost). */
export function dropNet(s) {
  // (what its net had lost of its drive is the sail's torn from now: a far ship keeps it, a new net opens to it)
  if ((s.rent ?? 0) > (s.torn ?? 0)) s.torn = Math.min(0.9, s.rent);
  s.rent = 0;
  s.net = null;
  s.cloth = null;
  s.lod = 'still';
}

/** After a step: how far the cloth bellies out of the plane of its edges, downwind (m). */
function measure(s, A, P, wind) {
  const n = cross3(sub3(A.b, A.c), sub3(A.d, A.a));
  const l = Math.hypot(n[0], n[1], n[2]) || 1;
  wind(s.ce, V);
  // (its normal: a square sail's + towards the bow, as it fills from aft (− aback); a fore-and-aft sail's to leeward)
  const sg = s.kind === 'square' ? Math.sign(n[0]) || 1 : Math.sign(n[0] * V[0] + n[1] * V[1] + n[2] * V[2]) || 1;
  const nn = [(sg * n[0]) / l, (sg * n[1]) / l, (sg * n[2]) / l];
  let best = 0;
  const top = [0, 0, 0], bot = [0, 0, 0], q = [0, 0, 0];
  const N = A.n;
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
 * One step of a sail: its edges where the rig has them now; the wind on it by the sailing model
 * (flatSail: the force and moment on the ship, the same whether its cloth is simulated or not);
 * then its cloth by `lod`: 'sim' (true) its net stepped (the one line simulation), 'sway' its net
 * laid as it fills, not stepped (the drawing sways it), 'still' (false) no net. Furled: nothing.
 * sub: the solver's small steps (the tier's). gust: the weather's gust there now (× the wind's speed: its peak
 * load on the cloth, gustTear; none given, the weather's not in it: no gale's split). Returns s.
 */
export function stepSail(s, rig, dt, wind, g, t, lod = 'sim', sub = 3, gust = null) {
  if (lod === true) lod = 'sim';
  else if (!lod) lod = 'still';
  // (its ship's tier's grid, s.gridWant: a whole sail's net made again at it; a torn, holed or burning one kept
  // at its own until it is mended or let go: FEAT-100)
  if (s.gridWant != null && s.gridWant !== gridOf(s)) {
    const N0 = s.net;
    const marked = N0 && ((s.torn ?? 0) > 0 || N0.tornTo > 0 || N0.holes?.length || N0.flame || N0.broken.some((b, c) => b && c < N0.structEnd) || N0.dmg.some((d, c) => d > 0 && c < N0.structEnd));
    if (!marked) {
      if (N0) dropNet(s);
      s.grid = s.gridWant;
    }
  }
  s.anchors = sailAnchors(s, rig, s.anchors);
  const A = s.anchors;
  if (spread(s) < 0.03 || s.lost) {
    if (s.net) dropNet(s);
    s.area = 0;
    s.clothLoad = 0;
    return zero(s);
  }
  flatSail(s, A, wind);
  // (a gale's gust on it: split where it bellies most, over its cloth's strength: FEAT-201)
  gustTear(s, rig, A, gust);
  if (lod === 'still') {
    // (far off: a sail that is whole has no net; a torn or burning one keeps its net, coarse and not
    // stepped, as the record of what is gone of it: tearSail, its fire: ENG-133)
    if (s.net && !((s.torn ?? 0) > 0 || s.net.tornTo > 0 || s.net.flame)) dropNet(s);
    else if (s.net) {
      // (come from near: what its net had lost of its drive is the sail's torn from now, as dropNet keeps it)
      if (s.net.lod !== 'still') {
        if ((s.rent ?? 0) > (s.torn ?? 0)) s.torn = Math.min(0.9, s.rent);
        s.rent = 0;
      }
      s.lod = s.net.lod = 'still';
      if (tearTo(s, s.net)) {
        s.rent = 0;
        s.blownOut = false;
        dropNet(s);
      }
    }
    return s;
  }
  if (!s.net) {
    s.net = makeSailNet(s, A);
    s.cloth = { P: s.net.x, n: s.net.cols };
    s.clothAcc = SAIL.sub;
  }
  const net = s.net;
  s.lod = net.lod = lod;
  // (as torn as she is: shot, split, burning; mended: a new net)
  if ((s.torn ?? 0) > 0 || net.tornTo > 0) {
    if (tearTo(s, net)) {
      // (mended: what its old net had lost goes with it)
      s.rent = 0;
      s.blownOut = false;
      dropNet(s);
      return stepSail(s, rig, dt, wind, g, t, lod, sub);
    }
  }
  if (lod === 'sway') {
    // (laid as it fills, when its edges have moved or the wind has come round: the drawing sways it)
    const key = `${A.a[0].toFixed(2)}|${A.a[1].toFixed(2)}|${A.b[2].toFixed(2)}|${A.d[0].toFixed(2)}|${A.d[1].toFixed(2)}|${A.d[2].toFixed(2)}|${(s.F[0] / 500) | 0}|${(s.F[2] / 500) | 0}`;
    if (net._fill !== key) {
      net._fill = key;
      fillSail(s, A, net.x);
      net.px.set(net.x);
      net._moved = (net._moved ?? 0) + 1;
      net._box = null;
    }
    s.belly = 0;
    return s;
  }
  net._fill = null;
  // (the cloth moves at most SAIL.sub's rate: at 60 frames a second, every other frame)
  s.clothAcc = (s.clothAcc ?? 0) + dt;
  if (s.clothAcc < SAIL.sub - 1e-6) return s;
  holdNet(s, net, A);
  stepSailNet(s, A, Math.min(s.clothAcc, 3 * SAIL.sub), wind, g, t, sub);
  s.clothAcc = 0;
  return s;
}


/** A node of a sail's cloth (i across from the luff / port yardarm, j down from the head), or its flat place. */
export function clothNode(s, i, j, o = [0, 0, 0]) {
  const N = s.cloth?.n ?? gridOf(s);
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
  const P = s.cloth?.P ?? null, N = s.cloth?.n ?? gridOf(s);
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
        node(P, N, i0, j0, a);
        node(P, N, i0 + 1, j0, b);
        node(P, N, i0, j0 + 1, c);
        node(P, N, i0 + 1, j0 + 1, d);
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

function node(P, N, i, j, o) {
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
