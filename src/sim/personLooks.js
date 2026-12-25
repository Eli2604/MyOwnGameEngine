/**
 * Every figure a different person (FEAT-291): a seed picks one of the rules' people (src/files/rules/personLooks.json:
 * `variants` of them, so figures share their heads' builds in a crowd) and that person's sex, head preset, face sliders,
 * ICT identity modes, hair style and colour, beard, skin, age, freckles, piercings and tattoos, by the rules' chances; make-up,
 * pimples and warts (FEAT-350, sim/faceMakeup.js drawMakeup); crooked, uneven and missing teeth and braces (FEAT-376, sim/teethVary.js drawTeeth).
 * Pure (no three.js): the figure's looks (operator/rig.js setLooks) and the body's preset (setBody) take it.
 *
 *   personOf(seed, rules)        → { variant, sex, body (FEAT-379: the female or the male body, sim/bodyDesign.js sexBody, its
 *                                fatness and muscle drawn in src/files/rules/bodySculpt.json person's ranges; the body hair's growth in bodyHair.json's), looks, life: { freckles } }
 *   personLooks(looks, rules)    a figure's looks with what they leave out filled by their seed's person (looks.person
 *                                true: his own choices win, each one fixed where he sets it)
 */
import RULES from '../files/rules/personLooks.json' with { type: 'json' };
import { SHAPE_FIELDS } from './headShape.js';
import { drawMakeup } from './faceMakeup.js';
import { drawTeeth } from './teethVary.js';
import { jewelModelOf, pickJewel } from './headJewellery.js';
import { crowdHands } from './handShape.js';
import { sexBody } from './bodyDesign.js';
import { setBodyHair, personGrowth } from './bodyHair.js';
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

/**
 * The person a seed picks: its variant (seedHash % variants), then everything from that variant's own random, so the
 * same seed is always the same person. sex 'woman' | 'man' (rules.sexes.woman their share; o.sex forces one).
 */
export function personOf(seed, rules = RULES, o = {}) {
  const variant = seedHash(seed) % Math.max(1, rules.variants | 0);
  const R = rng(variant * 2654435761 + 97);
  const sex = o.sex === 'woman' || o.sex === 'man' ? o.sex : R() < (rules.sexes?.woman ?? 0.5) ? 'woman' : 'man';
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
  const T = M.tattoos;
  if (T && R() < T.chance) looks.marks = [{ at: T.spots[Math.floor(R() * T.spots.length)], design: T.designs[Math.floor(R() * T.designs.length)], scale: within(R, [0.7, 1.2]) }];
  if (life.freckles) looks.freckles = life.freckles;
  // (FEAT-350: make-up and marks by sex and age, the freckles' density and size where he has them; a stream of its own)
  drawMakeup(rng(variant * 3266489917 + 8191), sex, age, face, rules.makeup, !!life.freckles);
  // (FEAT-379: her or his body, the fatness and muscle drawn in a stream of their own: the rest as before)
  const RB = rng(variant * 2654435761 + 65537), PB = SCULPT.person;
  let body = sexBody(woman ? 'female' : 'male', { fatness: within(RB, PB.fatness), muscle: within(RB, PB.muscle) });
  // (FEAT-379 stage 2: the body hair's growth by chance in src/files/rules/bodyHair.json person's range for the sex; its own stream)
  body = setBodyHair(body, personGrowth(rng(variant * 2246822519 + 3266489917), woman ? 'female' : 'male'));
  // (FEAT-376: crooked, uneven and missing teeth, braces for the young, by his age; a stream of its own, sim/teethVary.js)
  drawTeeth(rng(variant * 2246822519 + 131071), age, face, rules.teeth);
  // (FEAT-378: the hands by chance, src/files/rules/hands.json crowd: their type, nails and polish (their fat the body's); a stream of their own)
  const hands = crowdHands(rng(variant * 668265263 + 524287), sex);
  if (hands) looks.hands = hands;
  return { variant, sex, body, looks, life };
}

/**
 * A figure's looks with their seed's person filled in where they say nothing (looks.person true; anything else: the
 * looks as they are). His own face sliders lie over the person's; the seed his own (or his name).
 */
export function personLooks(L, rules = RULES) {
  if (!L?.person) return L;
  const P = personOf(L.seed ?? L.name ?? 0, rules, { sex: L.sex });
  const out = { ...P.looks, ...Object.fromEntries(Object.entries(L).filter(([, v]) => v != null)) };
  out.face = { ...P.looks.face, ...(L.face ?? {}) };
  out.sex = L.sex ?? P.sex;
  return out;
}
