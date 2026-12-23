/**
 * What the spell hall's magician casts each spell at (PLAN3 DW): the Magic branch's nodes read from
 * the skill tree (ai/skills.js DISCIPLINES.magic: a node added later is in the film by itself, cast
 * by the default rule until it gets one of its own), and a rule per spell:
 *
 *   target   where he aims (a name of TARGETS, or [x, y, z]); r: his circle (PLAN3 DF: aimed at a
 *            place with a radius); self: round himself; dir: a way (the storm wind); to: the day spell's hour
 *   tk       telekinesis: what he takes hold of (a body, a man), throwAt: where it is thrown, hold: s first
 *   prep     what is set up before the cast (in the film: the action { act: 'spell', op: 'prep' }, spellFilm.js SPELL_OPS):
 *            overcast (a grey sky for the clear sky), zoneFirst (a zone to dispel), walkBrutes (men
 *            crossing the zone), circleApprentices (his team walking round him), toss (things thrown up)
 *   then     a second act after the cast: throw (what he holds, at throwAt), toss (the loose things thrown up)
 *   prepAt / castAt / after   when: its setup and the cast (s into the beat), the second act (s after the cast)
 *   watch    s to watch it after the cast (a zone: as long as it lasts, and its end)
 *   shot     how it is filmed: 'target' (over his shoulder at it, then on it), 'sky' (the weather), 'self'
 *
 *   magicNodes()    [{ id, label, tier, requires }] in the tree's order
 *   ruleOf(spell)   its rule (the default for a spell with none)
 */
import { DISCIPLINES } from '../ai/skills.js';
import { ZONE_SPELLS, FADE_IN, FADE_OUT } from '../ai/zoneMagic.js';
import { WEATHER_RAMP } from '../ai/weatherMagic.js';
import { SPELLS, CAST_T } from '../ai/magic.js';
import SPELL_FILE from '../../public/examples/scenes/spellHall/spellHall.scene.json' with { type: 'json' };

/**
 * Where everything stands in the spell hall (x, z; its scene file's `spellHall`: PLAN3 HE, FEAT-205 (e)(4)): the court's
 * paving's top (ground), the magician's mark and his yaw, his apprentices, the walls of four materials, the house and its
 * door, the pond, the dummies, the brutes, the dog, the brazier, the wood pile, the props to lift, the crates, the trees;
 * cast: the cast's names (scriptable by name: cinema/filmScript.js agentNamed). y is found on the ground (spellDirector.js floorAt).
 */
export const HALL = SPELL_FILE.scene.spellHall;

/** The pass-through's power in the hall (× its time: 14 s × (0.6 + 0.8 × 0.3) × 0.6 ≈ 7 s of the world's; the beat 20 s after the cast, for a world running behind the film's clock). */
export const PASS_POWER = 0.6;
/** The magician's share of the Magic branch for his zones' size and length (ai/zoneMagic.js: × 0.7 + 0.6 s, × 0.6 + 0.8 s). */
export const MAGIC_SKILL = 0.3;

/** The Magic branch's nodes, in the tree's order. */
export function magicNodes() {
  return Object.entries(DISCIPLINES.magic?.nodes ?? {}).map(([id, N]) => ({ id, label: N.label, tier: N.tier, requires: N.requires ?? [], acts: N.acts ?? [] }));
}

const H = HALL;
const mid = (pts) => [pts.reduce((a, p) => a + p[0], 0) / pts.length, pts.reduce((a, p) => a + p[1], 0) / pts.length];

/** The targets by name: a place (at: x, z; up: m over its ground), a man of the cast, a body (furniture kind), men (their middle). */
export const TARGETS = {
  brazier: { at: H.brazier, up: 1.1 },
  dummy: { at: H.dummies[0], up: 1.25 },
  ward: { at: [23.5, 20], up: 0 },
  blinkTo: { at: [18, 11], up: 0 },
  circle: { at: [18, 18.2], up: 0 },
  woodWall: { at: [H.walls.wood[0], H.walls.wood[1] + 0.3], up: 1.3 },
  pond: { at: H.pond, up: 2.6 },
  chair: { body: 'chair' },
  brute1: { man: 'brute1', up: 1.1 },
  brutes: { men: ['brute1', 'brute2', 'brute3'], up: 1 },
  props: { at: mid([H.props.vase, H.props.pot, H.props.sideTable]), up: 1.2 },
  crates: { at: H.crates, up: 0.5 },
  well: { at: [25.5, 20], up: 1 },
  pushFrom: { at: [31, 21.5], up: 1 },
  door: { at: H.door, up: 1.2 },
  // (the stone wall's south face, chest high: the pass-through spell's doorway)
  stoneWall: { at: [H.walls.stone[0], H.walls.stone[1] + 0.27], up: 1.2 },
};

