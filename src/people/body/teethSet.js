/**
 * Teeth sets (PLAN FEAT-233 T1): a mouth's teeth as data, a 📦 library object of data only
 * (public/library/objects/anatomy/teeth/<id>/entry.json, its `teethSet`), so a pirate's fillings and gaps, an old
 * man's worn and missing teeth, a vampire's fangs and an ogre's tusks are one base with changes.
 *
 *   { "teethSet": { "v": 1, "base": "human", "from": "anatomy/teeth/human-adult",
 *       "arch": { "width": 0.037, "depth": 0.03, "bite": 0.002 },   (m: the arch's width, its depth, the overbite;
 *                                                                    a negative bite an underbite)
 *       "gum": { "colour": "#b8606a", "recede": 0 },  "shade": "#dbd1b8",  "wear": 0.1,  "gap": 0,
 *       "slots": [ { "i": 0, "row": "upper", "class": "molar", "state": "present", "size": 1, "len": 1,
 *                    "tilt": 0, "colour": null, "filling": null, "chip": 0, "turn": 0, "along": 0, "out": 0 }, … ] } }
 *
 *  - **Slots**: 32, i 0..15 the upper row from his right (his right third molar) to his left, 16..31 the lower row
 *    from his right to his left (the face's painted strip counts so too: sim/faceSculpt.js). A human row:
 *    molar ×3, premolar ×2, canine, incisor ×4, canine, premolar ×2, molar ×3.
 *  - **class** (the tooth's shape, T2's meshes): incisor, canine, premolar, molar, fang, tusk, peg.
 *  - **state**: present, missing, gold (a gold crown), filled (its `filling` amalgam or gold), broken (`chip`
 *    0..1 of it gone), stump (broken to the gum), fang, tusk (a fang or tusk in its place: its class follows).
 *  - size (×), len (× its length), tilt (-1..1: out at its tip +), (FEAT-376, the ICT head's teeth: sim/teethVary.js) turn
 *    (-1..1: about its upright axis), along (-1..1: along the arch, + away from the middle), out (-1..1: out of the arch +), colour (a stain of its own, else the set's
 *    shade), shade (the set's enamel), wear (0..1: the edges worn flat), gap (0..1: the gaps between them),
 *    gum colour and recede (0..1: the roots showing).
 *  - **from**: a set extends another: `from` and only what differs (its slots by i, with only the fields that
 *    change). A slot that repeats its from's is an error (no duplicated data). A set with no `from` (a base)
 *    lists all 32 slots.
 *
 *   TEETH_SET_IDS                the sets shipped (anatomy/teeth/…)
 *   teethSetId(x)                → a set's id ('pirate' → 'anatomy/teeth/pirate'), or null
 *   validateTeethSet(E)          → the errors of one entry (its own fields, not its from's)
 *   resolveTeethSet(id, get?)    → { id, name, chain, base, arch, gum, shade, wear, gap, slots[32], errors }
 *                                  (get(id) → an entry or null; default: those read, node reads the disk)
 *   loadTeethSet(id)             → Promise of the resolved set (the browser fetches it and its from chain)
 *   teethSet(id)                 → the resolved set now, or null (in the browser: not read yet, its read started)
 *   teethSetReady(id)            is it and its chain read (or known to be missing)?
 *   packTeethState(set, out?)    → Float32Array(32 × 4): T2's state texture, a texel a slot
 *   stripOfSet(set)              → today's painted strip (20 teeth, 10 a row): { missing, gold, shade, size, gap }
 *
 * Pure: no three.js, no DOM.
 */
import { objectPath } from '../../objects/libraryIds.js';
import { teethShadeOf } from '../../sim/headShape.js';

export const TEETH_SLOTS = 32;
export const TEETH_ROWS = ['upper', 'lower'];
export const TEETH_CLASSES = ['incisor', 'canine', 'premolar', 'molar', 'fang', 'tusk', 'peg'];
export const TEETH_STATES = ['present', 'missing', 'gold', 'filled', 'broken', 'stump', 'fang', 'tusk'];
export const TEETH_FILLINGS = ['amalgam', 'gold'];
export const TEETH_FOLDER = 'anatomy/teeth';
/** The sets in the library (public/library/objects/anatomy/teeth/). */
export const TEETH_SET_IDS = ['human-adult', 'pirate', 'gap-toothed', 'old', 'vampire', 'ogre', 'ape', 'crowded', 'missing-front'].map((n) => `${TEETH_FOLDER}/${n}`);
export const BASE_TEETH = `${TEETH_FOLDER}/human-adult`;

