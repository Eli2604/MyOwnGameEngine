/**
 * Munitions as data (PLAN3 HH, FEAT-206 R5): rounds, shells, rockets, missiles, torpedoes and bombs as a rig file's
 * `munitions` section, shared by what fires them (sim/tankGun.js, the helicopter's arms, vehicles/sub/torpedo.js, the ship's
 * guns, a range's rifle): each names a munition ('tank#apfsds', or one of its own rig's) in place of its own table.
 * The kind and its reader only: the domains move their tables to it (WP-2, WP-3).
 *
 *   munitions: { <id>: {
 *     label, kind: 'round' | 'shell' | 'rocket' | 'missile' | 'torpedo' | 'bomb' | 'arrow' | 'thrown',
 *     calibre (m), mass (kg), v0 (m/s: at the muzzle, or launch, or release), length? (m), charge? (kg: its propellant in the
 *     case: the recoil's, sim/reaction.js),
 *     energy? (J at the muzzle: what it does to what it hits, sim/wounds.js; none: ½ m v0², ai/gearRigs.js munitionE)
 *     drag: { cd, area? (m²; the calibre's disc when none), table?: [[mach, cd], …] (cd by Mach number), bc? (G1, lb/in²:
 *            sim/bulletFlight.js), k? (1/m: a lumped drag, dv/dt = −k|v|v: the tank's rounds, sim/tankGun.js),
 *            kv? (1/s: a lumped drag, dv/dt = −kv·v: the helicopter's and the mounted guns' rounds, rockets and
 *            missiles, sim/ordnance.js) },
 *     penetration?: { mm, at? (m: the range it is given at), table?: [[range m, mm], …], angle? (° from the normal) },
 *     warhead?: { type: 'ball' | 'ap' | 'apfsds' | 'he' | 'heat' | 'frag' | 'none', filler? (kg), tnt? (kg TNT
 *                 equivalent), radius? (m: its lethal reach), fuse?: 'impact' | 'proximity' | 'delay' | 'time', delay? (s) },
 *     motor?: { thrust (N) or accel (m/s²), burn (s), propellant? (kg) },   a rocket's, missile's, torpedo's
 *     seeker?: { type: 'none' | 'wire' | 'laser' | 'ir' | 'radar' | 'acoustic' | 'wake', range? (m), fov? (°),
 *                turnRate? (°/s), lock? (s) },
 *     speed? (m/s: a torpedo's run), range? (m), note?
 *     tip?: { effect: 'sedative' | 'poison' | 'paralytic' | 'none', dose?, onset? (s), duration? (s) }   a dart's (sim/darts.js)
 *     game?: { the game's numbers for it (numbers, words, yes/no): rate (/s), spread (rad), damage (VEHICLE_WEAPONS'
 *              scale), he (J: its charge's energy), fragDamage, hole (m²: a boat's), weapon (the damage class), life (s:
 *              its flight at most), minRange (m), turnG (g), nav (proportional navigation's constant), proximity (m:
 *              its proximity fuse's reach), cone (rad: off the nose it fires at), fov (rad: its seeker's), decoy (a
 *              flare's pull), vsAir … }
 *   } }
 *
 *   munition('tank#apfsds') | munition(rig, 'apfsds')   one, normalized (throws when it is not there)
 *   munitionsOf(rig)          { id: munition } of a rig; allMunitions(): every rig file's, as 'file#rig/id'
 *   checkMunition(m)          what is wrong ([] when nothing)
 *   dragArea(m), dragCd(m, mach), dragDecel(m, v, rho, c)   its drag (m/s² against its way)
 *   penetrationAt(m, range)   mm of armour at a range (its table, else its one figure)
 *   penetrationIn(m, material, range)   mm of any material (FEAT-363): its armour's by the material's steel equivalent
 *                             (sim/failure.js: plaster and brick ~11x, pine ~48x); none given, its energy's (½ m v0²
 *                             over armour steel's resistance, sim/ballistics.js BALLISTIC R)
 *   goesThrough(m, material, t, range)  does it go through t m of it → { through, reach (m), left }
 *   flightSpec(m)             the flat spec the flights read (sim/tankGun.js, sim/ordnance.js, ai/heliArms.js): one
 *                             reader for every munition flown by a lumped drag
 *   liveMunitions(ref)        munitionsOf, kept: the same objects set again when the rig's munitions are edited
 *   liveFlight('file#rig/id') flightSpec of one, kept the same way (FEAT-243: the Rig workbench's Munitions)
 *   remunition(ref, table)    a rig's munitions edited: every live table of it set again → how many
 *   onRemunition(ref, fn)     fn() after its munitions are set again (a reader that derives its own table from them:
 *                             sim/reaction.js ROUND_MASS)
 *   setMunitionValue(table, id, path, value)   a new table with munitions[id][path] (path 'v0', 'motor.burn', 'game.he')
 *   MUNITION_FIELDS           the fields the workbench edits (path, unit, note)
 *
 * Pure: no three.js, no DOM.
 */
