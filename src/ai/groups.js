import { SPECIES } from '../files/creatures.js';
import { BREEDS } from '../files/creatures.js';
import { SEA_SPECIES } from '../files/creatures.js';
import { normalizeAgent, agentToMan, withCompanionDef, SQUAD_VEHICLES, VEHICLE_TYPES } from './agents.js';
import { squadPreset, closeSquadTree } from './squadSkills.js';
import { readExampleItems } from '../files/exampleItems.js';
import { readPublicJson } from '../files/publicFiles.js';
import { parkMiller } from '../sim/rng.js';
import { DRILLS, drillSlots, ORDERS } from './formations.js';
import { normalizeMorale } from './groupMorale.js';
import { isStationSlot } from './stations.js';
import { normalizeOrders } from './orders.js';
import { FACTIONS, relationOf } from './factions.js';
import { ARCHETYPE_KEYS, SCULPT_KEYS } from './archetypes.js';
import { CUE_SOUNDS } from '../audio/cues.js';
import { VOCALS, normalizeVoice, VOICE_FIELDS } from '../audio/voice.js';
import FLEET_RULES from '../files/rules/fleets.json' with { type: 'json' };
import { duplicateRecord } from '../files/duplicate.js';
import { normalizeFlow } from './groupFlow.js';
import { normalizeArena } from './groupArena.js';
// (a member's own animal on a leash or free: FEAT-481)
import { normalizeMemberCompanion, withMemberCompanion } from './animalLink.js';
import { normalizeRide, RIDE_ANIMALS } from './groupRide.js';
// (WP-GROUPGRAPH4: a camp patrol's or cavalry's old team kept in a group, its members built by that model)
import { normalizeTeam } from './groupTeams.js';

/**
 * Groups of agents (the top bar's 👥 Groups module: editor/editor.js, src/editor/groups/): named groups,
 * kept in a library beside the agents' (ai/agents.js) and used across the editor (placed in Edit
 * world as one object that expands into its members: library/models/agentGroup.json; run by Play; named by
 * the Story).
 *
 * A group, as it is made:
 *   name, kind     a squad, a patrol, a crew (a vehicle's); a flock (birds), a herd (deer, cattle,
 *                  sheep, horses), a pack (dogs, wolves); a school (fish), a troop (apes)
 *   side           friend (blue: yours), enemy (red), neutral (nobody's)
 *   unit           a squad's call sign (two squads with one call sign are one squad)
 *   members        [{ agent: name, count }] agents of the library (humans, dogs, animals, vehicles),
 *                  or [{ species, count }] (GROUP_SPECIES: a bird, a deer, a wolf, a sardine, a gorilla…),
 *                  or (FEAT-193: groups of groups) [{ group, count, label? }] a sub-group: a library
 *                  group's id or name, or the group itself written in (its own members, sub-groups
 *                  in turn, to src/files/rules/fleets.json depth.max), or [{ vessel, crew, name?,
 *                  faction?, seed? }] a vessel (VESSELS) with her crew (a crew group's id or name, or
 *                  the group written in; none: her own default crew). memberList leaves both out (they
 *                  are not men of this group): subUnits lists them, ai/fleets.js commandTree runs them.
 *                  Placed, each agent's definition is copied into the group (agentDef), so a scene
 *                  stands on its own without the library.
 *   formation      its shape (FORMATIONS: a line, a wedge, a column, a circle, a loose herd, a flock
 *                  cloud), the spacing between members (m), its facing (degrees)
 *   behaviour      its mode (BEHAVIOURS: squad tactics, a patrol route, a crew's vehicle, flocking,
 *                  grazing and moving on, following a leader, holding) and its settings: the tactics
 *                  (ai/squadSkills.js ids), the route (posts and waits), the vehicle, the flocking
 *                  weights (separation, alignment, cohesion, a wander target), grazing (how long before
 *                  it moves on), following the leader, fleeing from threats (at, to)
 *                  and (FEAT-480) ride: the animals it rides as its vehicle (an elephant with a howdah, its men on
 *                  its seats: ai/groupRide.js)
 *   arena          (WP-GROUPFLOW) its test arena: obstacles its preview goes round (ai/groupArena.js); behaviour.graph
 *                  its behaviour as a graph (ai/groupFlow.js: stages, triggers, conditions, acts)
 *   home           the area it keeps to: a radius (m) or a polygon ([[x, z]…], in its own frame); or
 *                  `area`: a place in the world (a terrain ◩ area's id or name, ai/placeAreas.js), the
 *                  placed group's homeArea: resolved in world coordinates when the world is built
 *
 * Kept in the browser (localStorage fireSim.groups, as the agents are), exported and imported as JSON.
 * Pure logic: no three.js, no DOM.
 */

/** The kinds, with what they start as. cat: the picker's heading. */
export const GROUP_KINDS = {
  squad: { label: 'Squad', icon: '🪖', cat: 'units', formation: 'wedge', behaviour: 'tactics', members: 'agents' },
  patrol: { label: 'Patrol', icon: '◇', cat: 'units', formation: 'column', behaviour: 'patrol', members: 'agents' },
  crew: { label: 'Crew', icon: '🚙', cat: 'units', formation: 'column', behaviour: 'crew', members: 'agents' },
  flock: { label: 'Flock', icon: '🐦', cat: 'animals', formation: 'cloud', behaviour: 'flock', members: 'species' },
  herd: { label: 'Herd', icon: '🦌', cat: 'animals', formation: 'herd', behaviour: 'graze', members: 'species' },
  pack: { label: 'Pack', icon: '🐺', cat: 'animals', formation: 'column', behaviour: 'follow', members: 'species' },
  school: { label: 'School', icon: '🐟', cat: 'water', formation: 'cloud', behaviour: 'flock', members: 'species' },
  troop: { label: 'Troop', icon: '🦍', cat: 'water', formation: 'herd', behaviour: 'follow', members: 'species' },
  // the historic formations (ai/formations.js, sim/formations.js: PLAN3 EM): a body of foot, a troop of horse
  cohort: { label: 'Cohort (foot in close order)', icon: '🛡', cat: 'units', formation: 'testudo', behaviour: 'drill', members: 'agents' },
  horse: { label: 'Horse (a troop of riders)', icon: '🐎', cat: 'units', formation: 'cantabrian', behaviour: 'drill', members: 'agents' },
  // a fleet (FEAT-193): its members vessels with their crews and squadrons (sub-groups of vessels): ai/fleets.js, ai/commanders/fleet.js
  fleet: { label: 'Fleet (vessels with their crews, squadrons)', icon: '⚓', cat: 'units', formation: 'column', behaviour: 'hold', members: 'groups' },
  // rigged objects of the 📦 library (FEAT-181: a grove of palms, a platoon of tanks, a squadron of ships), each with its rig file
  objects: { label: 'Rigged objects (a grove, a platoon, a squadron)', icon: '📦', cat: 'things', formation: 'line', behaviour: 'hold', members: 'objects' },
};
/** The picker's headings, in its order. */
export const GROUP_CATS = { units: 'Squads, patrols and crews', animals: 'Flocks, herds and packs', water: 'Schools and troops', things: 'Rigged objects' };
export const SIDES = { friend: { label: 'Friend (on your side)', side: 'blue' }, enemy: { label: 'Enemy', side: 'red' }, neutral: { label: 'Neutral (nobody’s)', side: 'neutral' } };
/**
 * A group's faction (FEAT-268): an id of the factions file (src/files/rules/factions.json: a nation, an army's side),
 * or 'neutral' (nobody's). The AI takes friend and foe from it (ai/sides.js hostile, ai/factions.js relationOf); none
 * given: its side's (friend: blue, enemy: red, neutral). Its side then follows from it: friend when it is yours (blue)
 * or allied with you, neutral when neutral to you, else enemy.
 */
