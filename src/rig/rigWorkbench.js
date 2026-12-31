/**
 * The rig workbench model (FEAT-170 … FEAT-181, with the chat's updates): one set of sections and
 * rules for every rig kind (a soldier, a dog, a camel, a dragon, a boat, a tank, a ship, a palm):
 *
 *   RIG_SECTIONS            the same sections in the same order for every kind; a section says
 *                           "not for this kind" instead of looking different
 *   hit zones (FEAT-172)    CRUD on an entry's hitZones, linked to a part or bone; per zone its
 *                           multiplier, hp and what it does with amounts (bleed, leak, fire,
 *                           break, slow, kill)
 *   hit (FEAT-174)          hitZone(zone, force) → the damage and the effect it plays
 *   view (FEAT-173)         object / skeleton / zones / IK handles / physics parts, any mix
 *   pivot rig (FEAT-176)    a parts rig (pivots) gets bones with IK limits and clips: wheels turn
 *                           and steer, a turret traverses, a gun elevates, a rudder swings, a door
 *                           hinges
 *   environment (FEAT-179)  land / sea / air / space presets: gravity, buoyancy, wind, weather,
 *                           custom force; one step of the floating preview
 *   species groom (FEAT-180) each species a preset of the real groom, from its coat
 *
 * Pure: no three.js, no DOM. Tests drive it as it is.
 */
import { SPECIES, COATS } from '../files/creatures.js';
import { speciesPreset, presetSpecies } from '../sim/groomPresets.js';
import { GC } from '../sim/contactImage.js';
import { TRACES } from '../sim/traceRigs.js';
import NAV from '../files/rules/rigLayout.json' with { type: 'json' };

const speciesPresetsRead = () => presetSpecies().length > 0;

/** The one section order for every rig kind (FEAT-170). */
export const RIG_SECTIONS = [
  { id: 'animations', label: 'Animations', note: 'Clips of the item, keyed, played and scrubbed' },
  { id: 'events', label: 'Events', note: 'What starts an animation: start, press, enterArea, signal' },
  { id: 'hitZones', label: 'Hit zones', note: 'Zones of the item with their damage and effect' },
  { id: 'view', label: 'View', note: 'What is drawn: object, skeleton, zones, IK handles, physics parts' },
  { id: 'hit', label: 'Test physics', note: 'Try it on the stage: a hit, a push, a splat, going limp, a force clip; where and how hard chosen on it (FEAT-315)' },
  { id: 'skeleton', label: 'Skeleton & IK', note: 'Bones, chains, targets and limits' },
  { id: 'physics', label: 'Environment', note: 'Where it is: gravity, buoyancy, wind, drag, the weather (a push or a hit: Test physics)' },
  { id: 'tuning', label: 'Tuning', note: 'Its rig file’s numbers: each value with its unit, range and note (PLAN3 HH)' },
  { id: 'munitions', label: 'Munitions', note: 'What it fires: its rounds, shells, rockets and missiles (calibre, mass, v0, drag, motor, warhead), edited live (FEAT-243)' },
  { id: 'layout', label: 'Layout', note: NAV.text.layoutNote },
  { id: 'io', label: 'Import/Export', note: 'Its rig file: load, save, export, import, back to the built-in (FEAT-381: the sub navigation, as the other editors’)' },
];
export const RIG_SECTION_IDS = RIG_SECTIONS.map((s) => s.id);

export const SECTION_CATEGORY = {
  animations: 'all', events: 'all', hitZones: 'all', view: 'all', hit: 'all', skeleton: 'all', physics: 'all', tuning: 'all', munitions: 'all', layout: 'all', io: 'all',
};
/**
 * FEAT-381 (the user's Rig check): where each section sits. The right pane's tabs are rigNav's groups; the left pane
 * (the outliner) holds the animations, the events and the hit zones; the sub navigation (the bar under the top bar)
 * Import/Export, Physics (Test physics) and Environment; the View is the top bar's View menu.
 */
