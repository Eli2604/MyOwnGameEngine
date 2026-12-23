/**
 * The submarine's layout: a WW2-style ocean-going diesel-electric boat, 68 m overall, one shape
 * for her simulation (src/physics/floating/subDynamics.js: her hull's cells, her tanks), her decks to walk
 * (subDeckBoxes: a walk body, sim/walkBodies.js) and her drawing (render/submarine.js).
 *
 * Frame (as the frigate's, src/vehicles/ship/frigateLayout.js): x forward (the bow +), y up, z to port;
 * the origin amidships on her waterline surfaced (her main ballast tanks blown).
 *
 *  - The outer hull: a long body, each section a super-ellipse about the axis (AXIS, 2 m under the
 *    waterline): 3.4 m out to each side amidships (the saddle tanks), 3 m down to the keel, 2.6 m
 *    up; fine at the bow, drawn out to the shafts at the stern (outerHalf). The casing over it
 *    (free-flooding: its deck at 1.65 m, 2.8 m wide amidships) and the sail (the conning tower's
 *    fairing, its bridge 4.9 m up, the coaming at 6.1 m).
 *  - The pressure hull inside: a cylinder 5.8 m across from 21 m aft to 21 m forward, coned to 3.4 m
 *    at its end domes (±28 m); the conning tower's own pressure cylinder (2.3 m across) on top.
 *  - Her decks: the main deck (−1.6) the length of the pressure hull, its compartments from the
 *    bow: the forward torpedo room (four tubes, the reloads on their racks), the forward mess, the
 *    officers' quarters and the sound room, the control room (the helm, the planes, the periscopes,
 *    the ballast manifold), the after mess and galley, the engine room (two diesels), the motor
 *    room and the after torpedo room (one tube). Under the control room the lower deck (−4.1: the
 *    pump room and the battery). Over it the conning tower (+1.4) and the bridge (+4.9). Outside,
 *    the casing deck. Ladders (a quarter of a metre a step) between them; three hatches to the
 *    casing: the bridge's, forward (the torpedo loading hatch) and aft (the galley's).
 *
 * All of it is her rig file's layout, public/examples/rigs/submarine.rig.json (rigs.submarine.layout), read here:
 * her lines (the outer hull, the pressure hull, the casing and the sail) as offset tables (FEAT-206 R3); her
 * dimensions (dims: SUB); her decks (decks: their heights, extents and the holes over the ladders); her ladders,
 * hatches, tubes, racks, bulkheads, stations and the boarding point (points, by type); her compartments (spaces);
 * what stands on her decks (boxes, typed by kind) (FEAT-205 (e)(3)). The code keeps the rules: how wide a deck is
 * (the hull's), the holes cut over the ladders, the lamps along each compartment, the walk boxes.
 *
 *   SUB                    her dimensions and decks
 *   outerHalf(x, y)        the outer hull's half-breadth at (x, y), 0 outside it
 *   outerTop(x) / outerBottom(x)   its top and keel at x
 *   pressureR(x)           the pressure hull's radius at x (0 past its ends)
 *   casingHalf(x)          the casing deck's half-width at x (0 past it)
 *   sailHalf(x)            the sail's half-width at x (0 past it)
 *   insideHull(p, m)       is p (her frame) inside her dry spaces (pressure hull, conning tower), a margin m
 *   inOuterHull(p, m)      inside her outer hull, sail or casing (what a torpedo strikes)
 *   subLayout()            { decks, ladders, hatches, tubes, racks, compartments, stations, furniture, lights }
 *   subDeckBoxes(L)        her decks, sides, ladders and fittings as walk boxes (~900)
 */
import { rigFile, builtinRigFile } from '../../rig/rigFiles.js';
import { offsetTable, layoutOf } from '../../rig/rigLayout.js';

// Her rig (the browser's copy of her rig file if it has her layout, else the file as shipped: a rig saved for the
// Submarine object in 📦 Objects is kept under her name too, without it). The rig files are in before this module runs.
function subRig(need) {
  const R = [rigFile('submarine')?.rigs?.submarine, builtinRigFile('submarine')?.rigs?.submarine].find((r) => need(layoutOf(r)));
  if (!R) throw new Error('submarine.rig.json: her layout is not there');
  return R;
}
const clone = (v) => JSON.parse(JSON.stringify(v));
const LAYOUT = layoutOf(subRig((L) => !!L.dims && !!L.decks && !!L.points));

