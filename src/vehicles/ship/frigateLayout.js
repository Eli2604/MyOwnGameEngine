/**
 * The frigate's layout: the contract the model (models/frigate.js: its voxels), its drawing
 * (render/frigate.js: the modelled ship), the simulation of its sails, rigging, anchors and guns
 * and its crew build on. A Spanish frigate of the 1780s (after the Fregata Siglo XVIII replica):
 * 46.2 m on deck, 11.5 m in the beam, 5.35 m draft, 26 eighteen-pounders on the gun deck under
 * the upper deck, ten eight-pounders on the quarterdeck and forecastle, three masts square-rigged
 * (a spanker on the mizzen), jibs and staysails.
 *
 * Plain numbers, no three.js (the tests and the simulation read it in node). Everything is in the
 * ship's own frame, metres: x forward (the bow at +x), y up (0 the waterline at rest), z to port
 * (starboard is -z). Points are [x, y, z]; outlines are [[x, z], ...] counter-clockwise seen from
 * above.
 *
 *   frigateLayout() -> {
 *     dims        { lengthOnDeck, beam, draft, keel, waterline }
 *     hull        the hull's shape: halfBreadth(x, y), stemX(y), sternX(y), railY(x), wales
 *     masts       [{ id, step, height, rake, radius, heel, tops, yards: [{ id, y, lowered, length, sail }], parts }]
 *     yards       every yard by id: { id, mast, x, y (hoisted), lowered, length, radius, sail }
 *     spars       bowsprit, jib boom, the spanker's gaff and boom
 *     sails       [{ id, kind 'square'|'fore-and-aft', corners, area, mast, yard, foot, stay,
 *                    halyard, sheets, tacks, braces, clewlines, buntlines, downhaul, brails }]
 *     rigging     [{ id, kind, from, to, via, pin, sail, mast, side, radius }] (standing: shroud,
 *                   futtock, stay, backstay, bobstay, ...; running: halyard, sheet, tack, brace,
 *                   clewline, buntline, downhaul, outhaul, brail, lift)
 *     ratlines    [{ id, mast, side, level, shrouds: [rigging ids], spacing, rungs }]
 *     pins        [{ id, at, rail }]   rails: [{ id, kind, deck, side, pins: [ids] }]
 *     guns        [{ id, deck 'gun'|'upper', level, side 'port'|'starboard', index, at, port,
 *                    axis, muzzle, breech, trunnion, recoil, weight, calibre, shot, length,
 *                    crewSpots: [{ role, at, facing }], rack, cartridges, rammer, sponge, tub }]
 *     capstan     { at, deck, bars, barLength, radius, drum: { radius, y0, y1 }, head, pawls }
 *     anchors     [{ id, side, cathead, hawse: { out, in, r }, cable: { path, length, diameter }, anchor }]
 *     bitts       riding bitts the cables are made fast to
 *     decks       [{ id, y, outline, ladders, hatches, gratings, clear }]
 *     ladders     [{ id, from, to, foot, top, width }]
 *     hatches     [{ id, deck, centre, size, grating, ladder }]
 *     wheel       { at, axis, radius, spokes, drum }   tiller, rudder
 *     boats       [{ id, at, length, beam, on }]  entry: the steps up the side from a boat
 *     lanterns, magazine, galley, pumps
 *     crewStations { sails: [...], capstan: [...], guns: [...], helm: [...], anchors: [...] }
 *     walkColliders [...]: decks, tops, gangways (walkable outlines at a height, their holes),
 *                   ladders, ratlines (climbable quads), footropes (lines to stand on aloft),
 *                   obstacles (cylinders, boxes)
 *   }
 *
 * The sails' corners are their rest pose, set and drawing: square sails { headL, headR (along
 * the yard, port end first), footL, footR (the clews) }; fore-and-aft { head, tack, clew } (a
 * jib or staysail: its luff along its stay from tack to head) or the spanker's { throat, peak,
 * clew, tack }. "L" is the port side (+z), "R" the starboard side.
 */

import { rigFile, builtinRigFile } from '../../rig/rigFiles.js';
import { offsetTable, layoutOf, layoutPoints } from '../../rig/rigLayout.js';

const PI = Math.PI;
const r3 = (v) => Math.round(v * 1000) / 1000;
const P = (x, y, z) => [r3(x), r3(y), r3(z)];
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const sideSign = (side) => (side === 'port' ? 1 : -1);

// ------------------------------------------------------------------ the hull

/** Half the beam at its widest (m), the keel's top (the rabbet), its depth under that. */
export const HALF_BEAM = 5.75;
export const KEEL_Y = -5.0;
export const KEEL_DEPTH = 0.35;

/** The decks' heights (their planking's top) over the waterline. */
export const DECK_Y = { gun: 1.5, upper: 3.75, quarterdeck: 6.0, forecastle: 6.0, gangway: 6.0 };
/** Where the quarterdeck ends (forward) and the forecastle starts (aft): the waist between them. */
export const BREAKS = { quarterdeck: -11.0, forecastle: 11.0 };
/** The deck planking and its beams: how thick (the clear height under a deck is the gap less these). */
export const DECK_THICK = 0.25;
export const BEAM_DEPTH = 0.2;

/**
 * Her hull's lines (FEAT-206 R3): offset tables in her rig file, public/examples/rigs/frigate.rig.json (rig/rigLayout.js
 * offsetTable), read when first asked for (the page has its rig files in before its drivers start). They were the
 * formulas here (a round bilge with tumblehome, fined to a raked stem and to a sternpost under a wide transom), sampled
 * to the millimetre: the stem and stern by waterline, the rail by station, the half-breadth by the share of the way from
 * the stern to the stem at each waterline (so her ends stay sharp).
 */
let LINES = null;
function lines() {
  if (!LINES) {
    // (a copy of the file kept in this browser if it has her lines, else the file as shipped: a rig saved for the
    // Frigate object in 📦 Objects is kept under her name too, objects/panel.js, without them)
    const has = (r) => !!layoutOf(r).tables?.halfBreadth;
    const R = [rigFile('frigate')?.rigs?.frigate, builtinRigFile('frigate')?.rigs?.frigate].find(has);
    if (!R) throw new Error('frigate.rig.json: her hull\'s lines (layout.tables) are not there');
    LINES = { stem: offsetTable(R, 'stemX'), stern: offsetTable(R, 'sternX'), rail: offsetTable(R, 'railY'), half: offsetTable(R, 'halfBreadth') };
  }
  return LINES;
}

/**
 * Her points for the yard (FEAT-206 R3, her rig file's layout.points, in her frame): where a hawser is made fast on her
 * (`hawser`: headLine, foreSpring, afterSpring, sternLine; the quay file's moorings name them, models/docks.js) and the
 * brow's head on her rail at the entry port (`brow`: browHead). → { name: { type, at } }; read once.
 */
let POINTS = null;
export function frigatePoints() {
  if (!POINTS) {
    const has = (r) => !!layoutOf(r).points?.browHead;
    const R = [rigFile('frigate')?.rigs?.frigate, builtinRigFile('frigate')?.rigs?.frigate].find(has);
    if (!R) throw new Error("frigate.rig.json: her points (layout.points: the hawsers' and the brow's) are not there");
    POINTS = Object.fromEntries(layoutPoints(R).map((q) => [q.name, { type: q.type, at: q.position.map((v) => Math.round(v * 1e6) / 1e6) }]));
  }
  return POINTS;
}

/** The stem's fore edge at height y (the forefoot curving up into it, raked a little forward at the head). */
export const stemX = (y) => lines().stem(y);

/** The stern at height y: the sternpost raked aft, the counter overhanging it over the wing transom. */
export const sternX = (y) => lines().stern(y);

/**
 * The hull's half-breadth (its outer planking) at x, y: the midship section, fined away to the
 * stem (fuller up high: a round bow) and to the sternpost (the run; up high the stern stays wide
 * to its transom). 0 outside the hull.
 */
export function halfBreadth(x, y) {
  if (y < KEEL_Y) return 0;
  const L = lines();
  const xs = L.stern(y), xf = L.stem(y);
  if (x > xf || x < xs) return 0;
  return Math.max(0, L.half((x - xs) / (xf - xs), y));
}

/** The top of the rail (the bulwarks' cap) at x: a little sheer, the taffrail higher at the stern. */
export const railY = (x) => lines().rail(x);

/** The hull's planking: its thickness; the wales (thick strakes standing out of it), painted bands. */
export const HULL = {
  plank: 0.1, // the outer planking
  frame: 0.3, // planking, frames and ceiling: the side's whole thickness
  wales: [
    { id: 'mainWale', y0: 0.55, y1: 1.2, out: 0.09 },
    { id: 'channelWale', y0: 3.05, y1: 3.4, out: 0.07 },
    { id: 'sheerRail', y0: 5.35, y1: 5.5, out: 0.05 },
  ],
  // the paint: copper under the waterline, black wales and upper works, an ochre band along the gun deck's ports
  paint: [
    { y0: -99, y1: 0.15, paint: 'copper' },
    { y0: 0.15, y1: 1.2, paint: 'black' },
    { y0: 1.2, y1: 3.05, paint: 'ochre' },
    { y0: 3.05, y1: 5.5, paint: 'black' },
    { y0: 5.5, y1: 99, paint: 'ochreDark' },
  ],
  inside: 'red', // the gun deck's sides and the bulwarks inboard: red ochre
};

