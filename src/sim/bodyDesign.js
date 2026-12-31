/**
 * A human's body designed (PLAN3 FH; docs/engine/people-and-ai.md "Body design"): one place that reads and writes the
 * three layers a body already has, and says what follows from them where the engine has the hooks. No data of its own:
 * a design IS a body (sim/body.js: the skeleton's factors, `posture`, `asym`; sim/bodyLayers.js `layers`: muscle, fat,
 * skin; sim/bodySculpt.js `sculpt`), kept with the agent (ai/agents.js `body`), so squads, groups and scene files carry
 * it as they did and an older file loads as it was.
 *
 *  - **The design's handles** (the Rig's Body section, rig/bodyDesignPanel.js): the ten muscle groups a designer thinks
 *    in (`MUSCLE_GROUPS`: neck, shoulders, chest, back, arms, forearms, abs, glutes, thighs, calves, each one or two of
 *    the twelve of sim/bodyLayers.js MUSCLES), `groupOf` / `setGroup`; an overall build (`buildOf` / `setBuild`: every
 *    group moved together, their differences kept) and body fat (`setBodyFat`); age's sag (the skin's `age`).
 *  - **Whole designs** (`DESIGNS`, `designBody`): a thin runner, a strongman, a heavy man, a tall and a short woman, a
 *    bodybuilder, an old man, a teenager: a skeleton preset with its own factors, its muscle and fat, its posture.
 *  - **A random body within plausible ranges** (`randomBody(seed, { sex })`): height and frame drawn round a man's or
 *    a woman's, the limbs' proportions a little, fat and muscle by distributions with their correlations (a broad frame
 *    carries more of both), a little posture, a dominant arm.
 *  - **The layers shown** (`LAYER_VIEWS`, `viewLayers`): the skeleton only, + muscle (his body with his fat taken off),
 *    + fat and skin (him bare), + clothes.
 *  - **What moves on him** (`jiggleSpec`): the lumps of fat and muscle that swing against his bones' accelerations
 *    (sim/softBodies.js `jiggle`; operator/rig.js OperatorFigure.jiggleStep), each lump's stiffness, damping and reach
 *    from the tissue there: a lean man's barely, a heavy man's much, a tensed muscle stiff; age's sag.
 *  - **Bodies sculpted** (FEAT-379; src/files/rules/bodySculpt.json): a female and a male body (`SEX_BODIES`, `sexBody`), and
 *    fat and muscle as two settings 0..1 (`setFatness`: his body fat and where it goes by his sex, the belly and the love
 *    handles a man's, the hips, seat, thighs and breasts a woman's; `setMuscle`: every muscle's volume and definition, by
 *    group as his sex has it), read back by `fatnessOf`, `muscleOf`, `sexOf`.
 *  - **What it does in the simulation** (`bodyPhysics`, `physOf`): mass and where it sits (the centre of mass's height,
 *    the steadiness of his stance: ai/closeCombat.js comOf), strength by muscle (strengthOf), what carrying his fat
 *    costs (ai/loadout.js mobility: the stamina's drain), his density and whether he floats (sim/waterBody.js
 *    manVolume: fat floats, muscle sinks), the voice's defaults (audio/voice.js voiceFromBody).
 */
import { normalizeBody, bodyStats, stature, bf, AVG, AVG_KG, BODY_FIELDS, BODY_KEYS, BODY_PRESETS, POSTURE_KEYS, POSTURE_FIELDS, ASYM_FIELDS } from './body.js';
import { AGE_MAX } from './ageYears.js';
import { normalizeLayers, layersOf, layersStats, MUSCLES, MUSCLE_KEYS, FAT_KEYS, FAT_REGIONS, AVG_FAT, FAT_RANGE } from './bodyLayers.js';
import SCULPT from '../files/rules/bodySculpt.json' with { type: 'json' };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (v) => Math.round(v * 1000) / 1000;
const copy = (o) => JSON.parse(JSON.stringify(o));

/* ------------------------------------------------------------------ the design's handles */

/** The muscle groups of a design: label and the groups of sim/bodyLayers.js MUSCLES each stands for. */
export const MUSCLE_GROUPS = {
  neck: { label: 'Neck', of: ['neck'] },
  shoulders: { label: 'Shoulders', of: ['deltoids'] },
  chest: { label: 'Chest', of: ['chest'] },
  back: { label: 'Back', of: ['lats'] },
  arms: { label: 'Arms', of: ['biceps', 'triceps'] },
  forearms: { label: 'Forearms', of: ['forearms'] },
  abs: { label: 'Abs', of: ['abs'] },
  glutes: { label: 'Glutes', of: ['glutes'] },
  thighs: { label: 'Thighs', of: ['quads', 'hamstrings'] },
  calves: { label: 'Calves', of: ['calves'] },
};
export const MUSCLE_GROUP_KEYS = Object.keys(MUSCLE_GROUPS);