import { rigRef, rigFile, RIG_FILE_NAMES } from './rigFiles.js';
import { steelEquivalent, perforates } from '../sim/failure.js';
import { BALLISTIC } from '../sim/ballistics.js';

export const MUNITION_KINDS = ['round', 'shell', 'rocket', 'missile', 'torpedo', 'bomb', 'arrow', 'thrown'];
export const WARHEADS = ['ball', 'ap', 'apfsds', 'he', 'heat', 'frag', 'none'];
export const FUSES = ['impact', 'proximity', 'delay', 'time'];
export const SEEKERS = ['none', 'wire', 'laser', 'ir', 'radar', 'acoustic', 'wake'];
/** What a dart's tip does to the body it pricks (sim/darts.js tipState). */
export const TIP_EFFECTS = ['sedative', 'poison', 'paralytic', 'none'];

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const n = (v) => (v === null || v === '' || v === undefined || !Number.isFinite(+v) ? undefined : +v);
const pairs = (t) => (Array.isArray(t) ? t.filter((p) => Array.isArray(p) && p.length === 2 && p.every((x) => Number.isFinite(+x))).map((p) => [+p[0], +p[1]]).sort((a, b) => a[0] - b[0]) : undefined);
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));

/** A munition kept clean (its numbers numbers, its tables sorted; what it has not, left out). */
export function normalizeMunition(m = {}, id = null) {
  const M = isPlain(m) ? m : {};
  const out = {
    ...(id ?? M.id ? { id: id ?? M.id } : {}),
    ...(M.label ? { label: String(M.label) } : {}),
    kind: MUNITION_KINDS.includes(M.kind) ? M.kind : 'round',
    ...pick({ calibre: n(M.calibre), mass: n(M.mass), v0: n(M.v0), energy: n(M.energy), length: n(M.length), speed: n(M.speed), range: n(M.range), charge: n(M.charge) }, ['calibre', 'mass', 'v0', 'energy', 'length', 'speed', 'range', 'charge']),
  };
  if (isPlain(M.drag)) out.drag = pick({ cd: n(M.drag.cd), area: n(M.drag.area), table: pairs(M.drag.table), bc: n(M.drag.bc), k: n(M.drag.k), kv: n(M.drag.kv) }, ['cd', 'area', 'table', 'bc', 'k', 'kv']);
  if (isPlain(M.penetration)) out.penetration = pick({ mm: n(M.penetration.mm), at: n(M.penetration.at), table: pairs(M.penetration.table), angle: n(M.penetration.angle) }, ['mm', 'at', 'table', 'angle']);
  if (isPlain(M.warhead)) {
    const W = M.warhead;
    out.warhead = { type: WARHEADS.includes(W.type) ? W.type : 'none', ...pick({ filler: n(W.filler), tnt: n(W.tnt), radius: n(W.radius), fuse: FUSES.includes(W.fuse) ? W.fuse : undefined, delay: n(W.delay) }, ['filler', 'tnt', 'radius', 'fuse', 'delay']) };
  }
  if (isPlain(M.motor)) out.motor = pick({ thrust: n(M.motor.thrust), accel: n(M.motor.accel), burn: n(M.motor.burn), propellant: n(M.motor.propellant) }, ['thrust', 'accel', 'burn', 'propellant']);
  if (isPlain(M.tip)) out.tip = { effect: TIP_EFFECTS.includes(M.tip.effect) ? M.tip.effect : 'none', ...pick({ dose: n(M.tip.dose), onset: n(M.tip.onset), duration: n(M.tip.duration) }, ['dose', 'onset', 'duration']) };
  if (isPlain(M.seeker)) {
    const S = M.seeker;
    out.seeker = { type: SEEKERS.includes(S.type) ? S.type : 'none', ...pick({ range: n(S.range), fov: n(S.fov), turnRate: n(S.turnRate), lock: n(S.lock) }, ['range', 'fov', 'turnRate', 'lock']) };
  }
  if (isPlain(M.game)) {
    const G = Object.entries(M.game).filter(([, v]) => typeof v === 'boolean' || typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)));
    if (G.length) out.game = Object.fromEntries(G);
  }
  if (M.note) out.note = String(M.note);
  return out;
}

