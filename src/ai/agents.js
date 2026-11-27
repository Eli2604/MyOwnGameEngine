import { SPECIES } from '../models/animal.js';
import { cleanSet, mergeSets } from '../operator/animAdjust.js';
import { normalizeBody } from '../sim/body.js';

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
  skin: { value: 'medium', options: ['light', 'medium', 'tan', 'dark'], label: 'Skin' },
  hair: { value: 'short', options: ['none', 'short', 'long', 'ponytail', 'beard'], label: 'Hair' },
  hairColour: { value: '#3a2a1c', label: 'Hair colour' },
  tattoos: { value: false, label: 'Tattoos (the forearms)' },
  chains: { value: false, label: 'Chains (across the chest)' },
  ropes: { value: false, label: 'Ropes (a coil over the shoulder)' },
};
export const KINDS = ['human', 'dog', 'animal', 'vehicle'];
export const KIND_LABELS = { human: 'Human', dog: 'Dog', animal: 'Animal (cat, big cat, bird, snake, ...)', vehicle: 'Vehicle (car, SUV, tank, motorbike)' };
/** The animals an agent can be (models/animal.js SPECIES) and the vehicles (their scene objects; the paint their bodyColor where they have one). */
export const ANIMALS = Object.keys(SPECIES);
export const VEHICLE_TYPES = { car: { label: 'Car', paint: true }, suv: { label: 'SUV', paint: false }, tank: { label: 'Tank', paint: false }, motorcycle: { label: 'Motorbike', paint: true } };
const DEFAULT = { name: 'Soldier', kind: 'human', archetype: 'soldier', role: 'rifleman', skill: 'regular', rank: 'PVT', kit: null, skills: null, looks: null, body: null, dog: null, animal: null, vehicle: null, anim: null };

export function normalizeAgent(a = {}) {
  const o = { ...DEFAULT, ...a };
  o.name = String(o.name || 'Agent').slice(0, 40);
  o.kind = KINDS.includes(o.kind) ? o.kind : 'human';
  o.looks = { ...Object.fromEntries(Object.entries(LOOKS).map(([k, F]) => [k, F.value])), ...(a.looks ?? {}) };
  if (o.kind === 'dog') o.dog = { breed: 'shepherd', size: 1, tracking: 0.8, hunting: 0.6, guarding: 0.7, search: 0.6, ...(a.dog ?? {}) };
  if (o.kind === 'animal') {
    const sp = SPECIES[a.animal?.species] ? a.animal.species : 'cat';
    o.animal = { size: 1, hunts: false, ...(a.animal ?? {}), species: sp };
    // (its coat one of its species': else its own)
    if (!SPECIES[sp].coats.includes(o.animal.coat)) o.animal.coat = 'auto';
  }
  if (o.kind === 'vehicle') o.vehicle = { type: 'car', paint: '#2f5fa8', ...(a.vehicle ?? {}) };
  if (o.kind === 'vehicle' && !VEHICLE_TYPES[o.vehicle.type]) o.vehicle.type = 'car';
  // (a human's body: his skeleton's proportions, sim/body.js; the average man: null)
  o.body = o.kind === 'human' ? normalizeBody(a.body) : null;
  // (a human's clips adjusted his way: only what changes something kept)
  o.anim = o.kind === 'human' ? cleanSet(a.anim) : null;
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

/** A few to start from (the library is empty the first time: the squad designer offers these). */
export const AGENT_PRESETS = [
  { name: 'Knight', kind: 'human', archetype: 'knight', kit: { primary: 'longsword', armour: 'plates' }, looks: { outfit: '#8a1c1c', outfitAmount: 0.7, hair: 'beard', chains: true } },
  { name: 'Samurai', kind: 'human', archetype: 'samurai', kit: { primary: 'katana' }, looks: { hair: 'ponytail', hairColour: '#111111' } },
  { name: 'Rifleman', kind: 'human', archetype: 'soldier', kit: { primary: 'rifle' }, looks: { ropes: true } },
  { name: 'Rex', kind: 'dog', dog: { breed: 'malinois', hunting: 0.9 } },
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

/** An agent as a man of a squad (models/squad.js men[i]: his own role, experience, kit, tree, looks, name, his clips adjusted his way). */
export function agentToMan(a, animSets = null) {
  const A = normalizeAgent(a);
  const anim = animOf(A, animSets);
  return { name: A.name, archetype: A.archetype, role: A.role, skill: A.skill, rank: A.rank, ...(A.kit ? { kit: { ...A.kit } } : {}), ...(A.skills ? { skills: A.skills.slice() } : {}), looks: { ...A.looks }, ...(A.body ? { body: { ...A.body } } : {}), ...(anim ? { anim } : {}) };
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
export function squadFromAgents({ name = 'Squad', unit = 'Alpha', side = 'red', members = [], tactics = null, vehicle = 'none' } = {}, { animSets = null } = {}) {
  const A = members.map(normalizeAgent);
  const men = A.filter((a) => a.kind === 'human');
  const dogs = A.filter((a) => a.kind === 'dog');
  const children = dogs.map((d, k) => ({ type: 'dog', params: { name: d.name, breed: d.dog.breed, size: d.dog.size, side, unit, start: 'heel', tracking: d.dog.tracking, hunting: d.dog.hunting, guarding: d.dog.guarding, search: d.dog.search }, x: 1.2 + k * 0.8, z: -0.8 }));
  A.filter((a) => a.kind === 'animal').forEach((a, k) => children.push({ type: 'animal', params: { species: a.animal.species, coat: a.animal.coat, size: a.animal.size, hunts: !!a.animal.hunts, count: 1, range: 4 }, x: -1.5 - k * 0.8, z: -1 }));
  const vs = A.filter((a) => a.kind === 'vehicle').map((a) => ({ type: a.vehicle.type, params: VEHICLE_TYPES[a.vehicle.type].paint ? { bodyColor: a.vehicle.paint } : {} }));
  const V = SQUAD_VEHICLES[vehicle];
  if (V) vs.unshift(V);
  vs.forEach((v, k) => children.push({ type: v.type, params: { ...v.params, side, ...(v.type === 'motorcycle' ? {} : { crewBoard: 'walk in' }) }, x: 5 + k * 5, z: -4, y: 'auto' }));
  return {
    type: 'squad',
    params: { name, unit, side, size: Math.max(2, men.length), men: men.map((m) => agentToMan(m, animSets)), ...(Array.isArray(tactics) ? { training: 'custom', squadSkills: tactics.slice() } : {}) },
    ...(children.length ? { children } : {}),
  };
}
