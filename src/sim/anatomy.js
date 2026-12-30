/**
 * The body inside: segments as capsules in a man's own frame, each with its bone, its muscles and the
 * vessels along it; and the structures that are not along one segment's axis (the rib cage, the
 * sternum, the clavicles and scapulae, the great vessels of the trunk, the organs at their real size
 * and shape, the glutes): STRUCTURES.
 *
 * Checked against real anatomy (PLAN3 phase DQ; the reference table with its sources is in
 * docs/engine/people-and-ai.md, "The anatomy"): the average man is 1.80 m (sim/body.js AVG), the
 * trunk's landmarks from ANSUR II (US Army 2012, the men's means scaled by 1.80 / 1.756), the
 * structures from the anatomy texts (Gray's, Kenhub, TeachMeAnatomy, Radiopaedia).
 *
 * Coordinates: metres, standing, his feet at the origin; +y up, +z the way he faces, +x his left.
 * A segment: { id, zone (the old six: head, torso, armL, armR, legL, legR), a, b (its axis), r
 * (its radius; the trunk's its half breadth), dz (the trunk: its depth over its breadth, the
 * cross-section an ellipse), bone { name, r, fracture (J), back (m behind the axis: a spine) | ang,
 * off (round the axis, × r: the tibia), ring }, muscle { name, fn }, muscles [{ name, t: [t0, t1]
 * (along a→b, past 0 and 1 into its rounded ends), ang, hw (the half angle it spans), fin (from this
 * fraction of the muscle's radius out to it: the deep ones fout too) }], vessels [{ name, t: [t0,
 * t1], ang (round the axis: 0 his front, +π/2 his left), off (from the axis, × r), run ([[t, ang,
 * off], ...]: its way along, where it turns), r (m), rate (L/min cut), tourniquet, junctional }] }.
 *
 * A structure (STRUCTURES, the average man's, standing): { name, kind ('bone', 'cartilage',
 * 'artery', 'vein', 'organ', 'muscle'), seg (the segment it moves with: its layout), tube
 * ([[x, y, z, r], ...]: a polyline) | ell ({ c, ax: [three half axes] }: an ellipsoid), rate,
 * effect, excl (an organ: not where these are), junctional, fracture }.
 *
 * `stanceOf(e)` and `posed(e)` put the segments where his body is now: standing, crouched (folded
 * at the knees and hips), prone or crawling or down (lying along the way he faces). `hitAt(e, p)`:
 * the segment a world point is in; `wound path` (`pathThrough(e, seg, p, dir, depth)`): what a
 * round, a blade, a fragment going in at p along dir to `depth` m passes through.
 *
 * His own body (`e.body`, sim/body.js: the skeleton's proportions as designed in the Rig): SEGMENTS
 * are the average man's; for any other body `segmentsOf(B)` moves every joint where his bones put
 * it and scales each segment by its bone (its length along it, its width across): the bones, the
 * vessels (their place round the axis a fraction of the radius) and the structures (moved and scaled
 * with their segment) follow, and the stances fold him at his own knees and hips. Worked out once
 * per body and stance (cached); a wound's path meets the structures by ray (each a few multiplies,
 * only those whose box its path crosses), so a hit costs about what it did.
 */
import { layout, axis3, diag3, uni3, vol3, bf, bodyKey, isAverage } from './body.js';
import { tissueOf } from './bodyLayers.js';

const L = 1; // (left: +x)
const R = -1;
const PI = Math.PI;

/*
 * Bleeding when cut (L/min): an artery by its cross-section, from the femoral's 2.5 L/min at 8 mm
 * (rate ∝ d²), capped at the heart's output (5 L/min); a vein a tenth of an artery its size (the
 * pressure driving it ~10 mmHg against the artery's ~90). Diameters: docs/engine/people-and-ai.md, the anatomy's table.
 */
const art = (dmm) => +Math.min(5, 2.5 * (dmm / 8) ** 2).toFixed(2);
const vein = (dmm) => +Math.min(5, 0.1 * 2.5 * (dmm / 8) ** 2).toFixed(2);

const arm = (s) => {
  const tag = s === L ? 'L' : 'R';
  const side = s === L ? 'left' : 'right';
  return [
    {
      id: 'upperArm' + tag, zone: 'arm' + tag, a: [s * 0.2, 1.42, 0], b: [s * 0.25, 1.15, 0], r: 0.058,
      bone: { name: 'humerus', r: 0.011, fracture: 220 }, muscle: { name: 'biceps and triceps', fn: 'arm' },
      muscles: [
        { name: 'deltoid', t: [-0.3, 0.45], ang: s * PI * 0.5, hw: 2.2, fin: 0.55 },
        { name: 'biceps', t: [0.2, 0.95], ang: 0, hw: 0.85, fin: 0.45 },
        { name: 'brachialis', t: [0.5, 1], ang: 0, hw: 0.9, fin: 0.2, fout: 0.45 },
        { name: 'triceps', t: [0.1, 1], ang: PI, hw: 1.5, fin: 0.25 },
      ],
      vessels: [
        // (medial: in the groove between the biceps and the triceps, from the armpit (the axillary,
        // STRUCTURES) to the front of the elbow; the old model had it on the outside of the arm)
        { name: 'brachial artery', t: [0.3, 1], run: [[0.3, -s * 1.6, 0.55], [0.65, -s * 1.35, 0.5], [1, -s * 0.4, 0.45]], r: 0.0022, rate: art(4.4), tourniquet: true },
        { name: 'brachial veins', t: [0.3, 1], run: [[0.3, -s * 1.75, 0.55], [0.65, -s * 1.5, 0.52], [1, -s * 0.55, 0.47]], r: 0.002, rate: vein(4), tourniquet: true },
        { name: 'basilic vein', t: [0.45, 1], run: [[0.45, -s * 1.8, 0.85], [1, -s * 1.1, 0.88]], r: 0.0025, rate: vein(5), tourniquet: true },
      ],
    },
    {
      id: 'foreArm' + tag, zone: 'arm' + tag, a: [s * 0.25, 1.15, 0], b: [s * 0.27, 0.9, 0.04], r: 0.05,
      bone: { name: 'radius and ulna', r: 0.011, fracture: 160 }, muscle: { name: 'forearm muscles', fn: 'grip' },
      muscles: [
        { name: 'forearm flexors', t: [-0.05, 0.8], ang: -s * 0.6, hw: 1.5, fin: 0.3 },
        { name: 'forearm extensors', t: [-0.05, 0.8], ang: PI - s * 0.6, hw: 1.45, fin: 0.3 },
      ],
      vessels: [
        { name: 'radial artery', t: [0.05, 1], run: [[0.05, s * 0.1, 0.45], [1, s * 0.5, 0.65]], r: 0.0012, rate: art(2.4), tourniquet: true },
        { name: 'ulnar artery', t: [0.05, 1], run: [[0.05, -s * 0.2, 0.4], [1, -s * 0.6, 0.62]], r: 0.0013, rate: art(2.6), tourniquet: true },
      ],
    },
    {
      id: 'hand' + tag, zone: 'arm' + tag, a: [s * 0.27, 0.9, 0.04], b: [s * 0.28, 0.8, 0.06], r: 0.04,
      bone: { name: 'hand bones', r: 0.02, fracture: 60 }, muscle: { name: 'hand', fn: 'grip' },
      muscles: [{ name: 'hand muscles', t: [0, 0.6], ang: 0, hw: PI, fin: 0.3 }],
      vessels: [],
    },
  ].map((x) => ({ ...x, side }));
};
const leg = (s) => {
  const tag = s === L ? 'L' : 'R';
  const side = s === L ? 'left' : 'right';
  return [
    {
      id: 'thigh' + tag, zone: 'leg' + tag, a: [s * 0.1, 0.92, 0], b: [s * 0.11, 0.52, 0.02], r: 0.075,
      bone: { name: 'femur', r: 0.0135, fracture: 600 }, muscle: { name: 'quadriceps and hamstrings', fn: 'walk' },
      muscles: [
        { name: 'quadriceps', t: [0.05, 0.95], ang: s * 0.35, hw: 1.45, fin: 0.3 },
        { name: 'hamstrings', t: [0.1, 0.95], ang: PI, hw: 1.0, fin: 0.3 },
        { name: 'adductors', t: [-0.05, 0.7], ang: -s * 1.75, hw: 0.75, fin: 0.3 },
      ],
      vessels: [
        // (anteromedial in the femoral triangle, deeper and medial down the adductor canal, through
        // the adductor hiatus to the back of the knee: the popliteal)
        { name: 'femoral artery', t: [0.08, 0.72], run: [[0.08, -s * 0.45, 0.7], [0.4, -s * 0.9, 0.5], [0.62, -s * 1.25, 0.45], [0.72, -s * 1.9, 0.45]], r: 0.0035, rate: art(7), tourniquet: true },
        { name: 'deep femoral artery', t: [0.1, 0.6], run: [[0.1, -s * 0.9, 0.45], [0.6, -s * 2.2, 0.3]], r: 0.0025, rate: art(5), tourniquet: true },
        { name: 'popliteal artery', t: [0.72, 1], run: [[0.72, -s * 2.3, 0.42], [1, -s * 2.95, 0.4]], r: 0.0033, rate: art(6.6), tourniquet: true },
        { name: 'femoral vein', t: [0.08, 0.72], run: [[0.08, -s * 0.6, 0.65], [0.4, -s * 1.15, 0.48], [0.72, -s * 2.1, 0.42]], r: 0.005, rate: vein(10), tourniquet: true },
        { name: 'popliteal vein', t: [0.72, 1], run: [[0.72, -s * 2.5, 0.5], [1, -s * 3.05, 0.48]], r: 0.004, rate: vein(8), tourniquet: true },
        { name: 'great saphenous vein', t: [0, 1], run: [[0, -s * 0.5, 0.9], [1, -s * 1.9, 0.92]], r: 0.0025, rate: vein(5), tourniquet: true },
      ],
    },
    {
      id: 'shin' + tag, zone: 'leg' + tag, a: [s * 0.11, 0.52, 0.02], b: [s * 0.12, 0.1, 0], r: 0.055,
      // (the tibia front and medial, its edge just under the skin of the shin; the fibula with it)
      bone: { name: 'tibia and fibula', r: 0.012, fracture: 400, ang: -s * 0.3, off: 0.55 }, muscle: { name: 'calf', fn: 'walk' },
      muscles: [
        { name: 'calf (gastrocnemius and soleus)', t: [-0.05, 0.75], ang: PI, hw: 1.3, fin: 0.3 },
        { name: 'tibialis anterior', t: [0.05, 0.85], ang: s * 0.75, hw: 0.45, fin: 0.25 },
        { name: 'peroneals', t: [0.05, 0.8], ang: s * 1.75, hw: 0.4, fin: 0.3 },
      ],
      vessels: [
        { name: 'popliteal artery', t: [0, 0.15], run: [[0, -s * 3.0, 0.45], [0.15, -s * 2.95, 0.4]], r: 0.0033, rate: art(6.6), tourniquet: true },
        { name: 'posterior tibial artery', t: [0.15, 1], run: [[0.15, -s * 2.8, 0.4], [1, -s * 2.0, 0.6]], r: 0.0015, rate: art(3), tourniquet: true },
        { name: 'anterior tibial artery', t: [0.15, 1], run: [[0.15, s * 1.2, 0.3], [0.6, s * 0.6, 0.35], [1, s * 0.1, 0.55]], r: 0.0013, rate: art(2.6), tourniquet: true },
        { name: 'great saphenous vein', t: [0, 1], run: [[0, -s * 1.9, 0.9], [1, -s * 1.2, 0.9]], r: 0.0022, rate: vein(4.4), tourniquet: true },
      ],
    },
    {
      id: 'foot' + tag, zone: 'leg' + tag, a: [s * 0.12, 0.1, 0], b: [s * 0.12, 0.04, 0.13], r: 0.05,
      bone: { name: 'foot bones', r: 0.025, fracture: 150 }, muscle: { name: 'foot', fn: 'walk' },
      muscles: [{ name: 'foot muscles', t: [0, 1], ang: 0, hw: PI, fin: 0.35 }],
      vessels: [],
    },
  ].map((x) => ({ ...x, side }));
};