/** A body's layers as a whole object to edit (the average man's where it has none). */
export const layersFull = (B) => copy(layersOf(B?.layers ?? null));
const withLayers = (B, L) => normalizeBody({ ...(B ?? {}), layers: L });

/** A group's { v: volume −1..1, d: definition 0..1 } on a body (the mean of what it stands for). */
export function groupOf(B, g) {
  const L = layersOf(B?.layers ?? null), of = MUSCLE_GROUPS[g]?.of ?? [];
  let v = 0, d = 0;
  for (const k of of) (v += L.muscle[k].v), (d += L.muscle[k].d);
  return { v: r3(v / Math.max(1, of.length)), d: r3(d / Math.max(1, of.length)) };
}
/** A group set on a body ({ v?, d? }) → the body (normalized; null: the average man's). */
export function setGroup(B, g, { v, d } = {}) {
  const L = layersFull(B);
  for (const k of MUSCLE_GROUPS[g]?.of ?? []) {
    if (Number.isFinite(v)) L.muscle[k].v = clamp(v, -1, 1);
    if (Number.isFinite(d)) L.muscle[k].d = clamp(d, 0, 1);
  }
  return withLayers(B, L);
}
/** His overall build: the mean volume of his muscle by each group's mass (−1 wasted .. 0 .. 1 a bodybuilder's). */
export function buildOf(B) {
  const L = layersOf(B?.layers ?? null);
  let s = 0, m = 0;
  for (const k of MUSCLE_KEYS) (s += MUSCLES[k].mass * L.muscle[k].v), (m += MUSCLES[k].mass);
  return r3(s / m);
}
/** The overall build set: every group moved by the same amount (their differences kept as far as the range lets them); definition follows where `d` is given. */
export function setBuild(B, v, d = null) {
  const L = layersFull(B);
  const by = clamp(v, -1, 1) - buildOf(B);
  for (const k of MUSCLE_KEYS) {
    L.muscle[k].v = clamp(L.muscle[k].v + by, -1, 1);
    if (Number.isFinite(d)) L.muscle[k].d = clamp(d, 0, 1);
  }
  return withLayers(B, L);
}
/** His body fat set (a fraction, FAT_RANGE). */
export function setBodyFat(B, f) {
  const L = layersFull(B);
  L.fat.total = clamp(f, FAT_RANGE[0], FAT_RANGE[1]);
  return withLayers(B, L);
}
/** A fat region's share set (× the average share there). */
export function setFatRegion(B, r, k) {
  const L = layersFull(B);
  if (r in FAT_REGIONS) L.fat[r] = clamp(k, 0, FAT_REGIONS[r].max ?? 2);
  return withLayers(B, L);
}
/** His age on the body (the adult line's share, sim/ageYears.js: 0 .. 1 18 to 85 years, up to AGE_MAX at 150; a child's none: the skin's, and the sag of what hangs on him: jiggleSpec). */
export function setAge(B, a) {
  const L = layersFull(B);
  L.skin.age = a > 0 ? clamp(a, 0, AGE_MAX) : null;
  return withLayers(B, L);
}
/** A posture or asymmetry value set (0: taken off). */
export function setPosture(B, k, v) {
  const key = k in POSTURE_FIELDS ? 'posture' : k in ASYM_FIELDS ? 'asym' : null;
  if (!key) return normalizeBody(B);
  return normalizeBody({ ...(B ?? {}), [key]: { ...(B?.[key] ?? {}), [k]: v } });
}

/* ------------------------------------------------------------------ whole designs */

const M = (v, d, own = {}) => ({ all: { v, d }, ...own });
/**
 * Whole bodies to start from: label, `bones` (a skeleton preset of sim/body.js and factors over it), `layers` (muscle
 * as { all, group… }, fat, skin), `posture`, `asym`. (Their keys are none of the skeleton's or the builds' presets':
 * a panel's three lists stay apart.)
 */