/** The inboard face of the side at x, y (the hull's half-breadth less its thickness). */
export function innerHalf(x, y) {
  return Math.max(0, halfBreadth(x, y) - HULL.frame);
}

/** The x where the hull's half-breadth at height y falls to `half` (forward of amidships, or aft). */
export function xAtHalf(y, half, forward = true) {
  let lo = forward ? 3 : sternX(y);
  let hi = forward ? stemX(y) : -7;
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    const b = halfBreadth(m, y);
    if (forward ? b > half : b < half) lo = m;
    else hi = m;
  }
  return (lo + hi) / 2;
}

/**
 * A deck's outline at height y (the inboard face of the sides, less `inset`), between x0 and x1:
 * [[x, z], ...] counter-clockwise from above (the starboard side aft to forward, back along port).
 */
export function deckOutline(y, x0 = -Infinity, x1 = Infinity, inset = 0, step = 0.5) {
  const a = Math.max(x0, sternX(y) + 0.05);
  const b = Math.min(x1, stemX(y) - 0.05);
  const xs = [];
  for (let x = a; x < b; x += step) xs.push(x);
  xs.push(b);
  const half = (x) => Math.max(0.05, innerHalf(x, y) - inset);
  const stbd = xs.map((x) => [r3(x), r3(-half(x))]);
  const port = xs.slice().reverse().map((x) => [r3(x), r3(half(x))]);
  return [...stbd, ...port];
}

