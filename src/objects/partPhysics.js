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
 * (objects/modelLibrary.js), its `kind`.
 */

export const OBJECT_KINDS = {
  thing: { label: 'A thing (it stands, breaks, burns)', roles: ['body', 'glass', 'metal part', 'handle'] },
  plant: { label: 'A plant (trunk, branches, leaves in the wind)', roles: ['trunk', 'branch', 'leaves', 'fruit', 'flowers'] },
  vehicle: { label: 'A vehicle (body, wheels, glass, engine)', roles: ['body', 'chassis', 'wheel', 'glass', 'door', 'engine', 'fuel tank', 'armour', 'turret', 'gun', 'rudder', 'mast', 'yard', 'sail', 'line', 'flag'] },
  building: { label: 'A building (walls, roof, windows, doors)', roles: ['wall', 'roof', 'window', 'door', 'column', 'awning', 'flag'] },
  creature: { label: 'A creature (its skeleton moves it: rig it)', roles: ['body', 'hair', 'mane', 'tail'] },
  character: { label: 'A character (a body, its clothing and gear)', roles: ['body', 'garment', 'gear', 'hair'] },
};
/**
 * What a part or an object physically is (its body type, written as a tag so the engine knows
 * what to do with it): a rigid body, a soft body, cloth, glass (breaks, never bends), a fluid
 * (water, oil, fuel) or a spring (a suspension, a band, a cable).
 */
export const BODY_TYPES = {
  rigid: { label: 'Rigid body', note: 'Holds its shape: mass, friction, bounce; breaks above its break force' },
  soft: { label: 'Soft body', note: 'Squashes and wobbles: soft stiffness and damping (a tyre, flesh, a cushion)' },
  cloth: { label: 'Cloth', note: 'Bends and flutters in the wind: very low stiffness' },
  glass: { label: 'Glass', note: 'Rigid until it breaks: shatters above its break force, never bends' },
  fluid: { label: 'Fluid', note: 'Flows: pressure and viscosity (water, oil, fuel; it leaks through a hole)' },
  spring: { label: 'Spring', note: 'Stretches and returns: stiffness and damping (a suspension, a rubber band, a cable)' },
};
export const BODY_KEYS = Object.keys(BODY_TYPES);
export const BODY_TAGS = { rigid: 'physics:rigid', soft: 'physics:soft', cloth: 'physics:cloth', glass: 'physics:glass', fluid: 'physics:fluid', spring: 'physics:spring' };
export const BODY_DEFAULTS = {
  rigid: { stiffness: 1, bounce: 0.1, friction: 0.6, damping: 0, breakForce: 0, pressure: 0, viscosity: 0 },
  soft: { stiffness: 0.4, bounce: 0.3, friction: 0.7, damping: 0.3, breakForce: 0, pressure: 0, viscosity: 0 },
  cloth: { stiffness: 0.1, bounce: 0, friction: 0.5, damping: 0.5, breakForce: 0, pressure: 0, viscosity: 0 },
  glass: { stiffness: 0.1, bounce: 0, friction: 0.3, damping: 0, breakForce: 120, pressure: 0, viscosity: 0 },
  fluid: { stiffness: 0, bounce: 0, friction: 0.1, damping: 0.8, breakForce: 0, pressure: 101, viscosity: 0.3 },
  spring: { stiffness: 0.5, bounce: 0.6, friction: 0.2, damping: 0.2, breakForce: 250, pressure: 0, viscosity: 0 },
};
/** The body type a role or a name implies (a wheel's tyre is rubber: soft; a suspension: a spring). */
export function bodyOfName(name) {
  const n = String(name ?? '').toLowerCase();
  if (/tyre|tire|rubber|band|bumper|cushion|flesh|skin|soft/.test(n)) return 'soft';
  if (/suspension|spring|shock|strut|damper|cable|rope|belt/.test(n)) return 'spring';
  if (/cloth|flag|sail|canvas|curtain|cape|awning/.test(n)) return 'cloth';
  if (/glass|window|windscreen|windshield|pane|mirror/.test(n)) return 'glass';
  if (/water|oil|fuel|fluid|liquid|coolant|blood/.test(n)) return 'fluid';
  return null;
}
export function bodyFromTags(tags) {
  const T = Array.isArray(tags) ? tags.map((t) => String(t).toLowerCase()) : [];
  for (const [b, tag] of Object.entries(BODY_TAGS)) if (T.includes(tag)) return b;
  return null;
}
export function physTags(phys, name = '') {
  const body = BODY_KEYS.includes(phys?.body) ? phys.body : bodyOfName(name) ?? 'rigid';
  return [BODY_TAGS[body], ...(phys?.role ? [phys.role] : []), ...(name && bodyOfName(name) === 'spring' ? ['suspension'] : [])];
}
/** An object's or part's physics tags: the explicit tags plus the body type the engine acts on. */
export function physicsTags(entry, part = null) {
  const tags = [...(entry?.tags ?? []), ...(part?.tags ?? [])].map((t) => String(t).trim().toLowerCase()).filter(Boolean);
  if (part) {
    const body = BODY_KEYS.includes(part.phys?.body) ? part.phys.body : bodyFromTags(tags) ?? bodyOfName(part.name) ?? 'rigid';
    tags.push(BODY_TAGS[body]);
  } else {
    const body = BODY_KEYS.includes(entry?.phys?.body) ? entry.phys.body : bodyFromTags(tags) ?? bodyOfName(entry?.name) ?? 'rigid';
    tags.push(BODY_TAGS[body]);
  }
  return [...new Set(tags)];
}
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
  chassis: { wind: 'none', stiffness: 1, hit: 'normal' },
  turret: { wind: 'none', stiffness: 1, hit: 'armour' },
  gun: { wind: 'none', stiffness: 1, hit: 'armour' },
  rudder: { wind: 'none', stiffness: 1, hit: 'normal' },
  yard: { wind: 'bend', stiffness: 0.85, hit: 'normal' },
  line: { wind: 'flutter', stiffness: 0.3, hit: 'weak' },
  garment: { wind: 'flutter', stiffness: 0.4, hit: 'normal' },
  gear: { wind: 'none', stiffness: 1, hit: 'normal' },
};