/** The chest's axis: from the costal margin's height to the top of the sternum's body (t = (y − 1.12) / 0.26): its rounded top the shoulders. */
const CH = { y0: 1.12, y1: 1.38 };
const tCh = (y) => +((y - CH.y0) / (CH.y1 - CH.y0)).toFixed(3);
const tAb = (y) => +((y - 0.96) / 0.16).toFixed(3);

export const SEGMENTS = [
  {
    // (from the chin's height to the crown at the stature's 1.80 m: b + r (it reached 1.86, and its
    // lower end hung over the throat to 1.46 m); 19 cm front to back)
    id: 'head', zone: 'head', a: [0, 1.62, 0.015], b: [0, 1.705, 0.02], r: 0.095,
    bone: { name: 'skull', r: 0.09, fracture: 80 }, muscle: null, muscles: [], vessels: [],
  },
  {
    id: 'neck', zone: 'head', a: [0, 1.45, 0], b: [0, 1.56, 0.01], r: 0.06,
    bone: { name: 'cervical spine', r: 0.015, fracture: 200, back: 0.025 }, muscle: { name: 'neck', fn: 'head' },
    muscles: [
      { name: 'sternocleidomastoid', t: [-0.2, 1.1], ang: 0.9, hw: 0.35, fin: 0.65 },
      { name: 'sternocleidomastoid', t: [-0.2, 1.1], ang: -0.9, hw: 0.35, fin: 0.65 },
      { name: 'neck extensors (trapezius, splenius)', t: [-0.3, 1.2], ang: PI, hw: 1.1, fin: 0.45 },
    ],
    vessels: [
      { name: 'left carotid artery', t: [0, 1], ang: 0.7, off: 0.55, r: 0.0034, rate: art(6.8), tourniquet: false, junctional: true },
      { name: 'right carotid artery', t: [0, 1], ang: -0.7, off: 0.55, r: 0.0034, rate: art(6.8), tourniquet: false, junctional: true },
      { name: 'left jugular vein', t: [0, 1], ang: 1.1, off: 0.65, r: 0.006, rate: vein(12), tourniquet: false },
      { name: 'right jugular vein', t: [0, 1], ang: -1.1, off: 0.65, r: 0.006, rate: vein(12), tourniquet: false },
      { name: 'left vertebral artery', t: [0, 1], ang: 2.3, off: 0.45, r: 0.002, rate: art(4), tourniquet: false },
      { name: 'right vertebral artery', t: [0, 1], ang: -2.3, off: 0.45, r: 0.002, rate: art(4), tourniquet: false },
    ],
  },
  {
    // (its axis from the costal margin to the top of the sternum: its rounded top fills the shoulders
    // over the clavicles, behind the throat (the neck is hit first where they meet: hitAt's rank).
    // Its cross-section an ellipse: 31 cm broad, 25 cm deep (ANSUR II: 29 cm × 25.4 cm at the nipples))
    id: 'chest', zone: 'torso', a: [0, CH.y0, 0], b: [0, CH.y1, 0], r: 0.155, dz: 0.82,
    // (the vertebral bodies and the canal; their spinous processes behind them: STRUCTURES)
    bone: { name: 'thoracic spine', r: 0.022, fracture: 500, back: 0.05 }, muscle: { name: 'chest wall', fn: 'breathe' },
    muscles: [
      { name: 'pectoralis major', t: [tCh(1.27), tCh(1.48)], ang: 0.6, hw: 0.65, fin: 0.8 },
      { name: 'pectoralis major', t: [tCh(1.27), tCh(1.48)], ang: -0.6, hw: 0.65, fin: 0.8 },
      { name: 'rectus abdominis', t: [tCh(0.9), tCh(1.27)], ang: 0, hw: 0.4, fin: 0.82 },
      { name: 'serratus anterior', t: [tCh(1.18), tCh(1.38)], ang: 1.55, hw: 0.35, fin: 0.82 },
      { name: 'serratus anterior', t: [tCh(1.18), tCh(1.38)], ang: -1.55, hw: 0.35, fin: 0.82 },
      { name: 'latissimus dorsi', t: [tCh(1.06), tCh(1.36)], ang: 2.25, hw: 0.55, fin: 0.82 },
      { name: 'latissimus dorsi', t: [tCh(1.06), tCh(1.36)], ang: -2.25, hw: 0.55, fin: 0.82 },
      { name: 'trapezius', t: [tCh(1.3), tCh(1.6)], ang: PI, hw: 1.3, fin: 0.8 },
      // (over the top of the shoulders: its upper fibres, all but the front)
      { name: 'trapezius', t: [1, 2], ang: PI, hw: 2.2, fin: 0.8 },
      { name: 'erector spinae', t: [tCh(0.95), tCh(1.5)], ang: PI, hw: 0.6, fin: 0.5 },
    ],
    vessels: [],
  },
  {
    // (31 cm broad (ANSUR II's waist 32.6 cm), 24 cm deep (23.8 cm))
    id: 'abdomen', zone: 'torso', a: [0, 0.96, 0], b: [0, 1.12, 0], r: 0.15, dz: 0.79,
    bone: { name: 'lumbar spine', r: 0.024, fracture: 500, back: 0.035 }, muscle: { name: 'abdominal wall', fn: 'trunk' },
    muscles: [
      { name: 'rectus abdominis', t: [tAb(0.89), tAb(1.27)], ang: 0, hw: 0.45, fin: 0.82 },
      { name: 'abdominal obliques', t: [tAb(0.93), tAb(1.22)], ang: 1.35, hw: 0.75, fin: 0.82 },
      { name: 'abdominal obliques', t: [tAb(0.93), tAb(1.22)], ang: -1.35, hw: 0.75, fin: 0.82 },
      { name: 'erector spinae', t: [tAb(0.92), tAb(1.3)], ang: PI, hw: 0.6, fin: 0.45 },
    ],
    vessels: [],
  },
  {
    // (across the hips, so its rounded ends stop at the hip joints and do not reach over the thighs)
    id: 'pelvis', zone: 'torso', a: [-0.07, 0.9, 0], b: [0.07, 0.9, 0], r: 0.12,
    // (its bones the STRUCTURES': the wings, the sacrum, the rami, the sockets; this ring for the views and a cut)
    bone: { name: 'pelvis', r: 0.1, fracture: 900, ring: true, byStructures: true }, muscle: { name: 'hips', fn: 'walk' },
    muscles: [],
    vessels: [],
  },
  ...arm(L),
  ...arm(R),
  ...leg(L),
  ...leg(R),
];
export const SEGMENT = Object.fromEntries(SEGMENTS.map((s) => [s.id, s]));

