/**
 * Age on every part of a person (FEAT-455, WP-AGESKIN; src/files/rules/ageLook.json; docs/engine/people/age-and-skin.md). One
 * age, read through the rules' curves into what each part shows, so the face, the neck, the body's skin and shape, the hands and
 * the feet age together (the user's check of human.html, 2026-12-30: "age does change the haircolour and hands a bit but not the
 * other parts": the body's skin read only the Body tab's skin age, never his looks' age; nothing thinned his lips, brows or
 * lashes). Pure: no three.js.
 *
 *   AGE_LOOK                     the rules
 *   curveAt(knots, years)        → the curve's amount at years (straight between knots, flat outside)
 *   storedAgeOf(looks, body)     → the stored age (sim/ageYears.js's share): his body's skin age if it has its own, else his
 *                                  looks' age, else null
 *   ageAmounts(a)                → { years, skin, face, shape, posture, old, aged, ageSag } for a stored age (none: all 0)
 *   skinAgeOf(looks, body)       → the skin's ageing (uSkL.z: every skin part's, the face's and the hands' too)
 *   ageFace(face, a)             → his face's sliders with his age's thinning over them, and (WP-AGESKIN2) an old face's sagging,
 *                                  hooded lids, thinner and paler lips with their lines (the rules' old, by the old curve: 0 to
 *                                  50 years) (the same face when it adds nothing)
 *   ageBody(base, a)             → a body: base with his skin age and his age's shape (fat, muscle, posture) over it
 *   bodyAtAge(base, looks)       → (FEAT-468, WP-PEOPLEREAL) the body a figure is drawn with: base aged by his looks' age through
 *                                  ageBody (one code path: the Rig, the agents, the crowds and human.html's slider), the shape
 *                                  by the rules' body.stepYears so a crowd shares its bakes; base as given when it has its own
 *                                  skin age (aged already) or he is young. The same object for the same base and age (cached)
 *   browThinOf(a)                → the groomed brows' density factor (sim/groom.js)
 *   browAgeOf(a)                 → (WP-AGESKIN4) { len, stray, strayLen, strayTurn }: an old man's brows longer, a few long strays;
 *                                  (WP-BROWHAIRS) { grey, greyCol }: a share of them grey
 */
import AGE_LOOK from '../files/rules/ageLook.json' with { type: 'json' };
import { yearsOf, ageOf, AGE_MAX } from './ageYears.js';
import { FACE_FIELDS } from './faceSculpt.js';
import { layersFull, setPosture } from './bodyDesign.js';
import { normalizeBody } from './body.js';
import { FAT_REGIONS, MUSCLE_KEYS } from './bodyLayers.js';

export { AGE_LOOK };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const r3 = (x) => +x.toFixed(3) + 0;

/** The curve's amount at years: straight between its knots ([years, amount]), flat before the first and after the last. */
export function curveAt(K, years) {
  if (!Array.isArray(K) || !K.length || !Number.isFinite(years)) return 0;
  if (years <= K[0][0]) return K[0][1];
  for (let i = 1; i < K.length; i++) {
    const [x1, y1] = K[i];
    if (years <= x1) {
      const [x0, y0] = K[i - 1];
      return y0 + ((y1 - y0) * (years - x0)) / Math.max(1e-9, x1 - x0);
    }
  }
  return K[K.length - 1][1];
}

/** The stored age a person is drawn at: his body's own skin age (the Body tab's), else his looks' age; none: null. */
export function storedAgeOf(looks, body) {
  const s = body?.layers?.skin?.age;
  if (Number.isFinite(s)) return s;
  return Number.isFinite(looks?.age) ? looks.age : null;
}

/** What each part shows at a stored age (sim/ageYears.js's share): the curves' amounts at his years. None: all 0. */
export function ageAmounts(a, R = AGE_LOOK) {
  const years = Number.isFinite(a) ? yearsOf(clamp(a, -10, AGE_MAX)) : null;
  const C = R.curves, at = (k) => (years == null ? 0 : r3(curveAt(C[k], years)));
  return { years, skin: at('skin'), face: at('face'), shape: at('shape'), posture: at('posture'), old: C.old ? at('old') : 0, aged: C.aged ? at('aged') : 0, ageSag: C.ageSag ? at('ageSag') : 0 };
}

/** The skin's ageing for a person (uSkL.z: the body's, the neck's, the face's (his head's material shares it) and the hands'). */
export const skinAgeOf = (looks, body, R = AGE_LOOK) => ageAmounts(storedAgeOf(looks, body), R).skin;

/** The groomed brows' density factor at a stored age (1 young). */
export const browThinOf = (a, R = AGE_LOOK) => r3(1 - (R.brows?.thin ?? 0) * ageAmounts(a, R).face);
/**
 * (WP-AGESKIN4) An old man's brows coarser and untidier at a stored age, by the old curve (0 to 50 years: none): { len } their
 * hairs' length factor (1 young), { stray, strayLen, strayTurn } the share of long stray hairs, how much longer and how much more
 * turned (operator/hairCards.js browCardArrays; the rules' brows).
 */
export function browAgeOf(a, R = AGE_LOOK) {
  const B = R.brows ?? {}, ko = ageAmounts(a, R).old;
  // (WP-BROWHAIRS: salt and pepper, a share of the hairs grey)
  return { len: r3(1 + (B.longer ?? 0) * ko), stray: r3((B.stray ?? 0) * ko), strayLen: B.strayLen ?? 1, strayTurn: B.strayTurn ?? 0, grey: r3((B.grey ?? 0) * ko), greyCol: B.greyCol ?? null };
}