/** Her dimensions and decks' heights (her rig file's layout.dims). */
export const SUB = clone(LAYOUT.dims);
// her walk boxes' and fittings' sizes (her rig file's layout.sizes: a deck plate's thickness, the slices, the ladders,
// the sides, the ends, the lamps)
const Z = clone(LAYOUT.sizes ?? subRig((L) => !!L.sizes).layout.sizes);
const T = Z.plate;
const SLICE = Z.slice;

// Her lines (FEAT-206 R3): offset tables in public/examples/rigs/submarine.rig.json (its rig `submarine`), read
// through rig/rigLayout.js offsetTable. A copy kept in the browser under her name (the Objects panel keeps a rig
// saved for the Submarine object as submarine) is read only if it has her lines, else the shipped file's.
let LINES = null;
function lines() {
  if (!LINES) {
    const R = subRig((L) => !!L.tables?.section);
    const T = layoutOf(R).tables;
    // a table that is 0 past its stations' ends (the pressure hull, the casing, the sail)
    const held = (n) => offsetTable(R, n);
    const ends = (n) => {
      const f = held(n), a = T[n].along[0], b = T[n].along[T[n].along.length - 1];
      return (x) => (x < a || x > b ? 0 : f(x));
    };
    LINES = { beam: held('beam'), top: held('top'), keel: held('keel'), section: held('section'), casingY: held('casingY'), pressureR: ends('pressureR'), casingHalf: ends('casingHalf'), sailHalf: ends('sailHalf') };
  }
  return LINES;
}

/** The outer hull's fullness along its length (1 amidships, 0 at the ends): her beam there over her beam amidships. */
export const hullFull = (x) => lines().beam(x) / SUB.Bo;

/** The outer hull's half-breadth at (x, y), 0 outside it: her beam at x, shaped by her section at that share of the way to the top or keel. */
export function outerHalf(x, y) {
  if (x <= SUB.x0 || x >= SUB.x1) return 0;
  const L = lines();
  const b = L.beam(x);
  if (b <= 0.02 * SUB.Bo) return 0;
  const A = SUB.AXIS;
  const e = y >= A ? (y - A) / (L.top(x) - A) : (y - A) / (A - L.keel(x));
  if (Math.abs(e) >= 1) return 0;
  return b * L.section(e);
}
export const outerTop = (x) => lines().top(x);
export const outerBottom = (x) => lines().keel(x);
/** Her section's shape: the half-breadth as a share of the beam at e, the share of the way from the axis to the top (+1) or keel (-1). */
export const sectionShare = (e) => (Math.abs(e) >= 1 ? 0 : lines().section(e));
/** Where her outer hull's upper side is w out from the middle at x (its y); the axis's height where w is past the beam. */
export function hullYAt(x, w) {
  const L = lines();
  const b = L.beam(x);
  if (w >= b) return SUB.AXIS;
  // the section falls from 1 at the axis to 0 at the top: the share e where it is w / b (bisection)
  const want = w / b;
  let lo = 0, hi = 1;
  for (let i = 0; i < 30; i++) {
    const m = (lo + hi) / 2;
    if (L.section(m) > want) lo = m;
    else hi = m;
  }
  return SUB.AXIS + ((lo + hi) / 2) * (L.top(x) - SUB.AXIS);
}

/** The pressure hull's radius at x (0 past its domes). */
export const pressureR = (x) => lines().pressureR(x);

/** The casing deck's half-width at x (0 past it). */
export const casingHalf = (x) => lines().casingHalf(x);
/** The casing deck's height at x (its sheer up to the bow). */
export const casingY = (x) => lines().casingY(x);

/** The sail's half-width at x (rounded forward, drawn in aft; 0 past it). */
export const sailHalf = (x) => lines().sailHalf(x);

/** Inside her dry spaces (the pressure hull, the conning tower), p in her frame, a margin m in. */
export function insideHull(p, m = 0) {
  const [x, y, z] = p;
  const r = pressureR(x) - m;
  if (r > 0 && (y - SUB.AXIS) ** 2 + z * z < r * r) return true;
  const C = SUB.ct;
  if (y > C.y0 && y < C.y1 - m && (x - C.x) ** 2 + z * z < (C.r - m) ** 2) return true;
  return false;
}

/** Inside her outer hull, the casing or the sail (what a torpedo strikes), p in her frame, with a margin m out. */
export function inOuterHull(p, m = 0) {
  const [x, y, z] = p;
  if (x < SUB.x0 - m || x > SUB.x1 + m) return false;
  if (Math.abs(z) <= outerHalf(x, y) + m) return true;
  if (y > SUB.AXIS && y < casingY(x) + m && Math.abs(z) < casingHalf(x) + m) return true;
  if (y > SUB.deck - 0.1 && y < SUB.sail.top + m && Math.abs(z) < sailHalf(x) + m) return true;
  return false;
}