/* ---------- the structures off the segments' axes (the average man's, standing) ---------- */

const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** An ellipsoid: centre c, semi-axes e (along u, along v made square to u, and their cross); none: x, y, z. */
function ell(c, e, u = null, v = [0, 1, 0]) {
  if (!u) return { c, ax: [[e[0], 0, 0], [0, e[1], 0], [0, 0, e[2]]] };
  const U = nrm(u);
  const d = v[0] * U[0] + v[1] * U[1] + v[2] * U[2];
  const V = nrm([v[0] - d * U[0], v[1] - d * U[1], v[2] - d * U[2]]);
  const W = cross(U, V);
  return { c, ax: [U.map((x) => x * e[0]), V.map((x) => x * e[1]), W.map((x) => x * e[2])] };
}
const tube = (pts, r) => pts.map((p) => [p[0], p[1], p[2], p[3] ?? r]);
/** A left structure's right twin: x mirrored, 'left' → 'right'. */
function mirror(S) {
  const m = (p) => [-p[0], ...p.slice(1)];
  const name = S.name.replace(/^left /, 'right ');
  const out = { ...S, name, seg: S.seg.replace(/L$/, 'R'), ...(S.tube ? { tube: S.tube.map(m) } : {}) };
  if (S.ell) out.ell = { c: m(S.ell.c), ax: S.ell.ax.map(m) };
  if (S.excl) out.excl = S.excl.map((n) => n.replace(/^left /, 'right '));
  return out;
}
const both = (S) => [S, mirror(S)];

/*
 * The rib cage. Each rib from its head (by its vertebra's body) back and out to its angle, round
 * the side and forward to its costochondral junction, falling as it goes; its costal cartilage on
 * to the sternum (1–7), to the cartilage above (8–10: the costal margin), none (11, 12: floating).
 * The vertebrae: T1 at 1.475 m, a level each 2.35 cm (T12 at 1.217); the 10th rib's lowest point
 * at 1.144 m (ANSUR II: 1.149 m scaled). A rib 13 mm by 6 mm across (a tube of r 6.5 mm): between
 * them the intercostal spaces a round can pass through (anteriorly ~1.5–2 cm).
 */
const T = (k) => 1.475 - (k - 1) * 0.0235; // the vertebra Tk's body, m
/** The sternum's front (z, m) at a height: 9 cm forward at the jugular notch, 11.5 at the xiphoid. */
const zStern = (y) => 0.09 + (1.46 - y) * 0.12;
const RIBS = [
  // k: [W (half its breadth at its widest), zb (its back, at the angle), drop (to its anterior end), xA (the bony end's x), sternal y (1–7) | [x, y] the cartilage's end (8–10) | null]
  [1, 0.058, -0.05, 0.02, 0.035, 1.45],
  [2, 0.08, -0.07, 0.05, 0.05, 1.41],
  [3, 0.095, -0.082, 0.07, 0.06, 1.385],
  [4, 0.108, -0.088, 0.085, 0.07, 1.36],
  [5, 0.117, -0.092, 0.1, 0.075, 1.335],
  [6, 0.124, -0.094, 0.11, 0.085, 1.31],
  [7, 0.129, -0.095, 0.12, 0.095, 1.29],
  [8, 0.132, -0.095, 0.125, 0.105, [0.06, 1.245]],
  [9, 0.133, -0.094, 0.125, 0.11, [0.08, 1.21]],
  [10, 0.131, -0.092, 0.12, 0.115, [0.1, 1.178]],
  [11, 0.125, -0.09, 0.1, null, null],
  [12, 0.112, -0.085, 0.06, null, null],
];
function ribs() {
  const out = [];
  for (const [k, W, zb, drop, xA, att] of RIBS) {
    const yP = T(k);
    const yS = typeof att === 'number' ? att : yP - drop;
    // its ring: an ellipse from its back (zb) to its front (zf: at the sternum, or the costal margin's)
    const zf = typeof att === 'number' ? zStern(att) - 0.006 : k <= 10 ? 0.1 - (k - 8) * 0.006 : 0.06;
    const zc = (zf + zb) / 2, D = (zf - zb) / 2;
    const at = (ph, y) => [W * Math.sin(ph), y, zc - D * Math.cos(ph)];
    const ph0 = Math.asin(Math.min(0.95, 0.06 / W));
    // (the bony end: the costochondral junction in front; 11 and 12 end at the side and the back)
    const phA = xA ? PI - Math.asin(Math.min(0.99, xA / W)) : k === 11 ? PI * 0.62 : PI * 0.42;
    const yA = yP - drop;
    const yAt = (ph) => (ph <= PI / 2 ? yP - 0.008 - (0.45 * drop - 0.008) * ((ph - ph0) / (PI / 2 - ph0)) : yP - 0.45 * drop - 0.55 * drop * ((ph - PI / 2) / Math.max(1e-3, phA - PI / 2)));
    const pts = [[0.02, yP, -0.04], [0.04, yP - 0.003, -0.066]];
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const ph = ph0 + ((phA - ph0) * i) / n;
      pts.push(at(ph, ph <= PI / 2 ? yAt(ph) : yAt(ph)));
    }
    pts[pts.length - 1][1] = yA;
    out.push(...both({ name: 'left rib ' + k, kind: 'bone', seg: 'chest', tube: tube(pts, 0.0065), fracture: 40, rib: k }));
    if (att == null) continue;
    // its cartilage: from the junction, round the cage, to the sternum's edge or the cartilage above
    const end = pts[pts.length - 1];
    const tx = typeof att === 'number' ? 0.018 : att[0];
    const ty = typeof att === 'number' ? att : att[1];
    const tz = typeof att === 'number' ? zStern(att) - 0.006 : at(PI - Math.asin(Math.min(0.99, tx / W)), ty)[2];
    const mx = (end[0] + tx) / 2;
    const mid = [mx, (end[1] + ty) / 2 - (k >= 6 ? 0.008 : 0), Math.max(end[2], tz) + 0.004];
    out.push(...both({ name: 'left costal cartilage ' + k, kind: 'cartilage', seg: 'chest', tube: tube([end, mid, [tx, ty, tz]], 0.006) }));
  }
  return out;
}