/** What is wrong with a munition: ['…'] ([] when nothing). */
export function checkMunition(m) {
  const out = [];
  if (!isPlain(m)) return ['not a table'];
  if (m.kind != null && !MUNITION_KINDS.includes(m.kind)) out.push(`kind “${m.kind}” (${MUNITION_KINDS.join(', ')})`);
  for (const k of ['calibre', 'mass']) if (!(n(m[k]) > 0)) out.push(`${k}: a number over 0`);
  if (!(n(m.v0) >= 0) && !(n(m.speed) > 0)) out.push('v0 (or a torpedo’s speed)');
  if (m.drag != null && !(n(m.drag.cd) > 0) && !pairs(m.drag.table)?.length && !(n(m.drag.bc) > 0) && !(n(m.drag.k) > 0) && !(n(m.drag.kv) > 0)) out.push('drag: its cd, a table, a bc, a k or a kv');
  if (m.warhead && !WARHEADS.includes(m.warhead.type)) out.push(`warhead “${m.warhead.type}”`);
  if (m.warhead?.fuse && !FUSES.includes(m.warhead.fuse)) out.push(`fuse “${m.warhead.fuse}”`);
  if (m.seeker && !SEEKERS.includes(m.seeker.type)) out.push(`seeker “${m.seeker.type}”`);
  if (m.tip && !TIP_EFFECTS.includes(m.tip.effect)) out.push(`tip “${m.tip.effect}” (${TIP_EFFECTS.join(', ')})`);
  if (m.motor && !((n(m.motor.thrust) > 0 || n(m.motor.accel) > 0) && n(m.motor.burn) > 0)) out.push('motor: thrust (or accel) and burn');
  if (m.game != null && !isPlain(m.game)) out.push('game: a table');
  return out;
}

