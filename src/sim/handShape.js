/**
 * A figure's hands sculpted (FEAT-378, WP-HANDSCULPT): kept in the agent file, the anatomy with his body (body.hands), the styling
 * with his looks (looks.hands; WP-HANDSPLIT, below). Pure (no three.js);
 * the numbers are src/files/rules/hands.json. Drawn by operator/handSculpt.js (the mesh and the digit bones) and
 * operator/handShader.js, render/tslHand.js (the nails' polish, the bones, tendons and veins through the skin).
 *
 *   the hands (drawn: body.hands { fingers } and looks.hands { nails, polish } merged) = {
 *     fingers: { all | thumb | index | middle | ring | little | <digit id: indexL…>: { len, thick } },   (× the sculpt's; an id over
 *              its role over all: a role sets both hands, mirrored; an id one finger)
 *     nails: { len (m past the nail's end: 0 trimmed), shape: 'rounded' | 'square' | 'pointed' },
 *     polish: { colour '#rrggbb', gloss 0..1, nails: { <role | id | 'L' | 'R'>: { colour, gloss } | 'none' } },   (none: bare nails)
 *     fat: 0 lean .. 1 plump: the design's, never saved (WP-HANDLOD: the body's fat read as a hand's, handState's withBodyFat;
 *          an old save's own hand fat is dropped by bodyHands and looksHands)
 *   }
 *
 *   normalizeHands(h)          → the hands kept whole (in range), or null (nothing differs from the sculpt's)
 *   fingerOf(h, id)            → { len, thick } of a digit ('indexL'…) ({ 1, 1 }: the sculpt's)
 *   polishOf(h, id)            → { colour, gloss } on a digit's nail, or null (bare)
 *   shapeKey(h)                → the key of what changes the mesh ('' none): fingers, nails, fat (quantized: shared meshes)
 *   handFat(h, bodyFat)        → { fat 0..1, geo (the mesh inflated) }: the design's fat, else the body's read as a hand's
 *   withBodyFat(h, bodyFat)    → the design h with the body's fat (stepped, fat.fromBody.step) for its mesh (WP-HANDLOD)
 *   crowdHands(R, sex, rules)  → a crowd's hands by chance (R a seeded random), or null
 *   DIGIT_IDS                  the ten digits, right then left, thumb to little (the nails' slots 1..10)
 *
 * Body against looks (FEAT-378, WP-HANDSPLIT; the user 2026-12-30: "keep difference between body variations and look
 * variations"): the anatomy (the fingers; WP-HANDLOD, the user's answers 705, 706: no fat of the hand's own, the hand,
 * its knuckles', bones' and veins' relief following the body's fat, age and skin's stiffness) is kept with his body (body.hands, sim/body.js normalizeBody: it follows his build); the styling (nails, polish) in his
 * looks (looks.hands). A figure draws them merged (operator/handSculpt.js handState); an old save's anatomy in its looks
 * is moved to the body on load (ai/agents.js normalizeAgent).
 *
 *   HAND_ANATOMY, HAND_STYLING the keys of each ('fingers' | 'nails', 'polish')
 *   bodyHands(h)               → the anatomy of hands h alone (normalized), or null
 *   looksHands(h)              → the styling of hands h alone (normalized), or null
 *   splitHands(h)              → { body, looks }: hands h (an old save's looks.hands) split
 *   mergeHands(body, looks)    → the hands drawn (normalized, or null): the looks' own anatomy (an old save's, a lab's),
 *                                else the body's; the looks' styling
 *   handLod(rung, rules)       → { design, relief, skin }: at a figure's rung (0 close .. 3 crowd; none: near), his own hands'
 *                                design (the shaped mesh), the relief through the skin and the skin's fine relief (the
 *                                knuckles' wrinkles, the palm's lines, WP-HANDSKIN: the close rung) (hands.json lod)
 */
import RULES from '../files/rules/hands.json' with { type: 'json' };

export const HAND_RULES = RULES;
export const FINGERS = RULES.fingers;
export const NAIL_SHAPES = RULES.nails.shapes;
export const DIGIT_IDS = ['R', 'L'].flatMap((s) => FINGERS.map((f) => f + s));
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const r3 = (x) => +x.toFixed(3);
const HEX = /^#[0-9a-f]{6}$/i;
const roleOf = (id) => String(id).replace(/[LR]$/, '');
const sideOf = (id) => (/[LR]$/.test(id) ? id.slice(-1) : null);
const keyOk = (k) => k === 'all' || FINGERS.includes(k) || DIGIT_IDS.includes(k);