/** The trunk's bones but the spine's bodies (the segments' own), the great vessels, the organs, the glutes and the psoas. */
export const STRUCTURES = [
  /* ----- bones ----- */
  ...ribs(),
  // the sternum: the manubrium (from the jugular notch at 1.46 m: ANSUR II's suprasternale 1.44 m
  // scaled is 1.47), its body to the xiphisternal joint (T9) and the xiphoid; tilted forward down
  { name: 'sternum', kind: 'bone', seg: 'chest', ell: ell([0, 1.435, zStern(1.435) - 0.006], [0.026, 0.025, 0.0065], [1, 0, 0], [0, 1, -0.12]), fracture: 120 },
  { name: 'sternum', kind: 'bone', seg: 'chest', ell: ell([0, 1.35, zStern(1.35) - 0.006], [0.017, 0.062, 0.006], [1, 0, 0], [0, 1, -0.12]), fracture: 120 },
  { name: 'xiphoid', kind: 'cartilage', seg: 'chest', ell: ell([0, 1.27, zStern(1.27) - 0.006], [0.01, 0.022, 0.004], [1, 0, 0], [0, 1, -0.12]) },
  // the clavicles: S-shaped, under the skin from the sternum to the acromion (~15 cm, ~13 mm thick)
  ...both({ name: 'left clavicle', kind: 'bone', seg: 'chest', tube: tube([[0.022, 1.458, 0.072], [0.06, 1.47, 0.07], [0.1, 1.475, 0.052], [0.14, 1.475, 0.022], [0.178, 1.465, -0.008]], 0.0065), fracture: 60 }),
  // the scapulae: their blades on the back of ribs 2–7 (from T2 to T7), the spine of the scapula up
  // to the acromion over the shoulder, the neck out to the glenoid
  ...both({ name: 'left scapula', kind: 'bone', seg: 'chest', ell: ell([0.1, 1.385, -0.083], [0.045, 0.07, 0.006], [0.92, 0, 0.4], [0, 1, 0]), fracture: 150 }),
  ...both({ name: 'left scapula', kind: 'bone', seg: 'chest', tube: tube([[0.06, 1.43, -0.092], [0.12, 1.445, -0.078], [0.18, 1.462, -0.03]], 0.006), fracture: 150 }),
  ...both({ name: 'left scapula', kind: 'bone', seg: 'chest', tube: tube([[0.13, 1.405, -0.06, 0.01], [0.172, 1.415, -0.026, 0.012]], 0.01), fracture: 150 }),
  // the spinous processes behind the vertebral bodies (the segments' bones)
  { name: 'thoracic spine', kind: 'bone', seg: 'chest', tube: tube([[0, 1.49, -0.094], [0, 1.35, -0.097], [0, 1.22, -0.09]], 0.006), fracture: 500 },
  { name: 'lumbar spine', kind: 'bone', seg: 'abdomen', tube: tube([[0, 1.2, -0.085], [0, 1.12, -0.082], [0, 1.04, -0.078]], 0.007), fracture: 500 },
  // the pelvis's wings (the iliac crests at 1.06–1.09 m: ANSUR II's iliocristale scaled 1.088) and the sacrum
  ...both({ name: 'pelvis', kind: 'bone', seg: 'pelvis', ell: ell([0.1, 1.01, -0.005], [0.075, 0.06, 0.008], [0.55, 0, 0.83], [0, 1, 0]), fracture: 900 }),
  // the pubic rami to the symphysis in front, the ischium down to the sitting bone, the hip's socket
  ...both({ name: 'pelvis', kind: 'bone', seg: 'pelvis', tube: tube([[0.085, 0.915, 0.035], [0.05, 0.885, 0.065], [0.008, 0.875, 0.075]], 0.009), fracture: 900 }),
  ...both({ name: 'pelvis', kind: 'bone', seg: 'pelvis', tube: tube([[0.085, 0.905, -0.015], [0.065, 0.85, -0.04]], 0.012), fracture: 900 }),
  ...both({ name: 'left hip joint', kind: 'bone', seg: 'pelvis', ell: ell([0.088, 0.92, 0.005], [0.026, 0.026, 0.026]), fracture: 900 }),
  { name: 'sacrum', kind: 'bone', seg: 'pelvis', ell: ell([0, 0.97, -0.075], [0.045, 0.065, 0.014], [1, 0, 0], [0, 1, 0.35]), fracture: 600 },

  /* ----- the great vessels ----- */
  // the aorta: its root by the heart, the arch at the sternal angle, down the left of the spine,
  // through the diaphragm at T12 (31 → 24 mm)
  { name: 'aorta', kind: 'artery', seg: 'chest', tube: tube([[0.012, 1.3, 0.035, 0.0145], [0.012, 1.36, 0.045, 0.015], [0.015, 1.402, 0.035, 0.014], [0.025, 1.4, 0, 0.013], [0.025, 1.37, -0.02, 0.012], [0.018, 1.28, -0.02, 0.012], [0.01, 1.215, -0.01, 0.0115]]), rate: 5, junctional: true },
  // the abdominal aorta: on the lumbar vertebral bodies, a little left, to its bifurcation at L4
  // (by the navel: ANSUR II's omphalion 1.083 m scaled) (21 → 17 mm)
  { name: 'abdominal aorta', kind: 'artery', seg: 'abdomen', tube: tube([[0.01, 1.215, -0.01, 0.0105], [0.01, 1.17, 0, 0.0095], [0.008, 1.12, 0.005, 0.009], [0.006, 1.085, 0.008, 0.0085]]), rate: 5, junctional: true },
  ...both({ name: 'left common iliac artery', kind: 'artery', seg: 'pelvis', tube: tube([[0.006, 1.085, 0.008], [0.04, 1.04, 0.012], [0.055, 1.01, 0.012]], 0.005), rate: art(10), junctional: true }),
  ...both({ name: 'left external iliac artery', kind: 'artery', seg: 'pelvis', tube: tube([[0.055, 1.01, 0.012], [0.075, 0.97, 0.035], [0.085, 0.94, 0.06], [0.086, 0.925, 0.06]], 0.004), rate: art(8), junctional: true }),
  // (the groin: the common femoral, from the inguinal ligament to where the deep femoral leaves it,
  // too high for a tourniquet; the thigh's femoral on from there)
  ...both({ name: 'left common femoral artery', kind: 'artery', seg: 'thighL', tube: tube([[0.086, 0.925, 0.06], [0.084, 0.905, 0.058], [0.08, 0.888, 0.051]], 0.0045), rate: art(9), junctional: true }),
  ...both({ name: 'left common femoral vein', kind: 'vein', seg: 'thighL', tube: tube([[0.072, 0.93, 0.055], [0.07, 0.905, 0.05], [0.067, 0.888, 0.042]], 0.0055), rate: vein(11) }),
  ...both({ name: 'left internal iliac artery', kind: 'artery', seg: 'pelvis', tube: tube([[0.055, 1.01, 0.012], [0.06, 0.97, -0.02]], 0.003), rate: art(6), junctional: true }),
  { name: 'brachiocephalic artery', kind: 'artery', seg: 'chest', tube: tube([[0.005, 1.4, 0.04], [-0.015, 1.44, 0.035]], 0.006), rate: art(12), junctional: true },
  { name: 'left carotid artery', kind: 'artery', seg: 'chest', tube: tube([[0.008, 1.405, 0.035], [0.02, 1.47, 0.03]], 0.0034), rate: art(6.8), junctional: true },
  { name: 'right carotid artery', kind: 'artery', seg: 'chest', tube: tube([[-0.015, 1.44, 0.035], [-0.021, 1.47, 0.03]], 0.0034), rate: art(6.8), junctional: true },
  // the subclavians: over the first rib behind the clavicle; the axillaries on through the armpit to
  // the teres major, where the brachial begins (junctional: no tourniquet reaches them)
  { name: 'left subclavian artery', kind: 'artery', seg: 'chest', tube: tube([[0.02, 1.4, 0.01], [0.03, 1.44, 0.015], [0.06, 1.465, 0.03], [0.1, 1.455, 0.03], [0.125, 1.44, 0.025]], 0.0045), rate: art(9), junctional: true },
  { name: 'right subclavian artery', kind: 'artery', seg: 'chest', tube: tube([[-0.015, 1.44, 0.035], [-0.05, 1.462, 0.03], [-0.1, 1.455, 0.03], [-0.125, 1.44, 0.025]], 0.0045), rate: art(9), junctional: true },
  ...both({ name: 'left axillary artery', kind: 'artery', seg: 'chest', tube: tube([[0.125, 1.44, 0.025], [0.155, 1.415, 0.02], [0.175, 1.37, 0.012], [0.184, 1.33, -0.004]], 0.0035), rate: art(7), junctional: true }),
  { name: 'pulmonary artery', kind: 'artery', seg: 'chest', tube: tube([[0.015, 1.31, 0.065], [0.02, 1.36, 0.05], [0.05, 1.355, 0.012], [0.07, 1.345, 0.0]], 0.011), rate: 5, junctional: true },
  { name: 'pulmonary artery', kind: 'artery', seg: 'chest', tube: tube([[0.02, 1.36, 0.05], [-0.02, 1.355, 0.03], [-0.065, 1.345, 0.005]], 0.009), rate: 5, junctional: true },
  // the veins: the venae cavae, the brachiocephalics, the subclavian and axillary veins, the iliacs
  { name: 'superior vena cava', kind: 'vein', seg: 'chest', tube: tube([[-0.022, 1.445, 0.035], [-0.026, 1.38, 0.04], [-0.026, 1.32, 0.035]], 0.01), rate: vein(20) },
  ...both({ name: 'left brachiocephalic vein', kind: 'vein', seg: 'chest', tube: tube([[0.06, 1.455, 0.042], [0.02, 1.44, 0.046], [-0.02, 1.447, 0.037]], 0.0055), rate: vein(11) }),
  ...both({ name: 'left subclavian vein', kind: 'vein', seg: 'chest', tube: tube([[0.125, 1.432, 0.035], [0.09, 1.448, 0.04], [0.06, 1.455, 0.042]], 0.005), rate: vein(10) }),
  ...both({ name: 'left axillary vein', kind: 'vein', seg: 'chest', tube: tube([[0.184, 1.33, 0.012], [0.17, 1.37, 0.022], [0.15, 1.41, 0.03], [0.125, 1.432, 0.035]], 0.006), rate: vein(12) }),
  { name: 'inferior vena cava', kind: 'vein', seg: 'abdomen', tube: tube([[-0.022, 1.29, 0.03], [-0.025, 1.25, 0.005], [-0.022, 1.21, -0.005], [-0.02, 1.15, 0], [-0.01, 1.06, 0.004]], 0.011), rate: vein(22) },
  ...both({ name: 'left common iliac vein', kind: 'vein', seg: 'pelvis', tube: tube([[-0.01, 1.06, 0.004], [0.03, 1.03, 0.0], [0.05, 1.0, 0.0]], 0.006), rate: vein(12) }),
  ...both({ name: 'left external iliac vein', kind: 'vein', seg: 'pelvis', tube: tube([[0.05, 1.0, 0.0], [0.068, 0.96, 0.03], [0.072, 0.93, 0.055]], 0.0055), rate: vein(11) }),

  /* ----- the organs ----- */
  { name: 'brain', kind: 'organ', seg: 'head', ell: ell([0, 1.712, 0.006], [0.068, 0.06, 0.083]), rate: 0.5, effect: 'instant' },
  { name: 'brainstem', kind: 'organ', seg: 'head', ell: ell([0, 1.62, -0.012], [0.013, 0.035, 0.013], [0, 1, 0.25], [1, 0, 0]), rate: 0.5, effect: 'instant' },
  { name: 'trachea', kind: 'organ', seg: 'neck', tube: tube([[0, 1.56, 0.028], [0, 1.47, 0.03], [0, 1.4, 0.015]], 0.009), rate: 0.1, effect: 'airway' },
  // the heart: ~12 × 9 × 7 cm, its long axis from its base (back, right, up) to its apex in the
  // left 5th intercostal space at the midclavicular line, behind the sternum's body
  { name: 'heart', kind: 'organ', seg: 'chest', ell: ell([0.03, 1.305, 0.045], [0.065, 0.048, 0.04], [0.05, -0.035, 0.035], [0, 1, 0]), rate: 4, effect: 'instant' },
  // the lungs: from their apices over the clavicles down to the diaphragm, from the mediastinum out
  // to the ribs, front to back of the cage (~2.4 L each); where the heart, the liver and the
  // spleen are, not
  { name: 'left lung', kind: 'organ', seg: 'chest', ell: ell([0.072, 1.33, -0.012], [0.043, 0.14, 0.078]), rate: 0.6, effect: 'lung', excl: ['heart', 'liver', 'spleen', 'stomach'] },
  { name: 'right lung', kind: 'organ', seg: 'chest', ell: ell([-0.071, 1.325, -0.01], [0.044, 0.14, 0.08]), rate: 0.6, effect: 'lung', excl: ['heart', 'liver', 'spleen', 'stomach'] },
  // the liver: its right lobe under the right dome and ribs (to the costal margin), its left lobe
  // across the midline in front (~1.5 L)
  { name: 'liver', kind: 'organ', seg: 'chest', ell: ell([-0.06, 1.215, 0.005], [0.065, 0.07, 0.07]), rate: 0.9, effect: 'bleed' },
  { name: 'liver', kind: 'organ', seg: 'chest', ell: ell([0.02, 1.235, 0.045], [0.05, 0.03, 0.035]), rate: 0.9, effect: 'bleed' },
  { name: 'spleen', kind: 'organ', seg: 'chest', ell: ell([0.095, 1.235, -0.05], [0.022, 0.05, 0.045]), rate: 0.7, effect: 'bleed' },
  { name: 'stomach', kind: 'organ', seg: 'chest', ell: ell([0.055, 1.215, 0.035], [0.045, 0.055, 0.04]), rate: 0.3, effect: 'gut', excl: ['liver', 'spleen', 'heart'] },
  { name: 'pancreas', kind: 'organ', seg: 'abdomen', ell: ell([0.01, 1.17, -0.005], [0.065, 0.014, 0.015]), rate: 0.4, effect: 'bleed', excl: ['stomach', 'liver'] },
  // the kidneys: behind, T12–L3, the right a little lower (the liver over it) (~11 × 6 × 3.5 cm)
  { name: 'left kidney', kind: 'organ', seg: 'abdomen', ell: ell([0.05, 1.175, -0.05], [0.028, 0.056, 0.018], [1, 0, 0.5], [0, 1, 0]), rate: 0.5, effect: 'bleed' },
  { name: 'right kidney', kind: 'organ', seg: 'abdomen', ell: ell([-0.05, 1.16, -0.05], [0.028, 0.056, 0.018], [1, 0, -0.5], [0, 1, 0]), rate: 0.5, effect: 'bleed' },
  { name: 'bowel', kind: 'organ', seg: 'abdomen', ell: ell([0, 1.03, 0.02], [0.115, 0.085, 0.06]), rate: 0.15, effect: 'gut', excl: ['left kidney', 'right kidney', 'liver', 'stomach', 'pancreas', 'bladder'] },
  { name: 'bladder', kind: 'organ', seg: 'pelvis', ell: ell([0, 0.925, 0.045], [0.035, 0.03, 0.03]), rate: 0.1, effect: 'gut' },

  /* ----- the muscles off the segments' axes ----- */
  ...both({ name: 'left gluteus maximus', kind: 'muscle', seg: 'pelvis', ell: ell([0.075, 0.885, -0.08], [0.065, 0.09, 0.04]) }),
  ...both({ name: 'left gluteus medius', kind: 'muscle', seg: 'pelvis', ell: ell([0.11, 0.985, -0.04], [0.03, 0.05, 0.05]) }),
  ...both({ name: 'left iliopsoas', kind: 'muscle', seg: 'abdomen', tube: tube([[0.03, 1.19, -0.025, 0.012], [0.045, 1.08, -0.02, 0.022], [0.07, 0.98, 0.01, 0.02], [0.08, 0.93, 0.04, 0.015]], 0.015) }),
];