export const DESIGNS = {
  runner: {
    label: 'Thin runner',
    bones: { preset: 'tallLean', chest: 1.04, waist: 1.06, torsoW: 0.92, shoulders: 0.96, thigh: 1.08, shin: 1.09, thighW: 0.93, shinW: 0.92, upperArm: 1.06, foreArm: 1.06, upperArmW: 0.88, foreArmW: 0.88, neckW: 0.9 },
    layers: { fat: { total: 0.08, belly: 0.6, hips: 0.6, buttocks: 0.6, thighs: 0.6, chest: 0.6, arms: 0.6 }, muscle: M(-0.2, 0.6, { quads: { v: 0.1, d: 0.75 }, hamstrings: { v: 0.1, d: 0.7 }, calves: { v: 0.2, d: 0.8 }, glutes: { v: 0, d: 0.5 }, abs: { v: 0, d: 0.7 } }), skin: { veins: 0.6 } },
  },
  athlete: { label: 'Athlete', bones: { preset: 'average', shoulders: 1.05, torsoW: 0.98 }, layers: { fat: { total: 0.11 }, muscle: M(0.5, 0.65, { deltoids: { v: 0.6, d: 0.7 }, lats: { v: 0.6, d: 0.65 } }) } },
  strongman: {
    label: 'Strongman',
    bones: { preset: 'shortStocky', head: 1.02, neck: 0.85, neckW: 1.35, chest: 1.06, waist: 1.02, torsoW: 1.2, shoulders: 1.16, hips: 1.1, upperArm: 1.02, upperArmW: 1.2, foreArm: 1.02, foreArmW: 1.2, hand: 1.1, thigh: 1.02, thighW: 1.2, shin: 1.02, shinW: 1.16, foot: 1.05 },
    layers: { fat: { total: 0.22, belly: 1.45, chest: 1.1, face: 1.3 }, muscle: M(0.8, 0.3, { neck: { v: 1, d: 0.3 }, deltoids: { v: 0.6, d: 0.3 }, lats: { v: 0.9, d: 0.3 }, abs: { v: 0.5, d: 0.05 } }) },
    asym: { armW: 0.04 },
  },
  builder: { label: 'Bodybuilder', bones: { preset: 'average', shoulders: 1.1, torsoW: 1.04, neckW: 1.2, upperArmW: 1.15, thighW: 1.12 }, layers: { fat: { total: 0.06 }, muscle: M(1, 0.95), skin: { veins: 0.9 } } },
  heavyMan: {
    label: 'Heavy man',
    bones: { preset: 'heavy', torsoW: 1.2, neckW: 1.18, upperArmW: 1.12, foreArmW: 1.06, thighW: 1.14, shinW: 1.08 },
    layers: { fat: { total: 0.34, belly: 1.6, hips: 1.3, buttocks: 1.3, thighs: 1.2, chest: 1.5, arms: 1.3, face: 1.5 }, muscle: M(0.1, 0.05) },
    posture: { sway: 0.35 },
  },
  tallWoman: {
    label: 'Tall woman',
    bones: { preset: 'woman', neck: 1.1, chest: 1, waist: 1.06, upperArm: 1, foreArm: 0.99, thigh: 1.04, shin: 1.05, foot: 0.95, hand: 0.94 },
    layers: { fat: { total: 0.22, chest: 2.4, hips: 1.4, buttocks: 1.4, thighs: 1.3, belly: 0.7, arms: 1.05 }, muscle: M(-0.15, 0.3, { neck: { v: -0.5, d: 0.1 }, deltoids: { v: -0.3, d: 0.25 }, lats: { v: -0.35, d: 0.25 }, quads: { v: 0.05, d: 0.35 } }), skin: { veins: 0.1, tendons: 0.25 } },
  },
  shortWoman: {
    label: 'Short woman',
    bones: { preset: 'woman', neck: 0.95, chest: 0.88, waist: 0.9, hips: 1.14, upperArm: 0.85, foreArm: 0.84, thigh: 0.85, shin: 0.83, thighW: 1.02, foot: 0.84, hand: 0.84 },
    layers: { fat: { total: 0.31, chest: 3, hips: 1.7, buttocks: 1.7, thighs: 1.6, belly: 1, arms: 1.25, face: 1.2 }, muscle: M(-0.4, 0.15, { neck: { v: -0.6, d: 0.1 } }), skin: { veins: 0.05, tendons: 0.15 } },
  },
  oldMan: {
    label: 'Old man',
    bones: { preset: 'average', chest: 0.96, waist: 0.94, torsoW: 0.96, shoulders: 0.94, upperArmW: 0.88, foreArmW: 0.9, thighW: 0.88, shinW: 0.9 },
    layers: { fat: { total: 0.23, belly: 1.45, arms: 1.2, chest: 1.3, face: 1.2 }, muscle: M(-0.55, 0.1, { chest: { v: -0.7, d: 0 } }), skin: { age: 0.9, veins: 0.5 } },
    posture: { stoop: 0.65, head: 0.4 },
  },
  teenager: { label: 'Teenager', bones: { preset: 'teen' }, layers: { fat: { total: 0.13 }, muscle: M(-0.3, 0.25) }, posture: { head: 0.2 } },
};
export const DESIGN_KEYS = Object.keys(DESIGNS);
/** A design's body (normalized; the average man: null). keep: a body whose brush sculpt stays. */
export function designBody(key, keep = null) {
  const D = DESIGNS[key];
  if (!D) return null;
  const base = BODY_PRESETS[D.bones?.preset] ?? {};
  return normalizeBody({ ...base, ...(D.bones ?? {}), ...(D.layers ? { layers: D.layers } : {}), ...(D.posture ? { posture: D.posture } : {}), ...(D.asym ? { asym: D.asym } : {}), ...(keep?.sculpt ? { sculpt: keep.sculpt } : {}), ...(keep?.hands ? { hands: keep.hands } : {}), ...(keep?.headSkin ? { headSkin: keep.headSkin } : {}) });
}

