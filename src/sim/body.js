/**
 * A man's body from the inside out, its first layer: the skeleton's proportions (the sculpting tool's
 * phase 1, PLAN3 CM). Each bone's length and width as a factor of the average man's (1: his),
 * kept with the agent (ai/agents.js `body`), carried into scenes and Play (library/models/squad.json men,
 * the sim's man `e.body`).
 *
 * Height is the result of the bone lengths, not a scale: `stature(B)` adds them up, feet to crown.
 * What follows from the body, each from these factors once (none of it a frame):
 *  - the drawn figure (operator/rig.js OperatorFigure.setBody): its bones moved to the new joints,
 *    the shared sculpt bound to them by a per-bone scale (no re-sculpt, no new shader);
 *  - the anatomy the hit tests use (sim/anatomy.js segmentsOf: bones, vessels and organs moved and
 *    scaled with their segment; the x-ray and echo views draw the same);
 *  - his mass, reach and stride (`bodyStats`): mobility (ai/loadout.js), the climber's reach.
 *
 * The layout engine (`layout`) is shared by the figure and the anatomy: a tree of joints, each with
 * a linear map (its bone's scale: along its axis by the length, across it by the width) applied to
 * what hangs off it; a child joint is the parent's mapped joint plus the parent's map of the offset
 * (or its own `off` map: the shoulders' width is not the chest's).
 */

import { normalizeLayers, layersKey, layersStats, layersPreset } from './bodyLayers.js';
import { normalizeSculpt } from './bodySculpt.js';
import { bodyHands } from './handShape.js';
import { normalizeHeadSkin } from './headCloth.js';

/** The fields: a factor each (1 the average man), its range, its label (`note`: what it is); `cm`: the average man's length shown beside it. */
export const BODY_FIELDS = {
  head: { label: 'Head size', min: 0.85, max: 1.15, cm: 20, group: 'Head and neck' },
  neck: { label: 'Neck length', min: 0.7, max: 1.35, cm: 13, group: 'Head and neck' },
  neckW: { label: 'Neck width', min: 0.75, max: 1.4, group: 'Head and neck' },
  chest: { label: 'Chest length', note: 'the thoracic spine', min: 0.8, max: 1.2, cm: 37, group: 'Torso' },
  waist: { label: 'Waist length', note: 'the lumbar spine', min: 0.75, max: 1.3, cm: 15, group: 'Torso' },
  torsoW: { label: 'Torso width', note: 'and depth', min: 0.75, max: 1.45, group: 'Torso' },
  shoulders: { label: 'Shoulder width', min: 0.8, max: 1.25, cm: 43, group: 'Torso' },
  hips: { label: 'Hip width', min: 0.8, max: 1.3, cm: 20, group: 'Torso' },
  upperArm: { label: 'Upper arm length', min: 0.8, max: 1.2, cm: 29, group: 'Arms' },
  upperArmW: { label: 'Upper arm width', min: 0.75, max: 1.4, group: 'Arms' },
  foreArm: { label: 'Forearm length', min: 0.8, max: 1.2, cm: 27, group: 'Arms' },
  foreArmW: { label: 'Forearm width', min: 0.75, max: 1.4, group: 'Arms' },
  hand: { label: 'Hand size', min: 0.8, max: 1.2, cm: 19, group: 'Arms' },
  thigh: { label: 'Thigh length', min: 0.8, max: 1.2, cm: 43, group: 'Legs' },
  thighW: { label: 'Thigh width', min: 0.75, max: 1.4, group: 'Legs' },
  shin: { label: 'Shin length', min: 0.8, max: 1.2, cm: 42, group: 'Legs' },
  shinW: { label: 'Shin width', min: 0.75, max: 1.4, group: 'Legs' },
  foot: { label: 'Foot size', min: 0.8, max: 1.2, cm: 26, group: 'Legs' },
};
export const BODY_KEYS = Object.keys(BODY_FIELDS);

