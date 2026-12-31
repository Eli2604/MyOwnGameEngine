/**
 * What a human (ai/human.js) is deployed as: a soldier, a knight, a magician, a kung-fu fighter, a
 * samurai. An archetype is a preset of:
 *  - `kit`: the loadout it starts with (ai/loadout.js fields: the knight's longsword, the samurai's
 *    katana: ai/soldier.js swordFight);
 *  - `outfit`: how the figure looks (operator/rig.js setOutfit: accessories on the bones over the
 *    one sculpt, the uniform recoloured: `cloth` rgb, how much of the camouflage it replaces);
 *  - `skills`: the skill tree it starts with (ai/skills.js: disciplines and their acts), and
 *    `extra`: single nodes of other disciplines (the knife, until the swords come);
 *  - `style`: how it fights (keeps its distance, closes in).
 * Everything here is plain data: the editor, the rig and the AI read it.
 *
 * The knight, the king and the samurai are built from the blank person (FEAT-274 WP-REBASE stage 1, the user's answer to
 * 713-716, 2026-12-30: "these should be modelled from the general human with their own jewelry, weapons, cloth, hair";
 * the other archetypes with the crews and civilians in stage 2): each kit
 * names `base: 'person'` (ai/loadout.js KIT_BASES), so what it leaves out is nothing, not a rifleman's load hidden under
 * the outfit; its belt is its outfit's own (the knight's, the king's) or none (the samurai's), its knife its own in a
 * scabbard at the belt (operator/kitGear.js wearKitGear, kit.json ownKnife), not the soldier's on his thigh. The soldier's
 * kit starts from the soldier's (his own load). The skills, the style and the clips are as they were.
 * Stage 2: the magician, the kung-fu fighter, the ninja, the legionary, the pikeman and the horse archer the same, their
 * AI loads kept: the IFAK and the litre of water a rifleman's base had left in their load named in their kit (their
 * first aid, sim/physiology.js medsOf, and what they weigh as they were), carried in their outfit, not in a soldier's
 * pouch on it (operator/rig.js setLoadout, ownOutfit).
 *
 * And how each is sculpted (SCULPTS, below): its own build, groom and outfit cut from patterns.
 */
import { normalizeBody, BODY_PRESETS } from '../sim/body.js';
import { layersPreset } from '../sim/bodyLayers.js';
import { normalizeGroom } from '../sim/groom.js';
import { encodeCloth, normalizeCloth } from '../sim/clothPattern.js';
import BLANK from '../files/rules/blankPerson.json' with { type: 'json' };

