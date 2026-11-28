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
 * And how each is sculpted (SCULPTS, below): its own build, groom and outfit cut from patterns.
 */
import { normalizeBody, BODY_PRESETS } from '../sim/body.js';
import { layersPreset } from '../sim/bodyLayers.js';
import { normalizeGroom } from '../sim/groom.js';
import { encodeCloth, normalizeCloth } from '../sim/clothPattern.js';

export const ARCHETYPES = {
  soldier: {
    label: 'Soldier',
    kit: {},
    outfit: { id: 'soldier', cloth: null },
    skills: ['military', 'cloak', 'swim', 'jump', 'parkour', 'equipment', 'vehicles'],
    style: { range: 'firearm' },
  },
  knight: {
    label: 'Knight',
    kit: { primary: 'longsword', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'knight', cloth: [0.18, 0.2, 0.42], mix: 1, metal: [0.62, 0.63, 0.66] },
    skills: ['kendo', 'grappling', 'equipment', 'jump'],
    extra: ['knife', 'horse'],
    style: { range: 'melee' },
  },
  // a king (sim/mounts.js: in his war elephant's howdah): a crown, a crimson robe over gilt armour; a knight's sword
  king: {
    label: 'King',
    kit: { primary: 'longsword', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'king', cloth: [0.45, 0.06, 0.1], mix: 1, metal: [0.82, 0.66, 0.26], trim: [0.95, 0.93, 0.88] },
    skills: ['kendo', 'equipment'],
    extra: ['knife', 'horse'],
    style: { range: 'melee' },
  },
  magician: {
    label: 'Magician',
    kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'magician', cloth: [0.22, 0.1, 0.32], mix: 1, trim: [0.78, 0.62, 0.22] },
    skills: ['magic', 'cloak'],
    style: { range: 'spell' },
  },
  kungfu: {
    label: 'Kung-fu fighter',
    kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    outfit: { id: 'kungfu', cloth: [0.12, 0.11, 0.1], mix: 1, trim: [0.72, 0.12, 0.08] },
    skills: ['kungfu', 'grappling', 'parkour', 'jump'],
    style: { range: 'melee' },
  },
  samurai: {
    label: 'Samurai',
    kit: { primary: 'katana', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', nvg: false, frag: 0, smoke: 0, flash: 0, knife: true, torch: false },
    outfit: { id: 'samurai', cloth: [0.12, 0.13, 0.2], mix: 1, lacquer: [0.42, 0.08, 0.06], trim: [0.7, 0.58, 0.25] },
    skills: ['kendo', 'grappling', 'jump', 'cloak'],
    extra: ['knife'],
    style: { range: 'melee' },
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
// Plain data: the agent presets (ai/agents.js) and the squad's men (models/squad.js) read it; the figure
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