/** The main deck's half-width at x (inside the pressure hull, at the deck's level). */
const mainHalf = (x) => {
  const r = pressureR(x);
  const d = SUB.main - SUB.AXIS;
  return r > Math.abs(d) ? Math.sqrt(r * r - d * d) - Z.inset.main : 0;
};
/** The pressure hull's half-width at height y (inside), x. */
export function innerHalf(x, y) {
  const r = pressureR(x);
  const d = y - SUB.AXIS;
  return r > Math.abs(d) ? Math.sqrt(r * r - d * d) : 0;
}

/**
 * The boat's insides: what the walk boxes, the crew and the drawing share.
 *  decks         [{ id, y, x0, x1, half(x), holes: [{ x0, x1, z0, z1 }] }]
 *  ladders       [{ id, foot: [x, y, z], top: [x, y, z], width, tread }]  (steps a quarter metre up)
 *  hatches       [{ id, at: [x, y, z] (its opening), ladder, deck: 'casing' | 'bridge' }]
 *  tubes         [{ id, breech, muzzle, dir: [±1, 0, 0], rack }]  the torpedo tubes
 *  racks         [{ id, at: [x, y, z], n }]  where the reloads lie
 *  compartments  [{ id, name, x0, x1, deck }]
 *  bulkheads     [{ x, deck, door: [z0, z1] }]
 *  stations      { helm, planes, periscope, sound, ... }: where a man stands (her frame) and faces
 *  furniture     [{ kind, min, max }]: what stands on the decks (walk boxes and the drawing's)
 *  lights        [{ at: [x, y, z], comp }]: the deckhead lamps
 */
