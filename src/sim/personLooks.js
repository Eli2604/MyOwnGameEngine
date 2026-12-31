/**
 * Every figure a different person (FEAT-291): a seed picks one of the rules' people (src/files/rules/personLooks.json:
 * `variants` of them, so figures share their heads' builds in a crowd) and that person's sex, head preset, face sliders,
 * ICT identity modes, hair style and colour, beard, skin, age, freckles, piercings and tattoos, by the rules' chances; make-up,
 * pimples and warts (FEAT-350, sim/faceMakeup.js drawMakeup); crooked, uneven and missing teeth and braces (FEAT-376, sim/teethVary.js drawTeeth).
 * Pure (no three.js): the figure's looks (operator/rig.js setLooks) and the body's preset (setBody) take it.
 *
 *   personOf(seed, rules)        → { variant, sex, body (FEAT-379: the female or the male body, sim/bodyDesign.js sexBody, its
 *                                fatness and muscle drawn in src/files/rules/bodySculpt.json person's ranges, his height and neck's
 *                                length too (FEAT-349); the body hair's growth in bodyHair.json's), build (those numbers), looks, life: { freckles } }
 *   classBody(sex, build)        the body a figure wears for that build: snapped to bodySculpt.json person.classes (shared)
 *   personBody(seed, sex)        a seed's person's class body (cached)
 *   agentBodyOf(e, looks)        the body an agent's figure wears when he has none of his own (render/enemies.js, render/people.js)
 *   personLooks(looks, rules)    a figure's looks with what they leave out filled by their seed's person (on by default since
 *                                WP-PERSON2; looks.person false: off; a number: that one of the rules' people; his own
 *                                choices win, each one fixed where he sets it)
 *   personOn(looks)              whether his looks take a person (any looks but person: false)
 *   looksSex(looks, rules)       the sex his own looks settle ('woman' | 'man') or undefined (his person's)
 *   bodySex(B)                   the sex a body of his own settles (its preset) or undefined
 *   personOfLooks(looks, rules)  the person his looks take (cached per variant and sex), or null when off
 *   (personLooks also gives a crowd person his bandages, FEAT-435: personLooks.json bandages, sim/bandages.js crowdBandages)
 *   (personOf also gives a crowd person a hair accessory now and then, FEAT-468: hairAccessories.json crowd)
 */
import RULES from '../files/rules/personLooks.json' with { type: 'json' };
import { SHAPE_FIELDS } from './headShape.js';
import { drawMakeup, pickInRegions } from './faceMakeup.js';
import { normalizeFaceScars, normalizeFaceMoles } from './faceScars.js';
import { drawTeeth } from './teethVary.js';
import { jewelModelOf, pickJewel, JEWEL_KINDS } from './headJewellery.js';
import { HAIR_ACC } from './hairAccessories.js';
import { yearsOf } from './ageYears.js';
import { crowdHands, splitHands } from './handShape.js';
import { crowdBandages } from './bandages.js';
import { handsOnly, withHands } from './body.js';
import { sexBody } from './bodyDesign.js';
import { setBodyHair, personGrowth } from './bodyHair.js';
import { crowdZones } from './crowdHair.js';
import SCULPT from '../files/rules/bodySculpt.json' with { type: 'json' };

export const PERSON_RULES = RULES;