export const ARCHETYPES = {
  soldier: {
    label: 'Soldier',
    kit: {},
    outfit: { id: 'soldier', cloth: null },
    skills: ['military', 'cloak', 'swim', 'jump', 'parkour', 'equipment', 'vehicles'],
    // (the trodden grass, as every soldier read it before the Tracking discipline: ai/skills.js, sim/tracking.js)
    extra: ['trailTrace'],
    style: { range: 'firearm' },
  },
  knight: {
    label: 'Knight',
    kit: { base: 'person', primary: 'longsword', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1, metal: [0.62, 0.63, 0.66] },
    skills: ['kendo', 'grappling', 'equipment', 'jump'],
    extra: ['knife', 'horse'],
    style: { range: 'melee' },
  },
  // a king (sim/mounts.js: in his war elephant's howdah): a crown, a crimson robe over gilt armour; a knight's sword
  king: {
    label: 'King',
    kit: { base: 'person', primary: 'longsword', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'king', cloth: [0.45, 0.06, 0.1], mix: 1, metal: [0.82, 0.66, 0.26], trim: [0.95, 0.93, 0.88] },
    skills: ['kendo', 'equipment'],
    extra: ['knife', 'horse'],
    style: { range: 'melee' },
  },
  magician: {
    label: 'Magician',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'magician', cloth: [0.22, 0.1, 0.32], mix: 1, trim: [0.78, 0.62, 0.22] },
    skills: ['magic', 'cloak'],
    style: { range: 'spell' },
  },
  kungfu: {
    label: 'Kung-fu fighter',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'kungfu', cloth: [0.12, 0.11, 0.1], mix: 1, trim: [0.72, 0.12, 0.08] },
    skills: ['kungfu', 'grappling', 'parkour', 'jump'],
    style: { range: 'melee' },
  },
  samurai: {
    label: 'Samurai',
    kit: { base: 'person', primary: 'katana', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'samurai', cloth: [0.12, 0.13, 0.2], mix: 1, lacquer: [0.42, 0.08, 0.06], trim: [0.7, 0.58, 0.25] },
    skills: ['kendo', 'grappling', 'jump', 'cloak'],
    extra: ['knife'],
    style: { range: 'melee' },
  },
  ninja: {
    label: 'Ninja',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'shuriken', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false, gear: { head: 'hood', face: 'balaclava', tools: [{ id: 'rope' }, { id: 'pouch' }], feet: 'climbing', acc: ['belt', 'pouch'], pipe: true } },
    outfit: { id: 'ninja', cloth: [0.07, 0.07, 0.09], mix: 1, trim: [0.16, 0.14, 0.12] },
    skills: ['ninja', 'cloak', 'parkour', 'jump'],
    extra: ['knife', 'trailTrace', 'trackTrace', 'brushTrace'],
    style: { range: 'throw' },
  },
  // the historic formations (ai/formations.js, PLAN3 EM): a Roman legionary (scutum, pilum, gladius),
  // a pikeman of the phalanx (the sarissa, a small round shield), a horse archer of the steppe (the
  // composite bow; on foot too, an archer of the line)
  legionary: {
    label: 'Legionary',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'gladius', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'legionary', cloth: [0.55, 0.08, 0.07], mix: 1, metal: [0.6, 0.6, 0.6], trim: [0.72, 0.56, 0.24] },
    skills: ['drill', 'kendo', 'jump'],
    style: { range: 'melee' },
  },
  phalangite: {
    label: 'Pikeman (phalanx)',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'pike', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'phalangite', cloth: [0.82, 0.78, 0.66], mix: 1, metal: [0.72, 0.55, 0.3] },
    skills: ['drill', 'jump'],
    style: { range: 'melee' },
  },
  horseArcher: {
    label: 'Horse archer (the steppe)',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'bow', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'horseArcher', cloth: [0.42, 0.24, 0.12], mix: 1, trim: [0.7, 0.62, 0.4] },
    skills: ['archery', 'kendo', 'jump'],
    // (a hunter of the steppe: the Tracking discipline high, FEAT-338)
    extra: ['horse', 'closeOrder', 'horseArchery', 'knife', 'trailTrace', 'trackTrace', 'bloodTrace', 'brushTrace', 'castLost', 'scentTrace'],
    style: { range: 'bow' },
  },
  // the climber (FEAT-456 WP-SKILLDOOR, the user's browser check 2026-12-30: "the climber is still modeled from soldier? And
  // has the same skillset?"): a person of his own, nothing of the soldier's: no weapon, armour, helmet, pack or radio; his
  // rope at the belt, his climbing shoes, a chalk bag and a harness; the climbing discipline (chalk, bouldering, the ropes,
  // belaying, abseiling, leading, training, multi-pitch) with the parkour that climbing is (vaults, mantles, the jump and
  // climb, rock climbing, crimps, overhangs, dynos: the gym's and the crag's levels), jumping and swimming; no fighting
  climber: {
    label: 'Climber',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false, gear: { tools: [{ id: 'rope', at: 'belt' }], feet: 'climbing', acc: ['chalkBag', 'harness'] } },
    outfit: { id: 'climber', cloth: [0.24, 0.48, 0.26], mix: 1 },
    skills: ['climbing', 'jump', 'swim'],
    extra: ['vault', 'mantle', 'climbJump', 'rockClimb', 'crimping', 'overhangs', 'dyno'],
    style: { range: 'none' },
  },
  // a civilian (FEAT-456: the house's family, the gym's staff, the city's people as agents were deployed as soldiers, the
  // Skills tab's preset the soldier's): his everyday kit (the blank person's), his own clothes, swimming, jumping, the
  // bicycle, the car and the motorbike; no fighting
  civilian: {
    label: 'Civilian',
    kit: { base: 'person', medkit: 'ifak', water: 1, primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'civilian', cloth: [0.4, 0.4, 0.4], mix: 1 },
    skills: ['swim', 'jump', 'vehicles'],
    style: { range: 'none' },
  },
  // (FEAT-468, WP-PEOPLEREAL: the user's 822 and 826, every person an agent of his own (FEAT-274), not a soldier with his
  // weapons taken off) a rescuer (the rescue team: Lena, Tom, Ines, Ravi; Jonas, the farmer they dig out, a civilian): a civilian of the search-and-rescue
  // services, no weapon, armour or soldier's pack; his helmet, radio, rope, torch and the medic's bag; the search and
  // rescue discipline (searching, triage, the dog, leading) with first aid, the radio and the ropes, swimming, jumping and
  // driving; no fighting
  rescue: {
    label: 'Rescuer',
    kit: { base: 'person', medkit: 'bag', water: 1.5, primary: 'none', sidearm: 'none', armour: 'none', helmet: true, pack: 'none', radio: 'handheld', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: true, rope: true },
    outfit: { id: 'rescue', cloth: [0.62, 0.12, 0.08], mix: 1 },
    skills: ['rescue', 'swim', 'jump', 'vehicles'],
    // (the rope rescue's top: in at a window off the rope)
    extra: ['medic', 'radio', 'rope', 'windowEntry'],
    style: { range: 'none' },
  },
  // (the pirate, the jet pilot and the reveller carry what their agents did: no IFAK or canteen (named none, so an old
  // save of theirs keeps none either: ai/oldKits.js), as the library's presets)
  // a pirate (a seaman of the old sea with his sabre and flintlock): the sword, a shot of his pistol, the ship's posts,
  // swimming and jumping
  pirate: {
    label: 'Pirate',
    kit: { base: 'person', medkit: 'none', water: 0, primary: 'sabre', sidearm: 'pistol', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    // (the pirate outfit's own shirt colour: its sash, breeches and bandana its file's)
    outfit: { id: 'pirate', cloth: [0.86, 0.84, 0.78], mix: 1 },
    skills: ['kendo', 'crew', 'swim', 'jump'],
    extra: ['firearms', 'knife'],
    style: { range: 'melee' },
  },
  // a jet pilot (his flight suit, his life vest, a pistol for when he is down): the vehicles, swimming (ditched), the
  // equipment, his pistol and the radio; no infantry's tree
  jetPilot: {
    label: 'Jet pilot',
    kit: { base: 'person', medkit: 'none', water: 0, primary: 'none', sidearm: 'pistol', armour: 'none', helmet: true, pack: 'none', radio: 'handheld', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'jetPilot', cloth: [0.42, 0.45, 0.34], mix: 1 },
    skills: ['vehicles', 'equipment', 'swim', 'jump'],
    // (a fighter pilot's focus at the top of his tree)
    extra: ['firearms', 'radio', 'focus'],
    style: { range: 'firearm' },
  },
  // a carnival reveller (a civilian in costume: his rapier a costume's, his mask): dancing through the streets is the
  // jump and the parkour's first steps, swimming, the car; no fighting
  reveller: {
    label: 'Carnival reveller',
    kit: { base: 'person', medkit: 'none', water: 0, primary: 'rapier', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'reveller', cloth: [0.48, 0.09, 0.19], mix: 1 },
    skills: ['jump', 'swim', 'vehicles'],
    extra: ['vault'],
    style: { range: 'none' },
  },
};

