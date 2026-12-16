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
import { SPECIES, COATS } from '../models/animal.js';
import { groomBase, normalizeGroom } from '../sim/groom.js';

/** The one section order for every rig kind (FEAT-170). */
export const RIG_SECTIONS = [
  { id: 'animations', label: 'Animations', note: 'Clips of the item, keyed, played and scrubbed' },
  { id: 'events', label: 'Events', note: 'What starts an animation: start, press, enterArea, signal' },
  { id: 'hitZones', label: 'Hit zones', note: 'Zones of the item with their damage and effect' },
  { id: 'view', label: 'View', note: 'What is drawn: object, skeleton, zones, IK handles, physics parts' },
  { id: 'hit', label: 'Hit it', note: 'Choose a force and see what a hit does' },
  { id: 'skeleton', label: 'Skeleton & IK', note: 'Bones, chains, targets and limits' },
  { id: 'physics', label: 'Physics & environment', note: 'Where it is, gravity, buoyancy, wind, a force' },
];
export const RIG_SECTION_IDS = RIG_SECTIONS.map((s) => s.id);

export const SECTION_CATEGORY = {
  animations: 'all', events: 'all', hitZones: 'all', view: 'all', hit: 'all', skeleton: 'all', physics: 'all',
};
export function sectionApplies(section, kind) {
  const k = String(kind ?? 'human');
  if (section === 'skeleton') return k !== 'plant';
  if (section === 'physics') return true;
  if (section === 'hitZones' || section === 'hit') return k !== 'plant';
  return true;
}

/* hit zones (FEAT-172, 174): models/hitZones.js, shared with the simulation (sim/itemZones.js) */
export { ZONE_EFFECTS, ZONE_EFFECT_KEYS, normalizeZone, normalizeZones, listZones, addZone, updateZone, removeZone, FORCES, FORCE_KEYS, hitZone, applyHit, resetZones } from '../models/hitZones.js';
import { normalizeZones } from '../models/hitZones.js';

/* ------------------------------------------------------------------ view (FEAT-173) */

export const VIEW_PARTS = ['object', 'skeleton', 'zones', 'ik', 'physics'];
export function normalizeView(v = {}) {
  const o = {};
  for (const k of VIEW_PARTS) o[k] = v?.[k] !== false;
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
  air: { label: 'In the air', gravity: 9.81, buoyancy: 1, wind: 1, weather: 'windy', drag: 0.25 }, // (buoyancy in the air: its lift, × its weight: its wings or rotor hold it)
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
 * A species as a groom preset: the base groom of its kind and coat, with the coat's colours and
 * markings stored as region fields (root the base, tip the stripe, pattern, patCol the belly or
 * the accent) so it opens in Groom and can be brushed further.
 */
export function speciesGroomPreset(species, coat = null) {
  const S = SPECIES[species];
  if (!S) throw new Error(`No species “${species}” (${SPECIES_KEYS.join(', ')}).`);
  const c = (S.coats ?? []).includes(coat) ? coat : S.coats?.[0] ?? 'fox';
  const C = COATS[c] ?? { base: [0.5, 0.45, 0.4], stripe: [0.25, 0.2, 0.15], belly: [0.8, 0.75, 0.7], pattern: 0 };
  const hex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0')).join('');
  const base = groomBase('animal', { species, coat: c }, { SPECIES });
  const pattern = C.pattern === 1 ? 'stripes' : C.pattern === 2 ? 'stripes' : C.pattern === 3 ? 'spots' : C.pattern === 4 || C.pattern === 5 ? 'stripes' : C.pattern === 12 || C.pattern === 22 ? 'spots' : C.pattern === 21 ? 'spots' : 'none';
  const regions = {};
  for (const [r, R] of Object.entries(base)) {
    const part = r === 'muzzle' || r === 'pale' ? C.belly : r === 'mane' && C.mane ? C.mane : C.base;
    regions[r] = {
      ...R,
      root: hex(part),
      tip: r === 'mane' || r === 'tail' ? hex(C.mane ?? C.stripe) : hex(C.stripe),
      ...(pattern !== 'none' && r !== 'muzzle' && r !== 'pale' ? { pattern, patCol: hex(r === 'tail' ? C.mane ?? C.stripe : C.stripe) } : { pattern: 'none' }),
    };
  }
  return { species, coat: c, label: `${S.label.replace(/ \(.*\)$/, '')} — ${c}`, groom: normalizeGroom({ v: 1, regions }, 'animal') ?? { v: 1, regions } };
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
