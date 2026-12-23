import { SPECIES } from '../models/animal.js';
import { BREEDS } from '../models/dog.js';
import { cleanSet, mergeSets } from '../operator/animSets.js'; // (three-free: the sim and the prebuild worker import this)
import { normalizeBody } from '../sim/body.js';
import { SCULPTS, sculptBody, sculptedLooks } from './archetypes.js';
import { normalizeGroom } from '../sim/groom.js';
import { normalizeFace } from '../sim/faceSculpt.js';
import { normalizeCloth, encodeCloth } from '../sim/clothPattern.js';
import { presetTree, closeTree, NODES } from './skills.js';
import { groupTactics } from './crewSkills.js';
import { normalizeProps } from '../objects/carryProps.js';
import { normalizeVoice } from '../audio/voice.js';
import { normalizeGear, normalizeMarks } from './agentKit.js';
import { KIT_PRESETS } from './kitPresets.js';

/**
 * Agents and squads as designed in the Rig (PLAN3 V). An agent, in the order it is made: its name
 * (a knight, a sniper, a handler); the kind it is (a human; a dog; an animal: a cat, a big cat, a
 * bird, a snake...; a vehicle: a car, an SUV, a tank, a motorbike); a human's skill tree (ai/skills.js)
 * and who he is deployed as (ai/archetypes.js), his role and experience; his gear (ai/loadout.js
 * kit: the weapons, the kit); his clothing and looks (clothing and its colour, skin, hair, tattoos,
 * chains, ropes; a dog's breed and size, an animal's coat, a vehicle's paint); a human's body (sim/body.js:
 * his skeleton's proportions, so his height; the anatomy his hits meet follows it). Its animations follow
 * from the kind, the skills and the gear (editor/animations.js); how a human plays them, his own
 * way, is his `anim` (the Rig's animation editor: { clip: adjustment }, operator/animAdjust.js),
 * over what is kept for everyone deployed as his archetype (loadAnimSets). A squad: its name, its members
 * (agents: men, dogs, animals, vehicles), its tactics as a group (ai/squadSkills.js: strategies,
 * drills, comms), its side.
 *
 * Kept in a library in the browser (localStorage) to use in any scene; a squad placed in a scene
 * carries its men's definitions in its params (models/squad.js men: each one as designed), its
 * dogs, animals and vehicles as objects of its own (its children), so the scene stands on its own.
 */
export const LOOKS = {
  outfit: { value: '#5b6347', label: 'Clothing colour (over the camouflage)' },
  outfitAmount: { value: 0, min: 0, max: 1, step: 0.05, label: 'How much of it (0: the camouflage)' },
  // the period garments drawn on the body (operator/garment.js DRAWN): in place of what he is deployed as wears
  garment: { value: 'none', options: ['none', 'sailor', 'period', 'gentleman', 'pirate'], label: 'Period garment (drawn on the body; none: what he is deployed as wears)' },
  garmentColour: { value: '#d9d4c4', label: "Garment colour (the shirt, a gentleman's coat)" },
  skin: { value: 'medium', options: ['light', 'medium', 'tan', 'dark'], label: 'Skin' },
  hair: { value: 'short', options: ['none', 'short', 'long', 'ponytail', 'beard'], label: 'Hair' },
  hairColour: { value: '#3a2a1c', label: 'Hair colour' },
  // (garment.js faceOf: clean shaven, stubble; a full beard: operator/rig.js beardGeometry)
  beard: { value: 'stubble', options: ['clean', 'stubble', 'full'], label: 'Beard' },
  age: { value: 0.3, min: 0, max: 1, step: 0.05, label: 'Age (0 young, 1 old: grey, lined)' },
  tattoos: { value: false, label: 'Tattoos (the forearms)' },
  chains: { value: false, label: 'Chains (across the chest)' },
  ropes: { value: false, label: 'Ropes (a coil over the shoulder)' },
};
/** The Looks section's groups (rig/agentPanel.js), in its order. */
export const LOOK_GROUPS = [
  ['Clothing', ['outfit', 'outfitAmount', 'garment', 'garmentColour']],
  ['Hair', ['hair', 'hairColour', 'beard']],
  ['Skin and face', ['skin', 'age', 'tattoos']],
  ['Extras', ['chains', 'ropes']],
];
/** A dog's and an animal's markings (kept with it; the world draws its breed's or species' coat). */
export const MARKINGS = ['none', 'white chest', 'white socks', 'blaze', 'patches'];
/**
 * The outfit a figure wears (operator/rig.js setOutfit) for what he is deployed as and his looks: a
 * period garment of his looks (garment.js) in place of the archetype's, in his colour.
 */
