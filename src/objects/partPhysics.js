/**
 * What an object physically is, part by part (FEAT-165, the motion map's parts): its kind (a plant, a
 * vehicle, a building, a creature, a thing) and each of its parts (its regions: faces picked in Edit,
 * painted in Materials) with a role and the forces on it:
 *
 *   role       what the part is (a plant's trunk, branch, leaves, fruit; a vehicle's body, wheel, glass,
 *              door, engine, fuel tank; …): it gives the rest their defaults
 *   wind       how the wind moves it: 'none' | 'bend' (a trunk, a mast: leans by its height) | 'flutter'
 *              (leaves, a flag, a sail: fast and small, on top of the bend)
 *   stiffness  0 (a reed) .. 1 (a stone column): how little the wind bends it
 *   hit        what a hit there does: 'normal' | 'armour' (it takes less) | 'weak' (it takes more) |
 *              'vital' (lost, the whole object is: a vehicle's engine, a tree's trunk cut through)
 *
 * A creature's parts (a four-legged animal, a person) move by its skeleton instead: mapped first
 * (objects/rigFit.js), its clips, IK and the rest in the Rig. Kept on the entry: its parts' `phys`
 * (models/modelLibrary.js), its `kind`.
 */

export const OBJECT_KINDS = {
  thing: { label: 'A thing (it stands, breaks, burns)', roles: ['body', 'glass', 'metal part', 'handle'] },
  plant: { label: 'A plant (trunk, branches, leaves in the wind)', roles: ['trunk', 'branch', 'leaves', 'fruit', 'flowers'] },
  vehicle: { label: 'A vehicle (body, wheels, glass, engine)', roles: ['body', 'wheel', 'glass', 'door', 'engine', 'fuel tank', 'armour', 'mast', 'sail', 'flag'] },
  building: { label: 'A building (walls, roof, windows, doors)', roles: ['wall', 'roof', 'window', 'door', 'column', 'awning', 'flag'] },
  creature: { label: 'A creature (its skeleton moves it: rig it)', roles: ['body', 'hair', 'mane', 'tail'] },
};
export const WIND_RESPONSES = { none: 'Still', bend: 'Bends (by its height)', flutter: 'Flutters (leaves, a flag)' };
export const HIT_KINDS = { normal: 'As its material', armour: 'Armour (takes less)', weak: 'Weak spot (takes more)', vital: 'Vital (lost: the whole is)' };
export const HIT_EFFECTS = {
  none: 'None',
  blood: 'Bleeds',
  oil: 'Leaks oil',
  fuel: 'Leaks fuel',
  fire: 'Catches fire',
  smoke: 'Smokes',
  break: 'Break a linked subobject off',
  slow: 'Slows the object',
  fatal: 'Fatal or vital',
};
export const HIT_ZONE_SHAPES = { box: 'Box', sphere: 'Sphere', cylinder: 'Cylinder' };

export function normalizeHitZone(z = {}) {
  const shape = HIT_ZONE_SHAPES[z.shape] ? z.shape : 'box';
  const center = Array.isArray(z.center) && z.center.length === 3 ? z.center.map((v) => Number(v)).map((v) => (Number.isFinite(v) ? v : 0)).slice(0, 3) : [0, 0, 0];
  const size = Array.isArray(z.size) && z.size.length === 3 ? z.size.map((v) => Number(v)).map((v) => (Number.isFinite(v) && v > 0 ? v : 0.1)).slice(0, 3) : [0.2, 0.2, 0.2];
  const effect = HIT_EFFECTS[z.effect] ? z.effect : 'none';
  return {
    id: String(z.id ?? `zone-${Math.random().toString(36).slice(2, 8)}`).slice(0, 40),
    name: String(z.name ?? 'Hit zone').trim().slice(0, 60) || 'Hit zone',
    shape,
    center,
    size,
    multiplier: Number.isFinite(+z.multiplier) ? Math.max(0.1, Math.min(100, +z.multiplier)) : 1,
    hp: Number.isFinite(+z.hp) ? Math.max(1, +z.hp) : 100,
    effect,
    linkedPart: String(z.linkedPart ?? z.part ?? '').trim().slice(0, 60),
  };
}