/* ------------------------------------------------------------------ bodies sculpted: female and male, fat and muscle (FEAT-379) */

/** The female and the male body to start from (src/files/rules/bodySculpt.json sexes). */
export const SEX_BODIES = SCULPT.sexes;
export const SEX_KEYS = Object.keys(SEX_BODIES);
/** 'female' or 'male' of a body (a woman's skeleton: hers; anything else his). */
export const sexOf = (B) => (B?.preset === 'woman' ? 'female' : 'male');
/** A piecewise line through [y at 0, at 0.5, at 1] at x (clamped to 0..1). */
const pw = (Y, x) => {
  const t = clamp(x, 0, 1);
  return t < 0.5 ? Y[0] + (Y[1] - Y[0]) * t * 2 : Y[1] + (Y[2] - Y[1]) * (t - 0.5) * 2;
};
/** Its inverse (Y rising): the x where the line is y. */
const pwInv = (Y, y) => (y <= Y[1] ? clamp((y - Y[0]) / Math.max(1e-9, Y[1] - Y[0]), 0, 1) * 0.5 : 0.5 + clamp((y - Y[1]) / Math.max(1e-9, Y[2] - Y[1]), 0, 1) * 0.5);
/** His fatness (0 lean .. 0.5 his sex's average .. 1 fat) from his body fat. */
export const fatnessOf = (B) => r3(pwInv(SCULPT.fatness[sexOf(B)].total, layersOf(B?.layers ?? null).fat.total));
/**
 * Fatness set (0..1): his body fat and each region's share as his sex carries it (src/files/rules/bodySculpt.json fatness):
 * the belly and the flanks first on a man, the hips, seat, thighs and breasts on a woman. → the body (normalized).
 */
export function setFatness(B, f) {
  const F = SCULPT.fatness[sexOf(B)];
  const L = layersFull(B);
  L.fat.total = clamp(pw(F.total, f), FAT_RANGE[0], FAT_RANGE[1]);
  for (const k of FAT_KEYS) if (F[k]) L.fat[k] = clamp(pw(F[k], f), 0, FAT_REGIONS[k].max ?? 2);
  return withLayers(B, L);
}
/** His muscle (0 wasted .. 0.5 the average .. 1 a bodybuilder's) from his muscles' volumes (his sex's offsets by group taken off). */
export function muscleOf(B) {
  const L = layersOf(B?.layers ?? null), G = SEX_BODIES[sexOf(B)].groups ?? {};
  let v = 0;
  for (const k of MUSCLE_KEYS) v += L.muscle[k].v - (G[k] ?? 0);
  return r3(pwInv(SCULPT.muscle.v, v / MUSCLE_KEYS.length));
}
/**
 * Muscle set (0..1): every muscle's volume (the overall's, src/files/rules/bodySculpt.json muscle.v, and his sex's offset by
 * group) and its definition (muscle.d; drawn as far as his fat lets it show). → the body (normalized).
 */
export function setMuscle(B, m) {
  const X = SEX_BODIES[sexOf(B)], L = layersFull(B), G = X.groups ?? {};
  // (FEAT-495, WP-SCRIPTRUN3: her definition × her sex's def: a woman's muscles soft at rest)
  const v = pw(SCULPT.muscle.v, m), d = pw(SCULPT.muscle.d, m) * (X.def ?? 1);
  for (const k of MUSCLE_KEYS) L.muscle[k] = { v: clamp(v + (G[k] ?? 0), -1, 1), d: clamp(d, 0, 1) };
  return withLayers(B, L);
}
/**
 * The female or the male body (sex 'female' | 'male'; 'woman', 'man' too): her or his bones and proportions (the shoulders,
 * hips, torso, neck and limbs), fat and muscle at the sex's own (or as given, 0..1), the skin's own. keep: a body whose
 * brush sculpt, posture and asymmetry stay. height (FEAT-349 WP-PERSONBODY): a factor on the long bones, each by its share
 * in src/files/rules/bodySculpt.json person.heightOn; neck: a factor on the neck's length. → the body (normalized).
 */