/** A rig's munitions ({ id: munition }, normalized); rig: a rig, or a reference 'file#rig'. */
export function munitionsOf(rig) {
  const r = typeof rig === 'string' ? rigRef(rig)?.rig : rig?.rig && rig.file !== undefined ? rig.rig : rig;
  const T = r?.munitions;
  return isPlain(T) ? Object.fromEntries(Object.entries(T).map(([id, m]) => [id, normalizeMunition(m, id)])) : {};
}
/** One munition: munition('file#rig/id') (or 'file/id': the file's first rig), or munition(rig, id). Throws when it is not there. */
export function munition(ref, id = null) {
  let rig = ref, key = id;
  if (typeof ref === 'string' && id == null) {
    const k = ref.lastIndexOf('/');
    if (k < 0) throw new Error(`A munition is named 'file#rig/id' (${ref})`);
    rig = ref.slice(0, k);
    key = ref.slice(k + 1);
  }
  const all = munitionsOf(rig);
  if (!all[key]) throw new Error(`No munition “${key}” in ${typeof rig === 'string' ? rig : 'the rig'} (${Object.keys(all).join(', ') || 'none'})`);
  return all[key];
}
/* ---------------------------------------------------------------- live (edited in the Rig workbench, FEAT-243) */
const LIVE_M = new Map();
const liveKey = (ref) => {
  if (typeof ref === 'string') {
    const R = rigRef(ref);
    return R ? `${R.file}#${R.id}` : ref;
  }
  return ref?.file ? `${ref.file}#${ref.id ?? ref.rig}` : null;
};
const liveOf = (ref) => {
  const k = liveKey(ref);
  if (!LIVE_M.has(k)) LIVE_M.set(k, { all: null, flights: [], watch: [] });
  return LIVE_M.get(k);
};
const setIn = (out, next) => {
  for (const k of Object.keys(out)) if (!(k in next)) delete out[k];
  return Object.assign(out, next);
};
/** A rig's munitions as munitionsOf, the same objects kept (set again in place when they are edited). */
export function liveMunitions(ref) {
  const L = liveOf(ref);
  return (L.all ??= munitionsOf(ref));
}
/** One munition's flightSpec ('file#rig/id'), the same object kept (set again in place when it is edited). */
export function liveFlight(ref) {
  const k = ref.lastIndexOf('/');
  const out = flightSpec(munition(ref));
  liveOf(ref.slice(0, k)).flights.push({ id: ref.slice(k + 1), out });
  return out;
}
/** A rig's munitions edited (table: its munitions section): its live tables set again. → how many. */
export function remunition(ref, table) {
  const L = LIVE_M.get(liveKey(ref));
  if (!L) return 0;
  const all = munitionsOf({ munitions: table });
  let n = 0;
  if (L.all) {
    for (const [id, m] of Object.entries(all)) L.all[id] ? setIn(L.all[id], m) : (L.all[id] = m);
    n++;
  }
  for (const F of L.flights) if (all[F.id]) setIn(F.out, flightSpec(all[F.id])), n++;
  for (const fn of L.watch) fn(all), n++;
  return n;
}
/** fn(munitions) called after a rig's munitions are set again (remunition), after its live tables. */
export function onRemunition(ref, fn) {
  liveOf(ref).watch.push(fn);
}
/** The fields the Rig workbench's Munitions edits (path in the munition, unit, note); its game.* numbers besides. */
export const MUNITION_FIELDS = [
  { path: 'calibre', unit: 'm', note: 'Its calibre' },
  { path: 'mass', unit: 'kg', note: 'Its mass' },
  { path: 'v0', unit: 'm/s', note: 'At the muzzle (or launch)' },
  { path: 'charge', unit: 'kg', note: 'Its propellant: the recoil (sim/reaction.js)' },
  { path: 'drag.cd', unit: '', note: 'Its drag coefficient' },
  { path: 'drag.k', unit: '1/m', note: 'A lumped drag (dv/dt = −k|v|v)' },
  { path: 'drag.kv', unit: '1/s', note: 'A lumped drag (dv/dt = −kv·v)' },
  { path: 'motor.accel', unit: 'm/s²', note: 'Its motor' },
  { path: 'motor.burn', unit: 's', note: 'Its motor burns this long' },
  { path: 'warhead.radius', unit: 'm', note: 'Its warhead’s lethal reach' },
  { path: 'penetration.mm', unit: 'mm', note: 'Armour it goes through' },
];
/** A new munitions table with munitions[id] at path set (a number; '' takes it out). Throws for an unknown munition. */
export function setMunitionValue(table, id, path, value) {
  const T = JSON.parse(JSON.stringify(table ?? {}));
  if (!isPlain(T[id])) throw new Error(`No munition “${id}”`);
  const keys = String(path).split('.');
  let o = T[id];
  for (const k of keys.slice(0, -1)) o = isPlain(o[k]) ? o[k] : (o[k] = {});
  const last = keys[keys.length - 1];
  const v = n(value);
  if (v === undefined) delete o[last];
  else o[last] = v;
  return T;
}
/** Every rig file's munitions: { 'file#rig/id': munition }. */
export function allMunitions() {
  const out = {};
  for (const name of RIG_FILE_NAMES) for (const [rid, r] of Object.entries(rigFile(name)?.rigs ?? {})) for (const [id, m] of Object.entries(munitionsOf(r))) out[`${name}#${rid}/${id}`] = m;
  return out;
}