/** A human row's classes from his right (16). */
export const HUMAN_ROW = ['molar', 'molar', 'molar', 'premolar', 'premolar', 'canine', 'incisor', 'incisor', 'incisor', 'incisor', 'canine', 'premolar', 'premolar', 'molar', 'molar', 'molar'];
/** The painted strip (sim/faceSculpt.js, operator/garment.js: 10 a row, his right first): its tooth k → a slot. */
export const STRIP_SLOTS = Array.from({ length: 20 }, (_, k) => (k < 10 ? k + 3 : k + 9));

const HEX = /^#[0-9a-f]{6}$/i;
const SLOT_FIELDS = ['row', 'class', 'state', 'size', 'len', 'tilt', 'colour', 'filling', 'chip', 'turn', 'along', 'out'];
const RANGES = { size: [0.2, 3], len: [0.2, 5], tilt: [-1, 1], chip: [0, 1], turn: [-1, 1], along: [-1, 1], out: [-1, 1] };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const rowOf = (i) => (i < 16 ? 'upper' : 'lower');

/** A set's id: 'pirate' or 'anatomy/teeth/pirate' → 'anatomy/teeth/pirate'; anything else null. */
export function teethSetId(x) {
  if (typeof x !== 'string') return null;
  const s = x.trim().toLowerCase();
  const id = s.includes('/') ? s : `${TEETH_FOLDER}/${s}`;
  return /^anatomy\/teeth\/[a-z0-9][a-z0-9-]*$/.test(id) ? id : null;
}

/** A slot as a resolved set has it: every field. */
const fullSlot = (i, o = {}) => {
  const state = o.state ?? 'present';
  const cls = o.class ?? (state === 'fang' || state === 'tusk' ? state : HUMAN_ROW[i % 16]);
  return {
    i, row: rowOf(i), class: cls, state,
    size: o.size ?? 1,
    len: o.len ?? (cls === 'tusk' ? 2.5 : cls === 'fang' ? 1.6 : 1),
    tilt: o.tilt ?? 0,
    colour: o.colour ?? null,
    filling: o.filling ?? (state === 'filled' ? 'amalgam' : null),
    chip: o.chip ?? (state === 'broken' ? 0.4 : 0),
    // (FEAT-376: turned, shifted along the arch and out of it: the ICT head's teeth, sim/teethVary.js)
    turn: o.turn ?? 0,
    along: o.along ?? 0,
    out: o.out ?? 0,
  };
};

/** The errors of one entry's set (its own fields; resolveTeethSet adds its chain's). */
export function validateTeethSet(E) {
  const bad = [];
  const T = E?.teethSet;
  if (!T || typeof T !== 'object') return ['no teethSet'];
  if (T.v !== 1) bad.push(`v ${T.v}: not 1`);
  if (T.from != null && teethSetId(T.from) !== T.from) bad.push(`from ${T.from}: not a set's id (anatomy/teeth/<name>)`);
  if (T.from == null && typeof T.base !== 'string') bad.push('a base set (no from) names its base');
  const num = (k, v, a, b) => v === undefined || (Number.isFinite(v) && v >= a && v <= b) || bad.push(`${k} ${v}: not ${a}..${b}`);
  num('arch.width', T.arch?.width, 0.005, 0.2);
  num('arch.depth', T.arch?.depth, 0.005, 0.2);
  num('arch.bite', T.arch?.bite, -0.03, 0.03);
  num('gum.recede', T.gum?.recede, 0, 1);
  num('wear', T.wear, 0, 1);
  num('gap', T.gap, 0, 1);
  for (const [k, v] of [['shade', T.shade], ['gum.colour', T.gum?.colour]]) if (v !== undefined && !HEX.test(v)) bad.push(`${k} ${v}: not #rrggbb`);
  if (!Array.isArray(T.slots)) bad.push('no slots');
  const seen = new Set();
  for (const s of T.slots ?? []) {
    const i = s?.i;
    if (!Number.isInteger(i) || i < 0 || i >= TEETH_SLOTS) {
      bad.push(`slot i ${i}: not 0..31`);
      continue;
    }
    if (seen.has(i)) bad.push(`slot ${i} twice`);
    seen.add(i);
    for (const k of Object.keys(s)) if (k !== 'i' && !SLOT_FIELDS.includes(k)) bad.push(`slot ${i}: no field ${k}`);
    if (s.row !== undefined && s.row !== rowOf(i)) bad.push(`slot ${i}: its row is ${rowOf(i)}, not ${s.row}`);
    if (s.class !== undefined && !TEETH_CLASSES.includes(s.class)) bad.push(`slot ${i}: no class ${s.class}`);
    if (s.state !== undefined && !TEETH_STATES.includes(s.state)) bad.push(`slot ${i}: no state ${s.state}`);
    if (s.filling != null && !TEETH_FILLINGS.includes(s.filling)) bad.push(`slot ${i}: no filling ${s.filling}`);
    if (s.colour != null && !HEX.test(s.colour)) bad.push(`slot ${i}: colour ${s.colour} not #rrggbb`);
    for (const [k, [a, b]] of Object.entries(RANGES)) if (s[k] !== undefined && !(Number.isFinite(s[k]) && s[k] >= a && s[k] <= b)) bad.push(`slot ${i}: ${k} ${s[k]} not ${a}..${b}`);
  }
  if (T.from == null && seen.size !== TEETH_SLOTS) bad.push(`a base set lists all ${TEETH_SLOTS} slots (it has ${seen.size})`);
  return bad;
}

