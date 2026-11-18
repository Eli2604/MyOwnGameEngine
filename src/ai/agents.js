/**
 * Agents and squads as designed in the Rig (PLAN3 V). An agent: its name (a knight, a sniper, a
 * handler), the kind it is (human, dog), who it is deployed as (ai/archetypes.js), its role and
 * experience, its gear (ai/loadout.js kit), its skill tree (ai/skills.js; its animations follow:
 * editor/animations.js), its looks (clothing and its colour, skin, hair, tattoos, chains, ropes;
 * a dog: its breed and size). A squad: its name, its members (agents: men and dogs; a vehicle), its
 * tactics as a group (ai/squadSkills.js: strategies, drills, comms), its side.
 *
 * Kept in a library in the browser (localStorage) to use in any scene; a squad placed in a scene
 * carries its men's definitions in its params (models/squad.js men: each one as designed), its
 * dogs and its vehicle as objects of its own (its children), so the scene stands on its own.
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
export const KINDS = ['human', 'dog'];
const DEFAULT = { name: 'Soldier', kind: 'human', archetype: 'soldier', role: 'rifleman', skill: 'regular', rank: 'PVT', kit: null, skills: null, looks: null, dog: null };

export function normalizeAgent(a = {}) {
  const o = { ...DEFAULT, ...a };
  o.name = String(o.name || 'Agent').slice(0, 40);
  o.kind = KINDS.includes(o.kind) ? o.kind : 'human';
  o.looks = { ...Object.fromEntries(Object.entries(LOOKS).map(([k, F]) => [k, F.value])), ...(a.looks ?? {}) };
  if (o.kind === 'dog') o.dog = { breed: 'shepherd', size: 1, tracking: 0.8, hunting: 0.6, guarding: 0.7, search: 0.6, ...(a.dog ?? {}) };
  return o;
}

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

/** An agent as a man of a squad (models/squad.js men[i]: his own role, experience, kit, tree, looks, name). */
export function agentToMan(a) {
  const A = normalizeAgent(a);
  return { name: A.name, archetype: A.archetype, role: A.role, skill: A.skill, rank: A.rank, ...(A.kit ? { kit: { ...A.kit } } : {}), ...(A.skills ? { skills: A.skills.slice() } : {}), looks: { ...A.looks } };
}

/** The vehicles a squad may have. */
export const SQUAD_VEHICLES = { none: null, jeep: { type: 'car', params: { heavy: true } }, suv: { type: 'suv', params: {} }, tank: { type: 'tank', params: {} } };

/**
 * A squad as a scene object (models/squad.js) from its design: { name, unit (call sign), side,
 * members: [agents], tactics: [squad skill ids] | null (all), vehicle: 'none' | 'jeep' | … }.
 * Its men in its params; its dogs (at their handlers' side) and its vehicle (beside it, crewed by
 * its men when they mount) as its children.
 */
export function squadFromAgents({ name = 'Squad', unit = 'Alpha', side = 'red', members = [], tactics = null, vehicle = 'none' } = {}) {
  const A = members.map(normalizeAgent);
  const men = A.filter((a) => a.kind === 'human');
  const dogs = A.filter((a) => a.kind === 'dog');
  const children = dogs.map((d, k) => ({ type: 'dog', params: { name: d.name, breed: d.dog.breed, size: d.dog.size, side, unit, start: 'heel', tracking: d.dog.tracking, hunting: d.dog.hunting, guarding: d.dog.guarding, search: d.dog.search }, x: 1.2 + k * 0.8, z: -0.8 }));
  const V = SQUAD_VEHICLES[vehicle];
  if (V) children.push({ type: V.type, params: { ...V.params, side, crewBoard: 'walk in' }, x: 5, z: -4, y: 'auto' });
  return {
    type: 'squad',
    params: { name, unit, side, size: Math.max(2, men.length), men: men.map(agentToMan), ...(Array.isArray(tactics) ? { training: 'custom', squadSkills: tactics.slice() } : {}) },
    ...(children.length ? { children } : {}),
  };
}