/** A string or number seed → 32 bits (FNV-1a). */
export function seedHash(s) {
  let h = 2166136261;
  for (const ch of String(s ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}
/** mulberry32: a small seeded random in [0, 1). */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** One key of a { key: weight } table by its weight. */
function pick(R, table) {
  const E = Object.entries(table ?? {}).filter(([, w]) => w > 0);
  let t = R() * E.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of E) if ((t -= w) <= 0) return k;
  return E.at(-1)?.[0] ?? null;
}
const within = (R, [a, b]) => +(a + (b - a) * R()).toFixed(3);
/** A normal draw (Box–Muller). */
const gauss = (R) => Math.sqrt(-2 * Math.log(Math.max(1e-9, R()))) * Math.cos(2 * Math.PI * R());

/** The head's region sliders (sim/headShape.js) and the teeth's shade (by his age) into face. → face. */
function shapeOf(R, sex, age, face, S) {
  if (!S) return face;
  for (const [k, range] of Object.entries({ ...S.sliders, ...(S[sex] ?? {}) })) {
    const F = SHAPE_FIELDS[k];
    if (!F) continue;
    const v = Math.max(F.min, Math.min(F.max, within(R, range)));
    if (Math.abs(v) > 0.02) face[k] = +v.toFixed(2);
  }
  const T = S.teeth;
  if (T) face.teethShade = +Math.max(T.range[0], Math.min(T.range[1], T.base + T.age * age + T.sd * gauss(R))).toFixed(2);
  return face;
}

/** How many of [min, max] (integers, evenly). */
const count = (R, [a, b]) => a + Math.floor(R() * (b - a + 1));
/**
 * (WP-PERSON2) moles and old scars on his face by the rules (personLooks.json marks.moles, marks.scars): their places in the rules'
 * regions, sizes, darkness and raise, the scars' length, width, turn and age; into face.moles, face.scars (sim/faceScars.js).
 */
function skinMarks(R, sex, age, face, M) {
  const O = M.moles, S = M.scars;
  if (O && R() < O.chance) {
    const list = [];
    for (let i = count(R, O.count); i > 0; i--) {
      const p = pickInRegions(R, O.regions);
      if (p) list.push({ x: p[0], y: p[1], r: within(R, O.r), dark: within(R, O.dark), raise: R() < O.raised ? within(R, O.raise) : 0 });
    }
    const m = normalizeFaceMoles(list);
    if (m) face.moles = m;
  }
  const C = S?.[sex];
  if (C && R() < C.chance + (C.rise ?? 0) * age) {
    const list = [];
    for (let i = count(R, S.count); i > 0; i--) {
      const p = pickInRegions(R, S.regions);
      if (p) list.push({ x: p[0], y: p[1], len: within(R, S.len), w: within(R, S.w), rot: within(R, S.rot), age: within(R, S.age) });
    }
    const s = normalizeFaceScars(list);
    if (s) face.scars = s;
  }
}
/**
 * (WP-PERSON2) the scalp's stubble for his hair style (personLooks.json scalp: none shaved, short cut close), by chance × (1 −
 * fall × his age): the scalp's groom region { len, dens } (sim/groom.js), or null (his style's own).
 */
function scalpStubble(R, sex, age, hair, rules) {
  const S = rules?.[sex]?.[hair];
  if (!S || !(R() < S.chance * (1 - (S.fall ?? 0) * age))) return null;
  return { len: +within(R, S.len).toFixed(4), dens: +within(R, S.dens).toFixed(2) };
}

/**
 * The person a seed picks: its variant (seedHash % variants), then everything from that variant's own random, so the
 * same seed is always the same person. sex 'woman' | 'man' (rules.sexes.woman their share; o.sex forces one).
 */
export function personOf(seed, rules = RULES, o = {}) {
  const N = Math.max(1, rules.variants | 0);
  // (o.variant: that one of the people, by hand: the Agent tab's Looks · Head, looks.person a number)
  const variant = Number.isInteger(o.variant) ? ((o.variant % N) + N) % N : seedHash(seed) % N;
  const R = rng(variant * 2654435761 + 97);
  // (the draw made whether or not the sex is forced, WP-PERSON2: a forced sex its draw's person, the rest the same)
  const s0 = R();
  const sex = o.sex === 'woman' || o.sex === 'man' ? o.sex : s0 < (rules.sexes?.woman ?? 0.5) ? 'woman' : 'man';
  R(); // (the rest drawn the same whichever sex was forced)
  const woman = sex === 'woman';
  const face = { head: pick(R, rules.heads?.[sex]) };
  for (const [k, range] of Object.entries(rules.sliders ?? {})) {
    const v = within(R, (woman && rules.womanSliders?.[k]) || range);
    if (Math.abs(v) > 0.02) face[k] = v;
  }
  const I = rules.identity ?? { modes: 0, sd: 0 };
  face.ident = Array.from({ length: I.modes | 0 }, () => +(Math.max(-2, Math.min(2, gauss(R))) * I.sd).toFixed(3));
  if (woman) face.fem = 1;
  const age = within(R, rules.age ?? [0.2, 0.7]);
  const looks = {
    seed: 'person' + variant,
    skin: pick(R, rules.skins),
    hair: pick(R, rules.hair?.[sex]),
    hairColour: pick(R, rules.colours),
    beard: woman ? 'clean' : pick(R, rules.beard),
    age,
    face,
  };
  // (an old man more often bald)
  if (!woman && looks.hair === 'short' && age > 0.7 && R() < 0.35) looks.hair = 'none';
  // (FEAT-349: the head's region sliders and his teeth's shade, by age; a stream of their own, the rest drawn as before)
  shapeOf(rng(variant * 2246822519 + 4099), sex, age, face, rules.shape);
  const M = rules.marks ?? {}, life = { freckles: 0 };
  if (M.freckles && R() < M.freckles.chance) life.freckles = within(R, M.freckles.amount);
  const P = M.piercings?.[sex];
  if (P && R() < P.chance) {
    const k = P.kinds[Math.floor(R() * P.kinds.length)];
    // (FEAT-368: a model of the head jewellery library for the kind, src/files/rules/headJewellery.json crowd; a stream of its
    // own, the rest drawn as before; a kind the library has none of: the old kind's object)
    looks.jewellery = [pickJewel(rng(variant * 2654435761 + 16411), k) ?? k];
  }
  // (FEAT-368, the user's addition: rings, necklaces, bracelets and arm bands, each kind by its chance for his sex, its model by
  // the library's crowd weights, at one of the rules' points where the model fits them; a stream of its own, the rest as before)
  const J = M.jewellery?.[sex];
  if (J) {
    const RJ = rng(variant * 2654435761 + 32771);
    for (const [kind, chance] of Object.entries(J)) {
      if (!(RJ() < chance)) continue;
      const id = pickJewel(RJ, kind);
      if (!id) continue;
      const at = M.jewellery.at?.[kind], p = at?.length ? at[Math.floor(RJ() * at.length)] : null, own = jewelModelOf(id).at;
      looks.jewellery = [...(looks.jewellery ?? []), p && !own.includes(p) && own.some((q) => at.includes(q)) ? `${id}@${p}` : id];
    }
  }
  // (FEAT-468, WP-PEOPLEREAL, the user's 873: a hair accessory now and then, src/files/rules/hairAccessories.json crowd: each
  // kind by its chance for the sex and his years, only on a hair style it fits (a tie on a tied one); its model by the library's
  // crowd weights, at one of the kind's points where it has them; one on the crown at most; a stream of its own)
  const HA = HAIR_ACC.crowd?.[sex];
  if (HA) {
    const RA = rng(variant * 2654435761 + 262139), yrs = yearsOf(age), used = new Set();
    for (const [kind, C] of Object.entries(HA)) {
      if (kind === '_') continue;
      // (each kind's draws taken whether or not it is worn: the others the same)
      const u = RA(), pm = RA(), pp = RA();
      if (!C?.hair?.includes(looks.hair) || !(u < (C.chance ?? 0))) continue;
      if (Array.isArray(C.years) && (yrs < C.years[0] || yrs > C.years[1])) continue;
      const id = pickJewel(() => pm, kind);
      if (!id) continue;
      const pts = JEWEL_KINDS[kind]?.points, own = jewelModelOf(id).at ?? [];
      const pt = pts?.length ? pts[Math.floor(pp * pts.length)] : null;
      const at = pt ? [pt] : own;
      if (at.some((q) => used.has(q))) continue;
      at.forEach((q) => used.add(q));
      looks.jewellery = [...(looks.jewellery ?? []), pt && !own.includes(pt) ? `${id}@${pt}` : id];
    }
  }
  const T = M.tattoos;
  if (T && R() < T.chance) looks.marks = [{ at: T.spots[Math.floor(R() * T.spots.length)], design: T.designs[Math.floor(R() * T.designs.length)], scale: within(R, [0.7, 1.2]) }];
  if (life.freckles) looks.freckles = life.freckles;
  // (FEAT-350: make-up and marks by sex and age, the freckles' density and size where he has them; a stream of its own)
  drawMakeup(rng(variant * 3266489917 + 8191), sex, age, face, rules.makeup, !!life.freckles);
  // (FEAT-379: her or his body, the fatness and muscle drawn in a stream of their own: the rest as before)
  const RB = rng(variant * 2654435761 + 65537), PB = SCULPT.person;
  const build = { fatness: within(RB, PB.fatness), muscle: within(RB, PB.muscle) };
  // (FEAT-349 WP-PERSONBODY: his height and his neck's length, bodySculpt.json person's ranges; a stream of their own)
  const RH = rng(variant * 668265263 + 262147);
  build.height = PB.height ? within(RH, PB.height) : 1;
  build.neck = PB.neck ? within(RH, PB.neck) : 1;
  let body = sexBody(woman ? 'female' : 'male', build);
  // (FEAT-379 stage 2: the body hair's growth by chance in src/files/rules/bodyHair.json person's range for the sex; its own stream)
  build.hair = personGrowth(rng(variant * 2246822519 + 3266489917), woman ? 'female' : 'male');
  body = setBodyHair(body, build.hair);
  // (FEAT-376: crooked, uneven and missing teeth, braces for the young, by his age; a stream of its own, sim/teethVary.js)
  drawTeeth(rng(variant * 2246822519 + 131071), age, face, rules.teeth);
  // (FEAT-378: the hands by chance, src/files/rules/hands.json crowd: their type, nails and polish (their fat the body's); a stream of their own.
  // WP-HANDSPLIT: the type (the fingers' anatomy) with the body (build.hands, body.hands), the nails and polish with the looks)
  const hands = splitHands(crowdHands(rng(variant * 668265263 + 524287), sex));
  if (hands.looks) looks.hands = hands.looks;
  if (hands.body) (build.hands = hands.body), (body = withHands(body, hands.body));
  // (WP-PERSON2: moles and old scars on his face, each a stream of its own, after the rest)
  skinMarks(rng(variant * 3266489917 + 1048573), sex, age, face, M);
  // (WP-PERSON2: the scalp's stubble, shaved or cut close by his hair style; a stream of its own)
  const scalp = scalpStubble(rng(variant * 2654435761 + 2097143), sex, age, looks.hair, rules.scalp);
  if (scalp) looks.groom = { v: 1, regions: { scalp } };
  // (WP-CROWDHAIR: his face and body hair as the presets' references (src/files/rules/crowdHair.json draw), the masks shared by
  // everyone who has them; a stream of its own, the rest as before)
  const zones = crowdZones(rng(variant * 668265263 + 4194301), sex, looks.beard, age);
  if (zones) looks.groom = { ...(looks.groom ?? { v: 1 }), zones };
  // (WP-MOUSTACHE, FEAT-513: a moustache's style (rules.moustache by weight; plain: the old moustache, nothing added); a stream of its own)
  if (looks.beard === 'moustache' && rules.moustache) {
    const mo = pick(rng(variant * 2654435761 + 8388593), rules.moustache);
    if (mo && mo !== 'plain') looks.moustache = mo;
  }
  return { variant, sex, body, build, looks, life };
}

/** (personBody's: the class bodies made, shared by every figure of the class; the agents' seeds' bodies) */
const CLASS_BODIES = new Map(), SEED_BODIES = new Map();
const nearest = (v, list) => (list?.length ? list.reduce((a, b) => (Math.abs(b - v) < Math.abs(a - v) ? b : a)) : v);
/**
 * The body a figure drawn for him wears (FEAT-349 WP-PERSONBODY): his person's build (personOf: fatness, muscle, height,
 * neck) each snapped to the nearest of src/files/rules/bodySculpt.json person.classes, his body hair's growth his own; the
 * same object for the same class (a figure's setBody runs once, a crowd shares a few bakes and fits). sex 'man' | 'woman'.
 */
export function classBody(sex, build) {
  const C = SCULPT.person.classes ?? {};
  const s = { fatness: nearest(build.fatness, C.fatness), muscle: nearest(build.muscle, C.muscle), height: nearest(build.height ?? 1, C.height), neck: nearest(build.neck ?? 1, C.neck) };
  // (WP-HANDSPLIT: his hands' anatomy, build.hands, on it: a few types, hands.json crowd)
  const key = [sex, s.fatness, s.muscle, s.height, s.neck, build.hair ?? '', build.hands ? JSON.stringify(build.hands) : ''].join('|');
  let B = CLASS_BODIES.get(key);
  if (!B) CLASS_BODIES.set(key, (B = withHands(setBodyHair(sexBody(sex === 'woman' ? 'female' : 'male', s), build.hair ?? null), build.hands)));
  return B;
}
/**
 * An agent's body by his seed (his looks' seed, else his id or name: the face's) and sex (none: a man, as every figure
 * without a body of his own was drawn): his person's (personOf) class body (classBody). Cached per seed and sex. null: no seed.
 */
export function personBody(seed, sex = 'man', rules = RULES) {
  if (seed == null || seed === '') return null;
  sex = sex === 'woman' ? 'woman' : 'man';
  const k = sex + '|' + seed;
  let B = SEED_BODIES.get(k);
  if (B === undefined) {
    if (SEED_BODIES.size > 4096) SEED_BODIES.clear();
    const P = personOf(seed, rules, { sex });
    SEED_BODIES.set(k, (B = classBody(sex, P.build)));
  }
  return B;
}
/**
 * The body a figure drawn for an agent wears when he has none of his own (e: the world's record; L: the looks he is drawn
 * with): his person's class body (classBody; WP-PERSON2: any looks but person false, his person's sex unless his looks settle
 * it, sim/personLooks.js looksSex); no looks or person false: his seed's man's body, a woman's where his looks say so (face.fem
 * or the female head; looks.sex). null: no seed.
 */
export function agentBodyOf(e, L = null) {
  const seed = L?.seed ?? e?.id ?? e?.name ?? L?.name;
  if (seed == null) return null;
  const f = L?.face;
  // (WP-PERSON2: his person's sex unless his looks settle it, looks.person false the old way: a man unless they say a woman)
  // (his person's own build: looks.person a number, that person's)
  if (personOn(L)) {
    const P = personOfLooks({ ...L, seed });
    return classBody(P.sex, P.build);
  }
  return personBody(seed, L?.sex === 'woman' || f?.fem > 0 || f?.head === 'female' ? 'woman' : 'man');
}

/** Whether his looks take a person (WP-PERSON2: on by default; looks.person false off). No looks at all: none. */
export const personOn = (L) => !!L && typeof L === 'object' && L.person !== false;
/**
 * The sex his own looks settle (WP-PERSON2): looks.sex; a woman's head (rules.heads.woman) or face.fem a woman; a man's head
 * (rules.heads.man) or a beard other than clean (rules.beard; hair 'beard') a man; else undefined (his person's draw).
 */
export function looksSex(L, rules = RULES) {
  if (L?.sex === 'woman' || L?.sex === 'man') return L.sex;
  const f = L?.face, h = f?.head;
  if (f?.fem > 0 || (h && rules.heads?.woman?.[h] != null)) return 'woman';
  if (h && rules.heads?.man?.[h] != null) return 'man';
  const b = L?.beard;
  if (L?.hair === 'beard' || b === true || (typeof b === 'string' && b !== 'clean' && rules.beard?.[b] != null)) return 'man';
  return undefined;
}
/** The sex a body of his own settles (sim/bodyDesign.js: the woman's preset a woman), or undefined (none). */
export const bodySex = (B) => (B && typeof B === 'object' && !handsOnly(B) ? (B.preset === 'woman' ? 'woman' : 'man') : undefined);
const PEOPLE = new Map();
/**
 * The person his looks take (personOf; looks.person a number: that variant; his seed, else his name), the sex his looks settle
 * (looksSex). Cached per variant and sex for the rules' own (a crowd's setLooks each time). null: off (personOn).
 */
export function personOfLooks(L, rules = RULES) {
  if (!personOn(L)) return null;
  const sex = looksSex(L, rules), seed = L.seed ?? L.name ?? 0;
  const N = Math.max(1, rules.variants | 0);
  const variant = Number.isInteger(L.person) ? ((L.person % N) + N) % N : seedHash(seed) % N;
  if (rules !== RULES) return personOf(seed, rules, { sex, variant });
  const k = variant + '|' + (sex ?? '');
  let P = PEOPLE.get(k);
  if (!P) PEOPLE.set(k, (P = personOf(seed, rules, { sex, variant })));
  return P;
}

/**
 * A figure's looks with their seed's person filled in where they say nothing (WP-PERSON2: any looks but person: false, and
 * looks.person a number: that one of the people; FEAT-291 had it opt-in). His own face sliders (and scars, moles) lie over
 * the person's; the seed his own (or his name); the sex his looks settle (looksSex), else his person's.
 */
export function personLooks(L, rules = RULES) {
  const P = personOfLooks(L, rules);
  if (!P) return L;
  const out = { ...P.looks, ...Object.fromEntries(Object.entries(L).filter(([, v]) => v != null)) };
  out.face = { ...P.looks.face, ...(L.face ?? {}) };
  out.sex = looksSex(L, rules) ?? P.sex;
  // (WP-CROWDHAIR: the groom his person's, not one of his own: its zones are the crowd's, cut by the tier: sim/crowdHair.js)
  if (L.groom == null && P.looks.groom?.zones) out.personGroom = true;
  // (FEAT-435: a share of the crowd wounded and bandaged by the rules' bandages block (his looks' wounded: a preset or a
  // share; none: the default, nobody), by his own seed, not his person's; his own bandages (even none: []) win)
  if (L.bandages === undefined) {
    const b = crowdBandages(L.seed ?? L.name ?? 0, L.wounded, rules.bandages);
    if (b) out.bandages = b;
  }
  return out;
}