/* ------------------------------------------------------------------ the entries read */

const isNode = typeof process !== 'undefined' && !!process.versions?.node && typeof process.getBuiltinModule === 'function';
/** id → its entry, or null (not found); absent: not read yet. */
const RAW = new Map();
const LOADING = new Map();

/** An entry known (tests, the editor's own): kept as if read. */
export function registerTeethSet(E) {
  const id = teethSetId(E?.id);
  if (id) RAW.set(id, E);
  return id;
}

/** A set's entry as read: node reads it from the disk when first asked; the browser has it once loaded. */
export function teethSetEntry(id0) {
  const id = teethSetId(id0);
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
export function teethSetReady(id0) {
  let id = teethSetId(id0);
  for (let n = 0; id && n < 8; n++) {
    if (!RAW.has(id) && !isNode) return false;
    id = teethSetId(teethSetEntry(id)?.teethSet?.from);
  }
  return true;
}

/** The set read (the browser: fetched, its from chain too). → the resolved set (null: not found). */
export async function loadTeethSet(id0, { fetch: F = globalThis.fetch, base = 'library/objects/' } = {}) {
  let id = teethSetId(id0);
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
    id = teethSetId(teethSetEntry(id)?.teethSet?.from);
  }
  return first ? resolveTeethSet(first) : null;
}

/** The resolved set now (null: unknown, or in the browser not read yet: its read started). */
export function teethSet(id) {
  if (!teethSetId(id)) return null;
  if (!teethSetReady(id)) {
    loadTeethSet(id).catch(() => {});
    return null;
  }
  const S = resolveTeethSet(id);
  return S.found ? S : null;
}

/**
 * A set made whole: its from chain laid base first, each slot's fields over its from's, every field filled.
 * `errors`: its entries' and the chain's (a from not found, a loop, a slot that repeats its from's).
 */