export const LEFT_IDS = NAV.left.sections.map((s) => s.id);
export const SUBNAV_IDS = NAV.subnav.sections.map((s) => s.id);
export const MENU_IDS = NAV.menu.sections.slice();
/** WP-RIGLAYOUT (FEAT-446): the panes opened from the sub navigation (📦 Objects, ✏️ Clip, 〰 Flow, ⚡ Events: rig/rigSubPanes.js). */
export const PANE_IDS = NAV.panes.sections.map((s) => s.id);
/** Where a section sits: 'left' | 'subnav' | 'pane' (a pane of the sub navigation's) | 'menu' | 'right'. */
export const sectionPlace = (id) => (LEFT_IDS.includes(id) ? 'left' : SUBNAV_IDS.includes(id) ? 'subnav' : PANE_IDS.includes(id) ? 'pane' : MENU_IDS.includes(id) ? 'menu' : 'right');
/** The left pane's sections for an item of this kind (those its layout hides left out): [{ id, label, note }]. */
export function leftSections(kind) {
  const hide = new Set(rigLayoutOf(kind).hide);
  return NAV.left.sections.filter((s) => !hide.has(s.id));
}
/**
 * WP-RIGLAYOUT (FEAT-446): the sub navigation's panes for an item of this kind: [{ id, label, note, width, only }] (a pane
 * with only: offered for those kinds' layouts; one its layout hides left out).
 */
export function paneSections(kind) {
  const L = rigLayoutOf(kind);
  const hide = new Set(L.hide);
  return NAV.panes.sections.filter((s) => !hide.has(s.id) && (!s.only || s.only.includes(L.id)));
}
/** The sub navigation's sections for an item of this kind: [{ id, label, note }]. */
export function subnavSections(kind) {
  const hide = new Set(rigLayoutOf(kind).hide);
  return NAV.subnav.sections.filter((s) => !hide.has(s.id));
}
/**
 * FEAT-273: the Rig's navigation by what rigging is (src/files/rules/rigLayout.json): its groups in order (the item;
 * skeleton and IK; animations and events; hits and forces; physics; the view; what it wears and looks like, shown as
 * references), and one layout per kind of item (a person, an animal, a creature, a vehicle, a machine, a plant) hiding
 * what does not apply to it.
 */
export const RIG_NAV = NAV;
/** The layout of an item's kind (rigLayout.json layouts): { id, label, hide }. */
export function rigLayoutOf(kind) {
  const id = NAV.kinds[String(kind ?? 'human')] ?? NAV.default;
  return { id, ...NAV.layouts[id] };
}
export function sectionApplies(section, kind) {
  return !rigLayoutOf(kind).hide.includes(section);
}
/**
 * The sections shown for an item of this kind, grouped in the navigation's order: [{ id, label, note, sections }]
 * (each section one of `all`: the shared ones and its own; those the kind's layout hides left out; one placed in no
 * group in a last group of its own).
 */
export function rigNav(kind, all = RIG_SECTIONS) {
  // (FEAT-381: the left pane's, the sub navigation's and the View menu's sections are not the right pane's tabs)
  const hide = new Set([...rigLayoutOf(kind).hide, ...LEFT_IDS, ...SUBNAV_IDS, ...PANE_IDS, ...MENU_IDS]);
  const by = new Map(all.filter((s) => s && !hide.has(s.id)).map((s) => [s.id, s]));
  const out = [];
  for (const g of NAV.groups) {
    const secs = g.sections.map((id) => by.get(id)).filter(Boolean);
    for (const s of secs) by.delete(s.id);
    if (secs.length) out.push({ id: g.id, label: g.label, note: g.note, sections: secs });
  }
  if (by.size) out.push({ id: 'other', label: 'More', note: 'Its other sections', sections: [...by.values()] });
  return out;
}
/** The sections shown for its kind, in the navigation's order (rigNav flattened). */
export const rigNavIds = (kind, all = RIG_SECTIONS) => rigNav(kind, all).flatMap((g) => g.sections.map((s) => s.id));

/**
 * A kind's own sections (FEAT-170): clearly its own, after the shared ones, never in their place. An agent (a
 * person, a dog, an animal, a vehicle with its crew: rig/agentPanel.js sectionsFor) has its Agent, Looks, Body,
 * Skills and Gear & loadout; its clips are the shared Animations', its hit zones the shared Hit zones'. Every
 * other kind has none.
 */