export const ARCHETYPE_KEYS = Object.keys(ARCHETYPES);

/** The archetype of a man (or a key), the soldier if he has none or an unknown one. */
export function archetypeOf(m) {
  const k = typeof m === 'string' ? m : m?.archetype;
  return ARCHETYPES[k] ?? ARCHETYPES.soldier;
}

/** A kit for an archetype: its preset over the role's kit, then the man's own fields over that. */
export function archetypeKit(key, own = {}) {
  return { ...(ARCHETYPES[key]?.kit ?? {}), ...own };
}

/* ---------- sculpted for the role: a build, a groom and an outfit by patterns (PLAN1 §3b, visual pass 2) ---------- */
// (the figure no longer one soldier's sculpt with pieces hung on it: each role its own body (sim/body.js
// bones and sim/bodyLayers.js muscle and fat), its own hair and beard (sim/groom.js), its own clothes cut
// from patterns (sim/clothPattern.js, kept compact as encodeCloth keeps them: a template and what differs).
// Plain data: the agent presets (ai/agents.js) and the squad's men (library/models/squad.json) read it; the figure
// draws it as any man's looks and body (operator/clothFigure.js, operator/hairGroom.js, OperatorFigure.setBody).
// Near the camera only: his far meshes and the crowd's stand-ins keep the painted clothes and the outfit's
// pieces (render/crowdFigures.js), so a far man costs what he did.)
const G = (t, o = {}) => ({ t, ...o });
/**
 * The sculpts: one per archetype, and the soldier's roles their own (a marksman, a medic, an officer)
 * and the civilian. Each: build { bones (a BODY_PRESETS key), layers (a LAYER_PRESETS key), over
 * (bone factors over the preset's) }, groom { hair, beard, hairColour, age (the looks' fields it
 * starts from), regions (sim/groom.js fields over that style's) }, outfit (garments: a template
 * and what differs), skin.
 */