/** How long a zone spell of his lasts (its fade in, its time at his skill, its fade out). */
export const zoneLife = (spell) => (ZONE_SPELLS[spell] ? FADE_IN + (ZONE_SPELLS[spell].dur ?? 0) * (0.6 + 0.8 * MAGIC_SKILL) + FADE_OUT : 0);

const CAST_AT = 2.2;
const zone = (spell, o = {}) => ({ target: 'brutes', castAt: CAST_AT, watch: Math.max(8, zoneLife(spell) + 1.5), shot: 'target', ...o });
const sky = (o = {}) => ({ castAt: 2.5, watch: CAST_T.weather + WEATHER_RAMP + 4, shot: 'sky', ...o });

export const SPELL_RULES = {
  gust: { target: 'brazier', r: 1.5, castAt: CAST_AT, watch: 5, shot: 'target' },
  fireBolt: { target: 'dummy', r: 0.8, castAt: CAST_AT, watch: 9, shot: 'target' },
  ward: { target: 'ward', r: 2.5, castAt: CAST_AT, watch: 11, shot: 'target' },
  telekinesis: { tk: 'chair', throwAt: 'woodWall', castAt: CAST_AT, then: 'throw', after: 2.6, watch: 6, shot: 'target' },
  blink: { target: 'blinkTo', castAt: CAST_AT, watch: 4, shot: 'self' },
  invisibility: { target: 'circle', r: 2.5, castAt: CAST_AT, watch: SPELLS.invisibility.dur + 2, shot: 'self' },
  // (from in front of the stone wall: the doorway made fluid, he walks through it and back, a round and a stone
  // through it from the court, then it sets: sim/passThrough.js; spellFilm.js PASS_ACTS)
  passThrough: { target: 'stoneWall', from: [6, 7.6], castAt: CAST_AT, then: 'walkThrough', after: 1.2, also: [{ after: 6.6, then: 'shootThrough' }, { after: 7.6, then: 'throwThrough' }], power: PASS_POWER, watch: 20, shot: 'wall' },
  // (the spell book's: the crates pulled into the book and gone; the brutes pushed away; a shield round him)
  bookPull: { target: 'crates', castAt: CAST_AT, watch: 6, shot: 'target' },
  forcePush: { target: 'brutes', castAt: CAST_AT, watch: 5, shot: 'target' },
  shield: { target: null, self: true, castAt: CAST_AT, watch: 8, shot: 'self' },
  telekinesisPerson: { tk: 'brute1', throwAt: 'pond', castAt: CAST_AT, then: 'throw', after: 2.2, watch: 7, shot: 'target' },
  windStorm: sky({ dir: [1, 0, 0] }),
  fogCall: sky(),
  clearSky: sky({ prep: 'overcast', prepAt: 0 }),
  rainCall: sky(),
  // (longer: the snow seen lying, building on the court)
  snowCall: sky({ watch: CAST_T.weather + WEATHER_RAMP + 16 }),
  hailCall: sky(),
  timeShift: sky({ to: 'dusk' }),
  dispel: { target: 'brutes', prep: 'zoneFirst', prepAt: 0.6, castAt: 4.2, watch: 4, shot: 'target' },
  weightless: zone('weightless', { prep: 'walkBrutes', prepAt: 0.8 }),
  light: zone('light', { target: 'props', then: 'toss', after: 0.9 }),
  heavy: zone('heavy', { prep: 'walkBrutes', prepAt: 0.8 }),
  lift: zone('lift', { lookUp: 3 }),
  well: zone('well', { target: 'well' }),
  push: zone('push', { target: 'pushFrom' }),
  slow: zone('slow', { prep: 'walkBrutes', prepAt: 0.4 }),
  haste: zone('haste', { target: null, self: true, prep: 'circleApprentices', prepAt: 0.4, shot: 'self' }),
  stasis: zone('stasis', { target: 'props', then: 'toss', after: 0.5 }),
};
/** A spell with no rule of its own (one added to the tree later): at the brutes, watched 10 s (a zone: as long as it lasts). */
export const DEFAULT_RULE = { target: 'brutes', castAt: CAST_AT, watch: 10, shot: 'target' };

export function ruleOf(spell) {
  const R = SPELL_RULES[spell];
  if (R) return R;
  if (ZONE_SPELLS[spell]) return zone(spell);
  if (SPELLS[spell]?.weather) return sky();
  return DEFAULT_RULE;
}