export const OWN_SECTIONS = [
  { id: 'agent', label: 'Agent', note: 'Its name, kind and notes in the agent library; the squad designer' },
  { id: 'looks', label: 'Looks', note: 'How it looks: its garments and its head shown here, each made where it is made (📦 Objects; the head’s face and groom); an animal’s breed, coat and markings' },
  { id: 'body', label: 'Body', note: 'His skeleton’s proportions, the x-ray of his anatomy, 🗿 Sculpt…' },
  { id: 'skills', label: 'Skills', note: 'Its skill tree and what it is deployed as' },
  { id: 'gear', label: 'Gear & loadout', note: 'What it carries and its weight, the weapon in hand, armour, the gear that comes off' },
];
export const OWN_SECTION_IDS = OWN_SECTIONS.map((s) => s.id);
/** The own sections of an agent whose stage tabs are tabs (rig/agentPanel.js sectionsFor): in their order. */
export function ownSections(tabs = []) {
  const T = new Set(tabs);
  return OWN_SECTIONS.filter((s) => T.has(s.id));
}
/** The stage's pane of an agent for a workbench section: Animations its clips, the hit sections its hit zones, its own sections theirs. */
export function agentPaneOf(section) {
  if (OWN_SECTION_IDS.includes(section)) return section;
  if (section === 'hitZones' || section === 'hit') return 'hit';
  return 'anim';
}
/** The workbench section of an agent's stage pane opened by itself (its clips: Animations; its hit zones: Hit zones unless Hit it is open). */
export function sectionOfAgentPane(pane, current = null) {
  if (OWN_SECTION_IDS.includes(pane)) return pane;
  if (pane === 'hit') return current === 'hit' ? 'hit' : 'hitZones';
  if (pane === 'anim') return 'animations';
  return null;
}

/* ------------------------------------------------------------------ animations (FEAT-171) */

/** The kinds whose skeleton is a person's: a video of a person retargets onto it (rig/videoMocap.js). */
export const MOCAP_KINDS = ['human', 'squad'];
/** Why its animations cannot be recorded from motion capture, or null when they can (FEAT-171). */
export function mocapWhyNot(kind) {
  const k = String(kind ?? 'human');
  if (MOCAP_KINDS.includes(k)) return null;
  if (k === 'dog' || k === 'animal' || k === 'horse') return 'Motion capture follows a person’s body (MediaPipe’s pose: a human’s 33 points, onto our 17 bones); a four-legged skeleton is not a person’s. Key it on the timeline instead (🦴 Keys & IK).';
  if (k === 'dragon' || k === 'phoenix') return `Motion capture follows a person’s body (MediaPipe’s pose: a human’s 33 points); the ${k}’s wings, tail and neck are not a person’s. Key it on the timeline instead (🦴 Keys & IK).`;
  return 'Motion capture follows a person’s body; this has no person’s skeleton (its parts move on their pivots: Skeleton & IK, and its acts).';
}
/** The kinds keyed on a timeline with IK (rig/beastClipPanel.js: their bones, IK on their feet, head, tail, wings). */
export const KEYED_KINDS = ['dragon', 'phoenix', 'dog', 'animal', 'horse'];
/** Why it has no keys on a timeline here, or null when it has (a person's clips are keyed in his clip editor). */
export function keysWhyNot(kind) {
  const k = String(kind ?? 'human');
  if (KEYED_KINDS.includes(k) || MOCAP_KINDS.includes(k)) return null;
  return 'Its moving parts are joints, not bones: set them in Skeleton & IK; its clips are its acts (above).';
}

/* hit zones (FEAT-172, 174): models/hitZones.js, shared with the simulation (sim/itemZones.js) */
export { ZONE_EFFECTS, ZONE_EFFECT_KEYS, normalizeZone, normalizeZones, listZones, addZone, updateZone, removeZone, FORCES, FORCE_KEYS, hitZone, applyHit, resetZones } from '../models/hitZones.js';
import { normalizeZones } from '../models/hitZones.js';

/* ------------------------------------------------------------------ view (FEAT-173) */