export function subLayout() {
  const S = SUB;
  const Lo = clone(LAYOUT);
  // the typed points, by type, each with its id (its name less the type's prefix)
  const pts = (type) => Object.entries(Lo.points ?? {}).filter(([, E]) => E.type === type).map(([name, E]) => ({ id: name.slice(name.indexOf('.') + 1), ...E }));
  // the ladders (from their foot, `at`, up to their top; a step of sizes.ladder.rise)
  const ladders = pts('ladder').map((E) => ({ id: E.id, foot: E.at, top: E.top, width: E.width, tread: E.tread }));
  for (const Ld of ladders) {
    const n = Math.round((Ld.top[1] - Ld.foot[1]) / Z.ladder.rise);
    Ld.n = n;
    Ld.rise = (Ld.top[1] - Ld.foot[1]) / n;
    Ld.dx = (Ld.top[0] - Ld.foot[0]) / n;
  }
  const L = Object.fromEntries(ladders.map((l) => [l.id, l]));
  // the hole over a ladder in the deck it comes up through: its run, where a head passes
  const holeOver = (Ld, extra = Z.ladder.holeExtra) => {
    const xa = Math.min(Ld.foot[0], Ld.top[0]), xb = Math.max(Ld.foot[0], Ld.top[0]);
    const s = Math.sign(Ld.top[0] - Ld.foot[0]);
    // (from where a head would meet the deck above: its headroom under it)
    const k0 = Math.max(0, Math.floor((Ld.top[1] - Ld.foot[1] - Z.ladder.headroom) / Ld.rise));
    const xs = Ld.foot[0] + Ld.dx * k0;
    const h = s > 0 ? { x0: xs - extra, x1: xb + Z.ladder.holeEnd } : { x0: xa - Z.ladder.holeEnd, x1: xs + extra };
    return { ...h, z0: Ld.foot[2] - Ld.width / 2 - Z.ladder.holeSide, z1: Ld.foot[2] + Ld.width / 2 + Z.ladder.holeSide };
  };
  // each deck's width at x: the hull's (inside the pressure hull at its height; the conning tower's circle; inside
  // the sail's sides on the bridge; the casing's)
  const C = S.ct;
  const HALF = {
    main: mainHalf,
    lower: (x) => innerHalf(x, S.lower + Z.inset.lowerOver) - Z.inset.lower,
    tower: (x) => Math.sqrt(Math.max(0, (C.r - Z.inset.tower) ** 2 - (x - C.x) ** 2)),
    bridge: (x) => Math.max(0, sailHalf(x) - Z.inset.bridge),
    casing: casingHalf,
  };
  const decks = (Lo.decks ?? []).map((D) => {
    const holes = (D.holes ?? []).map((H) => (H.ladder ? holeOver(L[H.ladder], H.extra) : { x0: H.x0, x1: H.x1, z0: H.z0, z1: H.z1 }));
    const half = HALF[D.id];
    if (!half) throw new Error(`submarine.rig.json: no rule for the width of a deck “${D.id}”`);
    return { id: D.id, y: D.y, x0: D.x0, x1: D.x1, half, ...(D.id === 'casing' ? { sheer: casingY } : {}), holes, ...(D.slice ? { slice: D.slice } : {}), ...(D.outside ? { outside: true } : {}) };
  });
  const hatches = pts('hatch').map((E) => ({ id: E.id, at: E.at, ladder: E.ladder, deck: E.deck, r: E.r }));
  // the tubes: breech (its point) inside the pressure hull, muzzle at the outer hull
  const tubes = pts('tube').map((E) => ({ id: E.id, breech: E.at, muzzle: E.muzzle, dir: E.dir, rack: E.rack }));
  // the reloads on their racks
  const racks = pts('rack').map((E) => ({ id: E.id, n: E.n, slots: E.slots }));
  const compartments = Object.entries(Lo.spaces ?? {}).filter(([, E]) => E.type === 'compartment').map(([id, E]) => ({ id, name: E.name, x0: E.min[0], x1: E.max[0], deck: E.deck }));
  // the bulkheads between them (an oval door in each, its sill a step)
  const bulkheads = pts('bulkhead').map((E) => ({ x: E.at[0], deck: E.deck, door: E.door }));
  // what stands on the decks (boxes in her frame: the walk's and the drawing's), typed by kind
  const furniture = Object.values(Lo.boxes ?? {}).map(({ type, min, max, note: _n, ...o }) => ({ kind: type, min, max, ...o }));
  const stations = Object.fromEntries(pts('station').map((E) => [E.id, { at: E.at, face: E.face }]));
  const M = S.main;
  const lights = [];
  for (const c of compartments) {
    if (c.deck === 'bridge') continue;
    const y = c.deck === 'main' ? M + Z.lamps.main : c.deck === 'lower' ? S.lower + Z.lamps.lower : S.tower + Z.lamps.tower;
    const n = Math.max(1, Math.round((c.x1 - c.x0) / Z.lamps.every));
    for (let k = 0; k < n; k++) lights.push({ at: [c.x0 + ((k + 0.5) * (c.x1 - c.x0)) / n, y, 0], comp: c.id });
  }
  // the helm's own point: where you take her (the walk-through: player/subHelm.js)
  const helmE = pts('station').find((E) => E.id === 'helm');
  const helm = { at: stations.helm.at, r: helmE.r };
  // boarding: where you come up her side from a boat, or step across from a quay (the casing deck amidships aft of the sail)
  const B = pts('boarding')[0];
  const boarding = { at: B.at, side: B.side };
  return { decks, ladders, hatches, tubes, racks, compartments, bulkheads, furniture, stations, lights, helm, boarding };
}

/**
 * Her decks as a walk body's boxes (in her frame): the decks in slices with their holes, the
 * pressure hull's sides at each deck's height, the bulkheads with their doors, the ladders' steps,
 * the conning tower's and the bridge's sides, what stands on the decks. No deckheads (nothing to
 * stop a head that the walk would meet). ~900 boxes.
 */