function oneFinger(f) {
  if (!f || typeof f !== 'object') return null;
  const o = {};
  if (Number.isFinite(f.len) && Math.abs(f.len - 1) > 1e-3) o.len = r3(clamp(f.len, RULES.len.min, RULES.len.max));
  if (Number.isFinite(f.thick) && Math.abs(f.thick - 1) > 1e-3) o.thick = r3(clamp(f.thick, RULES.thick.min, RULES.thick.max));
  return Object.keys(o).length ? o : null;
}
function onePolish(p) {
  if (p === 'none' || p === null) return 'none';
  if (!p || typeof p !== 'object' || !HEX.test(p.colour ?? '')) return undefined;
  return { colour: p.colour.toLowerCase(), gloss: r3(clamp(Number.isFinite(p.gloss) ? p.gloss : RULES.polish.gloss, 0, 1)) };
}

/** The hands kept whole: each value in its range, unknown keys dropped; null when nothing differs from the sculpt's. */
export function normalizeHands(h) {
  if (!h || typeof h !== 'object') return null;
  const o = {};
  const F = {};
  for (const [k, v] of Object.entries(h.fingers ?? {})) {
    if (!keyOk(k)) continue;
    const f = oneFinger(v);
    if (f) F[k] = f;
  }
  if (Object.keys(F).length) o.fingers = F;
  const N = {};
  if (Number.isFinite(h.nails?.len) && h.nails.len > 1e-5) N.len = +clamp(h.nails.len, RULES.nails.len.min, RULES.nails.len.max).toFixed(4);
  if (NAIL_SHAPES.includes(h.nails?.shape) && h.nails.shape !== RULES.nails.shape) N.shape = h.nails.shape;
  if (Object.keys(N).length) o.nails = N;
  if (h.polish && typeof h.polish === 'object') {
    const base = onePolish(h.polish);
    const P = base && base !== 'none' ? { ...base } : {};
    const per = {};
    for (const [k, v] of Object.entries(h.polish.nails ?? {})) {
      if (!(k === 'L' || k === 'R' || FINGERS.includes(k) || DIGIT_IDS.includes(k))) continue;
      const q = onePolish(v);
      if (q) per[k] = q;
    }
    if (Object.keys(per).length) P.nails = per;
    if (Object.keys(P).length) o.polish = P;
  }
  if (Number.isFinite(h.fat)) o.fat = r3(clamp(h.fat, RULES.fat.min, RULES.fat.max));
  return Object.keys(o).length ? o : null;
}

/* ---------------------------------------------------------------- body against looks (WP-HANDSPLIT) */
// (WP-HANDLOD: no 'fat': the hands follow the body's; an old save's hand fat is read without error and dropped)
export const HAND_ANATOMY = ['fingers'];
export const HAND_STYLING = ['nails', 'polish'];
const only = (h, keys) => {
  if (!h || typeof h !== 'object') return null;
  const o = {};
  for (const k of keys) if (h[k] !== undefined) o[k] = h[k];
  return normalizeHands(o);
};
/** The anatomy of hands h alone (the fingers; normalized), or null: the sculpt's. */
export const bodyHands = (h) => only(h, HAND_ANATOMY);
/** The styling of hands h alone (nails, polish; normalized), or null: none. */
export const looksHands = (h) => only(h, HAND_STYLING);
/** Hands h (an old save's looks.hands, a crowd's) split: { body: its anatomy | null, looks: its styling | null }. */
export const splitHands = (h) => ({ body: bodyHands(h), looks: looksHands(h) });
/**
 * The hands a figure draws: the anatomy his looks' own where they have any (an old save not loaded through normalizeAgent,
 * human.html's lab), else his body's (body.hands; operator/handSculpt.js handState: else his person's); the styling his
 * looks'. null: the sculpt's.
 */
export function mergeHands(body, looks) {
  const a = bodyHands(looks) ?? bodyHands(body), s = looksHands(looks);
  return a || s ? normalizeHands({ ...(s ?? {}), ...(a ?? {}) }) : null;
}
/** At a figure's rung (0 close, 1 near, 2 figure, 3 crowd; none: near): his own hands' design shaped, the relief through the skin (hands.json lod). */
export function handLod(rung, rules = RULES) {
  const L = rules.lod ?? {}, r = Number.isFinite(rung) ? rung : 1;
  return { design: r <= (L.design ?? 3), relief: r <= (L.relief ?? 3), skin: r <= (L.skin ?? 0) };
}

/** A digit's length and thickness × the sculpt's: its id's, else its role's, else all's. */
export function fingerOf(h, id) {
  const F = h?.fingers;
  const a = F?.all ?? {}, r = F?.[roleOf(id)] ?? {}, d = F?.[id] ?? {};
  return { len: d.len ?? r.len ?? a.len ?? 1, thick: d.thick ?? r.thick ?? a.thick ?? 1 };
}

