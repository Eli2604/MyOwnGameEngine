/**
 * Tongue sets (PLAN FEAT-233 T9): a tongue as data, a 📦 library object of data only, like the teeth sets
 * (public/library/objects/anatomy/tongues/<id>/entry.json, its `tongueSet`): its shape, colour, wetness, rest pose and
 * its own motions beside speech (a snake's flick, a dog's pant and lick, a chameleon's shot), one base with changes.
 *
 *   { "tongueSet": { "v": 1, "base": "human", "from": "anatomy/tongues/human",
 *       "shape": { "length": 1, "width": 1, "thickness": 1, "tip": "round", "fork": 0 },
 *                  (× a human's: length its reach out of the mouth (at rest every tongue lies in the mouth, a long one
 *                   folded back); tip round | pointed | forked (fork: 0..0.6 of its length split) | club (a sticky
 *                   bulb: a chameleon's, a frog's))
 *       "colour": "#a84d4d", "wet": 0.63,     (wet 0..1: its gloss)
 *       "rest": { "out": 0, "up": 0 },        (its pose when it does nothing: -1..1 as the face's tongueOut, tongueUp)
 *       "motions": { "flick": { "dur": 0.35, "out": 1, … }, … } } }
 *
 *  - **motions** (TONGUE_MOTIONS, each its own timing; a set lists only the ones it has, a from's merged per field):
 *    flick  out and in fast (dur s, out its reach 0..1, pause s between flicks, flicker the forked tip's tines
 *           spreading and wagging at rate Hz, jaw)
 *    pant   out and down, the jaw open, in and out with each breath (period s, out, down, depth: how much a breath
 *           moves it, jaw); loops
 *    lick   the tip round the lips, side to side (dur, out, up, sweep 0..1, jaw)
 *    shot   a chameleon's: out ballistic in `fire` s to its full reach, held `hold` s, pulled back in `back` s (out, jaw)
 *    curl   the tip up and back (dur, up, out, jaw)
 *  - **from**: a set extends another: `from` and only what differs (shape's and rest's fields, colour, wet, a motion's
 *    fields). A field that repeats its from's is an error (no duplicated data). A base (no `from`) has every field.
 *
 *   TONGUE_SET_IDS              the sets shipped (anatomy/tongues/…)
 *   tongueSetId(x)              → a set's id ('snake' → 'anatomy/tongues/snake'), or null
 *   validateTongueSet(E)        → the errors of one entry (its own fields)
 *   resolveTongueSet(id, get?)  → { id, name, chain, found, base, shape, colour, wet, rest, motions, errors }
 *   loadTongueSet(id) · tongueSet(id) · tongueSetReady(id) · registerTongueSet(E)   as the teeth sets' (teethSet.js)
 *   tongueMotionAt(set, name, t)  → the motion's pose at t s since it began: { out, up, side, flicker, jaw, done }
 *   packTongue(set, out?, o?)   → 8 numbers for the figures' shader (faceTeeth.js uTE[36..37]; all 0: a human's)
 *   TIP_KINDS                   round, pointed, forked, club (the shader's tip code: its index)
 *
 * Pure: no three.js, no DOM.
 */
import { objectPath } from '../../objects/libraryIds.js';

export const TONGUE_FOLDER = 'anatomy/tongues';
export const TIP_KINDS = ['round', 'pointed', 'forked', 'club'];
export const TONGUE_MOTIONS = ['flick', 'pant', 'lick', 'shot', 'curl'];
/** The sets in the library (public/library/objects/anatomy/tongues/). */
export const TONGUE_SET_IDS = ['human', 'snake', 'lizard', 'dragon', 'dog', 'chameleon', 'frog'].map((n) => `${TONGUE_FOLDER}/${n}`);
export const BASE_TONGUE = `${TONGUE_FOLDER}/human`;