export const VIEW_PARTS = ['object', 'skeleton', 'zones', 'ik', 'physics', 'forces', 'lod', 'ground'];
/** The parts off until asked for (FEAT-202: its hit zones, the forces on it and its level of detail; FEAT-246: the ground under it). */
export const VIEW_OFF = ['zones', 'forces', 'lod', 'ground'];
export function normalizeView(v = {}) {
  const o = {};
  for (const k of VIEW_PARTS) o[k] = VIEW_OFF.includes(k) ? v?.[k] === true : v?.[k] !== false;
  if (!VIEW_PARTS.some((k) => o[k])) o.object = true; // (nothing picked: the object alone)
  return o;
}
export function toggleView(v, part) {
  if (!VIEW_PARTS.includes(part)) throw new Error(`Unknown view part “${part}”: ${VIEW_PARTS.join(', ')}.`);
  const o = normalizeView(v);
  o[part] = !o[part];
  if (!VIEW_PARTS.some((k) => o[k])) o.object = true;
  return o;
}

/* ------------------------------------------------------------------ View › Ground (FEAT-246) */

/** The soils View › Ground offers (public/library/ground/contact.json soils: snow, dust, mud, sand, grass, wet ground). */
export const GROUND_SOILS = Object.keys(GC.soils);
/** The scenes View › Ground can play on its bed instead (public/library/ground/traces.json: a horse pulling a cart, …). */
export const GROUND_SCENES = Object.keys(TRACES.examples);
/** The ground under it as set: { soil, depth (m: the snow's height, the mud's …) } in the soil's range; scene: one of GROUND_SCENES played on it (else the thing on the stage). */
export function normalizeGround(g = {}) {
  const soil = GROUND_SOILS.includes(g?.soil) ? g.soil : GROUND_SOILS[0];
  const S = GC.soils[soil];
  const d = Number.isFinite(+g?.depth) && g?.depth !== null && g?.depth !== '' ? +g.depth : S.depth;
  const out = { soil, depth: Math.max(S.min ?? 0, Math.min(S.max ?? 1, d)) };
  if (GROUND_SCENES.includes(g?.scene)) out.scene = g.scene;
  return out;
}
/**
 * Why View › Ground is not offered for it, or null: not for sky or underwater motions (the user, 2026-12-24): in the
 * air, on the sea or in space; a thing of the water (contact.json noGround.water: a fish, a whale, a boat); a flyer
 * while it flies (o.airborne). o: { item, environment, airborne }.
 */
export function groundWhyNot(o = {}) {
  const env = o.environment?.environment ?? o.environment ?? 'land';
  if (env === 'air' || env === 'space') return 'it is in the air: no ground under it';
  if (env === 'sea' || (GC.noGround?.water ?? []).includes(o.item)) return 'it moves in the water: no ground to leave traces in';
  if ((GC.noGround?.sky ?? []).includes(o.item)) return 'it flies: no ground under it';
  if (o.airborne) return 'it is flying now: the ground shows again when it lands';
  return null;
}

/* ------------------------------------------------------------------ pivot rigs (FEAT-176) */

/**
 * A parts rig's skeleton with IK: one bone per pivot (its parent the body or another pivot),
 * an IK target at the pivot's axis with its limits (min, max rad) and what drives it (the role:
 * wheel spin/steer, turret traverse, gun elevation, rudder, hinge, …).
 */
export function pivotSkeleton(rig) {
  if (rig?.kind !== 'pivots') return null;
  const bones = [{ name: 'body', parent: null, at: rig.body ?? [0, 0, 0], aim: null }];
  const ik = [];
  for (const p of rig.pivots ?? []) {
    bones.push({ name: p.name, parent: p.parent && p.parent !== p.name ? p.parent : 'body', at: p.at, axis: p.axis, parts: p.parts, role: p.role });
    ik.push({ bone: p.name, target: p.name, axis: p.axis, min: p.min, max: p.max, role: p.role, drive: roleDrive(p.role), value: 0 });
  }
  return { bones, ik };
}
function roleDrive(role) {
  return { wheel: 'spin', turret: 'traverse', gun: 'elevation', rudder: 'swing', hinge: 'open', yard: 'swing', gaff: 'swing', capstan: 'spin' }[role] ?? 'turn';
}