export const SCULPTS = {
  soldier: {
    label: 'Soldier',
    build: { bones: 'average', layers: 'athletic' },
    groom: { hair: 'short', beard: 'stubble', hairColour: '#3a2a1c', age: 0.25, regions: { scalp: { len: 0.012 } } },
    outfit: [G('cargo'), G('smock'), G('boots'), G('gloves', { col: '#3a3a30' })],
    skin: 'medium',
  },
  marksman: {
    label: 'Marksman',
    build: { bones: 'tallLean', layers: 'lean' },
    groom: { hair: 'short', beard: 'full', hairColour: '#6b4a2a', age: 0.4, regions: { beard: { len: 0.016, curl: 0.4 } } },
    outfit: [G('cargo', { col: '#4d5a2e', col2: '#2a3018' }), G('smock', { col: '#4d5a2e', col2: '#2a3018', ease: 0.14 }), G('boots'), G('gloves', { col: '#3a3a30' })],
    skin: 'light',
  },
  medic: {
    label: 'Medic',
    build: { bones: 'woman', layers: 'woman' },
    groom: { hair: 'ponytail', beard: 'clean', hairColour: '#a0703a', age: 0.2, regions: { scalp: { len: 0.26, clump: 0.55 } } },
    outfit: [G('cargo'), G('tshirt', { col: '#7a7a6a' }), G('smock', { col: '#6a6e54', col2: '#3a3f2c', ease: 0.06 }), G('boots'), G('gloves', { n: 'Nitrile gloves', mat: 'nylon', col: '#5a7ab0', thick: 0.3 })],
    skin: 'light',
  },
  officer: {
    label: 'Officer',
    build: { bones: 'tallLean', layers: 'old', over: { torsoW: 0.92 } },
    groom: { hair: 'short', beard: 'clean', hairColour: '#8a8a86', age: 0.75, regions: { scalp: { len: 0.018, lie: 0.85 } } },
    outfit: [G('trousers', { mat: 'wool', col: '#3d4630' }), G('shirt', { col: '#c8c2a8' }), G('jacket', { col: '#3d4630' }), G('boots', { col: '#1a1612', h: 0.3 })],
    skin: 'medium',
  },
  civilian: {
    label: 'Civilian',
    build: { bones: 'shortStocky', layers: 'average' },
    groom: { hair: 'long', beard: 'stubble', hairColour: '#1e1611', age: 0.3, regions: { scalp: { len: 0.22, curl: 0.35 } } },
    outfit: [G('trousers', { mat: 'denim', col: '#2e3c5a', ease: 0.04 }), G('tshirt', { col: '#6a4f3a' }), G('boots', { n: 'Shoes', col: '#4a3624', h: 0.08 })],
    skin: 'dark',
  },
  knight: {
    label: 'Knight',
    build: { bones: 'heavy', layers: 'athletic', over: { shoulders: 1.1, neckW: 1.3 } },
    groom: { hair: 'short', beard: 'full', hairColour: '#5a3a1e', age: 0.45, regions: { beard: { len: 0.03, clump: 0.45 } } },
    // (the gambeson quilted under his plate, the tabard with his cross over it: the plate stays the outfit's pieces)
    outfit: [G('trousers', { mat: 'wool', col: '#3a3430' }), G('jacket', { n: 'Gambeson', mat: 'cotton', col: '#c8bca0', col2: '#a89a7c', print: 'herringbone', thick: 6, ease: 0.12 }), G('tabard', { col: '#2e3366', col2: '#b38c40', print: 'cross' }), G('boots', { col: '#2a2018', h: 0.32 })],
    skin: 'light',
  },
  king: {
    label: 'King',
    build: { bones: 'heavy', layers: 'heavy' },
    groom: { hair: 'long', beard: 'full', hairColour: '#7a6a5a', age: 0.65, regions: { scalp: { len: 0.2 }, beard: { len: 0.06, curl: 0.5 } } },
    outfit: [G('trousers', { mat: 'silk', col: '#2a1a12' }), G('jacket', { n: 'Doublet', mat: 'silk', col: '#b08a3a', print: 'check', col2: '#7a5a1a' }), G('coat', { n: 'Robe', col: '#73101a', ease: 0.16 }), G('cloak', { col: '#5a0a12' }), G('boots', { col: '#2a1a12' })],
    skin: 'light',
  },
  magician: {
    label: 'Magician',
    build: { bones: 'tallLean', layers: 'skinny', over: { neck: 1.15 } },
    groom: { hair: 'long', beard: 'full', hairColour: '#b8b4ac', age: 0.85, regions: { scalp: { len: 0.32, curl: 0.25 }, beard: { len: 0.14, clump: 0.6, curl: 0.35, lie: 0.92 } } },
    outfit: [G('trousers', { mat: 'cotton', col: '#2a1a30' }), G('dress', { n: 'Robe', mat: 'wool', col: '#38194f', ease: 0.18 }), G('hood', { col: '#2a1240' }), G('cloak', { col: '#2a1240' }), G('boots', { n: 'Soft boots', col: '#2a2018', h: 0.12 })],
    skin: 'medium',
  },
  kungfu: {
    label: 'Kung-fu fighter',
    build: { bones: 'average', layers: 'lean', over: { torsoW: 0.95, thighW: 1.08 } },
    groom: { hair: 'short', beard: 'clean', hairColour: '#111111', age: 0.25, regions: { scalp: { len: 0.004, dens: 0.6 } } },
    outfit: [G('trousers', { n: 'Loose trousers', col: '#141210', ease: 0.28 }), G('shirt', { n: 'Silk jacket', mat: 'silk', col: '#1a1716', col2: '#b81e14', ease: 0.12 }), G('boots', { n: 'Slippers', mat: 'cotton', col: '#111111', h: 0.05 })],
    skin: 'tan',
  },
  samurai: {
    label: 'Samurai',
    build: { bones: 'shortStocky', layers: 'athletic', over: { neck: 0.9 } },
    groom: { hair: 'ponytail', beard: 'clean', hairColour: '#111111', age: 0.35, regions: { scalp: { len: 0.24, clump: 0.65, lie: 0.98 } } },
    // (the hakama, wide; the kosode; tabi)
    outfit: [G('trousers', { n: 'Hakama', col: '#1e2236', ease: 0.45, thick: 1.2 }), G('shirt', { n: 'Kosode', mat: 'silk', col: '#2a2e44', ease: 0.1 }), G('boots', { n: 'Tabi', mat: 'cotton', col: '#e8e4d8', h: 0.07 })],
    skin: 'tan',
  },
  ninja: {
    label: 'Ninja',
    build: { bones: 'average', layers: 'lean', over: { torsoW: 0.97, thighW: 1.02 } },
    // (a close crop of his own under the hood, not the kung-fu fighter's shaved stubble: every groom its own)
    groom: { hair: 'short', beard: 'clean', hairColour: '#111111', age: 0.3, regions: { scalp: { len: 0.012, dens: 0.85 } } },
    // (all in black cloth: the tight trousers with their wraps, the wrapped jacket, the hood, the soft boots)
    outfit: [G('trousers', { n: 'Ninja trousers', col: '#101014', ease: 0.12 }), G('jacket', { n: 'Ninja jacket', mat: 'cotton', col: '#141419', ease: 0.08 }), G('hood', { col: '#101014' }), G('boots', { n: 'Soft boots', mat: 'cotton', col: '#0d0d10', h: 0.06 })],
    skin: 'tan',
  },
  legionary: {
    label: 'Legionary',
    build: { bones: 'average', layers: 'athletic', over: { shoulders: 1.06, neckW: 1.1 } },
    groom: { hair: 'short', beard: 'clean', hairColour: '#2a1e14', age: 0.3, regions: { scalp: { len: 0.01, dens: 0.9 } } },
    // (the red wool tunic to the knee, the braccae under it in the north, the hobnailed caligae)
    outfit: [G('breeches', { n: 'Braccae', col: '#5a4630' }), G('shirt', { n: 'Tunic', mat: 'wool', col: '#8a1e18', ease: 0.12 }), G('boots', { n: 'Caligae', col: '#4a3220', h: 0.14 })],
    skin: 'medium',
  },
  phalangite: {
    label: 'Pikeman',
    build: { bones: 'shortStocky', layers: 'lean', over: { torsoW: 1.04 } },
    groom: { hair: 'short', beard: 'full', hairColour: '#3a2414', age: 0.4, regions: { beard: { len: 0.025, curl: 0.55 } } },
    // (the linen chiton under the linothorax, sandals)
    outfit: [G('breeches', { n: 'Short breeches', mat: 'cotton', col: '#c8bca0' }), G('shirt', { n: 'Chiton', mat: 'cotton', col: '#ddd4bc', ease: 0.16 }), G('boots', { n: 'Sandals', col: '#5a3e24', h: 0.05 })],
    skin: 'tan',
  },
  // (FEAT-456: a lean climber's build: long arms for his height, strong forearms and back, light legs; little fat)
  climber: {
    label: 'Climber',
    build: { bones: 'average', layers: 'lean', over: { torsoW: 0.93, waist: 0.92, shoulders: 1.03, upperArm: 1.03, upperArmW: 0.97, foreArm: 1.04, foreArmW: 1.08, hand: 1.04, thighW: 0.9, shinW: 0.9 } },
    groom: { hair: 'short', beard: 'stubble', hairColour: '#7a5a3a', age: 0.3, regions: { scalp: { len: 0.05, curl: 0.4 } } },
    // (light stretch trousers, a bright T-shirt, tight climbing shoes)
    outfit: [G('trousers', { n: 'Climbing trousers', col: '#56606c', ease: 0.05 }), G('tshirt', { col: '#3a8a4a' }), G('boots', { n: 'Climbing shoes', col: '#d8a820', h: 0.06 })],
    skin: 'light',
  },
  horseArcher: {
    label: 'Horse archer',
    build: { bones: 'average', layers: 'lean', over: { thighW: 1.08, shoulders: 0.97 } },
    groom: { hair: 'long', beard: 'full', hairColour: '#1a120c', age: 0.35, regions: { scalp: { len: 0.25, clump: 0.6 }, beard: { len: 0.04, curl: 0.3 } } },
    // (the wide trousers, the kaftan wrapped left over right, the soft riding boots)
    outfit: [G('trousers', { mat: 'wool', col: '#4a3a26', ease: 0.22 }), G('coat', { n: 'Kaftan', mat: 'wool', col: '#6a3418', ease: 0.1 }), G('boots', { n: 'Riding boots', col: '#2a1c12', h: 0.34 })],
    skin: 'tan',
  },
  // (FEAT-468, WP-PEOPLEREAL: the new archetypes' own sculpts, for one who has no looks of his own; the presets keep theirs)
  // (a rescuer: fit, strong shoulders; the signal-red jacket, work trousers, boots and gloves)
  rescue: {
    label: 'Rescuer',
    build: { bones: 'average', layers: 'athletic', over: { shoulders: 1.03, thighW: 1.03 } },
    groom: { hair: 'short', beard: 'stubble', hairColour: '#4a3320', age: 0.35, regions: { scalp: { len: 0.02, dens: 0.95 } } },
    outfit: [G('cargo', { n: 'Work trousers', col: '#2f3440' }), G('tshirt', { col: '#3c4148' }), G('jacket', { n: 'Rescue jacket', col: '#c8321e', col2: '#e8d84a', ease: 0.08 }), G('boots', { col: '#1e1a16', h: 0.22 }), G('gloves', { col: '#2a2a2a' })],
    skin: 'light',
  },
  // (a pirate: weathered, lean and strong; long curled hair and a full beard; the loose shirt, the red coat, sea boots)
  pirate: {
    label: 'Pirate',
    build: { bones: 'average', layers: 'lean', over: { shoulders: 1.04, neckW: 1.05 } },
    groom: { hair: 'long', beard: 'full', hairColour: '#2a1a10', age: 0.45, regions: { scalp: { len: 0.28, curl: 0.45 }, beard: { len: 0.05, curl: 0.5 } } },
    outfit: [G('trousers', { n: 'Loose trousers', mat: 'cotton', col: '#5a4a38', ease: 0.2 }), G('shirt', { mat: 'cotton', col: '#d8d0bc', ease: 0.12 }), G('coat', { n: 'Red coat', mat: 'wool', col: '#7a1a16' }), G('boots', { n: 'Sea boots', col: '#1e1610', h: 0.3 })],
    skin: 'tan',
  },
  // (a jet pilot: tall and fit; a close crop; the flight suit (jacket and trousers), flying boots and gloves)
  jetPilot: {
    label: 'Jet pilot',
    build: { bones: 'tallLean', layers: 'athletic' },
    groom: { hair: 'short', beard: 'clean', hairColour: '#5a4630', age: 0.35, regions: { scalp: { len: 0.01, dens: 0.9 } } },
    outfit: [G('cargo', { n: 'Flight suit trousers', col: '#6e7458' }), G('jacket', { n: 'Flight suit jacket', col: '#6e7458', ease: 0.06 }), G('boots', { n: 'Flying boots', col: '#1a1816', h: 0.22 }), G('gloves', { col: '#3a3228' })],
    skin: 'medium',
  },
  // (a carnival reveller: an ordinary build; long curled hair, a moustache; breeches, a silk shirt, a doublet, riding boots)
  reveller: {
    label: 'Carnival reveller',
    build: { bones: 'average', layers: 'average', over: { waist: 1.05 } },
    groom: { hair: 'long', beard: 'moustache', hairColour: '#3a2418', age: 0.3, regions: { scalp: { len: 0.18, curl: 0.6 } } },
    outfit: [G('breeches', { col: '#2a1a3a' }), G('shirt', { mat: 'silk', col: '#e8dcc0' }), G('jacket', { n: 'Doublet', col: '#7a1630', print: 'check', col2: '#d8b040' }), G('boots', { n: 'Riding boots', col: '#2a1a12', h: 0.3 })],
    skin: 'light',
  },
};
export const SCULPT_KEYS = Object.keys(SCULPTS);
/** (a soldier's role that has a sculpt of its own) */
const ROLE_SCULPT = { marksman: 'marksman', sniper: 'marksman', medic: 'medic', leader: 'officer' };