export function sexBody(sex, { fatness = null, muscle = null, keep = null, height = 1, neck = 1 } = {}) {
  const k = sex === 'woman' || sex === 'female' ? 'female' : 'male';
  const S = SEX_BODIES[k];
  const base = BODY_PRESETS[S.bones.preset] ?? {};
  const bones = { ...base, ...S.bones };
  if (height !== 1 || neck !== 1) {
    const W = SCULPT.person.heightOn ?? {};
    for (const b of new Set([...Object.keys(W), 'neck'])) {
      const F = BODY_FIELDS[b];
      if (F) bones[b] = clamp((bones[b] ?? 1) * (1 + (height - 1) * (W[b] ?? 0)) * (b === 'neck' ? neck : 1), F.min, F.max);
    }
  }
  let B = normalizeBody({ ...bones, layers: { skin: S.skin ?? {} }, ...(keep?.sculpt ? { sculpt: keep.sculpt } : {}), ...(keep?.posture ? { posture: keep.posture } : {}), ...(keep?.asym ? { asym: keep.asym } : {}), ...(keep?.hands ? { hands: keep.hands } : {}), ...(keep?.headSkin ? { headSkin: keep.headSkin } : {}) });
  // (the bones alone normalize to a body with no layers: its sex by its preset all the same)
  B ??= { preset: S.bones.preset };
  B = setFatness(B, fatness ?? S.fatness);
  return setMuscle(B, muscle ?? S.muscle);
}

/* ------------------------------------------------------------------ a random body, within plausible ranges */

function rngOf(seed) {
  let a = (typeof seed === 'number' ? seed : [...String(seed)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)) >>> 0 || 1;
  const u = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  // (a normal's draw, cut at 2.2 σ: nobody off the end of a range)
  const n = () => clamp(Math.sqrt(-2 * Math.log(Math.max(1e-9, u()))) * Math.cos(2 * Math.PI * u()), -2.2, 2.2);
  return { u, n };
}
/**
 * A body drawn within plausible ranges (the same for the same seed): sex 'man' | 'woman' (none: drawn, a man two in
 * three). Height by a length factor on every long bone (σ 3.8 %: ±7 cm a σ), the legs against the trunk a little, the
 * frame's width (σ 4 %), body fat (a man's about 0.10–0.32, a woman's 0.18–0.38, skewed up), overall muscle (−0.5 ..
 * 0.8), each group a little its own, a broad frame carrying more of both; a little posture; one arm the stronger.
 * keep: a body whose brush sculpt stays.
 */