/** Each motion's fields: [default, min, max] (s, or 0..1 of its reach). */
export const MOTION_FIELDS = {
  flick: { dur: [0.35, 0.05, 3], out: [1, 0, 1], pause: [0, 0, 5], flicker: [0.6, 0, 1], rate: [16, 0, 40], jaw: [0.05, 0, 1] },
  pant: { period: [0.4, 0.1, 3], out: [0.7, 0, 1], down: [0.35, 0, 1], depth: [0.25, 0, 1], jaw: [0.35, 0, 1] },
  lick: { dur: [0.9, 0.1, 5], out: [0.5, 0, 1], up: [0.35, 0, 1], sweep: [1, 0, 1], jaw: [0.2, 0, 1] },
  shot: { fire: [0.07, 0.01, 1], hold: [0.05, 0, 2], back: [0.35, 0.02, 3], out: [1, 0, 1], jaw: [0.35, 0, 1] },
  curl: { dur: [0.8, 0.1, 5], up: [1, 0, 1], out: [0.3, 0, 1], jaw: [0.15, 0, 1] },
};
const SHAPE = { length: [1, 0.3, 12], width: [1, 0.2, 3], thickness: [1, 0.2, 3], fork: [0, 0, 0.6] };
const REST = { out: [0, -1, 1], up: [0, -1, 1] };
const HEX = /^#[0-9a-f]{6}$/i;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** A set's id: 'snake' or 'anatomy/tongues/snake' → 'anatomy/tongues/snake'; anything else null. */
export function tongueSetId(x) {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  const id = s.includes('/') ? s : `${TONGUE_FOLDER}/${s}`;
  return /^anatomy\/tongues\/[a-z0-9][a-z0-9-]*$/.test(id) ? id : null;
}

/** The errors of one entry's set (its own fields; resolveTongueSet adds its chain's). */
export function validateTongueSet(E) {
  const bad = [];
  const T = E?.tongueSet;
  if (!T || typeof T !== 'object') return ['no tongueSet'];
  if (T.v !== 1) bad.push(`v ${T.v}: not 1`);
  if (T.from != null && tongueSetId(T.from) !== T.from) bad.push(`from ${T.from}: not a set's id (anatomy/tongues/<name>)`);
  const base = T.from == null;
  if (base && typeof T.base !== 'string') bad.push('a base set (no from) names its base');
  const num = (k, v, [, a, b]) => v === undefined || (Number.isFinite(v) && v >= a && v <= b) || bad.push(`${k} ${v}: not ${a}..${b}`);
  for (const [k, r] of Object.entries(SHAPE)) num(`shape.${k}`, T.shape?.[k], r);
  for (const [k, r] of Object.entries(REST)) num(`rest.${k}`, T.rest?.[k], r);
  num('wet', T.wet, [0, 0, 1]);
  if (T.shape?.tip !== undefined && !TIP_KINDS.includes(T.shape.tip)) bad.push(`shape.tip ${T.shape.tip}: not ${TIP_KINDS.join(', ')}`);
  for (const k of Object.keys(T.shape ?? {})) if (k !== 'tip' && !SHAPE[k]) bad.push(`shape: no field ${k}`);
  for (const k of Object.keys(T.rest ?? {})) if (!REST[k]) bad.push(`rest: no field ${k}`);
  if (T.colour !== undefined && !HEX.test(T.colour)) bad.push(`colour ${T.colour}: not #rrggbb`);
  if (T.motions !== undefined && (typeof T.motions !== 'object' || Array.isArray(T.motions))) bad.push('motions: not an object of motions by name');
  for (const [m, P] of Object.entries(T.motions ?? {})) {
    const F = MOTION_FIELDS[m];
    if (!F) {
      bad.push(`motion ${m}: not ${TONGUE_MOTIONS.join(', ')}`);
      continue;
    }
    for (const [k, v] of Object.entries(P ?? {})) {
      if (!F[k]) bad.push(`motion ${m}: no field ${k}`);
      else num(`motion ${m}.${k}`, v, F[k]);
    }
  }
  if (base) {
    for (const k of [...Object.keys(SHAPE), 'tip']) if (T.shape?.[k] === undefined) bad.push(`a base set gives shape.${k}`);
    if (T.colour === undefined || T.wet === undefined) bad.push('a base set gives its colour and wet');
  }
  return bad;
}

/* ------------------------------------------------------------------ the entries read (as teethSet.js's) */

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
const RAW = new Map();
const LOADING = new Map();
/** id → its resolved set, once it and its chain are read (tongueSet: a creature asks each frame). */
const DONE = new Map();