/** The sculpt a man is drawn as: his own (`sculpt`), his role's if he is a soldier, else his archetype's. */
export function sculptKeyOf(m) {
  if (typeof m === 'string') return SCULPTS[m] ? m : 'soldier';
  if (SCULPTS[m?.sculpt]) return m.sculpt;
  const a = ARCHETYPES[m?.archetype] ? m.archetype : 'soldier';
  if (a === 'soldier' && ROLE_SCULPT[m?.role]) return ROLE_SCULPT[m.role];
  return a;
}
const SC_CACHE = new Map();
/**
 * A sculpt made whole: { key, label, body (sim/body.js normalized: its bones, muscle and fat), groom
 * (normalized: its regions), cloth (encoded: what the looks keep), looks (the looks' fields it starts
 * from: hair, beard, hairColour, age, skin) }. Cached: the same object each time (read it, don't change it).
 */
export function sculptOf(key) {
  const k = SCULPTS[key] ? key : 'soldier';
  if (SC_CACHE.has(k)) return SC_CACHE.get(k);
  const S = SCULPTS[k];
  const bones = BODY_PRESETS[S.build.bones] ? S.build.bones : 'average';
  const layers = layersPreset(S.build.layers);
  const body = normalizeBody({ ...BODY_PRESETS[bones], ...(S.build.over ?? {}), preset: bones, ...(layers ? { layers } : {}) });
  const groom = normalizeGroom({ regions: S.groom.regions }, 'human');
  const cloth = encodeCloth(normalizeCloth({ v: 1, g: S.outfit }));
  const looks = { hair: S.groom.hair, beard: S.groom.beard, hairColour: S.groom.hairColour, age: S.groom.age, skin: S.skin };
  const o = { key: k, label: S.label, body, groom, cloth, looks };
  SC_CACHE.set(k, o);
  return o;
}
const copy = (x) => (x == null ? null : JSON.parse(JSON.stringify(x)));
/** A sculpt's body (a fresh copy: a man's to keep). */
export const sculptBody = (key) => copy(sculptOf(key).body);
/**
 * A man's looks with his sculpt under them: his own fields over the sculpt's (hair, beard, colour,
 * age, skin), his own groom and clothes if he has them, else the sculpt's. (A fresh object.)
 */