/** Clips for a parts rig's IK: each role a clip with its keys (t, value rad) within its limits. */
export function pivotClips(rig) {
  if (rig?.kind !== 'pivots') return [];
  const out = [];
  const add = (name, label, keysFor, loop = true) => {
    const pivots = (rig.pivots ?? []).filter((p) => roleDrive(p.role) === name || (name === 'turret' && p.role === 'turret'));
    if (!pivots.length) return;
    const keys = pivots.map((p) => ({ pivot: p.name, keys: keysFor(p) }));
    out.push({ name, label, loop, drive: name, keys });
  };
  add('spin', 'Wheels turn / capstan spins', (p) => [{ t: 0, value: 0 }, { t: 1, value: Math.round(Math.max(Math.abs(p.min), Math.abs(p.max)) * 0.5 * 100) / 100 }]);
  add('traverse', 'Turret traverses', (p) => [{ t: 0, value: p.min }, { t: 0.5, value: 0 }, { t: 1, value: p.max }], false);
  add('elevation', 'Gun elevates', (p) => [{ t: 0, value: p.min }, { t: 1, value: p.max }], false);
  add('swing', 'Rudder / yards swing', (p) => [{ t: 0, value: p.min }, { t: 0.5, value: 0 }, { t: 1, value: p.max }]);
  add('open', 'Doors / hinges open', (p) => [{ t: 0, value: 0 }, { t: 0.5, value: Math.min(p.max, 1.4) }, { t: 1, value: 0 }], false);
  add('turn', 'Pivots turn', (p) => [{ t: 0, value: p.min }, { t: 1, value: p.max }]);
  return out;
}

/** A value of an IK pivot at a normalized time (0..1) of its clip. */
export function sampleIK(keys, t) {
  if (!keys?.length) return 0;
  const tt = Math.max(0, Math.min(1, t));
  if (tt <= keys[0].t) return keys[0].value;
  for (let i = 1; i < keys.length; i++) {
    if (tt <= keys[i].t) {
      const a = keys[i - 1], b = keys[i];
      const u = b.t === a.t ? 0 : (tt - a.t) / (b.t - a.t);
      return a.value + (b.value - a.value) * u;
    }
  }
  return keys.at(-1).value;
}

/* ------------------------------------------------------------------ physics & environment (FEAT-179) */

export const ENVIRONMENTS = {
  land: { label: 'On land', gravity: 9.81, buoyancy: 0, wind: 1, weather: 'clear', drag: 0.02 },
  sea: { label: 'On the sea', gravity: 9.81, buoyancy: 1, wind: 1, weather: 'breeze', drag: 0.08 },
  air: { label: 'In the air', gravity: 9.81, buoyancy: 1, wind: 1, weather: 'windy', drag: 0.25 }, // (buoyancy in the air: what holds up a thing without wings, × its weight; a flyer's lift is its flight model's, sim/flightEnv.js flightAir)
  space: { label: 'In space', gravity: 0, buoyancy: 0, wind: 0, weather: 'clear', drag: 0 },
  custom: { label: 'Custom', gravity: 9.81, buoyancy: 0, wind: 0.5, weather: 'clear', drag: 0.05 },
};
export const ENVIRONMENT_KEYS = Object.keys(ENVIRONMENTS);
export const ENV_FIELDS = ['gravity', 'buoyancy', 'wind', 'drag'];
const WEATHERS = { clear: 'Clear', breeze: 'Breeze', windy: 'Windy', rain: 'Rain', storm: 'Storm', snow: 'Snow' };

export function normalizeEnvironment(e = {}) {
  const kind = ENVIRONMENT_KEYS.includes(e.environment) ? e.environment : 'land';
  const D = ENVIRONMENTS[kind];
  const num = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
  return {
    environment: kind,
    gravity: num(e.gravity, D.gravity, 0, 50),
    buoyancy: num(e.buoyancy, D.buoyancy, 0, 1),
    wind: num(e.wind, D.wind, 0, 10),
    drag: num(e.drag, D.drag, 0, 2),
    weather: WEATHERS[e.weather] ? e.weather : D.weather,
    force: Array.isArray(e.force) && e.force.length === 3 ? e.force.slice(0, 3).map((v) => (Number.isFinite(+v) ? +v : 0)) : [0, 0, 0],
  };
}
const weatherWind = (w) => ({ clear: 1, breeze: 1.6, windy: 2.6, rain: 1.8, storm: 3.6, snow: 1.4 }[w] ?? 1);

/**
 * One step of the floating preview: a body of mass m at p with velocity v in the environment
 * (gravity, buoyancy, wind, drag and a custom force). → its new p and v. (The rig's preview.)
 */