export const isFaction = (f) => f === 'neutral' || (typeof f === 'string' && !!FACTIONS[f]);
export function sideOfFaction(f) {
  if (f === 'neutral') return 'neutral';
  const r = relationOf(f, SIDES.friend.side);
  return r === 'self' || r === 'allied' ? 'friend' : r === 'neutral' ? 'neutral' : 'enemy';
}
/** The side the world's AI gives its members (a faction's id: ai/sides.js). */
export const groupSide = (G) => (isFaction(G?.faction) ? G.faction : SIDES[G?.side]?.side ?? 'red');
export const UNITS = ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo'];

/** The formations (spacing: the default between members, m). */
export const FORMATIONS = {
  line: { label: 'Line (abreast)', spacing: 2 },
  wedge: { label: 'Wedge', spacing: 3 },
  column: { label: 'Column (file)', spacing: 2.5 },
  circle: { label: 'Circle', spacing: 2 },
  herd: { label: 'Loose herd', spacing: 2.5 },
  // (on a vehicle or an object: each member at a station of it, formation.slots 'station:<id>': ai/stations.js)
  stations: { label: 'At stations (on a ship, a vehicle: its named places)', spacing: 1 },
  cloud: { label: 'Flock cloud', spacing: 1.2 },
  // the historic ones (ai/formations.js DRILLS: their drill, their shields, pikes and bows)
  ...Object.fromEntries(Object.entries(DRILLS).map(([k, D]) => [k, { label: D.label, spacing: D.spacing, drill: true }])),
};
/** The vessels a crew works (behaviour.vessel: src/ai/crews/crewGroups.js places its men aboard at her stations). */
export const VESSELS = { frigate: 'A frigate (her stations: the guns, the braces and lines, the capstan, the yards)', submarine: 'A submarine (her men’s stations below)' };
/** The drill's orders (ai/formations.js ORDERS: a cohort's, a troop of horse's). */
export { ORDERS };
/** The behaviours (a group's mode; fleeing from threats and following the leader are switches on any). */
export const BEHAVIOURS = {
  tactics: 'Squad tactics (its drilled strategies, drills, comms)',
  patrol: 'Patrol a route (posts and waits)',
  crew: "Crew a vehicle (they board it, the first drives)",
  flock: 'Flocking (separation, alignment, cohesion; a wander target)',
  graze: 'Graze and move on',
  follow: 'Follow the leader',
  hold: 'Hold (stay in formation)',
  drill: 'Drill (its orders: form, advance, halt, wheel, close, open, charge, retreat; its morale)',
};

/**
 * The general behaviour concept (the old fixed `mode` is now the first layer of a stack): a group is a
 * stack of named layers, each switchable and none of them exclusive. The locomotion layers (the old
 * modes) are tried in stack order and the first one switched on drives the movement; the modifier
 * layers (flee, morale) wrap it. Each layer carries its own named parameters (LAYER_PARAMS: ranges
 * the editor's sliders use, normalizeGroup clamps): a flocking layer's weights, a grazing layer's
 * moveOn, a flee layer's distances, a follow/patrol layer's speed multiplier. The legacy fields
 * (behaviour.flock, .graze, .flee, .follow, .morale.on) are kept in step with the layers (the layer
 * wins), so old groups, scenes and readers keep working unchanged; behaviour.mode is the primary
 * (first switched-on) locomotion layer.
 *
 * layersForMode(mode, behaviour): the stack a starting mode implies (the presets, the panel's mode
 * pick): its own layer on first, then the others (off), plus follow when the old switch was on.
 */
export const LAYER_ORDER = [...Object.keys(BEHAVIOURS), 'flee', 'morale'];
/** The layers' labels (the locomotion ones are the old modes'). */
export const LAYER_LABELS = { ...Object.fromEntries(Object.entries(BEHAVIOURS).map(([k, v]) => [k, v.split(' (')[0]])), flee: 'Flee from threats', morale: 'Morale (break and flee when it falls)' };
/** A layer's parameters, with their ranges: [min, max, default] (the editor's sliders, the clamps). */
export const LAYER_PARAMS = {
  flock: { separation: [0, 3, 1.5], alignment: [0, 3, 1], cohesion: [0, 3, 1], wander: [0, 3, 0.6], speed: [0.2, 20, 8] },
  graze: { moveOn: [2, 600, 25], speed: [0.05, 3, 0.35] },
  flee: { at: [1, 200, 18], to: [2, 400, 45] },
  follow: { speedMult: [0.2, 3, 1] },
  patrol: { speedMult: [0.2, 3, 1] },
  tactics: { speedMult: [0.2, 3, 1] },
  hold: { speedMult: [0.2, 3, 1] },
  crew: { speedMult: [0.2, 3, 1] },
  drill: { after: [0, 600, 3] },
  morale: {},
};
const layerParamsOf = (type, B = {}) => {
  const d = {};
  for (const [k, [, , def]] of Object.entries(LAYER_PARAMS[type] ?? {})) d[k] = def;
  if (type === 'flock') Object.assign(d, B.flock ?? {});
  else if (type === 'graze') Object.assign(d, B.graze ?? {});
  else if (type === 'flee') Object.assign(d, { at: B.flee?.at, to: B.flee?.to });
  else if (type === 'drill') d.after = B.drill?.after ?? d.after;
  for (const [k, [a, b, def]] of Object.entries(LAYER_PARAMS[type] ?? {})) d[k] = clamp(d[k], a, b, def);
  return d;
};
/** The stack a mode starts from (its layer first and on; follow on when the old switch was on; flee/morale from their switches). */
export function layersForMode(mode, B = {}) {
  const primary = BEHAVIOURS[mode] ? mode : 'hold';
  const out = [];
  for (const type of [primary, ...LAYER_ORDER.filter((t) => t !== primary)]) {
    const on = type === primary || (type === 'follow' && !!B.follow) || (type === 'flee' && !!B.flee?.on) || (type === 'morale' && !!B.morale?.on);
    out.push({ type, on, params: layerParamsOf(type, B) });
  }
  return out;
}
/** The primary behaviour: the first switched-on locomotion layer of the stack (else 'hold'). */
export function primaryModeOf(B = {}) {
  const L = (B.layers ?? []).find((q) => q.on && BEHAVIOURS[q.type]);
  return L?.type ?? (BEHAVIOURS[B.mode] ? B.mode : 'hold');
}
/** A layer of the stack by its type (null: not in it). */
export const layerOf = (B, type) => (B?.layers ?? []).find((q) => q.type === type) ?? null;
const normalizeLayers = (raw, B) => {
  const seen = new Set();
  const out = [];
  for (const q of Array.isArray(raw) ? raw : []) {
    if (!q || !LAYER_ORDER.includes(q.type) || seen.has(q.type)) continue;
    seen.add(q.type);
    const params = layerParamsOf(q.type, B);
    for (const [k, [a, b]] of Object.entries(LAYER_PARAMS[q.type] ?? {})) if (q.params?.[k] != null) params[k] = clamp(q.params[k], a, b, params[k]);
    out.push({ type: q.type, on: q.on !== false, params });
  }
  for (const type of LAYER_ORDER) if (!seen.has(type)) out.push({ type, on: false, params: layerParamsOf(type, B) });
  return out;
};