/** The bodies to start from (factors over the average man's; what is not given is his). */
export const BODY_PRESETS = {
  average: { label: 'Average man (1.80 m)' },
  tallLean: {
    label: 'Tall and lean',
    head: 1.02, neck: 1.1, neckW: 0.9, chest: 1.08, waist: 1.12, torsoW: 0.86, shoulders: 0.98, hips: 0.94,
    upperArm: 1.1, upperArmW: 0.84, foreArm: 1.1, foreArmW: 0.86, hand: 1.08, thigh: 1.12, thighW: 0.85, shin: 1.13, shinW: 0.86, foot: 1.08,
  },
  shortStocky: {
    label: 'Short and stocky',
    head: 0.98, neck: 0.8, neckW: 1.25, chest: 0.92, waist: 0.88, torsoW: 1.18, shoulders: 1.1, hips: 1.08,
    upperArm: 0.9, upperArmW: 1.22, foreArm: 0.9, foreArmW: 1.2, hand: 0.95, thigh: 0.86, thighW: 1.2, shin: 0.86, shinW: 1.18, foot: 0.93,
  },
  heavy: {
    label: 'Heavy',
    neckW: 1.25, torsoW: 1.3, shoulders: 1.06, hips: 1.16, upperArmW: 1.22, foreArmW: 1.12, thighW: 1.24, shinW: 1.14, hand: 1.04, foot: 1.03,
  },
  woman: {
    label: 'Woman',
    head: 0.95, neck: 1.02, neckW: 0.8, chest: 0.93, waist: 0.98, torsoW: 0.88, shoulders: 0.88, hips: 1.08,
    upperArm: 0.91, upperArmW: 0.82, foreArm: 0.9, foreArmW: 0.8, hand: 0.88, thigh: 0.93, thighW: 0.95, shin: 0.92, shinW: 0.88, foot: 0.88,
  },
  teen: {
    label: 'Teenager',
    head: 0.97, neck: 0.92, neckW: 0.8, chest: 0.86, waist: 0.88, torsoW: 0.8, shoulders: 0.84, hips: 0.88,
    upperArm: 0.88, upperArmW: 0.8, foreArm: 0.88, foreArmW: 0.8, hand: 0.88, thigh: 0.88, thighW: 0.82, shin: 0.9, shinW: 0.82, foot: 0.9,
  },
};
export const BODY_PRESET_KEYS = Object.keys(BODY_PRESETS);

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/**
 * How he carries himself (PLAN3 FH; kept in his body as `posture`, only what is not 0): bends of his spine, neck and
 * head laid over every clip (operator/rig.js OperatorFigure posture), each 0 the average man's upright.
 */
export const POSTURE_FIELDS = {
  stoop: { label: 'Stoop', note: 'the upper back rounded, the head carried forward (age, a desk)', min: 0, max: 1 },
  sway: { label: 'Spine curve', note: 'the hollow of the lower back: − flat, + a sway back, the belly forward', min: -1, max: 1 },
  head: { label: 'Head forward', note: 'the neck forward, the chin out', min: 0, max: 1 },
  lean: { label: 'Lean', note: 'the trunk tilted: − to his right, + to his left (a shoulder carried lower)', min: -1, max: 1 },
};
export const POSTURE_KEYS = Object.keys(POSTURE_FIELDS);
/**
 * His left against his right (PLAN3 FH; `asym`, only what is not 0): + his left the longer or thicker, − his right,
 * a fraction of the bone's measure (the arm's bones' lengths, the arms' and the legs' widths: a stronger arm, a wasted leg).
 */
export const ASYM_FIELDS = {
  arm: { label: 'Arm length (left − right)', min: -0.08, max: 0.08 },
  armW: { label: 'Arm width (left − right)', note: 'the stronger arm thicker', min: -0.2, max: 0.2 },
  legW: { label: 'Leg width (left − right)', min: -0.15, max: 0.15 },
};
export const ASYM_KEYS = Object.keys(ASYM_FIELDS);
const small = (b, F, keys) => {
  if (!b || typeof b !== 'object') return null;
  const o = {};
  for (const k of keys) {
    const v = Number.isFinite(b[k]) ? +clamp(b[k], F[k].min, F[k].max).toFixed(3) : 0;
    if (v) o[k] = v;
  }
  return Object.keys(o).length ? o : null;
};
/** His posture and his asymmetries made whole (null: none). */
export const normalizePosture = (p) => small(p, POSTURE_FIELDS, POSTURE_KEYS);
export const normalizeAsym = (a) => small(a, ASYM_FIELDS, ASYM_KEYS);
/** A side's factor of an asymmetry ('L' or 'R'; 1: none). */
export const asymK = (B, k, side) => 1 + (B?.asym?.[k] ?? 0) * (side === 'L' ? 0.5 : -0.5);