/** What a wound's way meets of each kind: the margin (m) past a structure's own radius (a round's half width; a vessel's: the cavity round it). */
const MARGIN = { bone: 0.003, cartilage: 0.003, artery: 0.008, vein: 0.008, organ: 0, muscle: 0 };

/** What he is doing with his body: 'stand', 'crouch', 'lie'. */
export function stanceOf(e) {
  if (e.dead || e.down || e.crawling || e.prone) return 'lie';
  const a = e.anim ?? '';
  if (/^(prone|crawl|wounded|dragged|carried)/.test(a)) return 'lie';
  if (/^(crouch|kneel|peekWall)/i.test(a) || e.crouch) return 'crouch';
  return 'stand';
}

/**
 * A point of the standing body, put where it is in this stance (his own frame). G: his legs (the
 * body's: knee height, the hips' height over the average man's, the trunk's depth); none, the average man's.
 */
const G0 = { knee: 0.52, hk: 1, tk: 1 };
function pose(p, stance, G = G0) {
  if (stance === 'stand') return p;
  if (stance === 'crouch') {
    // folded at the knees and the hips: everything above the knees comes down ~0.4 m, the trunk leans forward
    if (p[1] <= G.knee) return [p[0], p[1] * 0.75, p[2] + (G.knee - p[1]) * 0.2];
    const y = p[1] - 0.42 * G.hk;
    return [p[0], y, p[2] + Math.max(0, y - 0.5 * G.hk) * 0.25];
  }
  // lying: along the way he faces, his head that way, on his back's depth (the trunk's ellipse: its
  // back 13 cm behind its axis) off the ground
  return [p[0], 0.13 * G.tk + p[2], p[1] - 0.9 * G.hk];
}

/** A point of the standing body in a stance (his own frame); B: his body (sim/body.js; none: the average man's). */
export const posePoint = (p, stance, B = null) => pose(p, stance, isAverage(B) ? G0 : bodyOf(B).G);

/* ---------- his own body: the segments laid out by his bones (sim/body.js) ---------- */
const axisOf = (id) => {
  const s = SEGMENT[id];
  return [s.b[0] - s.a[0], s.b[1] - s.a[1], s.b[2] - s.a[2]];
};
const limbs = (tag) => {
  return [
    { id: 'upperArm' + tag, parent: 'chest', J: SEGMENT['upperArm' + tag].a, off: (B) => diag3(bf(B, 'shoulders'), bf(B, 'chest'), bf(B, 'torsoW')), M: (B) => axis3(axisOf('upperArm' + tag), bf(B, 'upperArm'), bf(B, 'upperArmW')), w: 'upperArmW' },
    { id: 'foreArm' + tag, parent: 'upperArm' + tag, J: SEGMENT['foreArm' + tag].a, M: (B) => axis3(axisOf('foreArm' + tag), bf(B, 'foreArm'), bf(B, 'foreArmW')), w: 'foreArmW' },
    { id: 'hand' + tag, parent: 'foreArm' + tag, J: SEGMENT['hand' + tag].a, M: (B) => uni3(bf(B, 'hand')), w: 'hand' },
    { id: 'thigh' + tag, parent: 'pelvis', J: SEGMENT['thigh' + tag].a, off: (B) => diag3(bf(B, 'hips'), bf(B, 'waist'), bf(B, 'torsoW')), M: (B) => axis3(axisOf('thigh' + tag), bf(B, 'thigh'), bf(B, 'thighW')), w: 'thighW' },
    { id: 'shin' + tag, parent: 'thigh' + tag, J: SEGMENT['shin' + tag].a, M: (B) => axis3(axisOf('shin' + tag), bf(B, 'shin'), bf(B, 'shinW')), w: 'shinW' },
    { id: 'foot' + tag, parent: 'shin' + tag, J: SEGMENT['foot' + tag].a, M: (B) => uni3(bf(B, 'foot')), w: 'foot' },
  ];
};
/**
 * The anatomy's joints (each segment's anchor: where it hangs from), their maps for a body. The
 * pelvis anchored at the hip joints' height, the rest off it; the whole put on his feet (the
 * ankle at its height over the ground).
 */