/**
 * Per-member rig bindings (behaviour.rigs): who a rig override applies to, and what it changes of the
 * rig the member was designed with (ai/agents.js: archetype, sculpt; sim/animals.js: coat, size;
 * audio/voice.js: voice). `who`: 'all', 'leader', 'member:<index>' (in memberList order), 'agent:<name>',
 * 'species:<key>'. Later bindings win over earlier ones on the fields they set.
 */
export const RIG_WHOS = ['all', 'leader'];
function normalizeRig(r) {
  if (!r || typeof r !== 'object') return null;
  const who = String(r.who ?? 'all');
  if (!/^(all|leader|member:\d+|agent:.{1,40}|species:.{1,40})$/.test(who)) return null;
  const o = { who };
  if (ARCHETYPE_KEYS.includes(r.archetype)) o.archetype = r.archetype;
  if (SCULPT_KEYS.includes(r.sculpt)) o.sculpt = r.sculpt;
  if (typeof r.coat === 'string' && r.coat.trim()) o.coat = r.coat.trim().slice(0, 40);
  if (r.size != null) o.size = clamp(r.size, 0.2, 3, 1);
  const v = normalizeVoice(r.voice);
  if (v) o.voice = v;
  return Object.keys(o).length > 1 ? o : null;
}
/** The rig override for one member ({ index, agent, species }): the bindings matching it, merged (later wins). */
export function rigForMember(B, ref = {}) {
  const o = {};
  for (const r of B?.rigs ?? []) {
    const hit = r.who === 'all' || (r.who === 'leader' && ref.index === 0) || r.who === `member:${ref.index}` || (ref.agent && r.who === `agent:${ref.agent}`) || (ref.species && r.who === `species:${ref.species}`);
    if (hit) Object.assign(o, r, ref.index === 0 ? {} : {});
  }
  const { who, ...rig } = o;
  return Object.keys(rig).length ? rig : null;
}

/**
 * Sound and speech cue rules (behaviour.cues): when something happens in the group's behaviour, who
 * makes a sound (a synthesised cue of audio/cues.js, a vocal of audio/voice.js) or says a line.
 * `event`: the group's moments (start, alarm, calm, halt at a post, moveOn to a new grazing spot);
 * `who`: 'leader' (the first member), 'all' or 'random' (one of them, chosen when it fires);
 * `kind`: 'sound' (id a CUE_SOUNDS key), 'vocal' (id a VOCALS kind) or 'speech' (text: the line).
 * They fire as events ({ type: 'groupCue', cue, by }) in the preview world (ai/groupBehaviour.js)
 * and in Play (sim/herds.js on alarm/moveOn).
 */
export const CUE_EVENTS = ['start', 'alarm', 'calm', 'halt', 'moveOn'];
export const CUE_EVENT_LABELS = { start: 'When it starts', alarm: 'When alarmed (a threat comes)', calm: 'When calm again', halt: 'At a halt (a post, a rest)', moveOn: 'When it moves on (a new spot)' };
function normalizeCueRule(c) {
  if (!c || typeof c !== 'object') return null;
  const event = CUE_EVENTS.includes(c.event) ? c.event : 'alarm';
  const kind = ['sound', 'vocal', 'speech'].includes(c.kind) ? c.kind : 'sound';
  if (kind === 'sound' && !CUE_SOUNDS[c.id]) return null;
  if (kind === 'vocal' && !VOCALS.includes(c.id)) return null;
  const o = { event, kind, who: ['leader', 'all', 'random'].includes(c.who) ? c.who : 'leader', on: c.on !== false, volume: clamp(c.volume, 0, 2, 1) };
  if (kind !== 'speech') o.id = c.id;
  if (kind === 'speech' && typeof c.text === 'string' && c.text.trim()) o.text = c.text.trim().slice(0, 120);
  return kind !== 'speech' || o.text ? o : null;
}
/** The cue rules for an event (the switched-on ones, in order). */
export const cuesForEvent = (B, event) => (B?.cues ?? []).filter((c) => c.on !== false && c.event === event);

/**
 * The species a group's members may be (besides the library's agents): the animals
 * (library/models/animal.json SPECIES), a wolf and a sheepdog (library/models/dog.json BREEDS: drawn and run as dogs),
 * the great apes (library/models/apes.json), the schooling fish (library/models/seaLife.json SEA_SPECIES).
 * as: 'animal' | 'dog' | 'ape' | 'fish'; ref: its species, breed or kind there; flies: a bird that flies (not a grounded one: the
 * chickens, the penguin; WP-FALKLANDS2), a flock of them placed aloft.
 */
export const GROUP_SPECIES = {
  ...Object.fromEntries(Object.entries(SPECIES).map(([k, S]) => [k, { label: S.label, as: 'animal', ref: k, flies: S.kind === 'bird' && !S.grounded }])),
  ...(BREEDS.wolf ? { wolf: { label: 'Grey wolf', as: 'dog', ref: 'wolf' } } : {}),
  sheepdog: { label: 'Sheepdog (a German shepherd)', as: 'dog', ref: 'shepherd' },
  gorilla: { label: 'Gorilla', as: 'ape', ref: 'gorilla' },
  chimpanzee: { label: 'Chimpanzee', as: 'ape', ref: 'chimpanzee' },
  ...Object.fromEntries(Object.entries(SEA_SPECIES).filter(([, S]) => S.school).map(([k, S]) => [k, { label: S.label, as: 'fish', ref: k }])),
};