export function sculptedLooks(key, own = null) {
  const S = sculptOf(key);
  const o = { ...S.looks, ...(own ?? {}) };
  if (!own?.groom && S.groom) o.groom = copy(S.groom);
  if (!own?.cloth && S.cloth) o.cloth = copy(S.cloth);
  return o;
}

/* ---------- people who are no soldiers, dressed for where they are ---------- */

/**
 * What someone carries who is no soldier: nothing in his hands, no armour, helmet, pack, radio or belt. The blank person's
 * kit with the IFAK and the litre of water he has always carried (FEAT-274 WP-REBASE stage 2: src/files/rules/blankPerson.json
 * everyday; it was a soldier's kit with those left in).
 */
export const CIVIL_KIT = { ...BLANK.everyday };
/** The kinds of dress: at home, out on a winter morning, on the rock. */
export const DRESS_KINDS = ['home', 'winter', 'climber'];
const pick = (a, k) => a[((Math.floor(k) % a.length) + a.length) % a.length];
const rgbOf = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);
/**
 * A person dressed for where he is, not in a soldier's kit (browser check round 5: men in full kit sat
 * on the furnished house's sofa, drove the winter car, climbed the crag): the civilian sculpt's face and
 * groom (SCULPTS.civilian) with his own hair, skin and age, and clothes by patterns (sim/clothPattern.js),
 * varied by k:
 *   home     trousers or jeans, a shirt or a T-shirt, shoes
 *   winter   the same under a coat to the knee and a scarf
 *   traveller  the same under a wool cloak
 *   climber  light stretch trousers, a bright T-shirt, tight climbing shoes
 *   gym      shorts to the knee and trainers, the chest bare (o.top: a T-shirt over it): a body to be seen (PLAN3 FH)
 * → the man's fields: { looks, outfit (the figure's civilian outfit in his top's colour), kitGiven, kit }.
 * (No sculpted body: a man's `body` is also his ragdoll's in a crash, sim/bodyRagdoll.js.)
 */