export function stepEnvironment(env0, body, dt) {
  const env = normalizeEnvironment(env0);
  const m = Math.max(1e-3, Number(body?.mass ?? 1));
  const p = (body?.p ?? [0, 0, 0]).slice(0, 3).map(Number);
  const v = (body?.v ?? [0, 0, 0]).slice(0, 3).map(Number);
  const step = Math.max(0, Math.min(0.1, Number(dt) || 0));
  const ax = [0, 0, 0];
  ax[1] += -env.gravity;
  ax[1] += env.gravity * env.buoyancy * 1.02; // (a little more than its weight: it floats up)
  const wind = env.wind * weatherWind(env.weather);
  ax[0] += wind;
  for (const k of [0, 1, 2]) {
    ax[k] += env.force[k] / m;
    ax[k] -= env.drag * v[k] * (0.5 + wind * 0.25);
    v[k] += ax[k] * step;
    p[k] += v[k] * step;
  }
  if (p[1] < 0) p[1] = 0; // (the ground at 0; the sea's surface too)
  return { p, v };
}

/* ------------------------------------------------------------------ species groom presets (FEAT-180) */

/** The animal species with a coat preset of the real groom (sim/groom.js): each coat its colours. */
export const SPECIES_GROOM_PRESETS = Object.fromEntries(
  Object.entries(SPECIES).map(([sp, S]) => [sp, { label: S.label, coats: (S.coats ?? []).filter((c) => COATS[c]) }]),
);
export const SPECIES_KEYS = Object.keys(SPECIES_GROOM_PRESETS);

/**
 * A species as a groom preset (FEAT-180): its coat's colours and markings as the groom's region fields (root, tip,
 * pattern, patCol), read from data (sim/groomPresets.js: this browser's kept preset, else the coat in the
 * creature's 📦 library entry, FEAT-275), so it opens in Groom and can be brushed further. The entries are read
 * first: await loadSpeciesPresets() (sim/groomPresets.js; the panel's applySpecies does).
 */
export function speciesGroomPreset(species, coat = null) {
  if (!SPECIES[species]) throw new Error(`No species “${species}” (${SPECIES_KEYS.join(', ')}).`);
  const P = speciesPreset(species, coat);
  if (!P) throw new Error(`No groom preset for ${species}${speciesPresetsRead() ? '' : ' (the creatures’ coats not read yet: loadSpeciesPresets)'}`);
  return { species: P.species, coat: P.coat, label: P.label, groom: P.groom, kept: P.kept };
}

/* ------------------------------------------------------------------ kept in this browser */

export const WORKBENCH_KEY = 'fireSim.rigWorkbench';
export const WORKBENCH_ITEMS = ['human', 'dog', 'animal', 'dragon', 'phoenix', 'car', 'tank', 'jet', 'helicopter', 'boat', 'rowBoat', 'parts', 'plant'];

/** One item's workbench kept clean: its hit zones, view, environment and (an animal) its species groom. */
export function normalizeWorkbenchItem(d = {}, id = 'human') {
  const kind = WORKBENCH_ITEMS.includes(d.kind) ? d.kind : id;
  const sp = SPECIES[d.species] ? d.species : null;
  const coat = sp && (SPECIES[sp].coats ?? []).includes(d.coat) ? d.coat : sp ? SPECIES[sp].coats?.[0] ?? null : null;
  return {
    id,
    kind: WORKBENCH_ITEMS.includes(kind) ? kind : 'human',
    entry: { hitZones: normalizeZones(d.entry?.hitZones) },
    view: normalizeView(d.view),
    environment: normalizeEnvironment(d.environment),
    ground: normalizeGround(d.ground),
    ...(sp ? { species: sp, coat } : {}),
  };
}
export function loadWorkbench(storage = globalThis.localStorage) {
  try {
    const all = JSON.parse(storage?.getItem(WORKBENCH_KEY) ?? '{}');
    const out = {};
    for (const [id, d] of Object.entries(all ?? {})) out[id] = normalizeWorkbenchItem(d, id);
    return out;
  } catch {
    return {};
  }
}
export function saveWorkbench(all, storage = globalThis.localStorage) {
  try {
    storage?.setItem(WORKBENCH_KEY, JSON.stringify(all));
    return true;
  } catch {
    return false;
  }
}