const clamp = (v, a, b, d) => (Number.isFinite(+v) && v !== null && v !== '' ? Math.max(a, Math.min(b, +v)) : d);
const r2 = (v) => Math.round(v * 100) / 100 + 0; // (+ 0: no -0)
let seq = 1;
const newId = () => `g${Date.now().toString(36)}${(seq++).toString(36)}`;

/** A sub-group or a vessel's crew as a member gives it: a library group's id or name (a string), or the group written in (normalized, one level deeper). */
function subGroupRef(v, depth) {
  if (typeof v === 'string' && v.trim()) return v.trim().slice(0, 80);
  if (v && typeof v === 'object' && depth < FLEET_RULES.depth.max) return normalizeGroupAt(v, depth + 1);
  return null;
}
function normalizeMember(m, depth = 0) {
  if (!m || typeof m !== 'object') return null;
  // (FEAT-193: a sub-group; a vessel with her crew)
  if (m.group != null) {
    const ref = subGroupRef(m.group, depth);
    return ref ? { group: ref, count: Math.round(clamp(m.count, 1, 24, 1)), ...(m.label ? { label: String(m.label).slice(0, 60) } : {}) } : null;
  }
  if (typeof m.vessel === 'string' && VESSELS[m.vessel]) {
    const crew = m.crew != null ? subGroupRef(m.crew, depth) : null;
    return {
      vessel: m.vessel,
      ...(crew ? { crew } : {}),
      ...(m.name ? { name: String(m.name).slice(0, 60) } : {}),
      ...(isFaction(m.faction) ? { faction: m.faction } : {}),
      ...(Number.isFinite(+m.seed) && m.seed !== null && m.seed !== '' ? { seed: Math.round(+m.seed) } : {}),
    };
  }
  if (typeof m.agent === 'string' && m.agent) return { agent: m.agent.slice(0, 40), count: Math.round(clamp(m.count, 1, 24, 1)), ...(m.agentDef ? { agentDef: normalizeAgent(m.agentDef) } : {}), ...normalizeMemberCompanion(m) };
  if (GROUP_SPECIES[m.species]) return { species: m.species, count: Math.round(clamp(m.count, 1, 200, 1)) };
  // (a 📦 library object, rigged: its id, its rig file 'file' or 'file#rig' (rig/rigFiles.js), its name to show)
  if (typeof m.object === 'string' && m.object) return { object: m.object.slice(0, 80), count: Math.round(clamp(m.count, 1, 200, 1)), ...(typeof m.rig === 'string' && m.rig ? { rig: m.rig.slice(0, 80) } : {}), ...(m.label ? { label: String(m.label).slice(0, 60) } : {}) };
  return null;
}
function normalizeRoute(R) {
  return (Array.isArray(R) ? R : [])
    .filter((q) => q && Number.isFinite(+q.x) && Number.isFinite(+q.z))
    .slice(0, 64)
    .map((q) => ({ x: r2(+q.x), z: r2(+q.z), wait: clamp(q.wait, 0, 600, 0), ...(q.post ? { post: true } : {}) }));
}