/**
 * A body made whole: every field a finite factor in its range, `preset` the one it started from;
 * its muscle, fat and skin (`layers`, sim/bodyLayers.js) and its brush sculpt (`sculpt`,
 * sim/bodySculpt.js) where they are not the average man's.
 * null, undefined or the average man unchanged: null (nothing to keep, nothing to do).
 */
export function normalizeBody(b) {
  if (!b || typeof b !== 'object') return null;
  const base = BODY_PRESETS[b.preset] ?? BODY_PRESETS.average;
  const o = { preset: BODY_PRESETS[b.preset] ? b.preset : 'average' };
  let any = false;
  for (const k of BODY_KEYS) {
    const F = BODY_FIELDS[k];
    const v = Number.isFinite(b[k]) ? b[k] : base[k] ?? 1;
    o[k] = +clamp(v, F.min, F.max).toFixed(3);
    if (o[k] !== 1) any = true;
  }
  const layers = normalizeLayers(b.layers);
  if (layers) (o.layers = layers), (any = true);
  const sculpt = normalizeSculpt(b.sculpt);
  if (sculpt) (o.sculpt = sculpt), (any = true);
  // (PLAN3 FH: how he carries himself, his left against his right; a file without them: neither)
  const posture = normalizePosture(b.posture);
  if (posture) (o.posture = posture), (any = true);
  const asym = normalizeAsym(b.asym);
  if (asym) (o.asym = asym), (any = true);
  // (FEAT-378 WP-HANDSPLIT: his hands' anatomy, sim/handShape.js bodyHands: the fingers' length and thickness; the nails and
  // polish are his looks'. WP-HANDLOD: no hand fat of its own, an old save's dropped: the hands follow this body's fat)
  const hands = bodyHands(b.hands);
  if (hands) (o.hands = hands), (any = true);
  // (FEAT-377 WP-HEADCLOTH4: his head skin's stiffness as cloth, sim/headCloth.js normalizeHeadSkin: the skin's, so his body's)
  const headSkin = normalizeHeadSkin(b.headSkin);
  if (headSkin) (o.headSkin = headSkin), (any = true);
  return any ? o : null;
}
/**
 * A body that says nothing but his hands' anatomy (WP-HANDSPLIT: an agent with no body of his own whose fingers were set) or his head skin's stiffness (WP-HEADCLOTH4: body.headSkin): drawn as no body of his own (his person's class body,
 * sim/personLooks.js agentBodyOf) with these hands and that skin on it.
 */
export const handsOnly = (B) => !!(B?.hands || B?.headSkin) && (B.preset ?? 'average') === 'average' && BODY_KEYS.every((k) => (B[k] ?? 1) === 1) && !B.layers && !B.sculpt && !B.posture && !B.asym;
/** His body of his own (null: none, or only his hands': handsOnly). */
export const ownBody = (B) => (B && typeof B === 'object' && !handsOnly(B) ? B : null);
const WITH_HANDS = new WeakMap(), HANDS_ONLY = new Map();
/**
 * Body B (a person's class body, a sculpt's, none) with hands h's anatomy (body.hands) and head skin s (body.headSkin,
 * WP-HEADCLOTH4; neither: B as it is). The same object for the same B, hands and skin (a figure's setBody runs once).
 */
export function withHands(B, h, s = null) {
  const H = bodyHands(h), S = normalizeHeadSkin(s);
  if (!H && !S) return B ?? null;
  const k = JSON.stringify([H, S]);
  let M = HANDS_ONLY;
  if (B) {
    M = WITH_HANDS.get(B);
    if (!M) WITH_HANDS.set(B, (M = new Map()));
  }
  let out = M.get(k);
  if (!out) M.set(k, (out = normalizeBody({ ...(B ?? {}), ...(H ? { hands: H } : {}), ...(S ? { headSkin: S } : {}) })));
  return out;
}
/** A preset's body (normalized; the average man: null). */
export const bodyPreset = (k) => normalizeBody({ ...(BODY_PRESETS[k] ?? {}), preset: k });
/** The presets whose build is in their muscle and fat as much as in their bones (sim/bodyLayers.js LAYER_PRESETS of the same name). */
export const PRESET_FLESH = ['heavy', 'woman'];
/**
 * A preset picked for a man (the Rig's Body section, rig/bodyPanel.js): its bones, and for the heavy
 * man and the woman their own muscle and fat too (the bones alone barely read under his clothes and
 * kit: the clothes and the plate carrier are baked over his muscle and fat, operator/sculptLayers.js);
 * the others keep his layers. His brush sculpt kept. keep: the body he had (its layers and sculpt).
 */