export function randomBody(seed = 1, { sex = null, keep = null } = {}) {
  const R = rngOf(seed);
  const woman = sex ? sex === 'woman' : R.u() < 1 / 3;
  const base = woman ? BODY_PRESETS.woman : BODY_PRESETS.average;
  const len = 1 + 0.038 * R.n(), legs = 0.018 * R.n(), frame = 0.04 * R.n();
  const b = { preset: woman ? 'woman' : 'average' };
  const LEN = { neck: 0.6, chest: 1, waist: 1, upperArm: 1, foreArm: 1, thigh: 1, shin: 1 };
  for (const k of BODY_KEYS) {
    const F = BODY_FIELDS[k];
    let v = base[k] ?? 1;
    if (k in LEN) v *= 1 + (len - 1) * LEN[k] + (k === 'thigh' || k === 'shin' ? legs : k === 'chest' || k === 'waist' ? -legs : 0) + 0.012 * R.n();
    else if (k === 'head') v *= 1 + 0.3 * (len - 1) + 0.012 * R.n();
    else if (k === 'hand' || k === 'foot') v *= 1 + 0.8 * (len - 1) + 0.02 * R.n();
    else if (k === 'shoulders' || k === 'hips') v *= 1 + 0.5 * frame + 0.02 * R.n();
    else v *= 1 + frame + 0.02 * R.n(); // (the widths)
    b[k] = clamp(v, F.min, F.max);
  }
  // fat: skewed up (a square of a uniform pulls most men lean of the middle), with the frame
  const f0 = woman ? 0.18 : 0.1, f1 = woman ? 0.38 : 0.32;
  const fat = clamp(f0 + (f1 - f0) * Math.pow(R.u(), 1.5) + 0.4 * frame, FAT_RANGE[0] + 0.01, 0.42);
  const build = clamp((woman ? -0.3 : 0) + 0.3 * R.n() + 2 * frame, -0.5, 0.8);
  const def = clamp(0.3 + 0.5 * Math.max(0, build) + (0.18 - fat) * 1.2, 0.05, 0.9);
  const muscle = {};
  for (const k of MUSCLE_KEYS) muscle[k] = { v: clamp(build + 0.1 * R.n() + (woman && (k === 'neck' || k === 'deltoids' || k === 'lats') ? -0.15 : 0), -1, 1), d: clamp(def + 0.06 * R.n(), 0, 1) };
  const fr = (k, m = 1) => clamp(m * (1 + 0.16 * R.n()), 0.4, FAT_REGIONS[k].max ?? 2);
  const hips = fr('hips', woman ? 1.5 : 1);
  const fatL = { total: fat, belly: fr('belly', woman ? 0.8 : 1 + 1.2 * Math.max(0, fat - 0.2)), hips, buttocks: clamp(hips * (1 + 0.08 * R.n()), 0.4, 2), thighs: clamp(hips * (1 + 0.1 * R.n()), 0.4, 2), chest: fr('chest', woman ? 2.2 + 0.5 * R.n() : 1), arms: fr('arms'), face: fr('face', 1 + Math.max(0, fat - 0.22)) };
  const posture = { stoop: Math.max(0, 0.12 * R.n() + 0.05), sway: 0.15 * R.n() + (fat > 0.28 ? 0.2 : 0), head: Math.max(0, 0.12 * R.n()), lean: 0.06 * R.n() };
  const hand = R.u() < 0.9 ? -1 : 1; // (his right the stronger nine times in ten)
  const asym = { armW: hand * (0.01 + 0.02 * R.u()), arm: 0.006 * R.n() };
  return normalizeBody({ ...b, layers: { muscle, fat: fatL, skin: woman ? { veins: 0.1, tendons: 0.2 } : {} }, posture, asym, ...(keep?.sculpt ? { sculpt: keep.sculpt } : {}) });
}

/* ------------------------------------------------------------------ the layers shown */

/** The Body section's views, from the inside out (each adds to the one before). */
export const LAYER_VIEWS = {
  skeleton: { label: '🦴 Skeleton', note: 'His bones only (his own anatomy: what a round or a blade meets)' },
  muscle: { label: '💪 + Muscle', note: 'His muscle over them: his body with the fat taken off' },
  skin: { label: '🧍 + Fat and skin', note: 'Him bare: muscle, fat and skin' },
  clothes: { label: '👕 + Clothes', note: 'Dressed: his clothes cut for this body' },
};
export const LAYER_VIEW_KEYS = Object.keys(LAYER_VIEWS);
/**
 * The layers to draw him with in a view: 'muscle' his own muscle under the least fat a body carries (every region's
 * share level, the definition all shown, no veins or age on it); any other: his own (null: the average man's).
 */
export function viewLayers(view, L) {
  if (view !== 'muscle') return L ?? null;
  const A = copy(layersOf(L));
  A.fat = { total: FAT_RANGE[0], ...Object.fromEntries(FAT_KEYS.map((k) => [k, 0.5])) };
  for (const k of MUSCLE_KEYS) A.muscle[k].d = 1;
  A.skin = { veins: 0, tendons: 0.6, age: null, scars: [] };
  return normalizeLayers(A);
}

/* ------------------------------------------------------------------ what moves on him: fat and muscle that jiggle */

/**
 * The lumps, in the order the figure's shader has them (operator/garment.js JIGGLE_VERT: uJig[i]): its bone
 * (operator/rig.js BONES), its place from that bone's joint (m, the bone's frame; `mid`: half way to that bone
 * instead), the fat region and the muscles under it, `ref` (m: the tissue at which it swings like a heavy man's belly,
 * `kRef` 1/s²), `part` (how much of the muscle's own bulk hangs loose when it is not tensed), `reach` (how far it
 * swings at most, × its tissue: 0.55 where none is given).
 */