/** A group made sound (old files load as they were; a sub-group's members one level deeper: FEAT-193). */
export function normalizeGroup(g = {}) {
  return normalizeGroupAt(g, 0);
}
function normalizeGroupAt(g, depth) {
  const kind = GROUP_KINDS[g?.kind] ? g.kind : 'squad';
  const K = GROUP_KINDS[kind];
  const units = K.cat === 'units';
  const F = g?.formation ?? {};
  const shape = FORMATIONS[F.shape] ? F.shape : K.formation;
  const b = g?.behaviour ?? {};
  const fl = b.flock ?? {};
  const gr = b.graze ?? {};
  const fe = b.flee ?? {};
  const H = g?.home ?? {};
  // (the members' stations on a vehicle: 'station:<id>' slots, patterns allowed, ai/stations.js; only kept where given)
  const slots = (Array.isArray(F.slots) ? F.slots : []).filter((s) => isStationSlot(s)).map((s) => s.slice(0, 80)).slice(0, 256);
  const poly = (Array.isArray(H.points) ? H.points : []).filter((q) => Array.isArray(q) && Number.isFinite(+q[0]) && Number.isFinite(+q[1])).map((q) => [r2(+q[0]), r2(+q[1])]);
  // (the layer stack drives the legacy fields: a group written either way reads the same. A saved
  // stack wins where it speaks; a field no layer carries (tactics, route, vehicle, morale beyond on)
  // keeps its old meaning. The primary mode is the first switched-on locomotion layer)
  const layers = normalizeLayers(Array.isArray(b.layers) && b.layers.length ? b.layers : null, b);
  const beh = {
      mode: BEHAVIOURS[b.mode] ? b.mode : K.behaviour,
      tactics: Array.isArray(b.tactics) ? closeSquadTree(b.tactics) : units ? squadPreset('regular') : null,
      route: normalizeRoute(b.route),
      order: ['loop', 'back and forth', 'one way'].includes(b.order) ? b.order : 'loop',
      vehicle: Object.hasOwn(SQUAD_VEHICLES, b.vehicle) ? b.vehicle : 'none',
      threat: Array.isArray(b.threat) && b.threat.length >= 2 ? [r2(+b.threat[0] || 0), r2(+b.threat[1] || 0)] : [0, -20],
      flock: { separation: clamp(fl.separation, 0, 3, 1.5), alignment: clamp(fl.alignment, 0, 3, 1), cohesion: clamp(fl.cohesion, 0, 3, 1), wander: clamp(fl.wander, 0, 3, 0.6), speed: clamp(fl.speed, 0.2, 20, kind === 'school' ? 0.8 : 8) },
      graze: { moveOn: clamp(gr.moveOn, 2, 600, 25), speed: clamp(gr.speed, 0.05, 3, 0.35) },
      follow: typeof b.follow === 'boolean' ? b.follow : kind === 'pack' || kind === 'troop' || kind === 'patrol' || kind === 'herd',
      flee: { on: typeof fe.on === 'boolean' ? fe.on : !units, at: clamp(fe.at, 1, 200, 18), to: clamp(fe.to, 2, 400, 45) },
      morale: normalizeMorale(b.morale, K.behaviour === 'drill'),
      drill: { order: ORDERS[b.drill?.order] ? b.drill.order : 'form', then: ORDERS[b.drill?.then] ? b.drill.then : 'advance', after: clamp(b.drill?.after, 0, 600, 3), skill: b.drill?.skill == null ? null : clamp(b.drill.skill, 0, 1, 0.6) },
      layers: layersForMode(BEHAVIOURS[b.mode] ? b.mode : K.behaviour, b),
      rigs: (Array.isArray(b.rigs) ? b.rigs : []).map(normalizeRig).filter(Boolean).slice(0, 32),
      cues: (Array.isArray(b.cues) ? b.cues : []).map(normalizeCueRule).filter(Boolean).slice(0, 32),
      // (a ship's crew: the vessel it works, its members at her stations; only kept where given)
      ...(VESSELS[b.vessel] ? { vessel: b.vessel } : {}),
      // (FEAT-480: the animals it rides, an elephant with its howdah, saddled horses: ai/groupRide.js; only kept where given)
      ...(normalizeRide(b.ride) ? { ride: normalizeRide(b.ride) } : {}),
      // (WP-GROUPGRAPH4: a scene's camp patrol or cavalry made a group: its old team ({ model, params }), whose model builds its
      // members from the group's count, route and side, ai/groupTeams.js; only kept where given)
      ...(normalizeTeam(b.team) ? { team: normalizeTeam(b.team) } : {}),
      // (its orders as data, ai/orders.js: whom each takes, what it drives, its priority, when it is given; only kept where given)
      ...(Array.isArray(b.orders) && normalizeOrders(b.orders).length ? { orders: normalizeOrders(b.orders) } : {}),
      // (WP-GROUPFLOW: its behaviour as a graph, ai/groupFlow.js; only kept where one was made: an old group's is made from its behaviour when shown, flowOf)
      ...(normalizeFlow(b.graph) ? { graph: normalizeFlow(b.graph) } : {}),
  };
  // (a saved stack, where one was written, is the authority: its parameters land on the legacy
  // fields, its switches on follow/flee/morale.on, its first locomotion layer on mode)
  // (a saved stack is the authority where it speaks; with no saved stack the layers mirror the
  // legacy fields, so the Behaviour section's old controls and the new layer sliders agree)
  {
    const sync = (t, params) => { const q = beh.layers.find((x) => x.type === t); if (q) q.params = { ...q.params, ...params }; };
    sync('flock', { ...beh.flock });
    sync('graze', { ...beh.graze });
    sync('drill', { after: beh.drill.after });
    const setOn = (t, on) => { const q = beh.layers.find((x) => x.type === t); if (q) q.on = !!on; };
    // (no saved stack: the old switches set the layer switches; with a saved stack the block below
    // sets the fields from the layers instead, so the two never fight)
    if (!(Array.isArray(b.layers) && b.layers.length)) { setOn('follow', beh.follow); setOn('flee', beh.flee.on); setOn('morale', beh.morale.on); }
    const fl = beh.layers.find((q) => q.type === 'flee');
    if (fl) fl.params = { ...fl.params, at: beh.flee.at, to: beh.flee.to };
  }
  if (Array.isArray(b.layers) && b.layers.length) {
    const stack = normalizeLayers(b.layers, b);
    beh.layers = stack;
    const find = (t) => stack.find((q) => q.type === t);
    if (find('flock')) beh.flock = { ...find('flock').params };
    if (find('graze')) beh.graze = { ...find('graze').params };
    if (find('flee')) beh.flee = { ...beh.flee, on: !!find('flee').on, at: find('flee').params.at, to: find('flee').params.to };
    beh.follow = !!find('follow')?.on;
    beh.morale = { ...beh.morale, on: !!find('morale')?.on };
    if (find('drill')) beh.drill = { ...beh.drill, after: find('drill').params.after };
    beh.mode = primaryModeOf({ layers: stack, mode: beh.mode });
  }
  return {
    id: typeof g?.id === 'string' && g.id ? g.id.slice(0, 40) : newId(),
    name: String(g?.name || K.label).slice(0, 40),
    kind,
    notes: String(g?.notes ?? '').slice(0, 500),
    side: isFaction(g?.faction) ? sideOfFaction(g.faction) : SIDES[g?.side] ? g.side : units ? 'enemy' : 'neutral',
    // (its faction when not its side's own: friend blue, enemy red, neutral; groupSide reads either)
    ...(isFaction(g?.faction) && g.faction !== SIDES[sideOfFaction(g.faction)].side ? { faction: g.faction } : {}),
    unit: UNITS.includes(g?.unit) ? g.unit : 'Alpha',
    members: (Array.isArray(g?.members) ? g.members : []).map((m) => normalizeMember(m, depth)).filter(Boolean),
    formation: { shape, spacing: clamp(F.spacing, 0.3, kind === 'objects' ? 200 : 20, FORMATIONS[shape].spacing), facing: clamp(F.facing, -360, 360, 0), ...(slots.length ? { slots } : {}) },
    behaviour: beh,
    // (WP-GROUPFLOW: its test arena, ai/groupArena.js: the walls, low walls, doors, cover, fires and cars its preview goes round; not a scene)
    ...(normalizeArena(g?.arena) ? { arena: normalizeArena(g.arena) } : {}),
    home: { shape: H.shape === 'polygon' && poly.length >= 3 ? 'polygon' : 'radius', r: clamp(H.r, 2, 400, units ? 25 : 30), ...(poly.length >= 3 ? { points: poly } : {}), ...(typeof H.area === 'string' && H.area.trim() ? { area: H.area.trim().slice(0, 120) } : {}) },
  };
}

/** The group's members one by one (a count of 3 is three), resolved: [{ as: 'man' | 'dog' | 'animal' | 'ape' | 'fish' | 'vehicle', agent?, species?, ref? }]. */
export function memberList(g, lib = []) {
  const out = [];
  for (const m of normalizeGroup(g).members) {
    if (m.agent) {
      const A = m.agentDef ?? lib.find((a) => a.name === m.agent);
      if (!A) continue;
      // (the entry's own animal over its agent's: on a leash or free, FEAT-481 ai/animalLink.js)
      const a = withMemberCompanion(normalizeAgent(A), m);
      const as = a.kind === 'human' ? 'man' : a.kind;
      for (let k = 0; k < m.count; k++) out.push({ as, agent: a, ...(a.kind === 'animal' ? { ref: a.animal.species } : a.kind === 'dog' ? { ref: a.dog.breed } : {}) });
    } else if (m.object) {
      for (let k = 0; k < m.count; k++) out.push({ as: 'object', object: m.object, ...(m.rig ? { rig: m.rig } : {}), label: m.label ?? m.object });
    } else if (m.group != null || m.vessel) {
      // (a sub-group, a vessel: not men of this group, subUnits)
      continue;
    } else {
      const S = GROUP_SPECIES[m.species];
      for (let k = 0; k < m.count; k++) out.push({ as: S.as, species: m.species, ref: S.ref, ...(S.flies ? { flies: true } : {}) });
    }
  }
  return out;
}
/**
 * Its sub-groups and vessels (FEAT-193), one by one (a count of 2 is two): [{ as: 'group', group, label? } |
 * { as: 'vessel', vessel, crew, name?, faction?, seed? }]; a group or crew given by its id or name resolved from
 * groups (a library of groups; not found: null, a vessel then has her own default crew).
 */