/** The polish on a digit's nail (its id's, its role's, its hand's, else all's), or null: a bare nail. */
export function polishOf(h, id) {
  const P = h?.polish;
  if (!P) return null;
  const q = P.nails?.[id] ?? P.nails?.[roleOf(id)] ?? P.nails?.[sideOf(id)] ?? (P.colour ? P : null);
  return !q || q === 'none' ? null : { colour: q.colour, gloss: q.gloss ?? RULES.polish.gloss };
}

/**
 * The hand's fat: the design's (h.fat: set from the body's by withBodyFat; the mesh inflated or thinned), else the body's
 * fat (sim/bodyLayers.js fat.total) read as a hand's (fat.fromBody; WP-HANDLOD: the hands follow it, mesh and relief), else
 * neutral.
 */
export function handFat(h, bodyFat = null) {
  if (Number.isFinite(h?.fat)) return { fat: h.fat, geo: true };
  if (Number.isFinite(bodyFat)) {
    const { at, fat } = RULES.fat.fromBody;
    let v = fat[0];
    if (bodyFat >= at[at.length - 1]) v = fat[fat.length - 1];
    else for (let i = 0; i < at.length - 1; i++) if (bodyFat >= at[i] && bodyFat <= at[i + 1]) v = fat[i] + ((fat[i + 1] - fat[i]) * (bodyFat - at[i])) / (at[i + 1] - at[i]);
    return { fat: r3(clamp(v, 0, 1)), geo: true };
  }
  return { fat: RULES.fat.neutral, geo: false };
}
/**
 * The design h (the hands drawn, normalized or null) with the body's fat for its mesh (WP-HANDLOD, the user's answers 705,
 * 706: one fat across the whole human): the body's fat read as a hand's, in steps of fat.fromBody.step (few designs to
 * share), none when that is the sculpt's (neutral) or there is no body fat. The hand's fat is never saved: only drawn.
 */
export function withBodyFat(h, bodyFat = null, rules = RULES) {
  if (!Number.isFinite(bodyFat)) return h;
  const F = handFat(null, bodyFat), st = rules.fat.fromBody.step ?? 0.1;
  const q = r3(clamp(Math.round(F.fat / st) * st, rules.fat.min, rules.fat.max));
  if (Math.abs(q - rules.fat.neutral) < 1e-3) return h;
  return normalizeHands({ ...(h ?? {}), fat: q });
}

/** The key of what changes the hands' mesh: '' when it is the sculpt's (fingers 0.01, the nails 0.5 mm, the fat 0.05 apart share one). */
export function shapeKey(h) {
  if (!h) return '';
  const parts = [];
  for (const id of DIGIT_IDS) {
    const f = fingerOf(h, id);
    if (Math.abs(f.len - 1) > 0.004 || Math.abs(f.thick - 1) > 0.004) parts.push(`${id}${f.len.toFixed(2)}x${f.thick.toFixed(2)}`);
  }
  const nl = Math.round((h.nails?.len ?? 0) / 0.0005) * 0.0005;
  if (nl > 0) parts.push(`n${nl.toFixed(4)}${(h.nails?.shape ?? RULES.nails.shape)[0]}`);
  if (Number.isFinite(h.fat)) {
    const f = Math.round(h.fat / 0.05) * 0.05;
    if (Math.abs(f - RULES.fat.neutral) > 1e-3) parts.push(`f${f.toFixed(2)}`);
  }
  return parts.join('|');
}

/**
 * A crowd's hands by chance (sim/personLooks.js personOf: R its own seeded random): a type of the rules' by weight, polish by
 * sex's chance (a colour of the rules'), long nails with it by their chance; the fat left to the body's. null: the sculpt's.
 */
export function crowdHands(R, sex = 'man', rules = RULES) {
  const C = rules.crowd;
  if (!C?.types?.length) return null;
  let t = R() * C.types.reduce((a, x) => a + x.w, 0), T = C.types.at(-1);
  for (const x of C.types) if ((t -= x.w) <= 0) {
    T = x;
    break;
  }
  const h = { fingers: T.fingers ?? undefined };
  if (R() < (C.polish?.[sex] ?? 0)) {
    h.polish = { colour: rules.polish.colours[Math.floor(R() * rules.polish.colours.length)], gloss: rules.polish.gloss };
    if (C.longNails && R() < C.longNails.chance) h.nails = { len: C.longNails.len, shape: C.longNails.shape };
  }
  return normalizeHands(h);
}

/** The nails' uniform (operator/handShader.js uNl: per slot 1..10 its colour packed (1 + 0xRRGGBB, 0: bare) and gloss). */
export function nailUniform(h, out = new Float32Array(20)) {
  out.fill(0);
  DIGIT_IDS.forEach((id, i) => {
    const p = polishOf(h, id);
    if (!p) return;
    out[i * 2] = 1 + parseInt(p.colour.slice(1), 16);
    out[i * 2 + 1] = p.gloss;
  });
  return out;
}