export const ANATOMY_NODES = [
  { id: 'pelvis', parent: null, J: [0, 0.92, 0], M: (B) => diag3(bf(B, 'hips'), bf(B, 'waist'), bf(B, 'torsoW')), w: 'torsoW' },
  { id: 'abdomen', parent: 'pelvis', J: [0, 0.96, 0], M: (B) => diag3(bf(B, 'torsoW'), bf(B, 'waist'), bf(B, 'torsoW')), w: 'torsoW' },
  { id: 'chest', parent: 'abdomen', J: [0, 1.12, 0], M: (B) => diag3(bf(B, 'torsoW'), bf(B, 'chest'), bf(B, 'torsoW')), w: 'torsoW' },
  { id: 'neck', parent: 'chest', J: [0, 1.45, 0], M: (B) => axis3(axisOf('neck'), bf(B, 'neck'), bf(B, 'neckW')), w: 'neckW' },
  { id: 'head', parent: 'neck', J: [0, 1.56, 0.01], M: (B) => uni3(bf(B, 'head')), w: 'head' },
  ...limbs('L'),
  ...limbs('R'),
];
const NODE = Object.fromEntries(ANATOMY_NODES.map((n) => [n.id, n]));
const ANATOMY_GROUND = { node: 'footL', y: (B) => SEGMENT.footL.a[1] * bf(B, 'foot'), under: ANATOMY_NODES.map((n) => n.id) };
/** The anatomy's layout for a body (sim/body.js layout): { J, M, map(segId, p) }. */
export const anatomyLayout = (B) => layout(ANATOMY_NODES, B, ANATOMY_GROUND);

/** A segment for a body: its axis where his bones put it, its radius, bone and vessels scaled with it. */
function scaleSegment(seg, Lo, B) {
  const w = bf(B, NODE[seg.id].w);
  const map = (p) => Lo.map(seg.id, p);
  return {
    ...seg,
    a: map(seg.a),
    b: map(seg.b),
    r: seg.r * w,
    bone: { ...seg.bone, r: seg.bone.r * w, fracture: Math.round(seg.bone.fracture * w * w), ...(seg.bone.back ? { back: seg.bone.back * w } : {}) },
    vessels: (seg.vessels ?? []).map((x) => ({ ...x, r: x.r * w })),
  };
}
/** A vessel's offsets moved by f (each of its run's too). */
const offVessel = (v, f) => ({ ...v, ...(v.off != null ? { off: f(v.off) } : {}), ...(v.run ? { run: v.run.map(([t, a, o]) => [t, a, f(o)]) } : {}) });
/**
 * A segment under his muscle and fat (sim/bodyLayers.js tissueOf): its radius grown or shrunk by how
 * much more or less of each he has there than the average man; the vessels kept where they run
 * (their place round the bone, deep in the muscle: half its growth over them), so the depth from the
 * skin to an artery is his; the structures where they are (a heavy belly's fat is over them).
 * `tissue`: { skin, fat, muscle } (m) over it.
 */
function withTissue(seg, Ly) {
  const T = tissueOf(Ly, seg.id);
  if (!Ly) return { ...seg, tissue: T };
  const r0 = seg.r;
  const r = Math.max(seg.bone.r * 1.5 + 0.008, r0 + T.dMuscle + T.dFat);
  return { ...seg, r, tissue: T, vessels: (seg.vessels ?? []).map((v) => offVessel(v, (o) => Math.min(0.95, (o * r0 + 0.5 * T.dMuscle) / r))) };
}
/** The tissue over a segment of his (sim/bodyLayers.js tissueOf: { skin, fat, muscle }, m). */
export const tissueAt = (B, id) => segmentOf(B, id)?.tissue ?? tissueOf(B?.layers ?? null, id);

/** The structures for a body (standing, his frame): mapped with their segments, their radii scaled by its width. */
function mapStructures(Lo, B) {
  if (!Lo) return STRUCTURES;
  return STRUCTURES.map((S) => {
    const map = (p) => Lo.map(S.seg, p);
    if (S.tube) {
      const w = bf(B, NODE[S.seg].w);
      return { ...S, tube: S.tube.map((p) => [...map(p), p[3] * w]) };
    }
    const c = map(S.ell.c);
    return { ...S, ell: { c, ax: S.ell.ax.map((a) => map([S.ell.c[0] + a[0], S.ell.c[1] + a[1], S.ell.c[2] + a[2]]).map((v, i) => v - c[i])) } };
  });
}
/** 3×3 inverse of the columns a0, a1, a2 (row-major), or null. */
function inv3(a0, a1, a2) {
  const m = [a0[0], a1[0], a2[0], a0[1], a1[1], a2[1], a0[2], a1[2], a2[2]];
  const A = m[4] * m[8] - m[5] * m[7], Bc = m[5] * m[6] - m[3] * m[8], C = m[3] * m[7] - m[4] * m[6];
  const det = m[0] * A + m[1] * Bc + m[2] * C;
  if (Math.abs(det) < 1e-15) return null;
  const k = 1 / det;
  return [A * k, (m[2] * m[7] - m[1] * m[8]) * k, (m[1] * m[5] - m[2] * m[4]) * k, Bc * k, (m[0] * m[8] - m[2] * m[6]) * k, (m[2] * m[3] - m[0] * m[5]) * k, C * k, (m[1] * m[6] - m[0] * m[7]) * k, (m[0] * m[4] - m[1] * m[3]) * k];
}
/** The structures posed in a stance, ready for the ray tests: tubes' points, ellipsoids' centres and inverse maps, each its box. */
function poseStructures(list, stance, G) {
  return list.map((S) => {
    const m = MARGIN[S.kind] ?? 0;
    if (S.tube) {
      const P = S.tube.map((p) => [...pose(p, stance, G), p[3]]);
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const p of P) for (let i = 0; i < 3; i++) (lo[i] = Math.min(lo[i], p[i] - p[3] - m)), (hi[i] = Math.max(hi[i], p[i] + p[3] + m));
      return { S, P, lo, hi };
    }
    const c = pose(S.ell.c, stance, G);
    const ax = S.ell.ax.map((a) => pose([S.ell.c[0] + a[0], S.ell.c[1] + a[1], S.ell.c[2] + a[2]], stance, G).map((v, i) => v - c[i]));
    const ext = [0, 1, 2].map((i) => Math.abs(ax[0][i]) + Math.abs(ax[1][i]) + Math.abs(ax[2][i]));
    return { S, c, ax, Mi: inv3(...ax), lo: c.map((v, i) => v - ext[i]), hi: c.map((v, i) => v + ext[i]) };
  });
}

const BODIES = new Map(); // bodyKey → { segs, seg, G, Lo, structs, posedS }
const BY_OBJ = new WeakMap();
const AVG_BODY = { segs: null, seg: null, G: G0, Lo: null, structs: STRUCTURES, posedS: {} };
/** What follows from a body for the anatomy (cached): { segs (his SEGMENTS), seg (by id), G (his legs, for the stances), Lo (the layout), structs (his STRUCTURES) }. */
function bodyOf(B) {
  if (isAverage(B)) return AVG_BODY;
  let o = BY_OBJ.get(B);
  if (o) return o;
  const k = bodyKey(B);
  o = BODIES.get(k);
  if (!o) {
    const Lo = anatomyLayout(B);
    const segs = SEGMENTS.map((s) => withTissue(scaleSegment(s, Lo, B), B.layers ?? null));
    o = { segs, seg: Object.fromEntries(segs.map((s) => [s.id, s])), G: { knee: Lo.J.shinL[1], hk: Lo.J.thighL[1] / 0.92, tk: bf(B, 'torsoW') }, Lo, structs: mapStructures(Lo, B), posedS: {} };
    if (BODIES.size > 256) BODIES.clear();
    BODIES.set(k, o);
  }
  BY_OBJ.set(B, o);
  return o;
}
/** His segments (sim/body.js body; none or the average man's: SEGMENTS itself). */
export function segmentsOf(B) {
  return bodyOf(B).segs ?? SEGMENTS;
}
/** One of his segments by id. */
export function segmentOf(B, id) {
  return (bodyOf(B).seg ?? SEGMENT)[id];
}
/** His structures (STRUCTURES moved and scaled with his segments), standing. */
export function structuresOf(B) {
  return bodyOf(B).structs;
}
/** His structures posed in a stance (cached), for the ray tests. */
function posedStructures(B, stance) {
  const o = bodyOf(B);
  return (o.posedS[stance] ??= poseStructures(o.structs, stance, o.G));
}
/** A point of the average man's body that belongs to segment `id`, where it is in this body (standing). */
export function bodyPoint(B, id, p) {
  const o = bodyOf(B);
  return o.Lo ? o.Lo.map(id, p) : p.slice();
}

