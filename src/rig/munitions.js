/**
 * Munitions as data (PLAN3 HH, FEAT-206 R5): rounds, shells, rockets, missiles, torpedoes and bombs as a rig file's
 * `munitions` section, shared by what fires them (sim/tankGun.js, the helicopter's arms, vehicles/sub/torpedo.js, the ship's
 * guns, a range's rifle): each names a munition ('tank#apfsds', or one of its own rig's) in place of its own table.
 * The kind and its reader only: the domains move their tables to it (WP-2, WP-3).
 *
 *   munitions: { <id>: {
 *     label, kind: 'round' | 'shell' | 'rocket' | 'missile' | 'torpedo' | 'bomb' | 'arrow' | 'thrown',
 *     calibre (m), mass (kg), v0 (m/s: at the muzzle, or launch, or release), length? (m),
 *     energy? (J at the muzzle: what it does to what it hits, sim/wounds.js; none: ½ m v0², ai/gearRigs.js munitionE)
 *     drag: { cd, area? (m²; the calibre's disc when none), table?: [[mach, cd], …] (cd by Mach number), bc? (G1, lb/in²:
 *            sim/bulletFlight.js) },
 *     penetration?: { mm, at? (m: the range it is given at), table?: [[range m, mm], …], angle? (° from the normal) },
 *     warhead?: { type: 'ball' | 'ap' | 'apfsds' | 'he' | 'heat' | 'frag' | 'none', filler? (kg), tnt? (kg TNT
 *                 equivalent), radius? (m: its lethal reach), fuse?: 'impact' | 'proximity' | 'delay' | 'time', delay? (s) },
 *     motor?: { thrust (N), burn (s), propellant? (kg) },             a rocket's, missile's, torpedo's
 *     seeker?: { type: 'none' | 'wire' | 'laser' | 'ir' | 'radar' | 'acoustic' | 'wake', range? (m), fov? (°),
 *                turnRate? (°/s), lock? (s) },
 *     speed? (m/s: a torpedo's run), range? (m), note?
 *     tip?: { effect: 'sedative' | 'poison' | 'paralytic' | 'none', dose?, onset? (s), duration? (s) }   a dart's (sim/darts.js)
 *   } }
 *
 *   munition('tank#apfsds') | munition(rig, 'apfsds')   one, normalized (throws when it is not there)
 *   munitionsOf(rig)          { id: munition } of a rig; allMunitions(): every rig file's, as 'file#rig/id'
 *   checkMunition(m)          what is wrong ([] when nothing)
 *   dragArea(m), dragCd(m, mach), dragDecel(m, v, rho, c)   its drag (m/s² against its way)
 *   penetrationAt(m, range)   mm of armour at a range (its table, else its one figure)
 *
 * Pure: no three.js, no DOM.
 */
import { rigRef, rigFile, RIG_FILE_NAMES } from './rigFiles.js';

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
    ...pick({ calibre: n(M.calibre), mass: n(M.mass), v0: n(M.v0), energy: n(M.energy), length: n(M.length), speed: n(M.speed), range: n(M.range) }, ['calibre', 'mass', 'v0', 'energy', 'length', 'speed', 'range']),
  };
  if (isPlain(M.drag)) out.drag = pick({ cd: n(M.drag.cd), area: n(M.drag.area), table: pairs(M.drag.table), bc: n(M.drag.bc) }, ['cd', 'area', 'table', 'bc']);
  if (isPlain(M.penetration)) out.penetration = pick({ mm: n(M.penetration.mm), at: n(M.penetration.at), table: pairs(M.penetration.table), angle: n(M.penetration.angle) }, ['mm', 'at', 'table', 'angle']);
  if (isPlain(M.warhead)) {
    const W = M.warhead;
    out.warhead = { type: WARHEADS.includes(W.type) ? W.type : 'none', ...pick({ filler: n(W.filler), tnt: n(W.tnt), radius: n(W.radius), fuse: FUSES.includes(W.fuse) ? W.fuse : undefined, delay: n(W.delay) }, ['filler', 'tnt', 'radius', 'fuse', 'delay']) };
  }
  if (isPlain(M.motor)) out.motor = pick({ thrust: n(M.motor.thrust), burn: n(M.motor.burn), propellant: n(M.motor.propellant) }, ['thrust', 'burn', 'propellant']);
  if (isPlain(M.tip)) out.tip = { effect: TIP_EFFECTS.includes(M.tip.effect) ? M.tip.effect : 'none', ...pick({ dose: n(M.tip.dose), onset: n(M.tip.onset), duration: n(M.tip.duration) }, ['dose', 'onset', 'duration']) };
  if (isPlain(M.seeker)) {
    const S = M.seeker;
    out.seeker = { type: SEEKERS.includes(S.type) ? S.type : 'none', ...pick({ range: n(S.range), fov: n(S.fov), turnRate: n(S.turnRate), lock: n(S.lock) }, ['range', 'fov', 'turnRate', 'lock']) };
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
  if (m.drag != null && !(n(m.drag.cd) > 0) && !pairs(m.drag.table)?.length && !(n(m.drag.bc) > 0)) out.push('drag: its cd, a table or a bc');
  if (m.warhead && !WARHEADS.includes(m.warhead.type)) out.push(`warhead “${m.warhead.type}”`);
  if (m.warhead?.fuse && !FUSES.includes(m.warhead.fuse)) out.push(`fuse “${m.warhead.fuse}”`);
  if (m.seeker && !SEEKERS.includes(m.seeker.type)) out.push(`seeker “${m.seeker.type}”`);
  if (m.tip && !TIP_EFFECTS.includes(m.tip.effect)) out.push(`tip “${m.tip.effect}” (${TIP_EFFECTS.join(', ')})`);
  if (m.motor && !(n(m.motor.thrust) > 0 && n(m.motor.burn) > 0)) out.push('motor: thrust and burn');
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