export function resolveTeethSet(id0, get = teethSetEntry) {
  const id = teethSetId(id0);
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
    for (const e of validateTeethSet(E)) errors.push(`${at}: ${e}`);
    at = E.teethSet?.from != null ? teethSetId(E.teethSet.from) ?? `${E.teethSet.from}` : null;
    if (chain.length > 8) {
      errors.push('from chain deeper than 8');
      break;
    }
  }
  const out = { id, name: get(id)?.name ?? id, chain, found: chain.length > 0 && chain[0] === id, base: 'human', arch: { width: 0.037, depth: 0.03, bite: 0.002 }, gum: { colour: '#b8606a', recede: 0 }, shade: '#dbd1b8', wear: 0, gap: 0, slots: Array.from({ length: TEETH_SLOTS }, (_, i) => fullSlot(i)), errors };
  const raw = Array.from({ length: TEETH_SLOTS }, () => ({}));
  for (const at of [...chain].reverse()) {
    const T = get(at).teethSet ?? {};
    if (typeof T.base === 'string') out.base = T.base;
    out.arch = { ...out.arch, ...(T.arch ?? {}) };
    out.gum = { ...out.gum, ...(T.gum ?? {}) };
    for (const k of ['shade', 'wear', 'gap']) if (T[k] !== undefined) out[k] = T[k];
    for (const s of T.slots ?? []) {
      if (!(Number.isInteger(s?.i) && s.i >= 0 && s.i < TEETH_SLOTS)) continue;
      const own = Object.fromEntries(SLOT_FIELDS.filter((k) => s[k] !== undefined).map((k) => [k, s[k]]));
      // (a variant's slot that changes nothing its from's has: a duplicate)
      if (at !== chain[chain.length - 1]) {
        const before = fullSlot(s.i, raw[s.i]);
        if (Object.keys(own).every((k) => before[k] === own[k])) errors.push(`${at}: slot ${s.i} repeats its from's`);
      }
      // (a new state of a fang or tusk: its class, len, filling and chip by the state unless it says)
      const next = { ...raw[s.i], ...own };
      if (own.state && own.class === undefined && (own.state === 'fang' || own.state === 'tusk')) next.class = own.state;
      if (own.state && own.len === undefined && (own.state === 'fang' || own.state === 'tusk')) delete next.len;
      raw[s.i] = next;
    }
  }
  out.slots = raw.map((o, i) => fullSlot(i, o));
  return out;
}

/* ------------------------------------------------------------------ for the shaders */

const STATE_I = Object.fromEntries(TEETH_STATES.map((s, k) => [s, k]));
const CLASS_I = Object.fromEntries(TEETH_CLASSES.map((s, k) => [s, k]));
const FILL_I = { amalgam: 1, gold: 2 };
const GOLD = '#d4a640';
const rgb24 = (hex) => parseInt(hex.slice(1), 16);

/**
 * T2's per-tooth state texture (a 32 × 1 RGBA float texture, a texel a slot; one shader, not a material a tooth):
 *  r state + 8 × class (TEETH_STATES, TEETH_CLASSES indices) · g its colour as 0xrrggbb (sRGB; its own, gold's,
 *  else the set's shade; exact in a float) · b wear (the set's) · a filling (0 none, 1 amalgam, 2 gold) + chip × 0.99.
 */
export function packTeethState(set, out = new Float32Array(TEETH_SLOTS * 4)) {
  out.fill(0);
  for (const s of set?.slots ?? []) {
    const o = s.i * 4;
    out[o] = STATE_I[s.state] + 8 * CLASS_I[s.class];
    out[o + 1] = rgb24(s.colour ?? (s.state === 'gold' ? GOLD : set.shade));
    out[o + 2] = set.wear;
    out[o + 3] = (FILL_I[s.filling] ?? 0) + clamp(s.chip, 0, 1) * 0.99;
  }
  return out;
}

const lin = (hex) => [16, 8, 0].map((b) => Math.pow(((parseInt(hex.slice(1), 16) >> b) & 255) / 255, 2.2));
/** A shade as the strip's slider (-1 bleached .. 0 natural .. 1 stained, FEAT-349: sim/headShape.js teethShadeOf): its colour put on the nearer line (linear). */
export function shadeOf(hex) {
  if (!HEX.test(hex ?? '')) return 0;
  return +teethShadeOf(lin(hex).map((c) => Math.pow(c, 1 / 2.2))).toFixed(2) || 0;
}

/**
 * Today's painted strip (operator/garment.js: 20 teeth, 10 a row, his right first; STRIP_SLOTS) from a set:
 * missing (a strip tooth missing or a stump), gold (a gold crown), its shade (0..1), size (-1..1: the strip
 * teeth's mean size) and gap (0..1). A fang, tusk, filling, chip, tilt, wear and gum: not on the strip (T2's).
 */
export function stripOfSet(set) {
  const missing = [], gold = [];
  let sz = 0, n = 0;
  STRIP_SLOTS.forEach((i, k) => {
    const s = set.slots[i];
    if (s.state === 'missing' || s.state === 'stump') missing.push(k);
    else {
      if (s.state === 'gold') gold.push(k);
      sz += s.size;
      n++;
    }
  });
  return { missing, gold, shade: shadeOf(set.shade), size: n ? +clamp((sz / n - 1) / 0.4, -1, 1).toFixed(2) : 0, gap: +clamp(set.gap ?? 0, 0, 1).toFixed(2) };
}