/** His segments where they are now (his own frame): [{ seg, a, b }]. */
export function posed(e) {
  const st = stanceOf(e);
  const o = bodyOf(e.body);
  // (a part cut off him is not there: sim/bodyHarm.js e.severed)
  const S = e.severed;
  return (o.segs ?? SEGMENTS).filter((seg) => !S?.[seg.id]).map((seg) => ({ seg, a: pose(seg.a, st, o.G), b: pose(seg.b, st, o.G), stance: st }));
}

/** A world point in his frame (his feet at the origin, +z his front, +x his left). */
export function toLocal(e, p) {
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  const dx = p[0] - e.p[0];
  const dz = p[2] - e.p[2];
  return [dx * c - dz * s, p[1] - e.p[1], dx * s + dz * c];
}
/** A world direction in his frame. */
export function dirToLocal(e, d) {
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  return [d[0] * c - d[2] * s, d[1], d[0] * s + d[2] * c];
}
/** A point of his frame in the world. */
export function toWorld(e, q) {
  const s = Math.sin(e.yaw ?? 0);
  const c = Math.cos(e.yaw ?? 0);
  return [e.p[0] + q[0] * c + q[2] * s, e.p[1] + q[1], e.p[2] - q[0] * s + q[2] * c];
}

/**
 * Where q is about a posed segment P: { t (0..1), tu (along it, unclamped), d (its distance from the
 * axis, the trunk's depth scaled to its breadth: d / r ≤ 1 inside), x, f (its offset across: his
 * left, his front, the depth scaled) }.
 */
function capsuleAt(P, q) {
  const a = P.a, b = P.b;
  const ab0 = b[0] - a[0], ab1 = b[1] - a[1], ab2 = b[2] - a[2];
  const L2 = ab0 * ab0 + ab1 * ab1 + ab2 * ab2 || 1e-9;
  const tu = ((q[0] - a[0]) * ab0 + (q[1] - a[1]) * ab1 + (q[2] - a[2]) * ab2) / L2;
  const t = tu < 0 ? 0 : tu > 1 ? 1 : tu;
  const x = q[0] - (a[0] + ab0 * t);
  let y = q[1] - (a[1] + ab1 * t);
  let z = q[2] - (a[2] + ab2 * t);
  const dz = P.seg.dz ?? 1;
  // (his front: +z; lying (on his back: sim's pose) +y; the trunk's depth is that way)
  let f;
  if (P.stance === 'lie') (y /= dz), (f = y);
  else (z /= dz), (f = z);
  return { t, tu, d: Math.sqrt(x * x + y * y + z * z), x, f };
}
/** The head and the neck are hit where they are, before the trunk round them (its top fills the shoulders). */
const RANK = { head: 0, neck: 0 };
/** The segment q is in (of the posed ones), or null: { ...P, t, tu, d, x, f }. */
function segmentAt(all, q) {
  let best = null;
  for (const P of all) {
    const c = capsuleAt(P, q);
    if (c.d > P.seg.r) continue;
    const rk = RANK[P.seg.id] ?? 1;
    if (!best || rk < best.rk || (rk === best.rk && c.d / P.seg.r < best.d / best.seg.r)) best = { ...P, ...c, rk };
  }
  return best;
}

/** The segment a world point is in (the nearest one whose capsule holds it), or null: { seg, a, b, t, d }. */
export function hitAt(e, p) {
  return segmentAt(posed(e), toLocal(e, p));
}

/** Its way's angle and offset at t (a run's, between its points; else its own). */
export function vesselRun(v, t) {
  const R = v.run;
  if (!R) return [v.ang, v.off];
  if (t <= R[0][0]) return [R[0][1], R[0][2]];
  for (let i = 1; i < R.length; i++)
    if (t <= R[i][0]) {
      const u = (t - R[i - 1][0]) / (R[i][0] - R[i - 1][0] || 1);
      return [R[i - 1][1] + (R[i][1] - R[i - 1][1]) * u, R[i - 1][2] + (R[i][2] - R[i - 1][2]) * u];
    }
  const l = R[R.length - 1];
  return [l[1], l[2]];
}
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

/* ---------- a wound's way through the structures: by ray ---------- */

/** Where the ray o + s·d (s in [0, len]) first comes within rad of the tube's piece p→q: s, or −1. */
function rayPiece(o, d, len, p, q, rad) {
  const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const w = [o[0] - p[0], o[1] - p[1], o[2] - p[2]];
  const a = d[0] * d[0] + d[1] * d[1] + d[2] * d[2];
  const b = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  const c = u[0] * u[0] + u[1] * u[1] + u[2] * u[2];
  const dd = d[0] * w[0] + d[1] * w[1] + d[2] * w[2];
  const e = u[0] * w[0] + u[1] * w[1] + u[2] * w[2];
  const D = a * c - b * b;
  let s, t;
  if (D < 1e-12) (s = 0), (t = c > 0 ? e / c : 0);
  else (s = (b * e - c * dd) / D), (t = (a * e - b * dd) / D);
  // (clamped to both, then each again to the other)
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  s = (b * t - dd) / a;
  s = s < 0 ? 0 : s > len ? len : s;
  t = c > 0 ? (b * s + e) / c : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const x = w[0] + d[0] * s - u[0] * t, y = w[1] + d[1] * s - u[1] * t, z = w[2] + d[2] * s - u[2] * t;
  const dist2 = x * x + y * y + z * z;
  if (dist2 > rad * rad) return -1;
  // (where it came within rad: back from the closest approach by the chord, along the ray)
  return Math.max(0, s - Math.sqrt(Math.max(0, rad * rad - dist2)));
}
/** The interval of the ray inside an ellipsoid (posed: c, Mi): [s0, s1] or null. */
function rayEll(o, d, E) {
  if (!E.Mi) return null;
  const M = E.Mi;
  const w = [o[0] - E.c[0], o[1] - E.c[1], o[2] - E.c[2]];
  const p = [M[0] * w[0] + M[1] * w[1] + M[2] * w[2], M[3] * w[0] + M[4] * w[1] + M[5] * w[2], M[6] * w[0] + M[7] * w[1] + M[8] * w[2]];
  const v = [M[0] * d[0] + M[1] * d[1] + M[2] * d[2], M[3] * d[0] + M[4] * d[1] + M[5] * d[2], M[6] * d[0] + M[7] * d[1] + M[8] * d[2]];
  const A = v[0] * v[0] + v[1] * v[1] + v[2] * v[2];
  const B = 2 * (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]);
  const C = p[0] * p[0] + p[1] * p[1] + p[2] * p[2] - 1;
  const disc = B * B - 4 * A * C;
  if (disc < 0 || A < 1e-15) return null;
  const sq = Math.sqrt(disc);
  return [(-B - sq) / (2 * A), (-B + sq) / (2 * A)];
}
/** Where along [s0, s1] the ray first is in a structure: s, or −1. Organs: not where their excl are. */
function rayStructure(o, d, len, X, byName) {
  const S = X.S;
  if (X.P) {
    const m = MARGIN[S.kind] ?? 0;
    let best = -1;
    for (let i = 0; i + 1 < X.P.length; i++) {
      const p = X.P[i], q = X.P[i + 1];
      const s = rayPiece(o, d, len, p, q, Math.max(p[3], q[3]) + m);
      if (s >= 0 && (best < 0 || s < best)) best = s;
    }
    return best;
  }
  const I = rayEll(o, d, X);
  if (!I || I[1] < 0 || I[0] > len) return -1;
  let segs = [[Math.max(0, I[0]), Math.min(len, I[1])]];
  for (const n of S.excl ?? []) {
    for (const Y of byName.get(n) ?? []) {
      const J = rayEll(o, d, Y);
      if (!J) continue;
      const next = [];
      for (const [a, b] of segs) {
        if (J[1] <= a || J[0] >= b) next.push([a, b]);
        else {
          if (J[0] > a) next.push([a, J[0]]);
          if (J[1] < b) next.push([J[1], b]);
        }
      }
      segs = next;
    }
  }
  return segs.length ? segs[0][0] : -1;
}

/**
 * What a wound going in at p (world) along dir, `depth` m deep, passes through in segment P (from
 * hitAt): { bone (true: a bone hit), boneName (the first), boneSeg, bones [names], cartilage [names],
 * vessels [names], organs [names], muscles [names], bleed (L/min, what is cut), effects [organ
 * effects], junctional (an artery cut where no limb tourniquet reaches: the groin, the armpit, the
 * shoulder, the neck, the trunk), depthIn (m), depths ({ name: m under his skin where it met it }),
 * tissue (what was over the segment it went in at: { skin, fat, muscle }, m: his own,
 * sim/bodyLayers.js) }. The segments' bones, vessels and muscles by steps along it (a centimetre);
 * the structures (the ribs, the great vessels, the organs, ...) by ray, those whose box its way
 * crosses, where its way is inside him.
 */