/** Whether (x, z) is inside an outline (even-odd). */
export function inOutline(outline, x, z) {
  let inside = false;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) {
    const [xi, zi] = outline[i];
    const [xj, zj] = outline[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

/** The area of an outline (m²). */
export function outlineArea(outline) {
  let a = 0;
  for (let i = 0, j = outline.length - 1; i < outline.length; j = i++) a += (outline[j][0] + outline[i][0]) * (outline[j][1] - outline[i][1]);
  return Math.abs(a) / 2;
}

// ------------------------------------------------------------------ masts and spars

/**
 * The masts: where each is stepped (its foot on the keelson), its pieces (lower mast, topmast,
 * topgallant: foot, head, radius at the partners and at the head), its top (the platform at the
 * lower masthead) and crosstrees (at the topmast head), its yards. Heights over the waterline.
 */
const MASTS = [
  {
    id: 'fore', x: 15.5, deck: 'forecastle',
    lower: { y0: -4.6, y1: 20.0, r0: 0.38, r1: 0.3 },
    top: { y: 17.4, width: 4.8, length: 3.3 },
    topmast: { y0: 16.0, y1: 29.0, r0: 0.25, r1: 0.18 },
    crosstrees: { y: 27.5, width: 3.0 },
    topgallant: { y0: 27.4, y1: 38.4, r0: 0.15, r1: 0.08 },
    yards: [
      { id: 'foreYard', y: 16.6, length: 18.6, radius: 0.22, sail: 'foreCourse' },
      { id: 'foreTopsailYard', y: 27.0, lowered: 20.6, length: 14.0, radius: 0.17, sail: 'foreTopsail' },
      { id: 'foreTopgallantYard', y: 35.0, lowered: 29.6, length: 9.0, radius: 0.11, sail: 'foreTopgallant' },
    ],
  },
  {
    id: 'main', x: 1.0, deck: 'upper',
    lower: { y0: -4.8, y1: 22.0, r0: 0.42, r1: 0.33 },
    top: { y: 19.2, width: 5.2, length: 3.6 },
    topmast: { y0: 18.0, y1: 32.2, r0: 0.27, r1: 0.19 },
    crosstrees: { y: 30.6, width: 3.2 },
    topgallant: { y0: 30.4, y1: 43.0, r0: 0.16, r1: 0.08 },
    yards: [
      { id: 'mainYard', y: 18.4, length: 21.0, radius: 0.24, sail: 'mainCourse' },
      { id: 'mainTopsailYard', y: 30.0, lowered: 22.6, length: 15.8, radius: 0.18, sail: 'mainTopsail' },
      { id: 'mainTopgallantYard', y: 39.0, lowered: 32.8, length: 10.0, radius: 0.12, sail: 'mainTopgallant' },
    ],
  },
  {
    id: 'mizzen', x: -14.0, deck: 'quarterdeck',
    lower: { y0: -1.0, y1: 17.0, r0: 0.29, r1: 0.22 },
    top: { y: 14.8, width: 3.6, length: 2.6 },
    topmast: { y0: 13.8, y1: 24.2, r0: 0.18, r1: 0.12 },
    crosstrees: { y: 22.8, width: 2.4 },
    topgallant: { y0: 22.6, y1: 28.6, r0: 0.1, r1: 0.06 },
    yards: [
      { id: 'crossjackYard', y: 14.0, length: 14.0, radius: 0.16, sail: null },
      { id: 'mizzenTopsailYard', y: 22.4, lowered: 17.6, length: 10.0, radius: 0.13, sail: 'mizzenTopsail' },
    ],
  },
];

/** The yards hang on the fore side of their mast (m forward of its axis). */
const YARD_FWD = 0.55;

function buildMasts() {
  const masts = [];
  const yards = {};
  for (const M of MASTS) {
    const yardsOut = M.yards.map((Y) => {
      const y = { id: Y.id, mast: M.id, x: r3(M.x + YARD_FWD), y: Y.y, lowered: Y.lowered ?? Y.y, length: Y.length, radius: Y.radius, sail: Y.sail, at: P(M.x + YARD_FWD, Y.y, 0) };
      yards[Y.id] = y;
      return y;
    });
    masts.push({
      id: M.id,
      x: M.x,
      deck: M.deck,
      step: P(M.x, M.lower.y0, 0),
      height: M.topgallant.y1,
      rake: 0,
      radius: M.lower.r0,
      parts: [
        { id: `${M.id}Lower`, kind: 'lower', a: P(M.x, M.lower.y0, 0), b: P(M.x, M.lower.y1, 0), r0: M.lower.r0, r1: M.lower.r1 },
        { id: `${M.id}Topmast`, kind: 'topmast', a: P(M.x, M.topmast.y0, 0), b: P(M.x, M.topmast.y1, 0), r0: M.topmast.r0, r1: M.topmast.r1 },
        { id: `${M.id}Topgallant`, kind: 'topgallant', a: P(M.x, M.topgallant.y0, 0), b: P(M.x, M.topgallant.y1, 0), r0: M.topgallant.r0, r1: M.topgallant.r1 },
      ],
      // the top: a platform round the lower masthead (its fore edge rounded), the hole for the shrouds (the lubber's hole) by the mast
      tops: [
        { id: `${M.id}Top`, kind: 'top', y: M.top.y, centre: P(M.x - 0.25, M.top.y, 0), width: M.top.width, length: M.top.length, hole: { x0: r3(M.x - 0.9), x1: r3(M.x + 0.7), z: 0.75 } },
        { id: `${M.id}Crosstrees`, kind: 'crosstrees', y: M.crosstrees.y, centre: P(M.x, M.crosstrees.y, 0), width: M.crosstrees.width, length: 1.4 },
      ],
      cap: { lower: P(M.x, M.lower.y1, 0), topmast: P(M.x, M.topmast.y1, 0) },
      hounds: { lower: r3(M.top.y - 0.5), topmast: r3(M.crosstrees.y - 0.4), topgallant: r3(M.topgallant.y1 - 1.6) },
      yards: yardsOut,
    });
  }
  return { masts, yards };
}

/** The bowsprit (steeved up 30°), its jib boom, the spanker's gaff and boom. */
const STEEVE = (30 * PI) / 180;
function buildSpars() {
  const c = Math.cos(STEEVE);
  const s = Math.sin(STEEVE);
  const heel = [17.6, 6.2, 0];
  const at = (d) => P(heel[0] + d * c, heel[1] + d * s, 0);
  const bowsprit = { id: 'bowsprit', a: P(...heel), b: at(14.0), r0: 0.36, r1: 0.25, cap: at(13.4) };
  const jibBoom = { id: 'jibBoom', a: at(10.5), b: at(22.6), r0: 0.16, r1: 0.1 };
  const mz = MASTS[2].x;
  const gaffA = [mz - 0.35, 15.0, 0];
  const gaffAng = (40 * PI) / 180;
  const gaff = { id: 'gaff', a: P(...gaffA), b: P(gaffA[0] - 9.5 * Math.cos(gaffAng), gaffA[1] + 9.5 * Math.sin(gaffAng), 0), r0: 0.14, r1: 0.1 };
  const boom = { id: 'boom', a: P(mz - 0.35, 8.0, 0), b: P(mz - 12.2, 8.4, 0), r0: 0.16, r1: 0.12 };
  return { bowsprit, jibBoom, gaff, boom };
}

// ------------------------------------------------------------------ sails

/** A triangle's or quadrilateral's area (3D corners in order). */
function polyArea(pts) {
  let ax = 0, ay = 0, az = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const u = pts[i].map((v, k) => v - pts[0][k]);
    const w = pts[i + 1].map((v, k) => v - pts[0][k]);
    ax += u[1] * w[2] - u[2] * w[1];
    ay += u[2] * w[0] - u[0] * w[2];
    az += u[0] * w[1] - u[1] * w[0];
  }
  return Math.hypot(ax, ay, az) / 2;
}

/**
 * The sails' corners in their rest pose (set, the yards square). A square sail's head is laced
 * to its yard (inside the yardarms), its clews sheeted to the yardarms of the yard below (a
 * topsail, a topgallant) or, a course, out to the side and down towards the deck.
 */
function buildSails(yards, spars, masts) {
  const sails = [];
  const square = (id, mast, yardId, footY, footHalf, below) => {
    const Y = yards[yardId];
    const hh = Y.length / 2 - 0.6;
    const x = Y.x + 0.12; // (the cloth just forward of the yard)
    const corners = { headL: P(x, Y.y - 0.15, hh), headR: P(x, Y.y - 0.15, -hh), footL: P(x + 0.25, footY, footHalf), footR: P(x + 0.25, footY, -footHalf) };
    sails.push({ id, kind: 'square', mast, yard: yardId, below, corners, area: r3(polyArea([corners.headL, corners.headR, corners.footR, corners.footL])) });
  };
  const Y = yards;
  square('foreCourse', 'fore', 'foreYard', 8.4, 10.2, null);
  square('foreTopsail', 'fore', 'foreTopsailYard', Y.foreYard.y + 0.35, Y.foreYard.length / 2 - 0.7, 'foreYard');
  square('foreTopgallant', 'fore', 'foreTopgallantYard', Y.foreTopsailYard.y + 0.3, Y.foreTopsailYard.length / 2 - 0.6, 'foreTopsailYard');
  square('mainCourse', 'main', 'mainYard', 8.6, 11.4, null);
  square('mainTopsail', 'main', 'mainTopsailYard', Y.mainYard.y + 0.35, Y.mainYard.length / 2 - 0.7, 'mainYard');
  square('mainTopgallant', 'main', 'mainTopgallantYard', Y.mainTopsailYard.y + 0.3, Y.mainTopsailYard.length / 2 - 0.6, 'mainTopsailYard');
  square('mizzenTopsail', 'mizzen', 'mizzenTopsailYard', Y.crossjackYard.y + 0.3, Y.crossjackYard.length / 2 - 0.6, 'crossjackYard');
  // the jibs and staysails: each on its stay (tack at the stay's foot end, head up it), the clew aft and down
  const fa = (id, stay, t0, t1, clew, mast) => {
    const tack = lerp3(stay.a, stay.b, t0).map(r3);
    const head = lerp3(stay.a, stay.b, t1).map(r3);
    const corners = { tack, head, clew: P(...clew) };
    sails.push({ id, kind: 'fore-and-aft', shape: 'triangle', mast, stay: stay.id, corners, area: r3(polyArea([tack, head, corners.clew])) });
  };
  const fm = masts.find((m) => m.id === 'fore');
  const mm = masts.find((m) => m.id === 'main');
  const zm = masts.find((m) => m.id === 'mizzen');
  // the stays the headsails and staysails set on (their lower end first)
  const stays = {
    foreTopmastStay: { id: 'foreTopmastStay', a: spars.bowsprit.cap, b: P(fm.x + 0.2, fm.hounds.topmast + 0.2, 0) },
    jibStay: { id: 'jibStay', a: lerp3(spars.jibBoom.a, spars.jibBoom.b, 0.55).map(r3), b: P(fm.x + 0.2, fm.hounds.topmast + 0.5, 0) },
    flyingJibStay: { id: 'flyingJibStay', a: P(...spars.jibBoom.b), b: P(fm.x + 0.12, fm.hounds.topgallant + 0.2, 0) },
    mainStay: { id: 'mainStay', a: P(19.0, DECK_Y.forecastle + 0.4, 0.6), b: P(mm.x + 0.35, mm.hounds.lower, 0) },
    mainTopmastStay: { id: 'mainTopmastStay', a: P(fm.x + 0.2, fm.tops[0].y + 0.6, 0), b: P(mm.x + 0.22, mm.hounds.topmast, 0) },
    mizzenStay: { id: 'mizzenStay', a: P(mm.x - 0.5, DECK_Y.upper + 2.6, 0), b: P(zm.x + 0.25, zm.hounds.lower, 0) },
  };
  fa('foreTopmastStaysail', stays.foreTopmastStay, 0.03, 0.62, [22.2, 8.6, 0], 'fore');
  fa('jib', stays.jibStay, 0.02, 0.78, [21.0, 10.4, 0], 'fore');
  fa('flyingJib', stays.flyingJibStay, 0.02, 0.72, [23.6, 15.2, 0], 'fore');
  fa('mainStaysail', stays.mainStay, 0.3, 0.8, [mm.x + 2.6, 9.4, 0], 'main');
  fa('mainTopmastStaysail', stays.mainTopmastStay, 0.05, 0.8, [mm.x + 2.6, 21.0, 0], 'main');
  fa('mizzenStaysail', stays.mizzenStay, 0.12, 0.75, [zm.x + 2.4, 8.6, 0], 'mizzen');
  // the spanker: laced to the gaff and the boom, its luff to the mizzen (hoops)
  const g = spars.gaff;
  const bm = spars.boom;
  const throat = lerp3(g.a, g.b, 0.04).map(r3);
  const peak = lerp3(g.a, g.b, 0.97).map(r3);
  const clew = [r3(bm.a[0] + (bm.b[0] - bm.a[0]) * 0.94), r3(bm.a[1] + 0.25 + (bm.b[1] - bm.a[1]) * 0.94), 0];
  const tack = P(bm.a[0] - 0.05, bm.a[1] + 0.3, 0);
  const sp = { throat, peak, clew, tack };
  sails.push({ id: 'spanker', kind: 'fore-and-aft', shape: 'gaff', mast: 'mizzen', gaff: 'gaff', boom: 'boom', corners: sp, area: r3(polyArea([sp.tack, sp.clew, sp.peak, sp.throat])) });
  return { sails, stays };
}

// ------------------------------------------------------------------ pins and rails

/**
 * The belaying pins: pin rails along the inboard face of the bulwarks (at the gangways, the
 * quarterdeck and the forecastle), fife rails round each mast's foot. Every running line ends on
 * its own pin.
 */
function buildPins(masts) {
  const rails = [];
  const pins = [];
  const rail = (id, kind, deck, side, pts) => {
    const R = { id, kind, deck, side, pins: [] };
    pts.forEach((at, k) => {
      const pid = `${id}.${k}`;
      pins.push({ id: pid, at: at.map(r3), rail: id, side });
      R.pins.push(pid);
    });
    rails.push(R);
  };
  const y = DECK_Y.gangway + 0.85;
  for (const side of ['port', 'starboard']) {
    const s = sideSign(side);
    // along the bulwark from the quarterdeck's after end to the forecastle's fore end: pins every 0.32 m
    const pts = [];
    for (let x = -21.6; x <= 20.6; x += 0.32) {
      if (masts.some((m) => Math.abs(x - m.x) < 0.25)) continue;
      pts.push([x, y, s * (innerHalf(x, y) - 0.12)]);
    }
    rail(`rail.${side}`, 'pinRail', 'gangway', side, pts);
  }
  for (const M of masts) {
    const dy = DECK_Y[M.deck] + 0.85;
    // a rail fore and aft of the mast with its pins across the ship; the bitts' heads at its ends
    const pts = [];
    for (const dx of [0.95, -0.95]) for (let z = -1.05; z <= 1.06; z += 0.3) pts.push([M.x + dx, dy, z]);
    rail(`fife.${M.id}`, 'fifeRail', M.deck, null, pts);
  }
  return { pins, rails };
}

// ------------------------------------------------------------------ rigging

function buildRigging(masts, yards, spars, sails, stays, pinsAll) {
  const rig = [];
  const ratlines = [];
  const used = new Set();
  const pinsById = Object.fromEntries(pinsAll.pins.map((p) => [p.id, p]));
  /** The free pin nearest to `want` among the rails given (by id prefix), on `side` if given. */
  const pinNear = (want, rails, side = null, fallback = true) => {
    let best = null;
    let bd = Infinity;
    for (const p of pinsAll.pins) {
      if (used.has(p.id)) continue;
      if (!rails.some((r) => p.rail.startsWith(r))) continue;
      if (side && p.side && p.side !== side) continue;
      const d = dist3(p.at, want);
      if (d < bd) {
        bd = d;
        best = p;
      }
    }
    // (its rails full: the nearest free pin on the pin rails along the side)
    if (!best && fallback) return pinNear(want, ['rail', 'fife'], side, false);
    if (!best) throw new Error(`no free pin near ${want}`);
    used.add(best.id);
    return best;
  };
  const add = (o) => {
    rig.push({ radius: 0.012, via: [], pin: null, ...o });
    return o.id;
  };
  const running = (o, want, rails, side = null) => {
    const p = pinNear(want, rails, side);
    return add({ ...o, to: p.at, pin: p.id });
  };
  const M = Object.fromEntries(masts.map((m) => [m.id, m]));
  const chY = DECK_Y.gangway + 0.6; // the channels: outside the bulwarks at the gangways' height
  const chainX = { fore: [], main: [], mizzen: [] };
  const NSHROUDS = { fore: 8, main: 9, mizzen: 6 };
  // ---- standing rigging
  for (const m of masts) {
    const n = NSHROUDS[m.id];
    for (const side of ['port', 'starboard']) {
      const s = sideSign(side);
      const ids = [];
      for (let k = 0; k < n; k++) {
        const x = m.x + 0.75 - 0.78 * k;
        const z = s * (halfBreadth(x, chY) + 0.72);
        const deadeye = P(x, chY + 0.55, z);
        chainX[m.id].push(x);
        ids.push(add({ id: `${m.id}.shroud.${side}.${k}`, kind: 'shroud', mast: m.id, side, level: 'lower', from: P(m.x, m.hounds.lower, s * 0.32), to: deadeye, chainplate: P(x, chY - 1.3, z * 0.985), radius: 0.035 }));
      }
      const r = ratlineSet(`${m.id}.ratlines.${side}`, m.id, side, 'lower', ids, rig);
      ratlines.push(r);
      // the futtock shrouds (from the top's rim in under it to the mast) and the topmast shrouds over it
      const tp = m.tops[0];
      const tn = m.id === 'mizzen' ? 3 : 4;
      const tids = [];
      for (let k = 0; k < tn; k++) {
        const x = m.x + 0.35 - (0.6 * k * 3) / (tn - 1);
        const rim = P(x, tp.y + 0.12, s * (tp.width / 2 - 0.15));
        add({ id: `${m.id}.futtock.${side}.${k}`, kind: 'futtock', mast: m.id, side, from: rim, to: P(m.x, tp.y - 2.4, s * 0.3), radius: 0.025 });
        tids.push(add({ id: `${m.id}.topmastShroud.${side}.${k}`, kind: 'shroud', mast: m.id, side, level: 'topmast', from: P(m.x, m.hounds.topmast, s * 0.2), to: rim, radius: 0.025 }));
      }
      ratlines.push(ratlineSet(`${m.id}.topmastRatlines.${side}`, m.id, side, 'topmast', tids, rig));
      const ct = m.tops[1];
      for (let k = 0; k < 2; k++)
        add({ id: `${m.id}.topgallantShroud.${side}.${k}`, kind: 'shroud', mast: m.id, side, level: 'topgallant', from: P(m.x, m.hounds.topgallant, s * 0.1), to: P(m.x - 0.3 - 0.5 * k, ct.y + 0.1, s * (ct.width / 2)), radius: 0.018 });
      // backstays: two from the topmast head, one from the topgallant's, down to the channel aft of the shrouds
      const xb = m.x + 0.75 - 0.78 * n;
      for (let k = 0; k < 2; k++) {
        const x = xb - 0.7 * k;
        add({ id: `${m.id}.topmastBackstay.${side}.${k}`, kind: 'backstay', mast: m.id, side, from: P(m.x, m.hounds.topmast + 0.3, s * 0.18), to: P(x, chY + 0.55, s * (halfBreadth(x, chY) + 0.72)), radius: 0.03 });
      }
      const x = xb - 1.4;
      add({ id: `${m.id}.topgallantBackstay.${side}`, kind: 'backstay', mast: m.id, side, from: P(m.x, m.hounds.topgallant + 0.2, s * 0.1), to: P(x, chY + 0.55, s * (halfBreadth(x, chY) + 0.72)), radius: 0.022 });
    }
  }
  // the stays: forward from each masthead
  const fm = M.fore;
  add({ id: 'foreStay', kind: 'stay', mast: 'fore', from: P(fm.x + 0.3, fm.hounds.lower, 0), to: P(...lerp3(spars.bowsprit.a, spars.bowsprit.b, 0.45)), radius: 0.06 });
  for (const st of Object.values(stays)) add({ id: st.id, kind: 'stay', mast: st.id.startsWith('main') ? 'main' : st.id.startsWith('mizzen') ? 'mizzen' : 'fore', from: st.b, to: st.a, radius: st.id === 'mainStay' ? 0.065 : 0.04 });
  add({ id: 'mainTopgallantStay', kind: 'stay', mast: 'main', from: P(M.main.x + 0.12, M.main.hounds.topgallant + 0.2, 0), to: P(fm.x + 0.15, fm.hounds.topmast + 0.9, 0), radius: 0.022 });
  add({ id: 'mizzenTopmastStay', kind: 'stay', mast: 'mizzen', from: P(M.mizzen.x + 0.18, M.mizzen.hounds.topmast, 0), to: P(M.main.x - 0.2, M.main.tops[0].y + 0.5, 0), radius: 0.025 });
  // the bowsprit held down to the stem (bobstays) and to the bows (its shrouds)
  const bs = spars.bowsprit;
  for (let k = 0; k < 2; k++) add({ id: `bobstay.${k}`, kind: 'bobstay', from: P(...lerp3(bs.a, bs.b, 0.62 + 0.3 * k)), to: P(stemX(1.2 - k * 0.6) - 0.05, 1.2 - k * 0.6, 0), radius: 0.04 });
  for (const side of ['port', 'starboard'])
    add({ id: `bowspritShroud.${side}`, kind: 'bowspritShroud', side, from: P(...lerp3(bs.a, bs.b, 0.75)), to: P(20.4, 4.6, sideSign(side) * (halfBreadth(20.4, 4.6) + 0.1)), radius: 0.035 });
  // ---- running rigging, sail by sail
  const sailById = Object.fromEntries(sails.map((s) => [s.id, s]));
  const nearDeck = (x, z, deckY = DECK_Y.gangway) => [x, deckY + 0.85, z];
  for (const S of sails.filter((q) => q.kind === 'square')) {
    const Y = yards[S.yard];
    const m = M[S.mast];
    const fife = [`fife.${m.id}`];
    const C = S.corners;
    const mastDeckY = DECK_Y[m.deck];
    const hh = Y.length / 2;
    S.halyard = null;
    S.sheets = [];
    S.tacks = [];
    S.braces = [];
    S.clewlines = [];
    S.buntlines = [];
    S.lifts = [];
    // the halyard (a topsail's, a topgallant's: from the yard's slings up through the masthead and down to the deck; a course's jeers)
    const lower = !Y.lowered || Y.lowered === Y.y;
    const hid = `${S.id}.halyard`;
    running({ id: hid, kind: lower ? 'jeers' : 'halyard', sail: S.id, mast: m.id, from: P(Y.x, Y.y + 0.2, 0), via: [P(m.x - 0.3, lower ? m.hounds.lower + 0.4 : Y.id.includes('Topgallant') ? m.hounds.topgallant + 0.3 : m.hounds.topmast + 0.4, 0)] }, nearDeck(m.x - 1, 0.6, mastDeckY), fife);
    S.halyard = hid;
    for (const side of ['port', 'starboard']) {
      const s = sideSign(side);
      const L = side === 'port';
      const clew = L ? C.footL : C.footR;
      const arm = P(Y.x, Y.y, s * (hh - 0.3));
      // sheets: a course's aft to the side; a topsail's through the yardarm below and in along it to the mast, down to the fife rail
      const sid = `${S.id}.sheet.${side}`;
      if (!S.below) running({ id: sid, kind: 'sheet', sail: S.id, side, from: clew, via: [P(clew[0] - 6, DECK_Y.gangway + 1.0, s * (halfBreadth(clew[0] - 6, chY) + 0.2))] }, nearDeck(clew[0] - 6.5, s * 5), ['rail'], side);
      else {
        const B = yards[S.below];
        running({ id: sid, kind: 'sheet', sail: S.id, side, from: clew, via: [P(B.x, B.y, s * (B.length / 2 - 0.5)), P(B.x, B.y - 0.3, s * 0.4)] }, nearDeck(m.x + 1, s * 0.6, mastDeckY), fife);
      }
      S.sheets.push(sid);
      // a course's tack: forward to the bow (a boomkin, a chesstree)
      if (!S.below) {
        const tid = `${S.id}.tack.${side}`;
        running({ id: tid, kind: 'tack', sail: S.id, side, from: clew, via: [P(clew[0] + 5.5, DECK_Y.gangway + 1.0, s * (halfBreadth(clew[0] + 5.5, chY) + 0.15))] }, nearDeck(clew[0] + 5.2, s * 5), ['rail'], side);
        S.tacks.push(tid);
      }
      // braces: from the yardarm aft (the fore's to the main stay and down to the gangway, the main's to the quarterdeck, the mizzen's forward to the main shrouds)
      const bid = `${Y.id}.brace.${side}`;
      const lead = m.id === 'fore' ? [M.main.x + 1.5, Y.y - 4, s * 1.2] : m.id === 'main' ? [-17.5, Math.min(Y.y - 6, 14), s * 4.5] : [M.main.x - 2.5, Math.min(Y.y - 2, 15), s * 3.8];
      const bwant = m.id === 'fore' ? nearDeck(M.main.x + 2.5, s * 5) : m.id === 'main' ? nearDeck(-17, s * 5) : nearDeck(M.main.x - 4, s * 5);
      running({ id: bid, kind: 'brace', sail: S.id, yard: Y.id, side, from: arm, via: [P(...lead)] }, bwant, ['rail'], side);
      S.braces.push(bid);
      // lifts: yardarm to masthead (the yard's weight; standing while it hangs)
      add({ id: `${Y.id}.lift.${side}`, kind: 'lift', yard: Y.id, side, from: arm, to: P(m.x, Y.y + (lower ? 2.6 : 2.0), s * 0.25), radius: 0.018 });
      // clewlines: clew up to the yard, down to the fife rail; buntlines: the foot up to the yard over the sail's fore side
      const cid = `${S.id}.clewline.${side}`;
      running({ id: cid, kind: 'clewline', sail: S.id, side, from: clew, via: [P(Y.x, Y.y - 0.1, s * (hh * 0.45)), P(m.x, Y.y + 0.5, s * 0.3)] }, nearDeck(m.x - 1, s * 0.6, mastDeckY), fife);
      S.clewlines.push(cid);
      for (let k = 0; k < 2; k++) {
        const u = 0.2 + 0.32 * k;
        const foot = lerp3(C.footR, C.footL, L ? 0.5 + u : 0.5 - u).map(r3);
        const bid2 = `${S.id}.buntline.${side}.${k}`;
        running({ id: bid2, kind: 'buntline', sail: S.id, side, from: foot, via: [P(Y.x + 0.25, Y.y + 0.3, s * (0.4 + 0.25 * k)), P(m.x, m.id === 'mizzen' || lower ? m.tops[0].y : m.tops[1].y, s * 0.4)] }, nearDeck(m.x + 1, s * 0.6, mastDeckY), [...fife, 'rail'], null);
        S.buntlines.push(bid2);
      }
    }
  }
  for (const S of sails.filter((q) => q.kind === 'fore-and-aft')) {
    const C = S.corners;
    S.sheets = [];
    S.braces = [];
    S.clewlines = [];
    S.buntlines = [];
    S.tacks = [];
    if (S.shape === 'triangle') {
      const mast = M[S.mast];
      const hid = `${S.id}.halyard`;
      running({ id: hid, kind: 'halyard', sail: S.id, mast: mast.id, from: C.head, via: [P(stays[S.stay].b[0] - 0.3, stays[S.stay].b[1] + 0.2, 0)] }, nearDeck(mast.x - 1, 0.5, DECK_Y[mast.deck]), [`fife.${mast.id}`, 'rail']);
      S.halyard = hid;
      const did = `${S.id}.downhaul`;
      running({ id: did, kind: 'downhaul', sail: S.id, from: C.head, via: [C.tack] }, nearDeck(19.5, 2.5), ['rail'], 'port');
      S.downhaul = did;
      for (const side of ['port', 'starboard']) {
        const s = sideSign(side);
        const sid = `${S.id}.sheet.${side}`;
        const x = C.clew[0] - 3;
        running({ id: sid, kind: 'sheet', sail: S.id, side, from: C.clew, via: [P(x, DECK_Y.gangway + 1.0, s * (halfBreadth(x, chY) + 0.1))] }, nearDeck(x - 0.5, s * 5), ['rail'], side);
        S.sheets.push(sid);
      }
    } else {
      // the spanker: throat and peak halyards to the mizzen's fife rail, the outhaul along the boom, brails, the sheet from the boom's end to the taffrail
      const z = M.mizzen;
      S.halyard = running({ id: 'spanker.throatHalyard', kind: 'halyard', sail: S.id, from: C.throat, via: [P(z.x, z.hounds.lower + 0.3, 0)] }, nearDeck(z.x - 1, -0.5, DECK_Y.quarterdeck), ['fife.mizzen']);
      S.peakHalyard = running({ id: 'spanker.peakHalyard', kind: 'halyard', sail: S.id, from: C.peak, via: [P(z.x, z.hounds.lower + 0.6, 0)] }, nearDeck(z.x - 1, 0.5, DECK_Y.quarterdeck), ['fife.mizzen']);
      S.outhaul = running({ id: 'spanker.outhaul', kind: 'outhaul', sail: S.id, from: C.clew, via: [P(z.x - 0.6, 8.0, 0)] }, nearDeck(z.x + 1, 0, DECK_Y.quarterdeck), ['fife.mizzen']);
      S.brails = [];
      for (const side of ['port', 'starboard'])
        for (let k = 0; k < 2; k++) {
          const t = 0.35 + 0.35 * k;
          const id = `spanker.brail.${side}.${k}`;
          running({ id, kind: 'brail', sail: S.id, side, from: P(...lerp3(C.tack, C.clew, t).map((v, j) => (j === 1 ? v + 2 + 2 * k : v))), via: [P(z.x - 0.4, 14 - k, sideSign(side) * 0.3)] }, nearDeck(z.x + 1, sideSign(side) * 0.8, DECK_Y.quarterdeck), ['fife.mizzen', 'rail'], null);
          S.brails.push(id);
        }
      const sid = 'spanker.sheet';
      running({ id: sid, kind: 'sheet', sail: S.id, from: C.clew, via: [P(-22.3, railY(-22.3), 0)] }, nearDeck(-21.5, 4), ['rail']);
      S.sheets.push(sid);
    }
  }
  // the gaff's vangs (they hold it against the wind): to the quarterdeck's sides
  for (const side of ['port', 'starboard']) {
    const s = sideSign(side);
    running({ id: `gaff.vang.${side}`, kind: 'vang', side, from: spars.gaff.b, via: [] }, nearDeck(-21, s * 4.5), ['rail'], side);
  }
  // every running line's lead: its last point before the pin, and its length
  for (const R of rig) {
    const pts = [R.from, ...R.via, R.to];
    let len = 0;
    for (let k = 1; k < pts.length; k++) len += dist3(pts[k - 1], pts[k]);
    R.length = r3(len);
  }
  void pinsById;
  return { rig, ratlines };
}

/** Ratlines across a set of shrouds (side by side): rungs every `spacing` m up from the deadeyes. */
function ratlineSet(id, mast, side, level, shroudIds, rig, spacing = 0.38) {
  const S = shroudIds.map((sid) => rig.find((r) => r.id === sid));
  const lo = Math.max(...S.map((r) => Math.min(r.from[1], r.to[1]))) + 0.45;
  const hi = Math.min(...S.map((r) => Math.max(r.from[1], r.to[1]))) - 0.5;
  const rungs = Math.max(0, Math.floor((hi - lo) / spacing) + 1);
  // (corners of the climbable quad: the first and last shroud at the lowest and highest rung)
  const at = (r, y) => {
    const a = r.to[1] < r.from[1] ? r.to : r.from;
    const b = r.to[1] < r.from[1] ? r.from : r.to;
    return lerp3(a, b, (y - a[1]) / (b[1] - a[1])).map(r3);
  };
  const f = S[0];
  const l = S[S.length - 1];
  return { id, mast, side, level, shrouds: shroudIds, spacing, rungs, y0: r3(lo), y1: r3(lo + (rungs - 1) * spacing), corners: [at(f, lo), at(l, lo), at(l, hi), at(f, hi)] };
}

// ------------------------------------------------------------------ guns

const GUN18 = { calibre: 0.1371, weight: 2130, shot: 8.2, length: 2.75, recoil: 1.4, axisH: 0.82, carriage: { length: 1.5, width: 0.95, height: 0.62, truck: 0.23 } };
const GUN8 = { calibre: 0.1046, weight: 1100, shot: 3.7, length: 2.3, recoil: 1.2, axisH: 0.72, carriage: { length: 1.25, width: 0.8, height: 0.52, truck: 0.19 } };
/** The gun deck's ports: 13 a side, 2.75 m apart; the upper deck's: three a side on the quarterdeck, two on the forecastle. */
export const GUN_DECK_PORTS = Array.from({ length: 13 }, (_, k) => r3(-18.6 + k * 2.75));
export const UPPER_PORTS = [
  { x: -21.0, level: 'quarterdeck' },
  { x: -19.0, level: 'quarterdeck' },
  { x: -12.2, level: 'quarterdeck' },
  { x: 17.6, level: 'forecastle' },
  { x: 20.0, level: 'forecastle' },
];

function buildGuns() {
  const guns = [];
  const make = (id, deck, level, side, index, x, G, deckY, port) => {
    const s = sideSign(side);
    const ay = deckY + G.axisH; // the bore's axis
    const outer = halfBreadth(x, port.y0 + 0.3); // the hull's face at the port
    const inner = outer - HULL.frame;
    // run out: the carriage's front against the side, the muzzle out through the port
    const front = inner - 0.04;
    const rear = front - G.carriage.length;
    const muzzleZ = front + 0.16 + G.length * 0.36;
    const breechZ = muzzleZ - G.length;
    const trunZ = muzzleZ - G.length * 0.62;
    const run = (zz) => r3(s * zz);
    const axis = [0, 0, s];
    // its crew at the gun run in (for loading): the carriage back by its recoil
    const ri = G.recoil;
    const crewSpots = [
      { role: 'captain', at: P(x, deckY, s * (breechZ - ri - 0.75)), facing: axis },
      { role: 'loader', at: P(x + 0.78, deckY, s * (muzzleZ - ri - 0.35)), facing: [-1, 0, 0] },
      { role: 'sponger', at: P(x - 0.78, deckY, s * (muzzleZ - ri - 0.35)), facing: [1, 0, 0] },
      { role: 'tackle', at: P(x + 0.95, deckY, s * (rear - ri + 0.1)), facing: axis },
      { role: 'tackle', at: P(x - 0.95, deckY, s * (rear - ri + 0.1)), facing: axis },
      { role: 'handspike', at: P(x + 0.45, deckY, s * (rear - ri - 0.55)), facing: axis },
      { role: 'powder', at: P(x, deckY, s * (rear - ri - 1.7)), facing: axis },
    ];
    if (deck === 'gun') crewSpots.push({ role: 'tackle', at: P(x + 0.95, deckY, s * (rear - ri + 0.9)), facing: axis }, { role: 'tackle', at: P(x - 0.95, deckY, s * (rear - ri + 0.9)), facing: axis });
    guns.push({
      id, deck, level, side, index,
      at: P(x, deckY, run((front + rear) / 2)),
      port: { centre: P(x, (port.y0 + port.y1) / 2, s * outer), width: port.w, height: r3(port.y1 - port.y0), sill: port.y0, head: port.y1, lid: { hinge: P(x, port.y1, s * (outer + 0.04)), width: r3(port.w + 0.1), height: r3(port.y1 - port.y0 + 0.08) } },
      axis,
      muzzle: P(x, ay, run(muzzleZ)),
      breech: P(x, ay, run(breechZ)),
      trunnion: P(x, ay, run(trunZ)),
      carriage: { front: P(x, deckY, run(front)), rear: P(x, deckY, run(rear)), ...G.carriage },
      recoil: G.recoil,
      weight: G.weight,
      calibre: G.calibre,
      shot: G.shot,
      length: G.length,
      crewSpots,
      // beside it: a rack of shot on the side between this port and the next, a cartridge box, the rammer and sponge on hooks under the beams over it
      rack: { at: P(x - 1.35, deckY, run(inner - 0.18)), count: deck === 'gun' ? 10 : 6, ball: r3(G.calibre * 0.48) },
      cartridges: { at: P(x + 1.3, deckY, run(inner - 0.35)), count: 4 },
      rammer: { a: P(x - 0.55, deckY + (deck === 'gun' ? 1.75 : 1.0), run(front - 0.1)), b: P(x - 0.55, deckY + (deck === 'gun' ? 1.75 : 1.0), run(front - 3.4)) },
      sponge: { a: P(x + 0.55, deckY + (deck === 'gun' ? 1.75 : 1.0), run(front - 0.1)), b: P(x + 0.55, deckY + (deck === 'gun' ? 1.75 : 1.0), run(front - 3.4)) },
      tub: { at: P(x - 1.2, deckY, run(rear - 1.6)), linstock: P(x - 1.2, deckY + 0.9, run(rear - 1.6)) },
    });
  };
  for (const side of ['port', 'starboard']) {
    GUN_DECK_PORTS.forEach((x, k) => make(`gun.${side}.${k + 1}`, 'gun', 'gun', side, k + 1, x, GUN18, DECK_Y.gun, { y0: DECK_Y.gun + 0.5, y1: DECK_Y.gun + 1.25, w: 0.8 }));
    UPPER_PORTS.forEach((u, k) => make(`upper.${side}.${k + 1}`, 'upper', u.level, side, k + 1, u.x, GUN8, DECK_Y[u.level], { y0: DECK_Y[u.level] + 0.45, y1: DECK_Y[u.level] + 1.05, w: 0.68 }));
  }
  return guns;
}

// ------------------------------------------------------------------ decks, hatches, ladders

function buildDecks(masts) {
  const hatches = [
    // (open: a companionway, its ladder in it; the rest closed: a grating or a scuttle's lid you walk on)
    { id: 'mainHatch', deck: 'upper', centre: P(4.6, DECK_Y.upper, 0), size: [2.5, 2.0], grating: false, open: true, ladder: 'mainHatchLadder' },
    { id: 'foreHatch', deck: 'upper', centre: P(8.6, DECK_Y.upper, 0), size: [2.6, 1.4], grating: false, open: true, ladder: 'foreHatchLadder' },
    { id: 'afterHatch', deck: 'upper', centre: P(-1.3, DECK_Y.upper, 0), size: [2.6, 1.4], grating: false, open: true, ladder: 'afterHatchLadder' },
    { id: 'mainGrating', deck: 'upper', centre: P(-9.6, DECK_Y.upper, 0), size: [1.4, 1.6], grating: true, open: false, ladder: null },
    { id: 'foreGrating', deck: 'forecastle', centre: P(13.2, DECK_Y.forecastle, 0), size: [1.4, 1.4], grating: true, open: false, ladder: null },
    { id: 'skylight', deck: 'quarterdeck', centre: P(-20.0, DECK_Y.quarterdeck, 0), size: [1.6, 1.3], grating: false, skylight: true, open: false, ladder: null },
    { id: 'magazineScuttle', deck: 'gun', centre: P(-6.2, DECK_Y.gun, 0), size: [0.8, 0.8], grating: false, open: false, ladder: null },
    { id: 'gunDeckMainHatch', deck: 'gun', centre: P(4.6, DECK_Y.gun, 0), size: [2.5, 2.0], grating: true, open: false, ladder: null },
    { id: 'gunDeckForeHatch', deck: 'gun', centre: P(11.6, DECK_Y.gun, 0), size: [1.4, 1.4], grating: true, open: false, ladder: null },
  ];
  // the ladders: up through the hatches from the gun deck, up at the breaks to the quarterdeck and the forecastle
  const L = [];
  const ladder = (id, from, to, foot, top, width = 0.7) => L.push({ id, from, to, foot: P(...foot), top: P(...top), width, steps: Math.round((top[1] - foot[1]) / 0.25), pitch: r3((Math.atan2(top[1] - foot[1], Math.hypot(top[0] - foot[0], top[2] - foot[2])) * 180) / PI) });
  const g = DECK_Y.gun;
  const u = DECK_Y.upper;
  const q = DECK_Y.quarterdeck;
  // (companion ladders at 45°, a step a quarter metre up and along: steps you walk up, the voxels' too)
  const run = u - g;
  ladder('mainHatchLadder', 'gun', 'upper', [3.4, g, 0], [3.4 + run, u, 0], 0.8);
  ladder('foreHatchLadder', 'gun', 'upper', [7.3, g, 0], [7.3 + run, u, 0], 0.75);
  ladder('afterHatchLadder', 'gun', 'upper', [-2.6, g, 0], [-2.6 + run, u, 0], 0.75);
  for (const side of ['port', 'starboard']) {
    const s = sideSign(side);
    ladder(`quarterdeckLadder.${side}`, 'upper', 'quarterdeck', [BREAKS.quarterdeck + (q - u), u, s * 2.9], [BREAKS.quarterdeck, q, s * 2.9], 0.8);
    ladder(`forecastleLadder.${side}`, 'upper', 'forecastle', [BREAKS.forecastle - (q - u), u, s * 2.9], [BREAKS.forecastle, q, s * 2.9], 0.8);
  }
  // the gangways along the waist's sides at the quarterdeck's height, booms across between them for the boat
  const gw = DECK_Y.gangway;
  const gangway = (side) => {
    const s = sideSign(side);
    const pts = [];
    const xs = [];
    for (let x = BREAKS.quarterdeck; x <= BREAKS.forecastle + 1e-6; x += 0.5) xs.push(x);
    for (const x of xs) pts.push([r3(x), r3(s * innerHalf(x, gw))]);
    for (const x of xs.slice().reverse()) pts.push([r3(x), r3(s * (innerHalf(x, gw) - 1.25))]);
    return s > 0 ? pts : pts.reverse();
  };
  const holes = (deck) => hatches.filter((h) => h.deck === deck && h.open).map((h) => ({ id: h.id, x0: r3(h.centre[0] - h.size[0] / 2), x1: r3(h.centre[0] + h.size[0] / 2), z0: r3(-h.size[1] / 2), z1: r3(h.size[1] / 2) }));
  const mastHoles = (deckId) => masts.filter((m) => (deckId === 'gun' ? true : deckId === 'upper' ? m.x > BREAKS.quarterdeck && m.x < BREAKS.forecastle : deckId === 'quarterdeck' ? m.x < BREAKS.quarterdeck : m.x > BREAKS.forecastle)).map((m) => ({ id: `${m.id}Partners`, x: m.x, r: m.radius + 0.05 }));
  const decks = [
    { id: 'gun', y: g, outline: deckOutline(g + 0.3), x0: r3(sternX(g) + 0.4), x1: r3(stemX(g) - 0.3), holes: holes('gun'), masts: mastHoles('gun'), clear: r3(u - DECK_THICK - BEAM_DEPTH - g) },
    { id: 'upper', y: u, outline: deckOutline(u + 0.3), x0: r3(sternX(u) + 0.4), x1: r3(stemX(u) - 0.3), holes: holes('upper'), masts: mastHoles('upper'), clear: r3(q - DECK_THICK - BEAM_DEPTH - u), openAbove: [BREAKS.quarterdeck, BREAKS.forecastle] },
    { id: 'quarterdeck', y: q, outline: deckOutline(q + 0.3, -Infinity, BREAKS.quarterdeck), x0: r3(sternX(q) + 0.3), x1: BREAKS.quarterdeck, holes: [], masts: mastHoles('quarterdeck'), clear: Infinity },
    { id: 'forecastle', y: q, outline: deckOutline(q + 0.3, BREAKS.forecastle, Infinity), x0: BREAKS.forecastle, x1: r3(stemX(q) - 0.2), holes: [], masts: mastHoles('forecastle'), clear: Infinity },
    { id: 'gangway.port', y: gw, outline: gangway('port'), holes: [], masts: [], clear: Infinity },
    { id: 'gangway.starboard', y: gw, outline: gangway('starboard'), holes: [], masts: [], clear: Infinity },
  ];
  for (const d of decks) {
    d.ladders = L.filter((l) => l.from === d.id || l.to === d.id).map((l) => l.id);
    d.hatches = hatches.filter((h) => h.deck === d.id).map((h) => h.id);
    d.gratings = hatches.filter((h) => h.deck === d.id && h.grating).map((h) => h.id);
  }
  // the booms across the waist the ship's boat rests on (and the spare spars)
  const booms = { x0: 3.0, x1: 10.0, y: gw, z: 2.2 };
  return { decks, hatches, ladders: L, booms };
}

// ------------------------------------------------------------------ capstan, anchors, helm

function buildGroundTackle() {
  const u = DECK_Y.upper;
  const capstan = {
    at: P(-6.0, u, 0),
    deck: 'upper',
    bars: 10,
    barLength: 2.4,
    radius: 2.75, // where the bars' ends sweep (the men push there)
    drum: { radius: 0.42, y0: r3(u + 0.12), y1: r3(u + 1.0), whelps: 8 },
    head: { radius: 0.62, y0: r3(u + 1.0), y1: r3(u + 1.45), barY: r3(u + 1.22) },
    pawls: Array.from({ length: 4 }, (_, k) => ({ angle: r3((k * PI) / 2 + PI / 4), at: P(-6.0 + 0.62 * Math.cos((k * PI) / 2 + PI / 4), u + 0.08, 0.62 * Math.sin((k * PI) / 2 + PI / 4)) })),
    // its gearing: one turn of the drum hauls in its girth of cable
    haulPerTurn: r3(2 * PI * 0.47),
  };
  const bitts = { x: 13.4, y0: u, y1: r3(u + 1.1), z: [-1.0, 1.0], crosspiece: r3(u + 0.95) };
  const anchors = [];
  for (const side of ['starboard', 'port']) {
    const s = sideSign(side);
    const hy = u + 0.65; // the hawse holes: through the bow on the upper deck, under the forecastle
    const hz = 1.45;
    const hx = xAtHalf(hy, hz, true);
    const hawseOut = P(hx, hy, s * hz);
    const hawseIn = P(hx - 1.1, hy, s * 1.25);
    // the cathead: a beam out over the bow at the forecastle's rail, the anchor hung from it, its stock across, its shank down the bow
    const cx = 19.4;
    const cy = DECK_Y.forecastle + 1.05;
    const cz = halfBreadth(cx, cy);
    const cathead = { inboard: P(cx - 1.4, cy, s * (cz - 0.4)), end: P(cx + 0.55, cy + 0.2, s * (cz + 1.25)), sheaves: 3 };
    const ring = P(cx + 0.45, cy - 0.6, s * (cz + 1.15));
    const crown = P(cx - 2.0, 2.4, s * (halfBreadth(cx - 2.0, 2.4) + 0.45));
    // the cable: from the anchor's ring in through the hawse, aft along the deck past the bitts to the capstan's drum
    const drumSide = P(capstan.at[0], hy, s * capstan.drum.radius);
    const bittsAt = P(bitts.x, hy, s * 1.12);
    const path = [ring, hawseOut, hawseIn, bittsAt, drumSide];
    anchors.push({
      id: `bower.${side}`,
      side,
      cathead,
      hawse: { out: hawseOut, in: hawseIn, r: 0.2 },
      cable: { path, length: 219, diameter: 0.17, onDeck: r3(dist3(hawseIn, bittsAt) + dist3(bittsAt, drumSide)) },
      anchor: { weight: 2400, shank: 4.7, stock: 4.4, arms: 2.9, ring, crown, stowed: 'cathead' },
      stopper: P(cx - 1.0, cy - 0.1, s * (cz - 0.3)),
      fish: P(cx - 3.0, cy - 0.2, s * (halfBreadth(cx - 3, cy) - 0.2)),
    });
  }
  const q = DECK_Y.quarterdeck;
  const wheel = { at: P(-17.2, q, 0), centre: P(-17.2, q + 1.0, 0), axis: [1, 0, 0], radius: 0.82, spokes: 10, double: true, drum: { radius: 0.16, length: 0.9 }, turnsLockToLock: 3.5 };
  const rudder = { axis: [P(sternX(KEEL_Y - 0.2) - 0.05, KEEL_Y - 0.2, 0), P(sternX(4.6) - 0.05, 4.6, 0)], chord: 1.35, maxAngle: 35, head: P(sternX(4.4) + 0.25, 4.4, 0) };
  const tiller = { pivot: rudder.head, length: 4.4, y: 4.45, ropes: [P(-17.2, q + 0.9, 0.25), P(-17.2, q + 0.9, -0.25)] };
  return { capstan, bitts, anchors, wheel, rudder, tiller };
}

// ------------------------------------------------------------------ crew stations

function buildCrewStations(L) {
  const sails = [];
  const pinAt = Object.fromEntries(L.pins.map((p) => [p.id, p.at]));
  const deckAt = (at) => {
    // the deck under a pin (its rail 0.85 m above the deck)
    return r3(at[1] - 0.85);
  };
  const toward = (a, b) => {
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const l = Math.hypot(dx, dz) || 1;
    return [r3(dx / l), 0, r3(dz / l)];
  };
  const lineById = Object.fromEntries(L.rigging.map((r) => [r.id, r]));
  const haulers = { halyard: 4, jeers: 4, sheet: 3, tack: 2, brace: 3, clewline: 1, buntline: 1, downhaul: 1, outhaul: 1, brail: 1, vang: 1 };
  for (const S of L.sails) {
    const lines = [S.halyard, S.peakHalyard, S.outhaul, S.downhaul, ...(S.sheets ?? []), ...(S.tacks ?? []), ...(S.braces ?? []), ...(S.clewlines ?? []), ...(S.buntlines ?? []), ...(S.brails ?? [])].filter(Boolean);
    for (const id of lines) {
      const R = lineById[id];
      const pin = pinAt[R.pin];
      const y = deckAt(pin);
      // the men tail on along the deck away from the pin's lead (inboard, fore-and-aft)
      const lead = R.via.length ? R.via[R.via.length - 1] : R.from;
      const pull = toward(lead, pin);
      const n = haulers[R.kind] ?? 1;
      const along = Math.abs(pull[0]) > 0.3 ? [Math.sign(pull[0]), 0, 0] : [Math.sign(pull[0] || -1), 0, 0];
      const zIn = pin[2] - Math.sign(pin[2] || 1) * 0.55;
      const at = Array.from({ length: n }, (_, k) => P(pin[0] + along[0] * (0.4 + 0.75 * k), y, R.pin.startsWith('fife') ? pin[2] : zIn));
      sails.push({ sail: S.id, line: id, kind: R.kind, task: R.kind === 'halyard' || R.kind === 'jeers' ? 'hoist' : R.kind === 'clewline' || R.kind === 'buntline' || R.kind === 'brail' ? 'furl' : R.kind === 'brace' ? 'brace' : 'trim', pin: R.pin, at, facing: along, deck: y });
    }
    // aloft: out along the yard on its footrope to furl or loose it (behind the yard, the yard at the men's waists)
    if (S.kind === 'square') {
      const Y = L.yards[S.yard];
      const pts = [];
      for (let z = 0.9; z <= Y.length / 2 - 0.6; z += 1.1) for (const s of [1, -1]) pts.push(P(Y.x - 0.55, Y.y - 1.05, s * z));
      sails.push({ sail: S.id, kind: 'aloft', task: 'furl', yard: S.yard, at: pts, facing: [1, 0, 0], footrope: true });
    }
  }
  const C = L.capstan;
  const capstan = [];
  for (let k = 0; k < C.bars; k++) {
    const a = (k / C.bars) * 2 * PI;
    const c = Math.cos(a);
    const s = Math.sin(a);
    // two men to a bar, pushing it round (the drum hauls in turning anticlockwise from above: +a)
    for (const r of [C.radius - 0.35, C.radius - 1.05]) capstan.push({ bar: k, at: P(C.at[0] + c * r, C.at[1], C.at[2] + s * r), facing: [r3(-s), 0, r3(c)], push: [r3(-s), 0, r3(c)] });
  }
  const guns = L.guns.map((g) => ({ gun: g.id, spots: g.crewSpots }));
  const W = L.wheel;
  const helm = [P(W.at[0] - 0.55, W.at[1], 0.5), P(W.at[0] - 0.55, W.at[1], -0.5), P(W.at[0] + 0.55, W.at[1], 0.5), P(W.at[0] + 0.55, W.at[1], -0.5)].map((at, k) => ({ at, facing: [k < 2 ? 1 : -1, 0, 0], role: k === 0 ? 'helmsman' : 'helm' }));
  const anchors = L.anchors.flatMap((A) => [
    { anchor: A.id, task: 'cat', at: P(A.cathead.inboard[0] - 1.2, DECK_Y.forecastle, A.cathead.inboard[2] * 0.6), facing: [1, 0, 0] },
    { anchor: A.id, task: 'stopper', at: P(A.stopper[0], DECK_Y.forecastle, A.stopper[2] * 0.75), facing: [0, 0, Math.sign(A.stopper[2])] },
    { anchor: A.id, task: 'cable', at: P(L.bitts.x - 1.0, DECK_Y.upper, A.hawse.in[2]), facing: [1, 0, 0] },
  ]);
  return { sails, capstan, guns, helm, anchors };
}

// ------------------------------------------------------------------ walking

function buildWalkColliders(L) {
  const out = [];
  for (const d of L.decks) out.push({ kind: 'deck', id: d.id, y: d.y, outline: d.outline, holes: d.holes, x0: d.x0, x1: d.x1, masts: d.masts });
  for (const m of L.masts) {
    const t = m.tops[0];
    const c = t.centre;
    const hw = t.width / 2;
    const hl = t.length / 2;
    // the top: its after edge straight, its fore edge rounded
    const pts = [[c[0] - hl, -hw], [c[0] - hl, hw]];
    for (let k = 0; k <= 8; k++) {
      const a = PI / 2 - (k / 8) * PI;
      pts.push([c[0] + hl * 0.4 + hl * 0.6 * Math.cos(a), hw * Math.sin(a)]);
    }
    out.push({ kind: 'top', id: t.id, mast: m.id, y: t.y, outline: pts.map(([x, z]) => [r3(x), r3(z)]).reverse(), holes: [{ id: `${m.id}LubbersHole`, x0: t.hole.x0, x1: t.hole.x1, z0: -t.hole.z, z1: t.hole.z }] });
  }
  for (const l of L.ladders) out.push({ kind: 'ladder', id: l.id, from: l.from, to: l.to, foot: l.foot, top: l.top, width: l.width });
  out.push({ kind: 'ladder', id: 'entry', from: 'water', to: 'gangway.starboard', foot: L.entry.foot, top: L.entry.top, width: 0.6 });
  for (const r of L.ratlines) out.push({ kind: 'ratlines', id: r.id, mast: r.mast, side: r.side, level: r.level, corners: r.corners, spacing: r.spacing, to: r.level === 'lower' ? `${r.mast}Top` : `${r.mast}Crosstrees` });
  for (const Y of Object.values(L.yards)) {
    const hh = Y.length / 2 - 0.4;
    for (const s of [1, -1]) out.push({ kind: 'footrope', id: `${Y.id}.footrope.${s > 0 ? 'port' : 'starboard'}`, yard: Y.id, a: P(Y.x - 0.5, Y.y - 1.05, s * 0.7), b: P(Y.x - 0.5, Y.y - 1.15, s * hh) });
  }
  // what stands on the decks: the masts, the capstan, the wheel, the guns (run out), the boat on its booms, the bitts
  for (const m of L.masts) out.push({ kind: 'cylinder', id: `${m.id}Mast`, at: P(m.x, m.step[1], 0), r: m.radius, y0: m.step[1], y1: m.parts[0].b[1] });
  out.push({ kind: 'cylinder', id: 'capstan', at: L.capstan.at, r: L.capstan.head.radius, y0: L.capstan.at[1], y1: L.capstan.head.y1 });
  out.push({ kind: 'box', id: 'wheel', min: P(L.wheel.at[0] - 0.45, L.wheel.at[1], -0.9), max: P(L.wheel.at[0] + 0.45, L.wheel.at[1] + 1.9, 0.9) });
  for (const g of L.guns) {
    const a = g.carriage.front;
    const b = g.carriage.rear;
    out.push({ kind: 'box', id: g.id, min: P(g.at[0] - g.carriage.width / 2, g.at[1], Math.min(a[2], b[2])), max: P(g.at[0] + g.carriage.width / 2, g.at[1] + g.carriage.height + 0.25, Math.max(a[2], b[2])) });
  }
  for (const B of L.boats) out.push({ kind: 'box', id: B.id, min: P(B.at[0] - B.length / 2, B.at[1], -B.beam / 2), max: P(B.at[0] + B.length / 2, B.at[1] + 0.9, B.beam / 2) });
  out.push({ kind: 'box', id: 'bitts', min: P(L.bitts.x - 0.2, L.bitts.y0, -1.2), max: P(L.bitts.x + 0.2, L.bitts.y1, 1.2) });
  return out;
}

// ------------------------------------------------------------------ all of it

let CACHE = null;

/** The frigate's layout (built once; treat it as read-only). */
export function frigateLayout() {
  if (CACHE) return CACHE;
  const { masts, yards } = buildMasts();
  const spars = buildSpars();
  const { sails, stays } = buildSails(yards, spars, masts);
  const pinsAll = buildPins(masts);
  const { rig, ratlines } = buildRigging(masts, yards, spars, sails, stays, pinsAll);
  const guns = buildGuns();
  const { decks, hatches, ladders, booms } = buildDecks(masts);
  const { capstan, bitts, anchors, wheel, rudder, tiller } = buildGroundTackle();
  const gw = DECK_Y.gangway;
  const boats = [{ id: 'launch', at: P(6.5, gw + 0.55, 0), length: 7.4, beam: 2.1, depth: 0.8, on: 'booms' }];
  // the entry: battens (steps) up the starboard side amidships from the water to the gangway, an entry port in the rail
  const ex = -1.6;
  const entry = { side: 'starboard', x: ex, foot: P(ex, 0.25, -(halfBreadth(ex, 0.25) + 0.12)), top: P(ex, gw, -(innerHalf(ex, gw) - 0.4)), steps: Math.round((gw - 0.25) / 0.36), boatAt: P(ex, 0, -(halfBreadth(ex, 0) + 1.3)) };
  const lanterns = [
    { id: 'poopLantern.centre', at: P(sternX(8) - 0.35, 8.9, 0), size: 0.75 },
    { id: 'poopLantern.port', at: P(sternX(8) - 0.15, 8.6, 2.3), size: 0.55 },
    { id: 'poopLantern.starboard', at: P(sternX(8) - 0.15, 8.6, -2.3), size: 0.55 },
    ...[-12, -3, 6, 13].map((x, k) => ({ id: `gunDeckLantern.${k}`, at: P(x, DECK_Y.upper - DECK_THICK - BEAM_DEPTH - 0.35, 0), size: 0.3, deck: 'gun' })),
  ];
  const L = {
    name: 'Spanish frigate (Fregata Siglo XVIII)',
    frame: 'x forward, y up (0 the waterline at rest), z to port; metres',
    dims: { lengthOnDeck: r3(stemX(DECK_Y.upper) - sternX(DECK_Y.upper)), beam: r3(2 * Math.max(...Array.from({ length: 41 }, (_, k) => halfBreadth(-4, -1 + k * 0.1)))), draft: r3(-(KEEL_Y - KEEL_DEPTH)), keel: KEEL_Y - KEEL_DEPTH, waterline: 0, displacement: 1150000 },
    hull: { halfBreadth, innerHalf, stemX, sternX, railY, ...HULL, deckY: DECK_Y, breaks: BREAKS, deckThick: DECK_THICK, beamDepth: BEAM_DEPTH },
    masts,
    yards,
    spars,
    stays,
    sails,
    rigging: rig,
    ratlines,
    pins: pinsAll.pins,
    rails: pinsAll.rails,
    guns,
    capstan,
    bitts,
    anchors,
    decks,
    hatches,
    ladders,
    booms,
    wheel,
    rudder,
    tiller,
    boats,
    entry,
    lanterns,
    magazine: { scuttle: hatches.find((h) => h.id === 'magazineScuttle').centre, deck: 'gun' },
    galley: { at: P(18.0, DECK_Y.upper, 0), size: [1.4, 1.3, 1.2], chimney: P(18.0, DECK_Y.forecastle + 1.2, 0) },
    pumps: [P(0.0, DECK_Y.upper, 1.05), P(0.0, DECK_Y.upper, -1.05)],
  };
  L.crewStations = buildCrewStations(L);
  L.walkColliders = buildWalkColliders(L);
  CACHE = L;
  return L;
}