export function subUnits(g, groups = []) {
  const find = (r) => (typeof r === 'string' ? groupById(groups, r) ?? groupByName(groups, r) : r) ?? null;
  const out = [];
  for (const m of normalizeGroup(g).members) {
    if (m.group != null) {
      const G = find(m.group);
      if (!G) continue;
      for (let k = 0; k < m.count; k++) out.push({ as: 'group', group: normalizeGroup(G), ...(m.label ? { label: m.label } : {}) });
    } else if (m.vessel) out.push({ as: 'vessel', vessel: m.vessel, crew: m.crew != null ? find(m.crew) : null, ...(m.name ? { name: m.name } : {}), ...(m.faction ? { faction: m.faction } : {}), ...(m.seed != null ? { seed: m.seed } : {}) });
  }
  return out;
}
/** What the group is, in a few words (the picker's tooltips, the stage's read-out). */
export function describeGroup(g, lib = []) {
  const G = normalizeGroup(g);
  const L = memberList(G, lib);
  const by = {};
  for (const m of L) {
    const k = m.agent?.name ?? GROUP_SPECIES[m.species]?.label.replace(/ \(.*/, '') ?? m.as;
    by[k] = (by[k] ?? 0) + 1;
  }
  const what = Object.entries(by).map(([k, n]) => `${n} × ${k}`).join(', ') || 'no members';
  // (FEAT-480: what it rides)
  const ride = G.behaviour.ride ? `; riding ${G.behaviour.ride.count} × ${RIDE_ANIMALS[G.behaviour.ride.animal].species}` : '';
  return `${GROUP_KINDS[G.kind].label.toLowerCase()}: ${what}; ${FORMATIONS[G.formation.shape].label.toLowerCase()}; ${G.side}${G.faction ? ` (${FACTIONS[G.faction]?.name ?? G.faction})` : ''}${ride}`;
}

/** A little seeded random (the same group spreads the same way). */
export const rngOf = (seed = 1) => parkMiller(Math.abs(seed));
const seedOf = (str) => [...String(str)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 99991, 7);

/**
 * Where each of n members stands in a formation, the leader (0) first at the origin, the group facing
 * −z (turned by facing): [[x, y, z]]. A loose herd and a flock cloud are spread at random (seeded)
 * with no two closer than ~0.7 × the spacing; a flock of birds in the air (aloft: y up a few metres).
 */
export function formationSlots(shape, n, spacing = 2, { seed = 1, aloft = false, facing = 0 } = {}) {
  const s = spacing;
  const P = [];
  const R = rngOf(seed);
  for (let k = 0; k < n; k++) {
    if (shape === 'line' || shape === 'stations') P.push([(k % 2 ? 1 : -1) * Math.ceil(k / 2) * s, 0, 0]);
    else if (shape === 'wedge') {
      const row = Math.ceil(k / 2);
      P.push([(k % 2 ? -1 : 1) * row * s * 0.8, 0, row * s * 0.7]);
    } else if (DRILLS[shape]) {
      // (the historic formations: their ranks and files, the square's rings, the horse archers' ring;
      // the first of them, the leader, at the origin as in the others)
      const D = (P.drill ??= drillSlots(shape, n, s));
      P.push([D[k].at[0] - D[0].at[0], 0, D[k].at[1] - D[0].at[1]]);
    } else if (shape === 'column') P.push([0, 0, k * s]);
    else if (shape === 'circle') {
      const r = Math.max(s, (n * s) / (2 * Math.PI));
      const a = (k / n) * Math.PI * 2;
      P.push([Math.sin(a) * r, 0, Math.cos(a) * r - r]);
    } else {
      // (a loose herd, a cloud: spread in a disc that grows with them; no two too close)
      const cloud = shape === 'cloud';
      const rad = s * Math.sqrt(n) * (cloud ? 0.7 : 0.9);
      let best = null;
      for (let t = 0; t < 30; t++) {
        const a = R() * Math.PI * 2, r = k === 0 ? 0 : rad * Math.sqrt(R());
        const q = [Math.cos(a) * r, cloud ? (aloft ? 4 + R() * s * 2 : (R() - 0.5) * s * 1.5) : 0, Math.sin(a) * r];
        const d = P.reduce((m, p) => Math.min(m, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2])), Infinity);
        if (!best || d > best.d) best = { q, d };
        if (d >= s * 0.7) break;
      }
      P.push(best.q);
    }
  }
  if (aloft && shape !== 'cloud') for (const p of P) p[1] += 5;
  if (facing) {
    const a = (facing * Math.PI) / 180, c = Math.cos(a), sn = Math.sin(a);
    for (const p of P) [p[0], p[2]] = [p[0] * c + p[2] * sn, -p[0] * sn + p[2] * c];
  }
  return P.map((p) => p.map(r2));
}

/** The members in formation: memberList with each one's slot ([x, y, z] in the group's frame). Vehicles stand beside it (no slot). */
export function placeMembers(g, lib = []) {
  const G = normalizeGroup(g);
  const L = memberList(G, lib);
  const inForm = L.filter((m) => m.as !== 'vehicle' && m.as !== 'fish' && m.as !== 'ape');
  const aloft = G.kind === 'flock' && inForm.every((m) => m.flies);
  const S = formationSlots(G.formation.shape, inForm.length, G.formation.spacing, { seed: seedOf(G.id), aloft, facing: G.formation.facing });
  inForm.forEach((m, k) => (m.slot = S[k]));
  // (at stations on a vehicle: each his slot's station, ai/stations.js slotStations expands its patterns on the vehicle)
  if (G.formation.slots?.length) inForm.forEach((m, k) => (m.stationSlot = G.formation.slots[k % G.formation.slots.length]));
  // (a school's fish and a troop's apes: their own sims lay them out, from the group's centre)
  for (const m of L) if (m.as === 'fish' || m.as === 'ape') m.slot = [0, 0, 0];
  return L;
}

/** A route as the patrol's text (ai/patrol.js patrolPath): "x,z 4s look; …" (a post: look round there). */
export function routeText(route = []) {
  return route.map((q) => `${q.x},${q.z}${q.wait ? ` ${q.wait}s` : ''}${q.post ? ' look' : ''}`).join('; ');
}
/** The group's home area as a polygon (a radius: 12 corners round its centre). */
export function homePolygon(home) {
  if (home?.shape === 'polygon' && home.points?.length >= 3) return home.points;
  const r = home?.r ?? 25;
  return Array.from({ length: 12 }, (_, k) => [r2(Math.sin((k / 12) * Math.PI * 2) * r), r2(Math.cos((k / 12) * Math.PI * 2) * r)]);
}
/** Is (x, z) in the home area? */
export function inHome(home, x, z) {
  if (home?.shape !== 'polygon' || !(home.points?.length >= 3)) return Math.hypot(x, z) <= (home?.r ?? 25);
  let inside = false;
  const P = home.points;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) inside = !inside;
  return inside;
}