export function pathThrough(e, P, p, dir, depth) {
  const q0 = toLocal(e, p);
  const d0 = dirToLocal(e, dir);
  const l = Math.hypot(...d0) || 1;
  const d = d0.map((v) => v / l);
  const out = { bone: false, boneName: null, bones: [], cartilage: [], vessels: [], organs: [], muscles: [], bleed: 0, effects: [], junctional: false, depthIn: 0, depths: {}, tissue: null };
  const st = stanceOf(e);
  const all = posed(e);
  const steps = Math.max(1, Math.ceil(depth / 0.01));
  const step = depth / steps;
  const inside = new Uint8Array(steps + 1);
  let entry = -1;
  const ev = []; // { s, name, kind, ... }: what it met, where along its way
  const seen = new Set();
  for (let k = 0; k <= steps; k++) {
    const s = (k / steps) * depth;
    const q = [q0[0] + d[0] * s, q0[1] + d[1] * s, q0[2] + d[2] * s];
    // which segment is it in now (it may pass from one to the next)
    const cur = segmentAt(all, q);
    if (!cur) continue;
    inside[k] = 1;
    out.depthIn = s;
    const seg = cur.seg;
    if (entry < 0) (entry = s), (out.tissue = seg.tissue ?? tissueOf(null, seg.id));
    // (where between the last step and this it was first met: to a quarter of a step)
    const at = (x) => ({ ...cur, ...capsuleAt(cur, x) });
    const refine = (s1, ok) => {
      for (let j = 1; j < 4; j++) {
        const u = s1 - step * (1 - j / 4);
        if (u >= entry && ok([q0[0] + d[0] * u, q0[1] + d[1] * u, q0[2] + d[2] * u])) return u;
      }
      return s1;
    };
    // the bone along it (a ring of bone for the pelvis and the skull: hit near the surface)
    if (seg.bone && !seg.bone.byStructures && !seen.has('bone:' + seg.id)) {
      const inBone = (x) => {
        const c = x === q ? cur : at(x);
        const bd = seg.bone.ring ? Math.abs(c.d - seg.bone.r * 0.9) : seg.bone.back || seg.bone.off ? boneDist(c, seg, x) : c.d;
        return bd < Math.max(seg.bone.r * (seg.bone.ring ? 0.25 : 1), 0.006);
      };
      if (inBone(q)) {
        seen.add('bone:' + seg.id);
        ev.push({ s: refine(s, inBone), name: seg.bone.name, kind: 'bone', seg: seg.id });
      }
    }
    // the vessels along it: their line through the segment (at an angle round the axis, off it)
    for (const v of seg.vessels ?? []) {
      if (seen.has(v.name) || cur.t < v.t[0] || cur.t > v.t[1]) continue;
      const near = (x) => {
        const vp = vesselPoint(x === q ? cur : at(x), seg, v);
        return Math.hypot(vp[0] - x[0], vp[1] - x[1], vp[2] - x[2]) < v.r + MARGIN.artery;
      };
      if (near(q)) {
        seen.add(v.name);
        ev.push({ s: refine(s, near), name: v.name, kind: /vein/.test(v.name) ? 'vein' : 'artery', rate: v.rate, junctional: !!v.junctional, tourniquet: !!v.tourniquet });
      }
    }
    // its muscles: which one's sector of it this is
    if (seg.muscles?.length) {
      const T = seg.tissue ?? tissueOf(null, seg.id);
      const rm = Math.max(seg.bone.r * 1.5, seg.r - T.fat - T.skin);
      const fr = cur.d / rm;
      const ang = Math.atan2(cur.x, cur.f);
      for (const m of seg.muscles) {
        if (cur.tu < m.t[0] || cur.tu > m.t[1] || fr < m.fin || fr > (m.fout ?? 1.02) || Math.abs(angDiff(ang, m.ang)) > m.hw) continue;
        if (seen.has('m:' + m.name)) continue;
        seen.add('m:' + m.name);
        ev.push({ s, name: m.name, kind: 'muscle' });
      }
    }
  }
  if (entry >= 0) {
    // the structures, by ray: those whose box its way's crosses; met where its way is in him
    const X = posedStructures(e.body, st);
    const lo = [0, 1, 2].map((i) => Math.min(q0[i], q0[i] + d[i] * depth));
    const hi = [0, 1, 2].map((i) => Math.max(q0[i], q0[i] + d[i] * depth));
    let byName = null;
    for (const Y of X) {
      if (Y.hi[0] < lo[0] || Y.lo[0] > hi[0] || Y.hi[1] < lo[1] || Y.lo[1] > hi[1] || Y.hi[2] < lo[2] || Y.lo[2] > hi[2]) continue;
      const S = Y.S;
      if (seen.has(S.name)) continue;
      if (S.excl && !byName) {
        byName = new Map();
        for (const Z of X) if (Z.c) (byName.get(Z.S.name) ?? byName.set(Z.S.name, []).get(Z.S.name)).push(Z);
      }
      let s = rayStructure(q0, d, depth, Y, byName);
      if (s < 0) continue;
      // (inside him there: the first step from s on that is)
      let k = Math.max(0, Math.floor(s / (depth / steps) + 1e-9));
      while (k <= steps && !inside[k]) k++;
      if (k > steps || (k / steps) * depth - s > 0.02) continue;
      s = Math.max(s, entry);
      seen.add(S.name);
      ev.push({ s, name: S.name, kind: S.kind, rate: S.rate, effect: S.effect, junctional: !!S.junctional, tourniquet: false, seg: S.seg });
    }
  }
  ev.sort((a, b) => a.s - b.s);
  for (const x of ev) {
    const under = +(x.s - entry).toFixed(3);
    if (x.name in out.depths) continue;
    out.depths[x.name] = under;
    if (x.kind === 'bone') {
      out.bone = true;
      out.boneName ??= x.name;
      out.boneSeg ??= x.seg;
      out.bones.push(x.name);
    } else if (x.kind === 'cartilage') out.cartilage.push(x.name);
    else if (x.kind === 'muscle') out.muscles.push(x.name);
    else if (x.kind === 'organ') {
      out.organs.push(x.name);
      out.bleed += x.rate ?? 0;
      if (x.effect) out.effects.push(x.effect);
    } else {
      out.vessels.push(x.name);
      out.bleed += x.rate ?? 0;
      // (an artery cut where a limb tourniquet cannot be put above it: packing and pressure)
      if (x.kind === 'artery' && (x.junctional || !x.tourniquet)) out.junctional = true;
    }
  }
  return out;
}

/** A bone off the axis: the spine (seg.bone.back m behind it), the tibia (round it by ang, off it by off × r). */
function boneDist(cur, seg, q) {
  const ax = [cur.a[0] + (cur.b[0] - cur.a[0]) * cur.t, cur.a[1] + (cur.b[1] - cur.a[1]) * cur.t, cur.a[2] + (cur.b[2] - cur.a[2]) * cur.t];
  let sp;
  if (seg.bone.back) sp = cur.stance === 'lie' ? [ax[0], ax[1] - seg.bone.back, ax[2]] : [ax[0], ax[1], ax[2] - seg.bone.back];
  else {
    const rr = seg.bone.off * seg.r;
    const fx = Math.sin(seg.bone.ang) * rr, fz = Math.cos(seg.bone.ang) * rr;
    sp = cur.stance === 'lie' ? [ax[0] + fx, ax[1] + fz, ax[2]] : [ax[0] + fx, ax[1], ax[2] + fz];
  }
  return Math.hypot(sp[0] - q[0], sp[1] - q[1], sp[2] - q[2]);
}

/** Where a vessel runs at the point of the axis the wound is at. */
function vesselPoint(cur, seg, v) {
  const ax = [cur.a[0] + (cur.b[0] - cur.a[0]) * cur.t, cur.a[1] + (cur.b[1] - cur.a[1]) * cur.t, cur.a[2] + (cur.b[2] - cur.a[2]) * cur.t];
  // round the axis: his front (+z) at ang 0, his left (+x) at +π/2 (lying, on his back: his front is +y)
  const [ang, off] = vesselRun(v, cur.t);
  const rr = off * seg.r;
  const fx = Math.sin(ang) * rr;
  const fz = Math.cos(ang) * rr;
  return cur.stance === 'lie' ? [ax[0] + fx, ax[1] + fz, ax[2]] : [ax[0] + fx, ax[1], ax[2] + fz];
}

/** How deep each kind of wound goes (m): a rifle round through a man, a fragment a few cm, a fist none. */
export const PENETRATION = { longsword: 0.22, katana: 0.18, machete: 0.12, rifle: 0.45, carbine: 0.4, secondary: 0.28, mg: 0.5, marksman: 0.5, shotgun: 0.15, pistol: 0.25, knife: 0.12, arrow: 0.2, fragment: 0.08, fist: 0, sword: 0.2, bullet: 0.45 };
/** The kind of wound each weapon makes. */
export const WOUND_TYPE = { knife: 'stab', sword: 'cut', longsword: 'cut', katana: 'cut', machete: 'cut', fist: 'blunt', fragment: 'penetrating', arrow: 'penetrating' };