/** An entry known (tests, the editor's own): kept as if read. */
export function registerTongueSet(E) {
  const id = tongueSetId(E?.id);
  if (id) RAW.set(id, E);
  DONE.clear();
  return id;
}

/** A set's entry as read: node reads it from the disk when first asked; the browser has it once loaded. */
export function tongueSetEntry(id0) {
  const id = tongueSetId(id0);
  if (!id) return null;
  if (RAW.has(id)) return RAW.get(id);
  if (!isNode) return null;
  let E = null;
  try {
    const fs = process.getBuiltinModule('node:fs');
    E = JSON.parse(fs.readFileSync(new URL(`../../../public/library/objects/${objectPath(id)}/entry.json`, import.meta.url), 'utf8'));
  } catch {
    E = null;
  }
  RAW.set(id, E);
  return E;
}

/** Are a set and its from chain read (or known missing)? */
export function tongueSetReady(id0) {
  let id = tongueSetId(id0);
  for (let n = 0; id && n < 8; n++) {
    if (!RAW.has(id) && !isNode) return false;
    id = tongueSetId(tongueSetEntry(id)?.tongueSet?.from);
  }
  return true;
}

/** The set read (the browser: fetched, its from chain too). → the resolved set (found false: not found). */
export async function loadTongueSet(id0, { fetch: F = globalThis.fetch, base = 'library/objects/' } = {}) {
  let id = tongueSetId(id0);
  const first = id;
  for (let n = 0; id && n < 8; n++) {
    if (!RAW.has(id) && !isNode) {
      if (!LOADING.has(id)) {
        const at = id;
        LOADING.set(at, (async () => {
          try {
            const r = await F(`${base}${objectPath(at)}/entry.json`);
            RAW.set(at, r.ok ? await r.json() : null);
          } catch {
            RAW.set(at, null);
          }
          LOADING.delete(at);
        })());
      }
      await LOADING.get(id);
    }
    id = tongueSetId(tongueSetEntry(id)?.tongueSet?.from);
  }
  return first ? resolveTongueSet(first) : null;
}

/** The resolved set now (null: unknown, or in the browser not read yet: its read started). */
export function tongueSet(id0) {
  const id = tongueSetId(id0);
  if (!id) return null;
  if (DONE.has(id)) return DONE.get(id);
  if (!tongueSetReady(id)) {
    loadTongueSet(id).catch(() => {});
    return null;
  }
  const S = resolveTongueSet(id);
  DONE.set(id, S.found ? S : null);
  return DONE.get(id);
}

/** A human's tongue (the base set's values): what a face draws while it names none. */
export const HUMAN_TONGUE = Object.freeze({
  id: BASE_TONGUE, base: 'human', shape: { length: 1, width: 1, thickness: 1, tip: 'round', fork: 0 }, colour: '#a84d4d', wet: 0.63, rest: { out: 0, up: 0 },
  motions: { lick: { dur: 0.9, out: 0.5, up: 0.35, sweep: 1, jaw: 0.2 }, curl: { dur: 0.8, up: 1, out: 0.3, jaw: 0.15 } },
});

/**
 * A set made whole: its from chain laid base first, each field over its from's. `errors`: its entries' and the chain's (a
 * from not found, a loop, a field that repeats its from's).
 */