/**
 * The group copied with its agents' definitions in it (each agent member's agentDef), so a scene that
 * holds it stands on its own without the library.
 */
export function withAgentDefs(g, lib = []) {
  const G = normalizeGroup(JSON.parse(JSON.stringify(g)));
  for (const m of G.members) if (m.agent && !m.agentDef) {
    const A = lib.find((a) => a.name === m.agent);
    if (A) m.agentDef = normalizeAgent(A);
  }
  // (a man's companion of the library, 'agent:Rex': its copy in him too)
  for (const m of G.members) if (m.agentDef?.companion) m.agentDef = withCompanionDef(m.agentDef, lib);
  // (a sub-group or a vessel's crew written in: its agents' definitions in it too)
  for (const m of G.members) {
    if (m.group && typeof m.group === 'object') m.group = withAgentDefs(m.group, lib);
    if (m.crew && typeof m.crew === 'object') m.crew = withAgentDefs(m.crew, lib);
  }
  return G;
}

/**
 * The group as a scene object (library/models/agentGroup.json): one object that expands into its members when
 * the world is built; its id, its name and a copy of its definition (with the agents' own) in its
 * params; a patrol's route as its drawn patrol path (editable in Edit world: editor/patrolPanel.js).
 */
export function groupParams(g, lib = [], { animSets = null } = {}) {
  const G = withAgentDefs(g, lib);
  return {
    name: G.name,
    groupId: G.id,
    kind: G.kind,
    side: G.side,
    unit: G.unit,
    def: G,
    ...(animSets ? { animSets } : {}),
    // (a group keeping its old team walks its own round; its route changed: ai/groupTeams.js teamParams)
    patrolPath: G.behaviour.mode === 'patrol' && !G.behaviour.team ? routeText(G.behaviour.route) : '',
    patrolOrder: G.behaviour.order,
    threatX: G.behaviour.threat[0],
    threatZ: G.behaviour.threat[1],
    // (its home a place in the world: ai/placeAreas.js; the placed group's own from then on)
    ...(G.home.area ? { homeArea: G.home.area } : {}),
  };
}
/** The group's vehicles (a crew's, its vehicle members): scene objects beside it (the object's children). */
export function groupVehicles(g, lib = []) {
  const G = normalizeGroup(g);
  const side = groupSide(G);
  // (a ship's crew: the vessel itself, at sea, its crew this group at her stations: src/ai/crews/crewGroups.js)
  if (G.behaviour.vessel === 'frigate') return [{ type: 'frigate', params: { hull: false, sails: 'furled', crewGroup: withAgentDefs(G, lib) }, x: 0, z: 0 }];
  if (G.behaviour.vessel === 'submarine') return [{ type: 'submarine', params: {}, x: 0, z: 0 }];
  // (a fleet, FEAT-193: its vessels in line ahead, each with her crew written in and her flag, tagged with the
  // fleet and her place in it; the first carries the fleet's definition: src/ai/commanders/fleet.js binds them)
  const ves = subUnits(G).filter((u) => u.as === 'vessel');
  if (ves.length) {
    const S = formationSlots('column', ves.length, FLEET_RULES.line.spacing, { facing: G.formation.facing });
    return ves.map((u, k) => ({
      type: u.vessel,
      params: { ...(u.vessel === 'frigate' ? { hull: false, sails: 'set' } : {}), ...(u.faction || G.faction ? { nation: u.faction ?? G.faction } : {}), ...(u.crew ? { crewGroup: withAgentDefs(u.crew, lib) } : {}), ...(u.seed != null ? { seed: u.seed } : {}), ...(u.name ? { label: u.name } : {}), fleet: G.id, fleetSlot: k, ...(k === 0 ? { fleetDef: withAgentDefs(G, lib) } : {}) },
      x: S[k][0],
      z: S[k][2],
    }));
  }
  const vs = memberList(G, lib).filter((m) => m.as === 'vehicle').map((m) => ({ type: m.agent.vehicle.type, params: VEHICLE_TYPES[m.agent.vehicle.type]?.paint ? { bodyColor: m.agent.vehicle.paint } : {} }));
  const V = SQUAD_VEHICLES[G.behaviour.vehicle];
  if (V) vs.unshift(V);
  const out = vs.map((v, k) => ({ type: v.type, params: { ...v.params, side, ...(v.type === 'motorcycle' ? {} : { crewBoard: 'walk in' }) }, x: 5 + k * 5, z: -4, y: 'auto' }));
  // (its rigged objects of the 📦 library: each placed in its formation's slot, as + Add › From 📦 Objects places one)
  for (const m of placeMembers(G, lib)) if (m.as === 'object') out.push({ type: 'imported', params: { id: m.object, ...(m.rig ? { rig: m.rig } : {}) }, x: m.slot[0], z: m.slot[2], y: 'auto' });
  return out;
}
export function groupObject(g, lib = [], o = {}) {
  const kids = groupVehicles(g, lib);
  return { type: 'agentGroup', params: groupParams(g, lib, o), ...(kids.length ? { children: kids } : {}) };
}
/** A man of the group as the squad model takes him (ai/agents.js agentToMan). */
export const manOf = (m, animSets = null) => agentToMan(m.agent, animSets);

/* ================= the presets ================= */

/**
 * The library's group examples (FEAT-205: their files are the source, public/examples/groups/: each a group file and its
 * entry in the folder's index; files/exampleItems.js reads them; the rig files' way, read before this module's
 * importers run): [{ id, title, category, file }]. The ships' crews among them are ai/crews/crewGroups.js's.
 */
export const GROUP_EXAMPLE_FILES = await readExampleItems('groups');
/** The groups to start from (the library is seeded with them once: ensureGroups): the examples whose id is preset-…. */
export const GROUP_PRESETS = GROUP_EXAMPLE_FILES.flatMap((e) => e.file?.groups ?? []).filter((g) => String(g?.id ?? '').startsWith('preset-'));

/**
 * A group of the library by what a link names (?mode=groups&group=…: WP-FIX13): its id (preset-sniper), its name
 * (Sniper team), or the id of the example file it comes from (sniper-team: public/examples/groups/). null when none
 * is (a scene's id, fightYard, is not a group: ?project=fightYard opens it; sceneNamed says which).
 */
export function findGroup(lib, id) {
  if (id == null || id === '') return null;
  const own = lib.find((q) => q.id === id) ?? lib.find((q) => q.name === id);
  if (own) return own;
  const ids = (GROUP_EXAMPLE_FILES.find((e) => e.id === id)?.file?.groups ?? []).map((g) => g?.id);
  return lib.find((q) => ids.includes(q.id)) ?? null;
}

/**
 * What a link's group= names when it is no group (WP-FIGHTYARD): a scene of the examples (public/examples/scenes/index.json:
 * a project's id, fightYard, or the id of a scene file in one) → { id, title } of its project (?project=<id> opens it), or null.
 */
