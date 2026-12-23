/**
 * The submarine's layout: a WW2-style ocean-going diesel-electric boat, 68 m overall, one shape
 * for her simulation (src/physics/floating/subDynamics.js: her hull's cells, her tanks), her decks to walk
 * (subDeckBoxes: a walk body, sim/walkBodies.js) and her drawing (render/submarine.js).
 *
 * Frame (as the frigate's, src/vehicles/water/frigateLayout.js): x forward (the bow +), y up, z to port;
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
 * Her lines (the outer hull, the pressure hull, the casing and the sail) are offset tables in
 * public/examples/rigs/submarine.rig.json (FEAT-206 R3), read here; her insides are still this code's.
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

export const SUB = {
  L: 68,
  x0: -34,
  x1: 34,
  AXIS: -2.0,
  Bo: 3.2, // m: the outer hull's half-breadth amidships (over the saddle tanks)
  Cdown: 3.0, // m: from the axis down to the keel
  Cup: 3.0, // m: up to the outer hull's top (1 m over her waterline surfaced)
  RP: 2.9, // m: the pressure hull's radius
  phEnds: [-28, 28],
  deck: 1.65, // the casing deck
  main: -1.6, // the main deck inside
  lower: -4.1, // the lower deck under the control room
  tower: 1.4, // the conning tower's floor
  bridge: 4.9, // the bridge's
  sail: { x0: -5.6, x1: 3.6, top: 6.1 },
  ct: { x: -0.3, r: 1.3, y0: 0.6, y1: 4.4 },
  draught: 5.0,
  testDepth: 200, // m (keel): her hull's working limit
  crushDepth: 260, // m (keel): it gives way
  props: [{ x: -32.6, y: -2.4, z: 1.05, r: 0.8 }, { x: -32.6, y: -2.4, z: -1.05, r: 0.8 }],
  bowPlanes: { x: 25, y: -2.2, span: 1.5, chord: 1.0 },
  sternPlanes: { x: -33.0, y: -2.0, span: 1.7, chord: 1.0 },
  rudder: { x: -33.7, y0: -3.6, y1: -0.6, chord: 1.0 },
  gun: { x: 8.0 },
  periscopes: [{ id: 'attack', x: 0.9, z: 0.35 }, { id: 'sky', x: -1.0, z: 0.35 }],
};
const T = 0.22; // a deck plate's thickness (walk boxes)
const SLICE = 0.5;

// Her lines (FEAT-206 R3): offset tables in public/examples/rigs/submarine.rig.json (its rig `submarine`), read
// through rig/rigLayout.js offsetTable. A copy kept in the browser under her name (the Objects panel keeps a rig
// saved for the Submarine object as submarine) is read only if it has her lines, else the shipped file's.
let LINES = null;
function lines() {
  if (!LINES) {
    const has = (r) => !!layoutOf(r).tables?.section;
    const R = [rigFile('submarine')?.rigs?.submarine, builtinRigFile('submarine')?.rigs?.submarine].find(has);
    if (!R) throw new Error('submarine.rig.json: her lines (layout.tables) are not there');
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
  return r > Math.abs(d) ? Math.sqrt(r * r - d * d) - 0.05 : 0;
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
  const decks = [];
  const holes = { main: [], lower: [], tower: [], bridge: [], casing: [] };
  // the ladders
  const ladders = [
    // the lower deck up to the control room (on her starboard side, going forward)
    { id: 'lower', foot: [2.0, S.lower, -1.15], top: [5.0, S.main, -1.15], width: 0.62, tread: 0.3 },
    // the control room up into the conning tower (through the pressure hull's upper hatch)
    { id: 'tower', foot: [-2.3, S.main, -0.45], top: [0.3, S.tower, -0.45], width: 0.6, tread: 0.2 },
    // the conning tower up to the bridge (the upper hatch)
    { id: 'bridge', foot: [0.2, S.tower, 0.45], top: [-1.9, S.bridge, 0.45], width: 0.55, tread: 0.15 },
    // the casing deck up to the bridge (aft of the sail, outside)
    { id: 'sail', foot: [-7.8, S.deck, 0], top: [-5.2, S.bridge, 0], width: 0.7, tread: 0.2 },
    // the forward hatch: the main deck up to the casing (the torpedo loading hatch)
    { id: 'fore', foot: [16.8, S.main, 0.6], top: [19.4, S.deck, 0.6], width: 0.6, tread: 0.2 },
    // the after hatch (the galley's)
    { id: 'aft', foot: [-5.8, S.main, -0.75], top: [-8.4, S.deck, -0.75], width: 0.6, tread: 0.2 },
  ];
  for (const Ld of ladders) {
    const n = Math.round((Ld.top[1] - Ld.foot[1]) / 0.25);
    Ld.n = n;
    Ld.rise = (Ld.top[1] - Ld.foot[1]) / n;
    Ld.dx = (Ld.top[0] - Ld.foot[0]) / n;
  }
  const L = Object.fromEntries(ladders.map((l) => [l.id, l]));
  // the hole over a ladder in the deck it comes up through: its run, where a head passes
  const holeOver = (Ld, deck, extra = 0.25) => {
    const xa = Math.min(Ld.foot[0], Ld.top[0]), xb = Math.max(Ld.foot[0], Ld.top[0]);
    const s = Math.sign(Ld.top[0] - Ld.foot[0]);
    // (from where a head would meet the deck above: ~1.9 m under it)
    const k0 = Math.max(0, Math.floor((Ld.top[1] - Ld.foot[1] - 1.95) / Ld.rise));
    const xs = Ld.foot[0] + Ld.dx * k0;
    const h = s > 0 ? { x0: xs - extra, x1: xb + 0.02 } : { x0: xa - 0.02, x1: xs + extra };
    holes[deck].push({ ...h, z0: Ld.foot[2] - Ld.width / 2 - 0.12, z1: Ld.foot[2] + Ld.width / 2 + 0.12 });
  };
  holeOver(L.lower, 'main');
  holeOver(L.tower, 'tower', 0.35);
  holeOver(L.bridge, 'bridge', 0.35);
  holeOver(L.fore, 'casing');
  // (the conning tower comes up through the casing inside the sail: no casing deck there)
  holes.casing.push({ x0: S.ct.x - S.ct.r - 0.15, x1: S.ct.x + S.ct.r + 0.15, z0: -1.5, z1: 1.5 });
  holeOver(L.aft, 'casing');
  // (the tower ladder's foot: the conning tower's floor has its own hole for the bridge ladder; the
  // main deck none for the tower's (it rises from it); the pressure hull's top is not a walk box)
  decks.push({ id: 'main', y: S.main, x0: -27.4, x1: 27.4, half: mainHalf, holes: holes.main });
  decks.push({ id: 'lower', y: S.lower, x0: -8, x1: 9, half: (x) => innerHalf(x, S.lower + 0.1) - 0.08, holes: holes.lower });
  const C = S.ct;
  decks.push({ id: 'tower', y: S.tower, x0: C.x - C.r + 0.08, x1: C.x + C.r - 0.08, half: (x) => Math.sqrt(Math.max(0, (C.r - 0.06) ** 2 - (x - C.x) ** 2)), holes: holes.tower, slice: 0.2 });
  decks.push({ id: 'bridge', y: S.bridge, x0: -5.2, x1: 3.2, half: (x) => Math.max(0, sailHalf(x) - 0.12), holes: holes.bridge });
  decks.push({ id: 'casing', y: S.deck, x0: -29.5, x1: 30.5, half: casingHalf, sheer: casingY, holes: holes.casing, outside: true });
  const hatches = [
    { id: 'bridge', at: [-1.15, S.bridge, 0.45], ladder: 'bridge', deck: 'bridge', r: 0.36 },
    { id: 'fore', at: [19.0, S.deck, 0.6], ladder: 'fore', deck: 'casing', r: 0.38 },
    { id: 'aft', at: [-7.6, S.deck, -0.75], ladder: 'aft', deck: 'casing', r: 0.36 },
  ];
  // the tubes: four forward, one aft (breech inside the pressure hull, muzzle at the outer hull)
  const A = S.AXIS;
  const tubes = [
    { id: 'bow1', breech: [26.0, A + 0.5, 0.55], muzzle: [32.6, A + 0.5, 0.55], dir: [1, 0, 0], rack: 'fore' },
    { id: 'bow2', breech: [26.0, A + 0.5, -0.55], muzzle: [32.6, A + 0.5, -0.55], dir: [1, 0, 0], rack: 'fore' },
    { id: 'bow3', breech: [26.0, A - 0.55, 0.55], muzzle: [32.4, A - 0.55, 0.55], dir: [1, 0, 0], rack: 'fore' },
    { id: 'bow4', breech: [26.0, A - 0.55, -0.55], muzzle: [32.4, A - 0.55, -0.55], dir: [1, 0, 0], rack: 'fore' },
    { id: 'stern', breech: [-26.6, A - 0.1, 0], muzzle: [-33.0, A - 0.1, 0], dir: [-1, 0, 0], rack: 'aft' },
  ];
  // the reloads: on racks along the forward torpedo room's sides, two tiers; one aft
  const racks = [
    { id: 'fore', n: 8, slots: [[22.6, S.main + 0.45, 1.75], [22.6, S.main + 0.45, -1.75], [22.6, S.main + 1.25, 1.85], [22.6, S.main + 1.25, -1.85], [22.6, S.main + 0.45, 1.15], [22.6, S.main + 0.45, -1.15], [22.6, S.main + 2.0, 1.4], [22.6, S.main + 2.0, -1.4]] },
    { id: 'aft', n: 1, slots: [[-24.0, S.main + 0.45, 1.25]] },
  ];
  const compartments = [
    { id: 'foreTorpedo', name: 'forward torpedo room', x0: 20.2, x1: 27.4, deck: 'main' },
    { id: 'foreMess', name: 'forward mess', x0: 12.2, x1: 20.2, deck: 'main' },
    { id: 'officers', name: "officers' quarters and the sound room", x0: 5.2, x1: 12.2, deck: 'main' },
    { id: 'control', name: 'control room', x0: -3.2, x1: 5.2, deck: 'main' },
    { id: 'aftMess', name: 'after mess and galley', x0: -10.2, x1: -3.2, deck: 'main' },
    { id: 'engine', name: 'engine room', x0: -21.2, x1: -10.2, deck: 'main' },
    { id: 'motor', name: 'motor room and after torpedo room', x0: -27.4, x1: -21.2, deck: 'main' },
    { id: 'pump', name: 'pump room and battery', x0: -8, x1: 9, deck: 'lower' },
    { id: 'tower', name: 'conning tower', x0: C.x - C.r, x1: C.x + C.r, deck: 'tower' },
    { id: 'bridge', name: 'bridge', x0: -5.2, x1: 3.2, deck: 'bridge' },
  ];
  // the bulkheads between them (an oval door in each, its sill a step)
  const bulkheads = [20.2, 12.2, 5.2, -3.2, -10.2, -21.2].map((x) => ({ x, deck: 'main', door: [-0.42, 0.42] }));
  // what stands on the decks (boxes in her frame: the walk's and the drawing's)
  const M = S.main;
  const furniture = [];
  const F = (kind, min, max, o = {}) => furniture.push({ kind, min, max, ...o });
  // forward torpedo room: the tubes' breeches at its end, the racks' torpedoes on their rails (low tier)
  F('tubeNest', [25.6, M, -1.25], [27.4, M + 2.2, 1.25]);
  F('rack', [20.6, M, 1.0], [25.0, M + 0.75, 2.1], { side: 1 });
  F('rack', [20.6, M, -2.1], [25.0, M + 0.75, -1.0], { side: -1 });
  // forward mess: bunks along both sides, a table down the middle
  for (const s of [1, -1]) F('bunks', [12.6, M, s > 0 ? 1.55 : -2.6], [19.8, M + 2.0, s > 0 ? 2.6 : -1.55], { side: s });
  F('table', [14.0, M, -0.5], [17.4, M + 0.75, 0.25]);
  // officers' quarters: the captain's nook and the bunks to port; the sound room and the radio room to starboard
  F('bunks', [6.0, M, 1.55], [11.6, M + 2.0, 2.6], { side: 1 });
  F('sound', [8.6, M, -2.6], [11.6, M + 1.9, -1.45]);
  F('radio', [5.8, M, -2.6], [8.0, M + 1.9, -1.45]);
  // control room: the planes' station to port (two big wheels), the helm forward of the periscopes,
  // the ballast manifold and the hydraulic manifold to starboard, the chart table aft
  F('planes', [1.6, M, 1.55], [4.6, M + 1.8, 2.55]);
  F('helm', [3.2, M, -0.3], [3.9, M + 1.35, 0.55]);
  F('manifold', [-2.6, M, -2.6], [0.6, M + 1.9, -1.7]);
  F('chart', [-2.8, M, 1.45], [-0.6, M + 0.95, 2.45]);
  for (const P of S.periscopes) F('periscope', [P.x - 0.17, M, P.z - 0.17], [P.x + 0.17, M + 2.3, P.z + 0.17], { id: P.id });
  // after mess and galley: bunks, the galley's range
  F('bunks', [-9.6, M, 1.55], [-4.0, M + 2.0, 2.6], { side: 1 });
  F('galley', [-4.6, M, -2.6], [-3.6, M + 1.0, -1.6]);
  F('table', [-7.4, M, 0.0], [-5.0, M + 0.75, 1.0]);
  // engine room: two diesels, a walk between them
  for (const s of [1, -1]) F('diesel', [-20.6, M, s > 0 ? 0.55 : -2.2], [-11.0, M + 1.75, s > 0 ? 2.2 : -0.55], { side: s });
  // motor room: the motors' housings, the switchboard; the stern tube's breech at its end
  for (const s of [1, -1]) F('motor', [-25.0, M, s > 0 ? 0.6 : -1.9], [-21.8, M + 1.2, s > 0 ? 1.9 : -0.6], { side: s });
  F('tubeAft', [-27.4, M, -0.6], [-26.4, M + 1.5, 0.6]);
  F('rack', [-25.6, M, 0.9], [-21.8, M + 0.7, 1.7], { side: 1 });
  // lower deck: the battery's cells either side, the pumps
  for (const s of [1, -1]) F('battery', [-7.6, S.lower, s > 0 ? 0.6 : -1.85], [-1.0, S.lower + 0.9, s > 0 ? 1.85 : -0.6], { side: s });
  F('pumps', [5.4, S.lower, -0.2], [8.6, S.lower + 1.2, 1.7]);
  // the conning tower: the attack periscope's eyepiece and the torpedo data computer
  F('tdc', [-1.3, S.tower, -1.0], [-0.7, S.tower + 1.5, -0.3]);
  // the deck gun on the casing forward of the sail
  F('gun', [S.gun.x - 0.5, S.deck, -0.5], [S.gun.x + 0.5, S.deck + 1.3, 0.5]);
  const stations = {
    helm: { at: [3.0, M, 0.1], face: [1, 0, 0] },
    planes: { at: [3.1, M, 1.2], face: [0, 0, 1] },
    periscope: { at: [0.4, M, 0.35], face: [1, 0, 0] },
    attackScope: { at: [0.9, S.tower, 0.3], face: [1, 0, 0] },
    manifold: { at: [-1.0, M, -1.35], face: [0, 0, -1] },
    sound: { at: [10.1, M, -1.15], face: [0, 0, -1] },
    radio: { at: [6.9, M, -1.15], face: [0, 0, -1] },
    torpedoFore: { at: [24.0, M, 0.0], face: [1, 0, 0] },
    torpedoAft: { at: [-25.6, M, 0.0], face: [-1, 0, 0] },
    engine: { at: [-15.0, M, 0], face: [-1, 0, 0] },
    motor: { at: [-23.2, M, 0.0], face: [-1, 0, 0] },
    galley: { at: [-4.2, M, -1.1], face: [0, 0, -1] },
    pump: { at: [4.5, S.lower, 0.3], face: [1, 0, 0] },
    bridge: { at: [1.5, S.bridge, 0], face: [1, 0, 0] },
  };
  const lights = [];
  for (const c of compartments) {
    if (c.deck === 'bridge') continue;
    const y = c.deck === 'main' ? M + 2.25 : c.deck === 'lower' ? S.lower + 2.0 : S.tower + 2.2;
    const n = Math.max(1, Math.round((c.x1 - c.x0) / 4));
    for (let k = 0; k < n; k++) lights.push({ at: [c.x0 + ((k + 0.5) * (c.x1 - c.x0)) / n, y, 0], comp: c.id });
  }
  // the helm's own point: where you take her (the walk-through: player/subHelm.js)
  const helm = { at: stations.helm.at, r: 1.3 };
  // boarding: where you come up her side from a boat, or step across from a quay (the casing deck amidships aft of the sail)
  const boarding = { at: [-11.5, S.deck, 0], side: 1.4 };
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
      const half = Math.min(d.half(x + 0.02), d.half(xb - 0.02), d.half(xm));
      if (!(half > 0.15)) continue;
      let spans = [[-half, half]];
      for (const h of d.holes ?? []) {
        if (xb <= h.x0 || x >= h.x1) continue;
        spans = spans.flatMap(([a, b]) => [[a, Math.min(b, h.z0)], [Math.max(a, h.z1), b]].filter(([p, q]) => q - p > 0.05));
      }
      const y = d.sheer ? d.sheer(xm) : d.y;
      for (const [a, b] of spans) box([x, y - T, a], [xb, y, b], d.id === 'casing' ? 'casing' : 'deck');
      // the sides: the pressure hull's (inside), the bridge's coaming, a lip along the casing
      if (d.id === 'main' || d.id === 'lower') {
        for (const s of [1, -1]) box([x, y, s > 0 ? half : -half - 0.3], [xb, y + 2.4, s > 0 ? half + 0.3 : -half], 'side');
      } else if (d.id === 'bridge') {
        for (const s of [1, -1]) box([x, y, s > 0 ? half : -half - 0.2], [xb, y + 1.2, s > 0 ? half + 0.2 : -half], 'side');
      } else if (d.id === 'casing') {
        // (a toe rail: a hand's height, you do not walk off by accident; Space hops it)
        for (const s of [1, -1]) box([x, y, s > 0 ? half : -half - 0.08], [xb, y + 0.12, s > 0 ? half + 0.08 : -half], 'rail');
      }
    }
  }
  // the deck ends: the pressure hull's domes
  for (const [x, s] of [[-27.4, -1], [27.4, 1]]) {
    const h = innerHalf(x, SUB.main + 0.2) + 0.3;
    box([s > 0 ? x : x - 0.3, SUB.main, -h], [s > 0 ? x + 0.3 : x, SUB.main + 2.4, h], 'end');
  }
  // the lower deck's ends
  for (const [x, s] of [[-8, -1], [9, 1]]) box([s > 0 ? x : x - 0.3, SUB.lower, -2.2], [s > 0 ? x + 0.3 : x, SUB.main - T, 2.2], 'end');
  // the sail's sides from the casing up to under the bridge (you do not walk into it), its after end
  for (let x = SUB.sail.x0; x < SUB.sail.x1 - 1e-6; x += SLICE) {
    const h = Math.max(sailHalf(x), sailHalf(Math.min(SUB.sail.x1, x + SLICE)));
    if (h < 0.05) continue;
    for (const s of [1, -1]) box([x, SUB.deck, s > 0 ? h - 0.15 : -h], [x + SLICE, SUB.bridge - 0.3, s > 0 ? h : -h + 0.15], 'sail');
  }
  box([SUB.sail.x0, SUB.deck, -sailHalf(SUB.sail.x0)], [SUB.sail.x0 + 0.15, SUB.bridge - 0.3, sailHalf(SUB.sail.x0)], 'sail');
  // the bridge's ends (fore: the sail's front; aft: open to the ladder down to the casing)
  box([3.2, SUB.bridge, -1.4], [3.5, SUB.bridge + 1.2, 1.4], 'end');
  // the conning tower's wall: a ring of boxes round it
  {
    const C = SUB.ct;
    const n = 18;
    for (let k = 0; k < n; k++) {
      const a = ((k + 0.5) / n) * Math.PI * 2;
      const cx = C.x + Math.cos(a) * (C.r + 0.12), cz = Math.sin(a) * (C.r + 0.12);
      box([cx - 0.25, SUB.tower, cz - 0.25], [cx + 0.25, SUB.tower + 2.4, cz + 0.25], 'side');
    }
  }
  // the bulkheads, their doors
  for (const B of L.bulkheads) {
    const h = innerHalf(B.x, SUB.main + 0.4);
    const [z0, z1] = B.door;
    box([B.x - 0.08, SUB.main, -h], [B.x + 0.08, SUB.main + 2.4, z0], 'bulkhead');
    box([B.x - 0.08, SUB.main, z1], [B.x + 0.08, SUB.main + 2.4, h], 'bulkhead');
    // (the door's sill: a step over)
    box([B.x - 0.08, SUB.main, z0], [B.x + 0.08, SUB.main + 0.2, z1], 'sill');
  }
  // the ladders: steps a quarter metre up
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