export function resolveTongueSet(id0, get = tongueSetEntry) {
  const id = tongueSetId(id0);
  const errors = [];
  const chain = [];
  for (let at = id; at; ) {
    if (chain.includes(at)) {
      errors.push(`from loops at ${at}`);
      break;
    }
    const E = get(at);
    if (!E) {
      errors.push(`${at}: not found`);
      break;
    }
    chain.push(at);
    for (const e of validateTongueSet(E)) errors.push(`${at}: ${e}`);
    at = E.tongueSet?.from != null ? tongueSetId(E.tongueSet.from) ?? `${E.tongueSet.from}` : null;
    if (chain.length > 8) {
      errors.push('from chain deeper than 8');
      break;
    }
  }
  const H = HUMAN_TONGUE;
  const out = { id, name: get(id)?.name ?? id, chain, found: chain.length > 0 && chain[0] === id, base: H.base, shape: { ...H.shape }, colour: H.colour, wet: H.wet, rest: { ...H.rest }, motions: {}, errors };
  const first = chain[chain.length - 1];
  for (const at of [...chain].reverse()) {
    const T = get(at).tongueSet ?? {};
    const dup = (k, a, b) => at !== first && a !== undefined && a === b && errors.push(`${at}: ${k} repeats its from's`);
    if (typeof T.base === 'string') out.base = T.base;
    for (const k of Object.keys(T.shape ?? {})) dup(`shape.${k}`, T.shape[k], out.shape[k]);
    for (const k of Object.keys(T.rest ?? {})) dup(`rest.${k}`, T.rest[k], out.rest[k]);
    dup('colour', T.colour, out.colour);
    dup('wet', T.wet, out.wet);
    out.shape = { ...out.shape, ...(T.shape ?? {}) };
    out.rest = { ...out.rest, ...(T.rest ?? {}) };
    if (T.colour !== undefined) out.colour = T.colour;
    if (T.wet !== undefined) out.wet = T.wet;
    for (const [m, P] of Object.entries(T.motions ?? {})) {
      if (!MOTION_FIELDS[m]) continue;
      const before = out.motions[m];
      if (before) for (const k of Object.keys(P ?? {})) dup(`motion ${m}.${k}`, P[k], before[k]);
      out.motions[m] = { ...(before ?? Object.fromEntries(Object.entries(MOTION_FIELDS[m]).map(([k, [d]]) => [k, d]))), ...(P ?? {}) };
    }
  }
  return out;
}

/* ------------------------------------------------------------------ the motions */

/** A motion's numbers: the set's (its fields over the defaults), else the defaults (null: no such motion). */
export function motionOf(set, name) {
  if (!MOTION_FIELDS[name]) return null;
  const P = set?.motions?.[name];
  // (a resolved set's motions are whole: its fields over the defaults; as they are, no copy: a creature asks each frame)
  return P && Object.keys(P).length === DEFAULT_N[name] ? P : P ? { ...DEFAULTS[name], ...P } : DEFAULTS[name];
}
const DEFAULTS = Object.fromEntries(Object.entries(MOTION_FIELDS).map(([m, F]) => [m, Object.freeze(Object.fromEntries(Object.entries(F).map(([k, [d]]) => [k, d])))]));
const DEFAULT_N = Object.fromEntries(Object.entries(MOTION_FIELDS).map(([m, F]) => [m, Object.keys(F).length]));

/** How long a motion lasts once (s; pant: one breath, it loops; flick: one flick and its pause). */
export function motionLength(set, name) {
  const P = motionOf(set, name);
  if (!P) return 0;
  if (name === 'pant') return P.period;
  if (name === 'shot') return P.fire + P.hold + P.back;
  if (name === 'flick') return P.dur + P.pause;
  return P.dur;
}

/**
 * A motion's pose t s after it began (a set's motion, or the defaults when set is null): out (0..1 of its reach: the face's
 * tongueOut), up (-1..1: the tip up, its tongueUp; down < 0), side (-1..1: the tip to his left +), flicker (0..1: a forked
 * tip's tines apart and wagging), jaw (0..1: the mouth open as much at least), done (it has ended; pant never does).
 */