export async function sceneNamed(id) {
  if (id == null || id === '') return null;
  try {
    const I = await readPublicJson('examples/scenes/index.json');
    const P = (I?.projects ?? []).find((p) => p.id === id || (p.scenes ?? []).some((s) => String(s).split('/').pop().replace(/(\.scene)?\.json$/i, '') === id));
    return P ? { id: P.id, title: P.title ?? P.id } : null;
  } catch {
    return null;
  }
}

/* ================= the library (as the agents': ai/agents.js) ================= */

const KEY = 'fireSim.groups';
const SEEDED = 'fireSim.groups.seeded';
const SEL = 'fireSim.group';
export function loadGroups(storage = globalThis.localStorage) {
  try {
    const L = JSON.parse(storage?.getItem(KEY) ?? '[]');
    return Array.isArray(L) ? L.map(normalizeGroup) : [];
  } catch {
    return [];
  }
}
export function saveGroups(list, storage = globalThis.localStorage) {
  try {
    storage?.setItem(KEY, JSON.stringify(list.map(normalizeGroup)));
    return true;
  } catch {
    return false;
  }
}
/** The library, seeded once with the presets (one deleted is not put back). */
export function ensureGroups(storage = globalThis.localStorage) {
  const lib = loadGroups(storage);
  let seeded = false;
  try {
    seeded = storage?.getItem(SEEDED) === '1';
  } catch {
    seeded = false;
  }
  if (!seeded) {
    for (const g of GROUP_PRESETS) if (!lib.some((q) => q.id === g.id || q.name === g.name)) lib.push(normalizeGroup(g));
    saveGroups(lib, storage);
    try {
      storage?.setItem(SEEDED, '1');
    } catch {
      /* (storage off: seeded again next time) */
    }
  }
  return lib;
}
/** The library by heading, as the picker lists it: [{ cat, label, groups }] (headings with none left out). */
export function groupMenu(lib) {
  return Object.entries(GROUP_CATS).map(([cat, label]) => ({ cat, label, groups: lib.filter((g) => GROUP_KINDS[g.kind]?.cat === cat) })).filter((c) => c.groups.length);
}
export function uniqueGroupName(lib, base) {
  const b = String(base || 'Group').trim().slice(0, 36) || 'Group';
  if (!lib.some((g) => g.name === b)) return b;
  for (let n = 2; ; n++) if (!lib.some((g) => g.name === `${b} ${n}`)) return `${b} ${n}`;
}
/** What a new group can start from: blank, the presets of its kind, the library's of its kind ('p:id', 'l:id', ''). */
export function groupTemplatesFor(lib, kind) {
  return [['', 'Blank'], ...GROUP_PRESETS.filter((g) => g.kind === kind).map((g) => [`p:${g.id}`, `Preset: ${g.name}`]), ...lib.filter((g) => g.kind === kind).map((g) => [`l:${g.id}`, `Copy of: ${g.name}`])];
}
/** A new group into the library (its name made unique), of a kind, from a template. Returns it. */
export function newGroup(lib, { name = '', kind = 'squad', from = '' } = {}) {
  const src = from.startsWith('p:') ? GROUP_PRESETS.find((g) => g.id === from.slice(2)) : from.startsWith('l:') ? lib.find((g) => g.id === from.slice(2)) : null;
  const base = src && src.kind === kind ? JSON.parse(JSON.stringify(src)) : { kind };
  delete base.id;
  const g = normalizeGroup({ ...base, kind, name: uniqueGroupName(lib, name || src?.name || GROUP_KINDS[kind]?.label) });
  lib.push(g);
  return g;
}
/**
 * ⧉ Duplicate (WP-DUPLICATE, files/duplicate.js): a copy of the group, whole (members, formation, home, its whole
 * behaviour: layers, orders, cues, a graph, every field, those not known here too), "<name> (copy)" (made unique), a
 * fresh id (re-pointed where it names itself), beside it. src: one not in the library (a preset) copied into it.
 */
export function duplicateGroup(lib, id, src = null) {
  src ??= lib.find((g) => g.id === id);
  if (!src) return null;
  let fresh = newId();
  while (lib.some((q) => q.id === fresh)) fresh = newId();
  const g = duplicateRecord(src, { taken: lib.map((q) => q.name), kind: 'group', newId: () => fresh, normalize: normalizeGroup });
  const i = lib.indexOf(src);
  if (i >= 0) lib.splice(i + 1, 0, g);
  else lib.push(g);
  return g;
}
export function renameGroup(lib, id, to) {
  const g = lib.find((q) => q.id === id);
  const n = String(to ?? '').trim().slice(0, 40);
  if (!g || !n || lib.some((q) => q.name === n && q.id !== id)) return false;
  g.name = n;
  return true;
}
export function deleteGroup(lib, id) {
  const i = lib.findIndex((g) => g.id === id);
  if (i < 0) return false;
  lib.splice(i, 1);
  return true;
}
/** Into the library (the one of its id replaced, else added). */
export function putGroup(lib, g) {
  const n = normalizeGroup(g);
  const i = lib.findIndex((q) => q.id === n.id);
  if (i >= 0) lib[i] = n;
  else lib.push(n);
  return n;
}
export const groupById = (lib, id) => lib.find((g) => g.id === id) ?? null;
/** A group by its name (the Story names them), case aside. */
export const groupByName = (lib, name) => lib.find((g) => g.name === name) ?? lib.find((g) => g.name.toLowerCase() === String(name ?? '').trim().toLowerCase()) ?? null;

/** The library (or some of it) as a JSON file's text: { groups: [...] }, each with its agents' definitions. */
export function exportGroups(list, agents = []) {
  return JSON.stringify({ kind: 'fireSim.groups', version: 1, groups: list.map((g) => withAgentDefs(g, agents)) }, null, 1);
}
/** Groups from a JSON file's text into the library (new ids where an id is taken by another): the groups added. */
export function importGroups(lib, text) {
  let J;
  try {
    J = JSON.parse(text);
  } catch {
    return [];
  }
  const list = Array.isArray(J) ? J : Array.isArray(J?.groups) ? J.groups : J?.kind && J?.members ? [J] : [];
  const added = [];
  for (const g0 of list) {
    const g = normalizeGroup(g0);
    if (lib.some((q) => q.id === g.id)) g.id = newId();
    g.name = uniqueGroupName(lib, g.name);
    lib.push(g);
    added.push(g);
  }
  return added;
}
/** The group the module has selected (its id), kept in the browser. */
export function loadGroupSel(storage = globalThis.localStorage) {
  try {
    return storage?.getItem(SEL) || null;
  } catch {
    return null;
  }
}
export function saveGroupSel(id, storage = globalThis.localStorage) {
  try {
    if (id) storage?.setItem(SEL, id);
    else storage?.removeItem?.(SEL);
  } catch {
    /* (storage off) */
  }
}