export function dressedAs(kind = 'home', k = 0, o = {}) {
  const S = sculptOf('civilian');
  const hair = pick([['short', 0.016, 0], ['long', 0.2, 0.3], ['short', 0.03, 0.2], ['ponytail', 0.24, 0]], k);
  const groom = normalizeGroom({ regions: { scalp: { len: hair[1], curl: hair[2] } } }, 'human');
  const g = [];
  if (kind === 'gym') {
    g.push(G('breeches', { n: 'Shorts', mat: 'cotton', col: pick(['#23262c', '#2e3c5a', '#5a2a2a', '#2f4a3a', '#4a4236'], k), ease: 0.05 }));
    if (o.top) g.push(G('tshirt', { n: 'Vest', col: pick(['#d8d2c4', '#7a8aa0', '#a04a3a', '#3e5a48'], k) }));
    g.push(G('boots', { n: 'Trainers', col: pick(['#e0ddd4', '#2a2a30', '#c83a2a'], k), h: 0.06 }));
  } else if (kind === 'climber') {
    g.push(G('trousers', { col: pick(['#b8b2a2', '#56606c', '#8a7a58', '#3c4a5a'], k), ease: 0.05 }));
    g.push(G('tshirt', { col: pick(['#c8402a', '#2a7ab0', '#e0a020', '#3a8a4a'], k) }));
    g.push(G('boots', { n: 'Climbing shoes', col: pick(['#c83a2a', '#2a2a30', '#d8a820'], k), h: 0.06 }));
  } else {
    g.push(G('trousers', { mat: k % 2 ? 'denim' : 'cotton', col: pick(['#2e3c5a', '#4a4236', '#23262c', '#5a5048'], k), ease: 0.04 }));
    g.push(G(k % 2 ? 'tshirt' : 'shirt', { col: pick(['#d8d2c4', '#6a4f3a', '#7a8aa0', '#a04a3a', '#3e5a48'], k) }));
    g.push(G('boots', { n: 'Shoes', col: pick(['#3a2a1e', '#1c1a18', '#5a3e28'], k), h: 0.08 }));
    if (kind === 'winter') g.push(G('coat', { col: pick(['#2e2a26', '#3a4250', '#5a4a3a'], k) }), G('scarf', { col: pick(['#7a2a24', '#c8b070', '#2a4a6a'], k) }));
    // (on the road: a wool cloak over it, loose from the shoulders: it moves, and a blade goes through it)
    if (kind === 'traveller') g.push(G('cloak', { col: pick(['#4a2f2a', '#2f3a4a', '#3d4a30', '#3a2e4a'], k) }));
  }
  const cloth = encodeCloth(normalizeCloth({ v: 1, g }));
  const top = g.find((x) => x.t === 'coat') ?? g.find((x) => x.t === 'tshirt' || x.t === 'shirt') ?? g[0];
  const looks = {
    ...S.looks,
    hair: hair[0],
    beard: pick(['clean', 'stubble', 'clean', 'full'], k),
    hairColour: pick(['#3a2a1a', '#1e1611', '#8a6a40', '#c8b080', '#5a4a3a'], k),
    skin: pick(['light', 'medium', 'dark', 'light', 'medium'], k + 1),
    age: pick([0.3, 0.45, 0.25, 0.6], k),
    groom,
    cloth,
  };
  return { looks, outfit: { id: 'civilian', cloth: rgbOf(top.col), mix: 1 }, kitGiven: true, kit: { ...CIVIL_KIT } };
}