export function presetBody(k, keep = null) {
  const layers = PRESET_FLESH.includes(k) ? layersPreset(k) : keep?.layers;
  return normalizeBody({ ...(BODY_PRESETS[k] ?? {}), preset: k, ...(layers ? { layers } : {}), ...(keep?.sculpt ? { sculpt: keep.sculpt } : {}), ...(keep?.posture ? { posture: keep.posture } : {}), ...(keep?.asym ? { asym: keep.asym } : {}), ...(keep?.hands ? { hands: keep.hands } : {}), ...(keep?.headSkin ? { headSkin: keep.headSkin } : {}) });
}
/** A factor of a body (null: the average man). */
export const bf = (B, k) => B?.[k] ?? 1;
/** Are his bones the average man's (his muscle, fat and sculpt aside)? */
export const isAverageSkeleton = (B) => !B || (BODY_KEYS.every((k) => bf(B, k) === 1) && !B.asym);
/** Is it the average man's, as far as his anatomy, mass and stride go (his bones, muscle and fat; the brush sculpt is the skin's alone)? */
export const isAverage = (B) => isAverageSkeleton(B) && !B?.layers;
/** A short key for caching what follows from a body (his bones, muscle and fat). */
export const bodyKey = (B) => (isAverage(B) ? 'avg' : BODY_KEYS.map((k) => bf(B, k)).join(',') + (B.layers ? '|' + layersKey(B.layers) : '') + (B.asym ? '|a' + ASYM_KEYS.map((k) => B.asym[k] ?? 0).join(',') : ''));

/** The average man's measures (m), his feet at 0: the ankle, the leg's bones, the spine, the neck, the head to the crown. */
export const AVG = { ankle: 0.1, shin: 0.42, thigh: 0.43, pelvis: 0.02, waist: 0.13, chest: 0.37, neck: 0.13, crown: 0.2, upperArm: 0.29, foreArm: 0.27, hand: 0.19, footL: 0.26, shoulders: 0.43, stature: 1.8 };

/** His height (m), feet to crown: the sum of his bones' lengths up the body. */
export function stature(B) {
  const k = (f) => bf(B, f);
  return AVG.ankle * k('foot') + AVG.shin * k('shin') + AVG.thigh * k('thigh') + (AVG.pelvis + AVG.waist) * k('waist') + AVG.chest * k('chest') + AVG.neck * k('neck') + AVG.crown * k('head');
}
/** The leg (hip joint to ankle) over the average man's: how far his hips drop and his feet go with a clip's (operator/rig.js). */
export const legK = (B) => (AVG.thigh * bf(B, 'thigh') + AVG.shin * bf(B, 'shin')) / (AVG.thigh + AVG.shin);
/** The arm (shoulder to wrist) over the average man's. */
export const armK = (B) => (AVG.upperArm * bf(B, 'upperArm') + AVG.foreArm * bf(B, 'foreArm')) / (AVG.upperArm + AVG.foreArm);

// segment mass fractions of the whole body (Dempster's, as used in biomechanics)
const MASS_FRAC = [
  [0.081, (B) => bf(B, 'head') ** 3],
  [0.02, (B) => bf(B, 'neck') * bf(B, 'neckW') ** 2],
  [0.216, (B) => bf(B, 'chest') * bf(B, 'torsoW') ** 2 * (0.5 + 0.5 * bf(B, 'shoulders'))],
  [0.139, (B) => bf(B, 'waist') * bf(B, 'torsoW') ** 2],
  [0.142, (B) => bf(B, 'torsoW') * bf(B, 'hips') * Math.sqrt(bf(B, 'waist'))],
  [0.056, (B) => bf(B, 'upperArm') * bf(B, 'upperArmW') ** 2],
  [0.032, (B) => bf(B, 'foreArm') * bf(B, 'foreArmW') ** 2],
  [0.012, (B) => bf(B, 'hand') ** 3],
  [0.2, (B) => bf(B, 'thigh') * bf(B, 'thighW') ** 2],
  [0.093, (B) => bf(B, 'shin') * bf(B, 'shinW') ** 2],
  [0.029, (B) => bf(B, 'foot') ** 3],
];
/** The average man's mass (kg): ai/loadout.js BODY_KG. */
export const AVG_KG = 80;

