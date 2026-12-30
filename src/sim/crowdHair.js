/**
 * The crowd's face and body hair (WP-CROWDHAIR, round 328, FEAT-419; docs/engine/people/hair-and-faces.md "The crowd's face
 * and body hair"). Pure (no three.js): the numbers in src/files/rules/crowdHair.json.
 *
 *  - **Drawn by reference** (`crowdZones`): a person of the crowd gets his face and body hair as the presets' references
 *    (sim/hairMask.js: { base, preset, amt }, a face zone of his own with the preset's properties): the preset's mask is made
 *    once and shared by everyone who has it (presetMask, RefMask), never a copy a person. sim/personLooks.js personOf draws them
 *    on a stream of their own; personLooks marks looks whose groom is the person's (`personGroom`).
 *  - **By quality tier** (`crowdHairClass`, `crowdHairLooks`): render/quality.js TIER_SECTIONS.crowdHair (crowdHair.json tiers)
 *    says which share of the crowd draws them as cards, as paint only, or not at all (the tint his beard style and his body
 *    hair's amounts give); by a hash of his own seed, so the same people keep them as the camera moves.
 *  - **By distance** (`chartShown`, `cardsShown`): the detail rises as the camera closes in: past paintNear his skin reads the
 *    shared default chart; his zones' cards only within cardsNear (and at the close rung the figure ladder gives).
 *
 *   CROWD_HAIR                          the rules
 *   crowdZones(R, sex, beard, age, rules) → { zoneName: { base, preset, amt, …props } } or null (R: a random in [0, 1))
 *   crowdHairClass(seed, T)             → 'cards' | 'painted' | 'tint' (T: a tier's row)
 *   crowdHairLooks(L, T)                → L with the crowd's zones cut to his class (a new object), crowdHair his class
 *   chartShown(cls, d, T)               → whether his own body chart is bound at d m
 *   cardsShown(cls, d, T)               → whether his zones' cards are drawn at d m
 */
import RULES from '../files/rules/crowdHair.json' with { type: 'json' };
import { HAIR_PRESETS, HAIR_MASK } from './hairMask.js';

export const CROWD_HAIR = RULES;
export const CROWD_CLASSES = ['cards', 'painted', 'tint'];

/** One key of a { key: weight } table by its weight (null when none). */
function pick(R, table) {
  const E = Object.entries(table ?? {}).filter(([k, w]) => w > 0 && HAIR_PRESETS[k]);
  if (!E.length) return null;
  let t = R() * E.reduce((a, [, w]) => a + w, 0);
  for (const [k, w] of E) if ((t -= w) <= 0) return k;
  return E.at(-1)[0];
}
const within = (R, [a, b]) => a + (b - a) * R();
// (on hairMask.json ref.amtStep's steps: people with the same preset and step share one mask and one chart)
const amtOf = (x, s = HAIR_MASK.ref.amtStep) => +Math.max(s, Math.min(1, Math.round(x / s) * s)).toFixed(3);
/** A preset's reference as a zone: a face zone of his own takes the preset's properties (a new zone from a preset does). */
function refZone(name, amt) {
  const P = HAIR_PRESETS[name];
  return { base: P.base, preset: name, amt: amtOf(amt), ...(P.props ?? {}) };
}

/**
 * A crowd person's face and body hair (crowdHair.json draw for his sex): R his own stream, beard his beard style, age 0..1.
 * → zones by name (each a preset's reference), or null.
 */
export function crowdZones(R, sex = 'man', beard = 'clean', age = 0.4, rules = RULES) {
  const D = rules.draw?.[sex === 'woman' ? 'woman' : 'man'];
  if (!D) return null;
  const Z = {};
  // (the draws made whether or not each is taken: the body's the same whatever the face drew)
  const fu = R(), fp = R(), fa = R();
  if (D.face && fu < D.face.chance) {
    const name = pick(() => fp, D.face.byBeard?.[beard] ?? D.face.byBeard?.clean);
    if (name) Z[HAIR_PRESETS[name].zone] = refZone(name, within(() => fa, D.face.amt ?? [1, 1]));
  }
  const B = D.body;
  if (B && R() < B.chance) {
    const n = 1 + Math.floor(R() * Math.max(1, B.most | 0));
    for (let k = 0; k < n; k++) {
      const name = pick(R, B.presets), a = within(R, B.amt ?? [1, 1]) + (B.ageAmt ?? 0) * age;
      if (!name) continue;
      const zone = HAIR_PRESETS[name].zone;
      if (Z[zone]) continue;
      Z[zone] = refZone(name, a);
    }
  }
  return Object.keys(Z).length ? Z : null;
}

/** A seed's share in [0, 1) (FNV-1a, then mixed): the same person always the same class at a tier. */
function shareOf(seed) {
  let h = 2166136261;
  for (const ch of String(seed ?? '')) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
/** His class at a tier (T: crowdHair.json tiers' row): cards, painted or tint, by his seed's share. No tier: cards. */
export function crowdHairClass(seed, T) {
  if (!T) return 'cards';
  const u = shareOf(seed);
  return u < (T.cards ?? 0) ? 'cards' : u < Math.max(T.cards ?? 0, T.painted ?? 0) ? 'painted' : 'tint';
}

/**
 * His looks with the crowd's zones cut to his class (only when his groom is his person's: looks.personGroom; a groom of his
 * own is left whole): tint drops them (the groom's other fields kept), cards and painted keep them and say so (crowdHair).
 * A new object where anything changes; L itself otherwise.
 */
export function crowdHairLooks(L, T) {
  if (!L?.personGroom || !L.groom?.zones) return L;
  const cls = crowdHairClass(L.seed ?? L.name ?? 0, T);
  if (cls !== 'tint') return { ...L, crowdHair: cls };
  const { zones, ...rest } = L.groom;
  const groom = Object.keys(rest).some((k) => k !== 'v') ? rest : undefined;
  const out = { ...L, crowdHair: 'tint' };
  if (groom) out.groom = groom;
  else delete out.groom;
  return out;
}
/** Whether his own body chart is bound at d m (a crowd person's: his class and the tier's paintNear; anyone else: yes). */
export const chartShown = (cls, d, T) => !cls || (cls !== 'tint' && !!T && (d ?? 0) <= (T.paintNear ?? 0));
/** Whether his zones' cards are drawn at d m (a crowd person's: cards class within the tier's cardsNear; anyone else: yes). */
export const cardsShown = (cls, d, T) => !cls || (cls === 'cards' && !!T && (d ?? 0) <= (T.cardsNear ?? 0));