export function subDeckBoxes(L) {
  const out = [];
  const box = (min, max, kind) => out.push({ min, max, kind });
  for (const d of L.decks) {
    const sl = d.slice ?? SLICE;
    for (let x = d.x0; x < d.x1 - 1e-6; x += sl) {
      const xb = Math.min(d.x1, x + sl);
      const xm = (x + xb) / 2;
      const half = Math.min(d.half(x + Z.probe), d.half(xb - Z.probe), d.half(xm));
      if (!(half > Z.minHalf)) continue;
      let spans = [[-half, half]];
      for (const h of d.holes ?? []) {
        if (xb <= h.x0 || x >= h.x1) continue;
        spans = spans.flatMap(([a, b]) => [[a, Math.min(b, h.z0)], [Math.max(a, h.z1), b]].filter(([p, q]) => q - p > Z.minSpan));
      }
      const y = d.sheer ? d.sheer(xm) : d.y;
      for (const [a, b] of spans) box([x, y - T, a], [xb, y, b], d.id === 'casing' ? 'casing' : 'deck');
      // the sides: the pressure hull's (inside), the bridge's coaming, a lip along the casing
      // (the casing's a toe rail: a hand's height, you do not walk off by accident; Space hops it)
      const W = Z.sides[d.id];
      if (W) for (const s of [1, -1]) box([x, y, s > 0 ? half : -half - W.t], [xb, y + W.h, s > 0 ? half + W.t : -half], d.id === 'casing' ? 'rail' : 'side');
    }
  }
  // the deck ends: the main deck's at the pressure hull's domes, the lower deck's (where the decks end)
  const E = Z.ends;
  const deckOf = (id) => L.decks.find((d) => d.id === id);
  const Dm = deckOf('main'), Dl = deckOf('lower'), Db = deckOf('bridge');
  for (const [x, s] of [[Dm.x0, -1], [Dm.x1, 1]]) {
    const h = innerHalf(x, SUB.main + E.domeOver) + E.domeOut;
    box([s > 0 ? x : x - E.t, SUB.main, -h], [s > 0 ? x + E.t : x, SUB.main + E.h, h], 'end');
  }
  for (const [x, s] of [[Dl.x0, -1], [Dl.x1, 1]]) box([s > 0 ? x : x - E.t, SUB.lower, -E.lowerHalf], [s > 0 ? x + E.t : x, SUB.main - T, E.lowerHalf], 'end');
  // the sail's sides from the casing up to under the bridge (you do not walk into it), its after end
  for (let x = SUB.sail.x0; x < SUB.sail.x1 - 1e-6; x += SLICE) {
    const h = Math.max(sailHalf(x), sailHalf(Math.min(SUB.sail.x1, x + SLICE)));
    if (h < Z.sail.min) continue;
    for (const s of [1, -1]) box([x, SUB.deck, s > 0 ? h - Z.sail.wall : -h], [x + SLICE, SUB.bridge - Z.sail.under, s > 0 ? h : -h + Z.sail.wall], 'sail');
  }
  box([SUB.sail.x0, SUB.deck, -sailHalf(SUB.sail.x0)], [SUB.sail.x0 + Z.sail.wall, SUB.bridge - Z.sail.under, sailHalf(SUB.sail.x0)], 'sail');
  // the bridge's ends (fore: the sail's front, where the bridge deck ends; aft: open to the ladder down to the casing)
  const BE = Z.bridgeEnd;
  box([Db.x1, SUB.bridge, -BE.half], [Db.x1 + BE.t, SUB.bridge + BE.h, BE.half], 'end');
  // the conning tower's wall: a ring of boxes round it
  {
    const C = SUB.ct;
    const R = Z.towerRing, n = R.n;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      const cx = C.x + Math.cos(a) * (C.r + R.out), cz = Math.sin(a) * (C.r + R.out);
      box([cx - R.half, SUB.tower, cz - R.half], [cx + R.half, SUB.tower + R.h, cz + R.half], 'side');
    }
  }
  // the bulkheads, their doors
  const K = Z.bulkhead;
  for (const B of L.bulkheads) {
    const h = innerHalf(B.x, SUB.main + K.over);
    const [z0, z1] = B.door;
    box([B.x - K.half, SUB.main, -h], [B.x + K.half, SUB.main + K.h, z0], 'bulkhead');
    box([B.x - K.half, SUB.main, z1], [B.x + K.half, SUB.main + K.h, h], 'bulkhead');
    // (the door's sill: a step over)
    box([B.x - K.half, SUB.main, z0], [B.x + K.half, SUB.main + K.sill, z1], 'sill');
  }
  // the ladders: their steps
  for (const Ld of L.ladders) {
    for (let k = 0; k < Ld.n; k++) {
      const xa = Ld.foot[0] + Ld.dx * k, xb = xa + Ld.dx;
      box([Math.min(xa, xb), Ld.foot[1], Ld.foot[2] - Ld.width / 2], [Math.max(xa, xb), Ld.foot[1] + Ld.rise * (k + 1), Ld.foot[2] + Ld.width / 2], 'step');
    }
  }
  // what stands on the decks (the periscopes as their columns; the racks and tubes, the engines, bunks...)
  for (const f of L.furniture) box(f.min.slice(), f.max.slice(), f.kind);
  return out;
}

/** The point of a ladder at a share t (0 its foot, 1 its top), on its steps (her frame). */
export function ladderAt(Ld, t) {
  const k = Math.min(Ld.n, Math.max(0, t * Ld.n));
  return [Ld.foot[0] + Ld.dx * k, Ld.foot[1] + Ld.rise * Math.ceil(k - 1e-6), Ld.foot[2]];
}