export function tongueMotionAt(set, name, t, o = { out: 0, up: 0, side: 0, flicker: 0, jaw: 0, done: false }) {
  o.out = o.up = o.side = o.flicker = o.jaw = 0;
  o.done = true;
  const P = motionOf(set, name);
  if (!P || !(t >= 0)) return o;
  o.done = false;
  if (name === 'flick') {
    // (out and in on a sine's half, quick; the tines wag while it is out)
    const p = t / P.dur;
    if (p >= 1) o.done = t >= P.dur + P.pause;
    else {
      const e = Math.sin(Math.PI * p);
      o.out = P.out * e;
      o.flicker = P.flicker * e * (0.5 + 0.5 * Math.sin(2 * Math.PI * P.rate * t));
      o.jaw = P.jaw * Math.min(1, 2 * e);
    }
  } else if (name === 'pant') {
    // (out over the lower teeth and hanging down, in and out a little with each breath; the jaw with it)
    const b = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / P.period);
    const k = sstep(0, 0.3, t);
    o.out = k * P.out * (1 - P.depth + P.depth * b);
    o.up = -k * P.down;
    o.jaw = k * P.jaw * (1 - 0.3 * P.depth + 0.3 * P.depth * b);
  } else if (name === 'lick') {
    // (out to the lips, the tip up, swept from one corner to the other and back; in again)
    const p = t / P.dur;
    if (p >= 1) o.done = true;
    else {
      const e = sstep(0, 0.15, p) * sstep(1, 0.85, p);
      o.out = P.out * e;
      o.up = P.up * e;
      o.side = P.sweep * e * Math.sin(2 * Math.PI * clamp((p - 0.1) / 0.8, 0, 1));
      o.jaw = P.jaw * e;
    }
  } else if (name === 'shot') {
    // (ballistic: out to its full reach in `fire` (fast at first, as from a spring), held, pulled back in `back`)
    if (t < P.fire) o.out = P.out * (1 - (1 - t / P.fire) ** 3);
    else if (t < P.fire + P.hold) o.out = P.out;
    else if (t < P.fire + P.hold + P.back) o.out = P.out * (1 - sstep(0, 1, (t - P.fire - P.hold) / P.back));
    else o.done = true;
    o.jaw = o.done ? 0 : P.jaw * Math.min(1, 4 * (o.out / (P.out || 1)) + (t < P.fire + P.hold ? 1 : 0));
    o.jaw = Math.min(P.jaw, o.jaw);
  } else if (name === 'curl') {
    const p = t / P.dur;
    if (p >= 1) o.done = true;
    else {
      const e = Math.sin(Math.PI * p);
      o.up = P.up * e;
      o.out = P.out * e;
      o.jaw = P.jaw * e;
    }
  }
  return o;
}

/* ------------------------------------------------------------------ for the shaders */

const rgb24 = (hex) => (HEX.test(hex ?? '') ? parseInt(hex.slice(1), 16) : 0);
/**
 * The figures' shader's 8 numbers (faceTeeth.js uTE[36], uTE[37]; all 0: a human's tongue, as before T9): length − 1,
 * width − 1, thickness − 1, tip code (TIP_KINDS index) + fork; its colour 0xrrggbb (0: a human's), wet, 0, 0.
 */
export function packTongue(set, out = new Float32Array(8), o = 0) {
  for (let k = 0; k < 8; k++) out[o + k] = 0;
  if (!set) return out;
  const S = set.shape ?? {};
  out[o] = clamp(S.length ?? 1, 0.3, 12) - 1;
  out[o + 1] = clamp(S.width ?? 1, 0.2, 3) - 1;
  out[o + 2] = clamp(S.thickness ?? 1, 0.2, 3) - 1;
  out[o + 3] = Math.max(0, TIP_KINDS.indexOf(S.tip ?? 'round')) + (S.tip === 'forked' ? clamp(S.fork ?? 0.3, 0, 0.6) : 0);
  out[o + 4] = rgb24(set.colour);
  out[o + 5] = clamp(set.wet ?? 0.63, 0, 1);
  return out;
}

/** The tongue set each creature's own code reads (FEAT-233 T6, T9: render/dogs.js, render/animals.js, ai/dragon.js). */
export const CREATURE_TONGUES = { dog: `${TONGUE_FOLDER}/dog`, snake: `${TONGUE_FOLDER}/snake`, dragon: `${TONGUE_FOLDER}/dragon` };
/** A creature's tongue motion at t (its kind's set, CREATURE_TONGUES; not read yet: the motion's defaults; its read started). */
export function creatureTongueAt(kind, name, t, o) {
  return tongueMotionAt(tongueSet(CREATURE_TONGUES[kind] ?? kind) ?? null, name, t, o);
}
/** A creature's tongue motion's numbers (as motionOf: its kind's set, else the defaults). */
export function creatureMotion(kind, name) {
  return motionOf(tongueSet(CREATURE_TONGUES[kind] ?? kind) ?? null, name);
}