/**
 * His face with his age's thinning over it (the rules' face: each slider + its value × the face curve, kept in its range): the
 * lips thinner, the brows and lashes thinner and shorter, the corners down, the lids hooded, the neck's cords; (FEAT-455 stage 2,
 * WP-AGESKIN2) and the rules' old by the old curve (0 to 50 years: 20 and 45 as they were): the sagging (the jowls, the folds
 * beside the nose, the eye bags: headShape.json sag), the jaw softer, the lids hooded and the opening narrower, the brows lower,
 * the lips thinner, drier and paler with deeper upright lines; (WP-AGESKIN4) the rules' aged by the aged curve (0 to 55 years):
 * the head's old shape (headShape.json aged: the hollows, the folds as relief, the hooded lids, the bags). The same object when it adds nothing (young: his face's key, and
 * every cache by it, unchanged).
 */
export function ageFace(face, a, R = AGE_LOOK) {
  const A = ageAmounts(a, R), k = A.face, ko = A.old, kg = A.aged, ks = A.ageSag;
  if (!(k > 0) && !(ko > 0) && !(kg > 0) && !(ks > 0)) return face ?? null;
  const o = { ...(face ?? {}) };
  const add = (set, by) => {
    if (!(by > 0)) return;
    for (const [key, d] of Object.entries(set ?? {})) {
      const F = FACE_FIELDS[key];
      if (key === '_' || !F || !Number.isFinite(d)) continue;
      const own = Number.isFinite(o[key]) ? o[key] : 0;
      o[key] = r3(clamp(own + d * by, F.min, F.max));
    }
  };
  add(R.face, k);
  add(R.old, ko);
  // (WP-AGESKIN4: the old face's own shape, headShape.json aged, by the aged curve: 0 to 55 years)
  add(R.aged, kg);
  // (WP-AGEING, FEAT-500: the sagging's own shape, headShape.json ageSag, by its curve: 0 to 45 years)
  add(R.ageSag, ks);
  return o;
}

/**
 * A body at a stored age: base (the body before his age: kept by the caller, so the slider goes back) with his skin age set and
 * his age's shape over it, through the body design's own inputs: each fat region's share × (1 + its value × the shape curve),
 * every muscle's volume moved and its definition scaled, the stoop and the head forward at least their value × the posture
 * curve. → the body (normalized).
 */
export function ageBody(base, a, R = AGE_LOOK, shapeAt = a) {
  // (shapeAt: the age his shape is taken at, bodyAtAge's step; his skin's age a's own)
  const A = ageAmounts(shapeAt, R), B = R.body ?? {};
  const L = layersFull(base);
  L.skin.age = Number.isFinite(a) && a > 0 ? clamp(a, 0, AGE_MAX) : null;
  if (A.shape > 0) {
    for (const [r, d] of Object.entries(B.fat ?? {})) if (r in FAT_REGIONS) L.fat[r] = r3(clamp(L.fat[r] * (1 + d * A.shape), 0, FAT_REGIONS[r].max ?? 2));
    for (const k of MUSCLE_KEYS) {
      L.muscle[k].v = r3(clamp(L.muscle[k].v + (B.muscle ?? 0) * A.shape, -1, 1));
      L.muscle[k].d = r3(clamp(L.muscle[k].d * (1 + (B.definition ?? 0) * A.shape), 0, 1));
    }
  }
  let out = normalizeBody({ ...(base ?? {}), layers: L });
  if (A.posture > 0) for (const [k, v] of Object.entries(B.posture ?? {})) out = setPosture(out, k, r3(Math.max(base?.posture?.[k] ?? 0, v * A.posture)));
  return out;
}

const AGED = new WeakMap(), NO_BODY = {};
/**
 * (FEAT-468, WP-PEOPLEREAL; the user's 812: an older age set anywhere reshapes the body as human.html's slider does) The body a
 * figure is drawn with at his looks' age (operator/rig.js setBody and setLooks: the Rig, the agents, the crowds): base with his
 * age's shape over it (ageBody: the belly fuller, less muscle, a stoop), his shape's age snapped to the rules' body.stepYears
 * (a crowd's people share a few bakes, operator/sculptLayers.js FLESH_BUDGET), his skin's age his own. base itself when it has
 * its own skin age (aged already: human.html's lab.age, the Body tab's skin age; a body read back off an aged figure, so never
 * twice) or his age adds no shape (young). Cached: the same object for the same base and age (a crowd's setBody once a man).
 */
export function bodyAtAge(base, looks, R = AGE_LOOK) {
  base = base ?? null;
  const a = looks?.age;
  if (!Number.isFinite(a) || Number.isFinite(base?.layers?.skin?.age)) return base;
  const step = R.body?.stepYears ?? 0, y = yearsOf(clamp(a, -10, AGE_MAX));
  const ys = step > 0 ? Math.round(y / step) * step : y;
  const A = ageAmounts(ageOf(ys), R);
  if (!(A.shape > 0) && !(A.posture > 0)) return base;
  const k = ys + '|' + r3(a);
  let M = AGED.get(base ?? NO_BODY);
  if (!M) AGED.set(base ?? NO_BODY, (M = new Map()));
  let out = M.get(k);
  if (!out) {
    if (M.size > 64) M.clear();
    M.set(k, (out = ageBody(base, a, R, ageOf(ys))));
  }
  return out;
}