/**
 * What follows from his body: { stature (m), mass (kg: each segment's share by its volume),
 * reach (shoulder to fingertip, m), reachUp (standing, the fingertips over his head: the height he
 * reaches, m), stride (× the average man's: his legs), armK, legK, strength (× the average man's:
 * the muscle's cross-section, by the limbs' widths and his muscle), fat (his body fat, a fraction) }.
 * His muscle and fat (sim/bodyLayers.js layersStats) weigh on the mass his bones' volume gives.
 */
export function bodyStats(B) {
  const LS = layersStats(B?.layers ?? null);
  const mass = LS.massK * AVG_KG * MASS_FRAC.reduce((s, [f, v]) => s + f * v(B), 0) / MASS_FRAC.reduce((s, [f]) => s + f, 0);
  const reach = AVG.upperArm * bf(B, 'upperArm') + AVG.foreArm * bf(B, 'foreArm') + AVG.hand * bf(B, 'hand');
  const h = stature(B);
  // (the shoulder joint sits ~0.38 m under the crown for the average man: the neck, the head, the clavicle)
  const shoulderY = h - (AVG.neck * bf(B, 'neck') + AVG.crown * bf(B, 'head') + 0.05 * bf(B, 'chest'));
  const strength = LS.strengthK * ((bf(B, 'upperArmW') ** 2 + bf(B, 'thighW') ** 2) / 2) * (0.7 + 0.3 * bf(B, 'torsoW'));
  return { stature: +h.toFixed(3), mass: +mass.toFixed(1), reach: +reach.toFixed(3), reachUp: +(shoulderY + reach).toFixed(3), stride: +legK(B).toFixed(3), armK: +armK(B).toFixed(3), legK: +legK(B).toFixed(3), strength: +strength.toFixed(3), fat: LS.fat };
}

/* ---------- the layout engine: joints and their maps (3×3, row-major, as arrays of 9) ---------- */
export const I3 = [1, 0, 0, 0, 1, 0, 0, 0, 1];
export const diag3 = (x, y, z) => [x, 0, 0, 0, y, 0, 0, 0, z];
export const uni3 = (k) => diag3(k, k, k);
/** Along the unit axis `ax` by kL, across it by kW. */
export function axis3(ax, kL, kW) {
  const l = Math.hypot(ax[0], ax[1], ax[2]) || 1;
  const u = [ax[0] / l, ax[1] / l, ax[2] / l];
  const M = new Array(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) M[i * 3 + j] = (i === j ? kW : 0) + (kL - kW) * u[i] * u[j];
  return M;
}
export const mul3 = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
/** The cube root of a map's volume change (how a ball inside it scales). */
export const vol3 = (M) => Math.cbrt(Math.abs(M[0] * (M[4] * M[8] - M[5] * M[7]) - M[1] * (M[3] * M[8] - M[5] * M[6]) + M[2] * (M[3] * M[7] - M[4] * M[6])));

/**
 * Joints laid out for a body. nodes: [{ id, parent (id or null), J (the average man's joint, m),
 * M (B) → its map, off? (B) → the map of its offset from the parent (else the parent's M) }], in
 * order (a parent before its children). ground: { node, y (B) → where that joint goes, under: [ids
 * moved with it] } puts that joint at that height, moving the listed nodes. Returns { J: {id: [x,y,z]},
 * M: {id: map}, map(id, p) (a point of the average body that hangs off that joint, where it goes) }.
 */
export function layout(nodes, B, ground = null) {
  const J = {}, M = {}, J0 = {};
  for (const n of nodes) {
    J0[n.id] = n.J;
    M[n.id] = n.M ? n.M(B) : I3;
    if (!n.parent) J[n.id] = n.J.slice();
    else {
      const P = nodes.find((q) => q.id === n.parent);
      const o = [n.J[0] - P.J[0], n.J[1] - P.J[1], n.J[2] - P.J[2]];
      const m = mul3(n.off ? n.off(B) : M[n.parent], o);
      J[n.id] = [J[n.parent][0] + m[0], J[n.parent][1] + m[1], J[n.parent][2] + m[2]];
    }
  }
  if (ground) {
    const dy = ground.y(B) - J[ground.node][1];
    for (const id of ground.under) J[id][1] += dy;
  }
  const map = (id, p) => {
    const m = mul3(M[id], [p[0] - J0[id][0], p[1] - J0[id][1], p[2] - J0[id][2]]);
    return [J[id][0] + m[0], J[id][1] + m[1], J[id][2] + m[2]];
  };
  return { J, M, map };
}