/** A role's defaults (what is not set on the part). */
export const ROLE_DEFAULTS = {
  trunk: { wind: 'bend', stiffness: 0.6, hit: 'vital' },
  branch: { wind: 'bend', stiffness: 0.35, hit: 'normal' },
  leaves: { wind: 'flutter', stiffness: 0.1, hit: 'weak' },
  fruit: { wind: 'flutter', stiffness: 0.3, hit: 'weak' },
  flowers: { wind: 'flutter', stiffness: 0.15, hit: 'weak' },
  body: { wind: 'none', stiffness: 1, hit: 'normal' },
  wheel: { wind: 'none', stiffness: 1, hit: 'weak' },
  glass: { wind: 'none', stiffness: 1, hit: 'weak' },
  door: { wind: 'none', stiffness: 1, hit: 'normal' },
  engine: { wind: 'none', stiffness: 1, hit: 'vital' },
  'fuel tank': { wind: 'none', stiffness: 1, hit: 'vital' },
  armour: { wind: 'none', stiffness: 1, hit: 'armour' },
  mast: { wind: 'bend', stiffness: 0.8, hit: 'normal' },
  sail: { wind: 'flutter', stiffness: 0.2, hit: 'weak' },
  flag: { wind: 'flutter', stiffness: 0.05, hit: 'weak' },
  wall: { wind: 'none', stiffness: 1, hit: 'normal' },
  roof: { wind: 'none', stiffness: 1, hit: 'normal' },
  window: { wind: 'none', stiffness: 1, hit: 'weak' },
  column: { wind: 'none', stiffness: 1, hit: 'vital' },
  awning: { wind: 'flutter', stiffness: 0.4, hit: 'weak' },
  hair: { wind: 'flutter', stiffness: 0.2, hit: 'normal' },
  mane: { wind: 'flutter', stiffness: 0.2, hit: 'normal' },
  tail: { wind: 'flutter', stiffness: 0.3, hit: 'normal' },
  'metal part': { wind: 'none', stiffness: 1, hit: 'armour' },
  handle: { wind: 'none', stiffness: 1, hit: 'normal' },
};

/** A guess of a part's role from its name (an imported file's materials: "Leaves", "trunk_bark", "Glass"). */
export function roleOfName(name) {
  const n = String(name ?? '').toLowerCase();
  const rules = [
    [/leaf|leaves|foliage|frond|needle|canopy|crown/, 'leaves'],
    [/trunk|bark|stem/, 'trunk'],
    [/branch|twig/, 'branch'],
    [/fruit|coconut|apple|berr/, 'fruit'],
    [/flower|blossom|petal/, 'flowers'],
    [/glass|window|windscreen|windshield/, 'glass'],
    [/wheel|tyre|tire|rim/, 'wheel'],
    [/engine|motor/, 'engine'],
    [/fuel|tank/, 'fuel tank'],
    [/sail/, 'sail'],
    [/flag|banner/, 'flag'],
    [/mast|pole/, 'mast'],
    [/door|hatch/, 'door'],
    [/roof/, 'roof'],
    [/wall|brick/, 'wall'],
    [/hair|fur/, 'hair'],
  ];
  for (const [re, role] of rules) if (re.test(n)) return role;
  return null;
}

/** A part's physics made whole (null: nothing set). Its role's defaults under what is set. */
export function normalizePhys(p) {
  if (!p || typeof p !== 'object') return null;
  const role = typeof p.role === 'string' && p.role.trim() ? p.role.trim().toLowerCase().slice(0, 32) : null;
  const D = ROLE_DEFAULTS[role] ?? {};
  const wind = WIND_RESPONSES[p.wind] ? p.wind : D.wind ?? 'none';
  const stiffness = Number.isFinite(p.stiffness) ? Math.min(1, Math.max(0, p.stiffness)) : D.stiffness ?? 1;
  const hit = HIT_KINDS[p.hit] ? p.hit : D.hit ?? 'normal';
  if (!role && wind === 'none' && stiffness === 1 && hit === 'normal') return null;
  return { ...(role ? { role } : {}), wind, stiffness: Math.round(stiffness * 100) / 100, hit };
}

/** An object's kind (null: not set). */
export const normalizeKind = (k) => (OBJECT_KINDS[k] ? k : null);

/**
 * How a part moves in the wind (objects/wind.js 'parts'): { wind: 'trunk' | 'leaves', give (0–1: 1 bends
 * fully) } or undefined; its phys, else its older `wind` ('trunk' | 'leaves').
 */
export function partWindOf(part) {
  const P = normalizePhys(part?.phys);
  if (P) {
    if (P.wind === 'none') return undefined;
    return { wind: P.wind === 'flutter' ? 'leaves' : 'trunk', give: 1 - 0.85 * P.stiffness };
  }
  if (part?.wind === 'trunk' || part?.wind === 'leaves') return { wind: part.wind, give: 1 };
  return undefined;
}

/** Does any part of it move in the wind by its own physics? (Then its wind follows its parts.) */
export const movesByParts = (E) => (E?.parts ?? []).some((p) => partWindOf(p));