export const JIG_LUMPS = [
  { id: 'belly', bone: 'spine', at: [0, -0.07, 0.11], fat: 'belly', muscle: ['abs'], ref: 0.085, kRef: 300, part: 0.1 },
  { id: 'chest', bone: 'chest', at: [0, -0.035, 0.1], fat: 'chest', muscle: ['chest'], ref: 0.06, kRef: 340, part: 0.3 },
  { id: 'buttocks', bone: 'hips', at: [0, -0.095, -0.1], fat: 'buttocks', muscle: ['glutes'], ref: 0.055, kRef: 380, part: 0.35 },
  // (a limb's flesh is bound round its bone: firmer for its thickness and with less of a way to go than the trunk's)
  { id: 'thighR', bone: 'thighR', mid: 'shinR', fat: 'thighs', muscle: ['quads', 'hamstrings'], ref: 0.05, kRef: 900, part: 0.3, reach: 0.3 },
  { id: 'thighL', bone: 'thighL', mid: 'shinL', fat: 'thighs', muscle: ['quads', 'hamstrings'], ref: 0.05, kRef: 900, part: 0.3, reach: 0.3 },
  { id: 'armR', bone: 'upperArmR', mid: 'foreArmR', fat: 'arms', muscle: ['triceps', 'biceps'], ref: 0.03, kRef: 900, part: 0.3, reach: 0.35 },
  { id: 'armL', bone: 'upperArmL', mid: 'foreArmL', fat: 'arms', muscle: ['triceps', 'biceps'], ref: 0.03, kRef: 900, part: 0.3, reach: 0.35 },
  { id: 'cheeks', bone: 'head', at: [0, -0.03, 0.07], fat: 'face', muscle: [], ref: 0.012, kRef: 700, part: 0 },
];
export const JIG_N = JIG_LUMPS.length;
/** A lump's stiffness range (1/s²: 2.2 Hz .. 13 Hz) and its damping ratio. */
export const JIG_K = [190, 6500];
export const JIG_ZETA = 0.3;
/** The farthest any lump swings (m). */
export const JIG_MAX = 0.05;

/**
 * The lumps of a body: [{ id, bone, at | mid, t (m: the soft tissue there, his fat and the loose part of his muscle),
 * k (1/s²), c (1/s), max (m: how far it swings at most), sag (m: age's, hanging lower) }] in JIG_LUMPS' order. The
 * tissue rides on what is under it as a layer in shear: its stiffness falls with its thickness and its mass rises, so
 * k ∝ 1/t² (a belly twice as thick swings at half the frequency and, under the same jolt, four times as far); muscle
 * under it firms it (a tensed one, `tense` 0..1, by five); age loosens it and lets it hang.
 */
export function jiggleSpec(B = null, { tense = 0 } = {}) {
  const L = layersOf(B?.layers ?? null);
  const fk = L.fat.total / AVG_FAT;
  const age = L.skin.age ?? 0;
  return JIG_LUMPS.map((P) => {
    const fat = FAT_REGIONS[P.fat].thick * fk * L.fat[P.fat];
    let mv = 0, mt = 0;
    for (const m of P.muscle) (mv += L.muscle[m].v / P.muscle.length), (mt += MUSCLES[m].thick / P.muscle.length);
    // (the muscle's own bulk: the average man's about its thickness at volume 1, growing with his)
    const bulk = mt * (1 + 0.8 * mv);
    const t = Math.max(0.002, fat + P.part * Math.max(0, bulk));
    const firm = (1 + 0.5 * Math.max(0, mv)) * (1 + 4 * clamp(tense, 0, 1)) * (1 - 0.35 * age);
    const k = clamp(P.kRef * (P.ref / t) ** 2 * firm, JIG_K[0], JIG_K[1]);
    return { id: P.id, bone: P.bone, ...(P.mid ? { mid: P.mid } : { at: P.at }), t: +t.toFixed(4), k: Math.round(k), c: +(2 * JIG_ZETA * Math.sqrt(k)).toFixed(2), max: +Math.min(JIG_MAX, (P.reach ?? 0.55) * t).toFixed(4), sag: +(age * 0.22 * t).toFixed(4) };
  });
}
/** How much a body jiggles at all (0 a lean man .. 1 a heavy man's belly): the far rungs' and the docs' number. */
export const jiggleAmount = (B) => clamp(Math.max(...jiggleSpec(B).map((l) => l.max)) / 0.05, 0, 1);

/* ------------------------------------------------------------------ what it does in the simulation */

/** Tissue densities (kg/m³): fat, and the rest of him with his lungs' residual air (the average man at 18 % fat: 1010, sim/waterBody.js). */
export const RHO_FAT = 900;
export const RHO_LEAN = 1 / ((1 / 1010 - AVG_FAT / RHO_FAT) / (1 - AVG_FAT));
/** The volume of a man's tissue (m³) by his mass and body fat (sim/waterBody.js manVolume's first term). */
export const tissueVolume = (mass, fat = AVG_FAT) => (mass * fat) / RHO_FAT + (mass * (1 - fat)) / RHO_LEAN;
/** The centre of mass's height over the stature, the average man's standing. */
export const COM_K = 0.56;