/* ---------------------------------------------------------------- what the data gives */
/** Its drag area (m²): its own, else its calibre's disc. */
export const dragArea = (m) => m.drag?.area ?? Math.PI * ((m.calibre ?? 0) / 2) ** 2;
/** Its drag coefficient at a Mach number: its table's (linear between, held at the ends), else its cd. */
export function dragCd(m, mach = 0) {
  const T = m.drag?.table;
  if (!T?.length) return m.drag?.cd ?? 0;
  if (mach <= T[0][0]) return T[0][1];
  for (let k = 1; k < T.length; k++) if (mach <= T[k][0]) return T[k - 1][1] + ((T[k][1] - T[k - 1][1]) * (mach - T[k - 1][0])) / (T[k][0] - T[k - 1][0]);
  return T[T.length - 1][1];
}
/** Its slowing by drag (m/s²) at speed v in air (or water) of density rho, c the speed of sound there. */
export const dragDecel = (m, v, rho = 1.225, c = 343) => (0.5 * rho * dragCd(m, v / c) * dragArea(m) * v * v) / (m.mass || 1);
/** Armour it goes through (mm) at a range: its table's (linear), else its one figure. */
export function penetrationAt(m, range = 0) {
  const P = m.penetration;
  if (!P) return 0;
  const T = P.table;
  if (!T?.length) return P.mm ?? 0;
  if (range <= T[0][0]) return T[0][1];
  for (let k = 1; k < T.length; k++) if (range <= T[k][0]) return T[k - 1][1] + ((T[k][1] - T[k - 1][1]) * (range - T[k - 1][0])) / (T[k][0] - T[k - 1][0]);
  return T[T.length - 1][1];
}

/** mm of armour steel a munition goes through at a range: its own figure, else its energy's (FEAT-363). */
function steelMm(m, range) {
  const mm = penetrationAt(m, range);
  if (mm > 0) return mm;
  const E = m.energy ?? 0.5 * (m.mass ?? 0) * (m.v0 ?? 0) ** 2;
  return (E / BALLISTIC.steel.R) * 1000;
}
/** mm of a material (a voxel material's name, or a ballistic class) a munition goes through at a range. */
export const penetrationIn = (m, material, range = 0) => steelMm(m, range) * steelEquivalent(material);
/** Does a munition go through t m of a material at a range? → { through, reach (m), left (its energy's share at the back) } */
export const goesThrough = (m, material, t, range = 0) => perforates(steelMm(m, range), material, t);

/* ---------------------------------------------------------------- the flights */
const RENAME = { damage: 'amount', fragDamage: 'fragAmount', proximity: 'fuse' };
/**
 * The flat spec the flights read from a munition flown by a lumped drag (sim/tankGun.js: k; sim/ordnance.js and
 * ai/heliArms.js: drag, the kv): { label, v0, range, k, drag, accel, burn, pen (m of steel: penetration.mm / 1000), heR
 * (warhead.radius), ir and lock (its seeker's), and its game's numbers (damage → amount, fragDamage → fragAmount,
 * proximity → fuse) }; what it has not, left out. (Written by the local model, qwen2.5-coder:7b, WP-MUN.)
 */
export function flightSpec(m) {
  const out = {};
  if (m.label !== undefined) out.label = m.label;
  if (m.v0 !== undefined) out.v0 = m.v0;
  if (m.range !== undefined) out.range = m.range;
  if (m.drag?.k !== undefined) out.k = m.drag.k;
  if (m.drag?.kv !== undefined) out.drag = m.drag.kv;
  if (m.motor?.accel !== undefined) out.accel = m.motor.accel;
  if (m.motor?.burn !== undefined) out.burn = m.motor.burn;
  if (m.penetration?.mm !== undefined) out.pen = m.penetration.mm / 1000;
  if (m.warhead?.radius !== undefined) out.heR = m.warhead.radius;
  if (m.seeker) out.ir = m.seeker.type === 'ir';
  if (m.seeker?.lock !== undefined) out.lock = m.seeker.lock;
  for (const [k, v] of Object.entries(m.game ?? {})) out[RENAME[k] ?? k] = v;
  return out;
}