export function outfitFor(archetypeOutfit, looks) {
  const g = looks?.garment;
  if (!g || g === 'none') return archetypeOutfit ?? null;
  const m = /^#?([0-9a-f]{6})$/i.exec(String(looks.garmentColour ?? ''));
  const v = m ? parseInt(m[1], 16) : 0xd9d4c4;
  const o = { id: g, cloth: [((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255] };
  if (g === 'period' || g === 'pirate') o.waistcoat = [0.35, 0.22, 0.12];
  if (g === 'pirate') o.boots = true;
  return o;
}
export const KINDS = ['human', 'dog', 'animal', 'vehicle'];
/** The kinds the Rig's pickers offer: a dog is an animal of a dog breed. */
export const UI_KINDS = ['human', 'animal', 'vehicle'];
/** The kind as the UI groups it (a dog under Animal). */
export const uiKind = (kind) => (kind === 'dog' ? 'animal' : kind);
export const KIND_LABELS = { human: 'Human', dog: 'Dog', animal: 'Animal (dog breeds, cat, big cat, bird, snake, ...)', vehicle: 'Vehicle (car, SUV, tank, motorbike)' };
/** The animals an agent can be (models/animal.js SPECIES) and the vehicles (their scene objects; the paint their bodyColor where they have one). */
export const ANIMALS = Object.keys(SPECIES);
export const VEHICLE_TYPES = { car: { label: 'Car', paint: true }, suv: { label: 'SUV', paint: false }, tank: { label: 'Tank', paint: false }, motorcycle: { label: 'Motorbike', paint: true } };
const DEFAULT = { name: 'Soldier', kind: 'human', notes: '', nodeClips: null, archetype: 'soldier', role: 'rifleman', skill: 'regular', rank: 'PVT', kit: null, skills: null, looks: null, body: null, dog: null, animal: null, vehicle: null, anim: null, sculpt: null, voice: null };

/** A human's companion ({ pick: 'dog:<breed>' | 'sp:<species>' | 'agent:<name>', side: 'left' | 'right' }), or null. */
export function normalizeCompanion(c) {
  const pick = typeof c?.pick === 'string' ? c.pick.slice(0, 60) : '';
  if (!/^(dog|sp|agent):.+/.test(pick)) return null;
  const o = { pick, side: c.side === 'right' ? 'right' : 'left' };
  // (an agent of the library's copied in, so a scene that holds him stands without the library: withCompanionDef)
  if (pick.startsWith('agent:') && (c.agentDef?.kind === 'dog' || c.agentDef?.kind === 'animal')) o.agentDef = normalizeAgent(c.agentDef);
  return o;
}
/** The agent with his companion's library agent copied into it (companion.agentDef), when it is one of the library's ('agent:<name>'). */
export function withCompanionDef(a, lib = []) {
  const C = a?.kind === 'human' ? normalizeCompanion(a.companion) : null;
  if (!C?.pick.startsWith('agent:')) return a;
  const L = (lib ?? []).find((q) => q?.name === C.pick.slice(6) && (q.kind === 'dog' || q.kind === 'animal'));
  return L ? { ...a, companion: { ...C, agentDef: normalizeAgent(L) } } : a;
}
/**
 * A human's companion as the world spawns it at his heel (sim/companions.js): a dog { kind: 'dog', breed,
 * size, skills, groom } or an animal { kind: 'animal', species, coat, size, groom }, with its name and his
 * side of it (left / right). A breed's ('dog:husky') and a species' ('sp:cat') as they come; a library
 * agent's ('agent:Rex', a dog or an animal) from the library, else its copy (agentDef); none: null.
 */
export function companionSpec(c, lib = []) {
  const C = normalizeCompanion(c);
  if (!C) return null;
  const i = C.pick.indexOf(':');
  const k = C.pick.slice(0, i), ref = C.pick.slice(i + 1);
  let A = null;
  if (k === 'dog') A = BREEDS[ref] ? normalizeAgent({ name: BREEDS[ref].label, kind: 'dog', dog: { breed: ref } }) : null;
  else if (k === 'sp') A = SPECIES[ref] ? normalizeAgent({ name: SPECIES[ref].label, kind: 'animal', animal: { species: ref } }) : null;
  else {
    const L = (lib ?? []).find((q) => q?.name === ref && (q.kind === 'dog' || q.kind === 'animal'));
    A = L ? normalizeAgent(L) : C.agentDef ?? null;
  }
  if (!A) return null;
  if (A.kind === 'dog') {
    const D = A.dog;
    return { kind: 'dog', side: C.side, name: A.name, breed: BREEDS[D.breed] ? D.breed : 'shepherd', size: D.size ?? 1, skills: { tracking: D.tracking ?? 0.8, hunting: D.hunting ?? 0.6, guarding: D.guarding ?? 0.7, search: D.search ?? 0.6 }, ...(D.groom ? { groom: D.groom } : {}) };
  }
  const N = A.animal;
  return { kind: 'animal', side: C.side, name: A.name, species: N.species, ...(N.coat && N.coat !== 'auto' ? { coat: N.coat } : {}), size: N.size ?? 1, ...(N.groom ? { groom: N.groom } : {}) };
}
export function normalizeAgent(a = {}) {
  const o = { ...DEFAULT, ...a };
  o.name = String(o.name || 'Agent').slice(0, 40);
  o.notes = String(o.notes ?? '').slice(0, 500);
  o.kind = KINDS.includes(o.kind) ? o.kind : 'human';
  // (how he is sculpted, ai/archetypes.js SCULPTS: his own; null, his role's or his archetype's)
  o.sculpt = o.kind === 'human' && SCULPTS[a.sculpt] ? a.sculpt : null;
  o.looks = { ...Object.fromEntries(Object.entries(LOOKS).map(([k, F]) => [k, F.value])), ...(a.looks ?? {}) };
  if (o.kind === 'dog') o.dog = { breed: 'shepherd', size: 1, markings: 'none', tracking: 0.8, hunting: 0.6, guarding: 0.7, search: 0.6, ...(a.dog ?? {}) };
  else o.dog = null;
  if (o.kind === 'animal') {
    const sp = SPECIES[a.animal?.species] ? a.animal.species : 'cat';
    o.animal = { size: 1, hunts: false, markings: 'none', ...(a.animal ?? {}), species: sp };
    // (its coat one of its species': else its own)
    if (!SPECIES[sp].coats.includes(o.animal.coat)) o.animal.coat = 'auto';
  } else o.animal = null;
  // (its groom, sim/groom.js: a man's hair, beard, brows and body hair in his looks; a dog's or an animal's
  // coat with it; only what differs from the style's or the breed's base; none: the base)
  if (o.kind === 'human') {
    const g = normalizeGroom(o.looks.groom, 'human');
    if (g) o.looks.groom = g;
    else delete o.looks.groom;
    // (his clothes by patterns, sim/clothPattern.js: kept compact, the templates' panels left out where unchanged)
    const c = o.looks.cloth ? encodeCloth(normalizeCloth(o.looks.cloth)) : null;
    if (c) o.looks.cloth = c;
    else delete o.looks.cloth;
    // (the skin's marks the Agent tab placed, ai/agentKit.js: tattoos by a design or a picture, where, how large)
    const mk = normalizeMarks(o.looks.marks);
    if (mk) o.looks.marks = mk;
    else delete o.looks.marks;
    // (his kit's extras, ai/loadout.js kit.gear: kept compact)
    if (o.kit?.gear !== undefined) {
      const G = normalizeGear(o.kit.gear);
      o.kit = { ...o.kit };
      if (G) o.kit.gear = G;
      else delete o.kit.gear;
    }
    // (his face as sculpted, sim/faceSculpt.js: the Rig's 😀 Face tab; only what differs from the base face)
    const fc = normalizeFace(o.looks.face);
    if (fc) o.looks.face = fc;
    else delete o.looks.face;
  }
  // (an animal's kit: its cloth and bags, ai/agentKit.js; kept compact)
  if (o.kind !== 'human' && o.kit?.gear !== undefined) {
    const G = normalizeGear(o.kit.gear);
    o.kit = { ...o.kit };
    if (G) o.kit.gear = G;
    else delete o.kit.gear;
  }
  if (o.dog) o.dog.groom = normalizeGroom(o.dog.groom, 'dog');
  if (o.animal) o.animal.groom = normalizeGroom(o.animal.groom, 'animal');
  if (o.kind === 'vehicle') o.vehicle = { type: 'car', paint: '#2f5fa8', ...(a.vehicle ?? {}) };
  if (o.kind === 'vehicle' && !VEHICLE_TYPES[o.vehicle.type]) o.vehicle.type = 'car';
  // (a human's body: his skeleton's proportions, sim/body.js; the average man: null)
  o.body = o.kind === 'human' ? normalizeBody(a.body) : null;
  // (a human's companion animal at his heel: a breed 'dog:shepherd', a species 'sp:cat' or an agent of the
  // library 'agent:Rex'; on his left or right; none: no key. The Rig shows it with him: rig/standIn.js heelStep)
  const comp = o.kind === 'human' ? normalizeCompanion(a.companion) : null;
  if (comp) o.companion = comp;
  else delete o.companion;
  // (a human's voice as set in the Rig, audio/voice.js: only what was set; none: his body's and his seed's)
  o.voice = o.kind === 'human' ? normalizeVoice(a.voice) : null;
  // (a human's clips adjusted his way: only what changes something kept)
  o.anim = o.kind === 'human' ? cleanSet(a.anim) : null;
  // (the clips added to his skill tree's nodes, his own: { node: [clip ids] })
  o.nodeClips = cleanNodeClips(a.nodeClips);
  // (a human's objects of the 📦 Objects library carried: objects/carryProps.js; none: no key)
  const props = o.kind === 'human' ? normalizeProps(a.props) : null;
  if (props) o.props = props;
  else delete o.props;
  return o;
}

/** What it is, in a few words (the library's lines, the squad designer's members). */
export function describeAgent(a) {
  const A = normalizeAgent(a);
  if (A.kind === 'dog') return `dog (${A.dog.breed})`;
  if (A.kind === 'animal') return SPECIES[A.animal.species].label.toLowerCase();
  if (A.kind === 'vehicle') return VEHICLE_TYPES[A.vehicle.type].label.toLowerCase();
  return `${A.archetype}${A.kit?.primary ? `, ${A.kit.primary}` : ''}`;
}

/**
 * The agents to start from: the library is seeded with them the first time (ensureLibrary), so the
 * Rig's picker offers men who are not all one soldier: each his own tree, gear, hair, clothes,
 * skin and build (sim/body.js BODY_PRESETS).
 */
const tree = (ids) => closeTree(ids.filter((id) => NODES[id]));
export const AGENT_PRESETS = [
  {
    name: 'Foot soldier', kind: 'human', archetype: 'soldier', role: 'rifleman', skill: 'regular', notes: 'The line infantryman: rifle, helmet, plate carrier.',
    kit: { primary: 'rifle', helmet: true, armour: 'plates', pack: 'assault', sidearm: 'none' },
    skills: presetTree('soldier', 'regular'),
    looks: sculptedLooks('soldier', { outfitAmount: 0 }),
    body: sculptBody('soldier'),
  },
  {
    name: 'Sniper', kind: 'human', archetype: 'soldier', role: 'marksman', skill: 'veteran', notes: "A long rifle with its scope, bipod and suppressor, a ghillie suit over the camouflage; the marksman's branch (the scope, breath control, the bipod, the ghillie: ai/skills.js), peeking, stealth, hyper-focus.",
    kit: { primary: 'marksman', helmet: false, armour: 'soft', pack: 'assault', sidearm: 'pistol', frag: 0, flash: 0, ghillie: true, attach: { optic: 'scope', bipod: true, muzzle: 'suppressor' } },
    skills: tree(['firearms', 'peek', 'mirrorPeek', 'radio', 'knife', 'sneak', 'camouflage', 'shadow', 'focus', 'swim', 'jump', 'sniperRifle', 'sniperScope', 'bipod', 'breathControl', 'ghillie']),
    looks: sculptedLooks('marksman', { outfit: '#4d5a2e', outfitAmount: 0.45 }),
    body: sculptBody('marksman'),
  },
  {
    name: 'Knight', kind: 'human', archetype: 'knight', skill: 'veteran', notes: 'Longsword, plate armour, a beard.',
    kit: { primary: 'longsword', armour: 'plates', helmet: false, sidearm: 'none' },
    skills: presetTree('knight', 'veteran'),
    looks: sculptedLooks('knight', { outfit: '#8a1c1c', outfitAmount: 0.7, chains: true }),
    body: sculptBody('knight'), // (his muscle too: the build shows under his gambeson and plate)
  },
  {
    name: 'Samurai', kind: 'human', archetype: 'samurai', skill: 'veteran', notes: 'Katana, lacquered armour, his hair tied back.',
    kit: { primary: 'katana', sidearm: 'none' },
    skills: presetTree('samurai', 'veteran'),
    looks: sculptedLooks('samurai'),
    body: sculptBody('samurai'),
  },
  {
    name: 'Medic', kind: 'human', archetype: 'soldier', role: 'medic', skill: 'regular', notes: "A carbine and the medic's bag: first aid, carrying the wounded.",
    kit: { primary: 'carbine', medkit: 'bag', helmet: true, armour: 'plates', smoke: 3 },
    skills: tree([...presetTree('soldier', 'recruit'), 'medic', 'radio']),
    looks: sculptedLooks('medic', { outfit: '#c8c8c0', outfitAmount: 0.15 }),
    body: sculptBody('medic'),
  },
  {
    name: 'Officer', kind: 'human', archetype: 'soldier', role: 'leader', skill: 'veteran', rank: 'CPT', notes: 'A pistol, the radio, no pack: he leads.',
    kit: { primary: 'pistol', sidearm: 'none', pack: 'none', helmet: false, armour: 'soft', radio: 'handheld', frag: 0 },
    skills: presetTree('soldier', 'veteran'),
    looks: sculptedLooks('officer', { outfit: '#3d4630', outfitAmount: 0.65 }),
    body: sculptBody('officer'),
  },
  {
    name: 'Civilian', kind: 'human', archetype: 'soldier', role: 'rifleman', skill: 'recruit', rank: '', notes: 'No weapon, no kit, everyday clothes: he swims, jumps, drives.',
    kit: { primary: 'none', sidearm: 'none', armour: 'none', helmet: false, pack: 'none', radio: 'none', medkit: 'none', frag: 0, smoke: 0, flash: 0, knife: false, torch: false },
    skills: tree(['swim', 'jump', 'bicycle', 'car']),
    looks: sculptedLooks('civilian', { outfit: '#6a4f3a', outfitAmount: 1 }),
    body: sculptBody('civilian'),
    sculpt: 'civilian',
  },
  // the historic formations (ai/formations.js: the Groups' cohorts and troops of horse in their drill)
  {
    name: 'Legionary', kind: 'human', archetype: 'legionary', skill: 'veteran', notes: 'A Roman legionary: scutum, pilum and gladius; drilled in the shield wall and the testudo.',
    kit: { primary: 'gladius', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', frag: 0, smoke: 0, flash: 0 },
    skills: presetTree('legionary', 'veteran'),
    looks: sculptedLooks('legionary'),
    body: sculptBody('legionary'),
  },
  {
    name: 'Pikeman', kind: 'human', archetype: 'phalangite', skill: 'veteran', notes: 'A pikeman of the phalanx: the 5.5 m sarissa, a small round shield; pike drill and the square.',
    kit: { primary: 'pike', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', frag: 0, smoke: 0, flash: 0 },
    skills: presetTree('phalangite', 'veteran'),
    looks: sculptedLooks('phalangite'),
    body: sculptBody('phalangite'),
  },
  {
    name: 'Horse archer', kind: 'human', archetype: 'horseArcher', skill: 'elite', notes: 'A horse archer of the steppe: the composite bow from the saddle, the loop, the feigned retreat, the Parthian shot.',
    kit: { primary: 'bow', sidearm: 'none', armour: 'soft', helmet: false, pack: 'none', radio: 'none', frag: 0, smoke: 0, flash: 0 },
    skills: presetTree('horseArcher', 'elite'),
    looks: sculptedLooks('horseArcher'),
    body: sculptBody('horseArcher'),
  },
  { name: 'Rifleman', kind: 'human', archetype: 'soldier', kit: { primary: 'rifle' }, looks: { ropes: true } },
  // kitted in the Agent tab (the kit presets' files, public/examples/kits/: ai/kitPresets.js, PLAN3 EV): a shield and its painted design, armour layered as
  // worn, a mantle, headgear, tools, a second blade
  ...['crusader', 'viking', 'samuraiPair', 'riot', 'miner'].map((k) => {
    const X = KIT_PRESETS[k];
    return { name: X.name, kind: 'human', archetype: X.archetype, skill: 'veteran', notes: `Kitted in the Agent tab: ${X.name.toLowerCase()}.`, kit: JSON.parse(JSON.stringify(X.kit)), skills: presetTree(X.archetype, 'veteran'), looks: sculptedLooks(X.archetype === 'soldier' ? 'civilian' : X.archetype, X.looks ?? {}), body: sculptBody(X.archetype === 'soldier' ? 'civilian' : X.archetype) };
  }),
  { name: 'Rex', kind: 'dog', dog: { breed: 'malinois', hunting: 0.9 } },
  { name: 'Alley cat', kind: 'animal', animal: { species: 'cat' } },
  { name: 'Jeep', kind: 'vehicle', vehicle: { type: 'car', paint: '#4a5a3a' } },
];

const KEY = 'fireSim.agents';
export function loadLibrary(storage = globalThis.localStorage) {
  try {
    const L = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(L) ? L.map(normalizeAgent) : [];
  } catch {
    return [];
  }
}
export function saveLibrary(list, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(list.map(normalizeAgent)));
    return true;
  } catch {
    return false;
  }
}
/** Into the library (a new one, or the one of that name replaced). */
export function putAgent(list, a) {
  const n = normalizeAgent(a);
  const i = list.findIndex((q) => q.name === n.name);
  if (i >= 0) list[i] = n;
  else list.push(n);
  return list;
}

/**
 * The animation adjustments kept per archetype (the animation editor's "for everyone deployed as
 * …"): { archetype: { clip: adjustment } }, in the browser beside the library.
 */
const ANIM_KEY = 'fireSim.animSets';
export function loadAnimSets(storage = globalThis.localStorage) {
  try {
    const S = JSON.parse(storage?.getItem(ANIM_KEY) ?? '{}');
    const o = {};
    if (S && typeof S === 'object') for (const [k, set] of Object.entries(S)) if (cleanSet(set)) o[k] = cleanSet(set);
    return o;
  } catch {
    return {};
  }
}
export function saveAnimSets(sets, storage = globalThis.localStorage) {
  try {
    const o = {};
    for (const [k, set] of Object.entries(sets ?? {})) if (cleanSet(set)) o[k] = cleanSet(set);
    storage?.setItem(ANIM_KEY, JSON.stringify(o));
    return true;
  } catch {
    return false;
  }
}
/** One clip's adjustment for an archetype put in the sets (null or one that changes nothing: taken out). */
export function putAnimSet(sets, archetype, clip, adj) {
  const set = { ...(sets[archetype] ?? {}) };
  if (adj) set[clip] = adj;
  else delete set[clip];
  const c = cleanSet(set);
  if (c) sets[archetype] = c;
  else delete sets[archetype];
  return sets;
}
/** How an agent plays his clips: his archetype's adjustments (sets), his own over them; null if none. */
export function animOf(a, sets = null) {
  const A = normalizeAgent(a);
  return A.kind === 'human' ? mergeSets(sets?.[A.archetype], A.anim) : null;
}

/**
 * An agent as a man of a squad (models/squad.js men[i]: his own role, experience, kit, tree, looks, name, his clips adjusted his way;
 * his companion at heel as the world spawns it, companionSpec: from lib, the agents' library, or its copy in him).
 */
export function agentToMan(a, animSets = null, lib = []) {
  const A = normalizeAgent(a);
  const anim = animOf(A, animSets);
  const comp = A.kind === 'human' ? companionSpec(A.companion, lib) : null;
  return { ...(comp ? { companion: comp } : {}), name: A.name, archetype: A.archetype, ...(A.sculpt ? { sculpt: A.sculpt } : {}), role: A.role, skill: A.skill, rank: A.rank, ...(A.kit ? { kit: { ...A.kit } } : {}), ...(A.skills ? { skills: A.skills.slice() } : {}), looks: { ...A.looks }, ...(A.body ? { body: { ...A.body } } : {}), ...(A.voice ? { voice: { ...A.voice } } : {}), ...(anim ? { anim } : {}), ...(A.nodeClips ? { nodeClips: JSON.parse(JSON.stringify(A.nodeClips)) } : {}), ...(A.props ? { props: A.props.map((p) => ({ ...p, offset: [...p.offset], rot: [...p.rot] })) } : {}) };
}

/** The vehicles a squad may have. */
export const SQUAD_VEHICLES = { none: null, jeep: { type: 'car', params: { heavy: true } }, suv: { type: 'suv', params: {} }, tank: { type: 'tank', params: {} } };

/**
 * A squad as a scene object (models/squad.js) from its design: { name, unit (call sign), side,
 * members: [agents], tactics: [squad skill ids] | null (all), vehicle: 'none' | 'jeep' | … }.
 * Its men in its params; its dogs (at their handlers' side), its animals (models/animal.js: with
 * it) and its vehicles (the members that are vehicles and the one picked; beside it, crewed by its
 * men when they mount) as its children. animSets: the archetypes' animation adjustments
 * (loadAnimSets), folded into each man's own so the scene stands on its own.
 */
export function squadFromAgents({ name = 'Squad', unit = 'Alpha', side = 'red', members = [], tactics = null, vehicle = 'none' } = {}, { animSets = null, lib = [] } = {}) {
  const A = members.map(normalizeAgent);
  const men = A.filter((a) => a.kind === 'human');
  const dogs = A.filter((a) => a.kind === 'dog');
  const children = dogs.map((d, k) => ({ type: 'dog', params: { name: d.name, breed: d.dog.breed, size: d.dog.size, side, unit, start: 'heel', tracking: d.dog.tracking, hunting: d.dog.hunting, guarding: d.dog.guarding, search: d.dog.search, ...(d.dog.groom ? { groom: d.dog.groom } : {}) }, x: 1.2 + k * 0.8, z: -0.8 }));
  A.filter((a) => a.kind === 'animal').forEach((a, k) => children.push({ type: 'animal', params: { species: a.animal.species, coat: a.animal.coat, size: a.animal.size, hunts: !!a.animal.hunts, count: 1, range: 4, ...(a.animal.groom ? { groom: a.animal.groom } : {}) }, x: -1.5 - k * 0.8, z: -1 }));
  const vs = A.filter((a) => a.kind === 'vehicle').map((a) => ({ type: a.vehicle.type, params: VEHICLE_TYPES[a.vehicle.type].paint ? { bodyColor: a.vehicle.paint } : {} }));
  const V = SQUAD_VEHICLES[vehicle];
  if (V) vs.unshift(V);
  vs.forEach((v, k) => children.push({ type: v.type, params: { ...v.params, side, ...(v.type === 'motorcycle' ? {} : { crewBoard: 'walk in' }) }, x: 5 + k * 5, z: -4, y: 'auto' }));
  // its members at their posts by their skills (the best at the wheel, the medic, the fire archers),
  // and what its skills make of its tactics (ai/crewSkills.js groupTactics: the leader's aggression, the team's morale)
  const menDef = men.map((m) => agentToMan(m, animSets, lib));
  const T = groupTactics(menDef, Array.isArray(tactics) ? tactics : null, { vehicle: vs[0]?.type ?? null });
  return {
    type: 'squad',
    params: {
      name, unit, side, size: Math.max(2, men.length), men: menDef, ...(Array.isArray(tactics) ? { training: 'custom', squadSkills: tactics.slice() } : {}),
      ...(T.style !== 'steady' ? { style: T.style, aggression: T.aggression, morale: T.morale } : {}),
    },
    ...(children.length ? { children } : {}),
  };
}

/* ================= the library as the Rig's picker uses it (editor/editor.js rigMenu, rig/agentPanel.js) ================= */

/** The kinds' headings in the picker. */
export const KIND_GROUPS = { human: 'Humans', dog: 'Animals', animal: 'Animals', vehicle: 'Vehicles' };
const SEEDED = 'fireSim.agents.seeded';
/**
 * The library, seeded the first time with the presets (AGENT_PRESETS: those missing by name are
 * added; an agent of the user's own is never replaced). Returns the list.
 */
export function ensureLibrary(storage = globalThis.localStorage) {
  const lib = loadLibrary(storage);
  let seeded = false;
  try {
    seeded = storage?.getItem(SEEDED) === '1';
  } catch {
    seeded = false;
  }
  if (!seeded) {
    for (const a of AGENT_PRESETS) if (!lib.some((q) => q.name === a.name)) lib.push(normalizeAgent(a));
    saveLibrary(lib, storage);
    try {
      storage?.setItem(SEEDED, '1');
    } catch {
      /* (storage off: seeded again next time) */
    }
  }
  return lib;
}
/** The library by kind, as the picker lists it: [{ kind, label, agents }] (kinds with none left out). */
export function agentMenu(lib) {
  return UI_KINDS.map((kind) => ({ kind, label: KIND_GROUPS[kind], agents: lib.filter((a) => uiKind(a.kind) === kind) })).filter((g) => g.agents.length);
}
/** A name not yet in the library: base, else "base 2", "base 3"... */
export function uniqueName(lib, base) {
  const b = String(base || 'Agent').trim().slice(0, 36) || 'Agent';
  if (!lib.some((a) => a.name === b)) return b;
  for (let n = 2; ; n++) if (!lib.some((a) => a.name === `${b} ${n}`)) return `${b} ${n}`;
}
/** What a new agent can start from: blank, the presets of its kind, the library's. → [[key, label]] ('p:Name' a preset, 'l:Name' the library's, '' blank). */
export function templatesFor(lib, kind) {
  // (a dog is an animal: the animal templates hold the dog breeds too)
  const same = (a) => a.kind === kind || (kind === 'animal' && a.kind === 'dog');
  return [['', 'Blank'], ...AGENT_PRESETS.filter(same).map((a) => [`p:${a.name}`, `Preset: ${a.name}`]), ...lib.filter(same).map((a) => [`l:${a.name}`, `Copy of: ${a.name}`])];
}
/** A new agent into the library: its name (made unique), its kind, from a template (templatesFor's key). Returns it. */
export function newAgent(lib, { name = '', kind = 'human', from = '' } = {}) {
  const src = from.startsWith('p:') ? AGENT_PRESETS.find((a) => a.name === from.slice(2)) : from.startsWith('l:') ? lib.find((a) => a.name === from.slice(2)) : null;
  const keep = src && (src.kind === kind || (kind === 'animal' && src.kind === 'dog'));
  const base = keep ? JSON.parse(JSON.stringify(src)) : { kind };
  const made = base.kind ?? kind;
  const a = normalizeAgent({ ...base, kind: made, name: uniqueName(lib, name || src?.name || KIND_LABELS[made].replace(/ \(.*/, '')) });
  lib.push(a);
  return a;
}
/** A copy under the next free name, beside it. Returns it (null: no such agent). */
export function duplicateAgent(lib, name) {
  const src = lib.find((a) => a.name === name);
  if (!src) return null;
  const a = normalizeAgent({ ...JSON.parse(JSON.stringify(src)), name: uniqueName(lib, `${src.name} copy`) });
  lib.splice(lib.indexOf(src) + 1, 0, a);
  return a;
}
/** Renamed (false: no such agent, an empty name, or the name taken). */
export function renameAgent(lib, from, to) {
  const a = lib.find((q) => q.name === from);
  const n = String(to ?? '').trim().slice(0, 40);
  if (!a || !n || (n !== from && lib.some((q) => q.name === n))) return false;
  a.name = n;
  return true;
}
export function deleteAgent(lib, name) {
  const i = lib.findIndex((a) => a.name === name);
  if (i < 0) return false;
  lib.splice(i, 1);
  return true;
}
/** The agent the Rig has selected (its name), kept in the browser. */
const SEL = 'fireSim.rigAgent';
export function loadRigAgent(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(SEL) || null;
  } catch {
    return null;
  }
}
export function saveRigAgent(name, storage = globalThis.localStorage) {
  try {
    if (name) storage?.setItem(SEL, name);
    else storage?.removeItem?.(SEL);
  } catch {
    /* (storage off) */
  }
}

/* ================= clips added to a skill tree's nodes (the skill tree overlay's + Add animation) ================= */

/** { node: [clip ids] } kept clean (null: none). */
export function cleanNodeClips(nc) {
  if (!nc || typeof nc !== 'object') return null;
  const o = {};
  for (const [n, L] of Object.entries(nc)) {
    const ids = (Array.isArray(L) ? L : []).filter((x) => typeof x === 'string' && x).filter((x, i, A) => A.indexOf(x) === i);
    if (ids.length) o[n] = ids;
  }
  return Object.keys(o).length ? o : null;
}
/** A clip added to a node of an agent's tree (his own). Returns the agent. */
export function addNodeClip(a, node, clip) {
  a.nodeClips = cleanNodeClips({ ...(a.nodeClips ?? {}), [node]: [...(a.nodeClips?.[node] ?? []), clip] });
  return a;
}
export function removeNodeClip(a, node, clip) {
  a.nodeClips = cleanNodeClips({ ...(a.nodeClips ?? {}), [node]: (a.nodeClips?.[node] ?? []).filter((c) => c !== clip) });
  return a;
}
/** The clips added for every agent of a kind ("for all agents of this kind"): { kind: { node: [ids] } }, in the browser. */
const KIND_CLIPS = 'fireSim.nodeClips';
export function loadKindClips(storage = globalThis.localStorage) {
  try {
    const S = JSON.parse(storage?.getItem(KIND_CLIPS) ?? '{}');
    const o = {};
    for (const k of KINDS) if (cleanNodeClips(S?.[k])) o[k] = cleanNodeClips(S[k]);
    return o;
  } catch {
    return {};
  }
}
export function saveKindClips(sets, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KIND_CLIPS, JSON.stringify(sets ?? {}));
    return true;
  } catch {
    return false;
  }
}
/** The clips a node of an agent's tree holds beyond its own acts: [{ id, scope: 'agent' | 'kind' }]. */
export function nodeClipsOf(a, node, kindSets = {}) {
  const own = a?.nodeClips?.[node] ?? [];
  const all = kindSets?.[a?.kind ?? 'human']?.[node] ?? [];
  return [...own.map((id) => ({ id, scope: 'agent' })), ...all.filter((id) => !own.includes(id)).map((id) => ({ id, scope: 'kind' }))];
}
/** An agent's added clips with his kind's folded in (what his figure and the world's man carry: ai/skills.js knows). */
export function mergedNodeClips(a, kindSets = {}) {
  const o = {};
  for (const src of [kindSets?.[a?.kind ?? 'human'], a?.nodeClips]) for (const [n, L] of Object.entries(src ?? {})) o[n] = [...new Set([...(o[n] ?? []), ...L])];
  return cleanNodeClips(o);
}