/** A guess of a part's role from its name (an imported file's materials: "Leaves", "trunk_bark", "Glass"). */
export function roleOfName(name) {
  const n = String(name ?? '').toLowerCase();
  const rules = [
    [/leaf|leaves|foliage|frond|needle|canopy|crown/, 'leaves'],
    [/trunk|bark|stem/, 'trunk'],
    [/branch|twig/, 'branch'],
    [/fruit|coconut|apple|berr/, 'fruit'],
    [/rope|cord|rigging|shroud|stay\b|ratline|halyard|\bline\b|cable/, 'line'],
    [/turret/, 'turret'],
    [/cannon|\bguns?\b|carronade/, 'gun'],
    [/rudder|tiller/, 'rudder'],
    [/\byards?\b|\bboom\b|\bgaff\b/, 'yard'],
    [/chassis/, 'chassis'],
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
  const body = BODY_KEYS.includes(p.body) ? p.body : (role === 'glass' || role === 'window' ? 'glass' : role === 'leaves' || role === 'sail' || role === 'flag' || role === 'awning' || role === 'garment' ? 'cloth' : role === 'hair' || role === 'mane' || role === 'tail' ? 'soft' : role === 'line' ? 'spring' : 'rigid');
  const BD = BODY_DEFAULTS[body];
  const wind = WIND_RESPONSES[p.wind] ? p.wind : D.wind ?? 'none';
  const stiffness = Number.isFinite(p.stiffness) ? Math.min(1, Math.max(0, p.stiffness)) : (p.body ? BD.stiffness : D.stiffness ?? BD.stiffness);
  const hit = HIT_KINDS[p.hit] ? p.hit : D.hit ?? 'normal';
  const n01 = (v, d) => (Number.isFinite(+v) ? Math.max(0, Math.min(1, +v)) : d);
  const kg = Number.isFinite(+p.kg) && +p.kg > 0 ? Math.min(1e7, +p.kg) : null;
  const bounce = n01(p.bounce, BD.bounce);
  const friction = n01(p.friction, BD.friction);
  const damping = n01(p.damping, BD.damping);
  const breakForce = Number.isFinite(+p.breakForce) && +p.breakForce > 0 ? Math.min(1e9, +p.breakForce) : BD.breakForce;
  const pressure = Number.isFinite(+p.pressure) && +p.pressure >= 0 ? Math.min(1e6, +p.pressure) : BD.pressure;
  const viscosity = n01(p.viscosity, BD.viscosity);
  const extra = body !== 'rigid' || kg != null || bounce !== BD.bounce || friction !== BD.friction || damping !== BD.damping || breakForce !== BD.breakForce || pressure !== BD.pressure || viscosity !== BD.viscosity;
  if (!role && !extra && wind === 'none' && stiffness === 1 && hit === 'normal') return null;
  return {
    ...(role ? { role } : {}),
    body,
    wind,
    stiffness: Math.round(stiffness * 100) / 100,
    hit,
    ...(kg != null ? { kg: Math.round(kg * 1000) / 1000 } : {}),
    bounce: Math.round(bounce * 100) / 100,
    friction: Math.round(friction * 100) / 100,
    damping: Math.round(damping * 100) / 100,
    ...(breakForce ? { breakForce } : {}),
    ...(pressure ? { pressure } : {}),
    ...(viscosity ? { viscosity } : {}),
  };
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

/**
 * What a part is for its rig (FEAT-181: a model split into parts to be rigged): how the rig moves it.
 * A piece's own `rig.use` (objects/pieces.js), else from its name, role and tags (useOfPart).
 */
export const PART_USES = {
  rigid: { label: 'Rigid: moves with what it is on', note: 'a hull, a chassis, a body, a deck' },
  pivot: { label: 'On a pivot: turns or slides', note: 'a wheel, a cannon, a turret, a rudder, a door, a yard' },
  cloth: { label: 'Cloth: on the cloth solver, pinned where it is held', note: 'a sail, a flag, a cape, an awning' },
  line: { label: 'A line: on the rope solver, its two ends tied', note: 'a cord, a stay, a shroud, a sheet' },
  bend: { label: 'Bends: a chain of bones', note: 'a trunk, a mast in the wind, a tail' },
  flutter: { label: 'Flutters on the bone it hangs from', note: 'leaves, fronds, hair' },
  hang: { label: 'Hangs, and can fall', note: 'fruit, a lantern, a bell' },
  garment: { label: 'Worn: skinned to the body it is on', note: 'a coat, a shirt, boots, a hat' },
  gear: { label: 'Carried: held by a bone', note: 'a cutlass, a pistol, a bag, a belt' },
};
export const PART_USE_KEYS = Object.keys(PART_USES);
const USE_OF_ROLE = {
  wheel: 'pivot', door: 'pivot', turret: 'pivot', gun: 'pivot', rudder: 'pivot', yard: 'pivot',
  sail: 'cloth', flag: 'cloth', awning: 'cloth', line: 'line',
  trunk: 'bend', branch: 'bend', mast: 'bend', tail: 'bend',
  leaves: 'flutter', flowers: 'flutter', hair: 'flutter', mane: 'flutter',
  fruit: 'hang', garment: 'garment', gear: 'gear',
};
/**
 * A part's use for its rig: its own (rig.use); else what its name says first (a gun's carriage, a wheel's
 * stand, a tank's tracks go with the hull), its role, its tags (garment, gear); else rigid.
 */
export function useOfPart(part) {
  if (PART_USE_KEYS.includes(part?.rig?.use)) return part.rig.use;
  const tags = (part?.tags ?? []).map((t) => String(t).toLowerCase());
  const name = String(part?.name ?? '').replace(/^object \/ /, '');
  if (/track|carriage|stand\b|bulwark|deck|hull/i.test(name)) return 'rigid';
  const named = roleOfName(name);
  if (USE_OF_ROLE[named]) return USE_OF_ROLE[named];
  const role = normalizePhys(part?.phys)?.role;
  if (USE_OF_ROLE[role]) return USE_OF_ROLE[role];
  if (tags.includes('garment')) return 'garment';
  if (tags.includes('gear')) return 'gear';
  if (/capstan|hatch|lid\b/i.test(name)) return 'pivot';
  return 'rigid';
}

/** Does any part of it move in the wind by its own physics? (Then its wind follows its parts.) */
export const movesByParts = (E) => (E?.parts ?? []).some((p) => partWindOf(p));