/**
 * What a body does in the simulation: { stature (m), mass (kg), fat (fraction), fatKg, leanKg, volume (m³, his
 * tissue), density (kg/m³), lift (kg: what fresh water bears of him with his lungs full, + he floats), floats,
 * strength (× the average man's: bodyStats), muscleK (× from his muscle alone), carryKg (the mass he carries a load
 * by: his lean mass at the average man's fat: fat is a load, not what bears one), fatLoad (kg of fat over the average
 * share: carried like kit), staminaK (× the stamina's drain at a run), comH (m: his centre of mass standing; a heavy
 * chest and belly raise it, heavy legs lower it), stability (× the base of his stance: wide hips, big feet and a low
 * centre of mass keep him on them), bmi }.
 */
export function bodyPhysics(B = null) {
  const S = bodyStats(B);
  const LS = layersStats(B?.layers ?? null);
  const L = layersOf(B?.layers ?? null);
  const fatKg = S.mass * S.fat, leanKg = S.mass - fatKg;
  const volume = tissueVolume(S.mass, S.fat);
  const lift = 1000 * (volume + 0.004) - S.mass;
  const carryKg = leanKg / (1 - AVG_FAT);
  const fatLoad = Math.max(0, fatKg - AVG_FAT * carryKg);
  // (where his mass sits: the upper body's muscle and fat against the legs' and the seat's)
  const up = (L.muscle.chest.v + L.muscle.lats.v + L.muscle.deltoids.v) / 3 + (S.fat / AVG_FAT) * (L.fat.belly + L.fat.chest) / 2 - 1 + (bf(B, 'torsoW') * bf(B, 'shoulders') - 1);
  const low = (L.muscle.quads.v + L.muscle.hamstrings.v + L.muscle.glutes.v + L.muscle.calves.v) / 4 + (S.fat / AVG_FAT) * (L.fat.hips + L.fat.buttocks + L.fat.thighs) / 3 - 1 + (bf(B, 'thighW') * bf(B, 'hips') - 1);
  const comH = S.stature * (COM_K + clamp(0.018 * (up - low), -0.03, 0.03));
  const stability = clamp(Math.sqrt(bf(B, 'hips') * bf(B, 'foot')) * ((AVG.stature * COM_K) / comH), 0.75, 1.3);
  return {
    stature: S.stature, mass: S.mass, fat: S.fat, fatKg: +fatKg.toFixed(1), leanKg: +leanKg.toFixed(1), volume: +volume.toFixed(4), density: Math.round(S.mass / volume), lift: +lift.toFixed(1), floats: lift > 0,
    strength: S.strength, muscleK: LS.strengthK, carryKg: +carryKg.toFixed(1), fatLoad: +fatLoad.toFixed(1), staminaK: r3(clamp(1 + fatLoad / Math.max(40, carryKg) * 1.6, 1, 2)), comH: r3(comH), stability: r3(stability), bmi: +(S.mass / S.stature ** 2).toFixed(1),
  };
}
const PHYS = new WeakMap();
const AVG_PHYS = bodyPhysics(null);
/** bodyPhysics of a man's body, kept by the body's object (null: the average man's). */
export function physOf(B) {
  // (a man's `body` is also his ragdoll's once he is thrown or crashed, sim/bodyRagdoll.js: that is no design)
  if (!B || typeof B !== 'object' || B.bones) return AVG_PHYS;
  let p = PHYS.get(B);
  if (!p) PHYS.set(B, (p = bodyPhysics(normalizeBody(B))));
  return p;
}
/** A man's body fat for the water (sim/waterBody.js startPlunge: m.body, else none said). */
export const fatOf = (m) => (m?.body && !m.body.bones ? physOf(m.body).fat : null);
/** A man's mass (kg): what he was given, else his designed body's, else `none`. */
export const massOf = (m, none = AVG_KG) => m?.mass ?? (m?.body && !m.body.bones ? physOf(m.body).mass : none);
/** The read-out of a design's effects (the Rig's Body section). */
export function physicsText(B) {
  const P = bodyPhysics(B);
  return `${P.stature.toFixed(2)} m · ${Math.round(P.mass)} kg (lean ${Math.round(P.leanKg)}, fat ${Math.round(P.fatKg)}: ${Math.round(P.fat * 100)} %) · BMI ${P.bmi} · strength ×${P.strength.toFixed(2)} · stamina drain ×${P.staminaK.toFixed(2)} · balance ×${P.stability.toFixed(2)} (centre of mass ${Math.round(P.comH * 100)} cm) · ${P.floats ? 'floats' : 'sinks'} (${P.lift >= 0 ? '+' : ''}${P.lift.toFixed(1)} kg in fresh water, lungs full; ${P.density} kg/m³)`;
}
export { AVG_KG, stature, POSTURE_KEYS };
