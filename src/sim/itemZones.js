/**
 * The hit zones in force in the simulation (FEAT-172): per item (human, animal, dragon, phoenix,
 * car, jet, boat, rowBoat, helicopter, tank, or a 📦 Objects entry's id) the user's zones from
 * the Rig (models/hitZones.js format), kept beside the defaults they were seeded from
 * (sim/zoneTables.js: the fixed tables). The simulation asks here:
 *
 *   zoneScale('human', 'head')        the user's × over the table's (1: as the table)
 *   userZone('human', 'head')         the user's zone (its hp, effect, amount) or null
 *   extraZoneAt('human', local)       a zone the user added (no table row), by a point in the
 *                                     item's own frame (toItemFrame), or null
 *   strikeZone(holder, zone, dmg)     the zone's hit points on that one thing (holder.zoneHp): the
 *                                     effect when they run out (bleed, leak, fire, smoke, break,
 *                                     slow, kill), with its amount
 *
 * A zone only adds its effect to what the simulation already does when the user changed it from
 * the default (`custom`) or added it; so with no user zones nothing changes.
 *
 * Pure: no three.js, no DOM. storedItemZones reads the zones saved with each rig item (the rig
 * definitions, fireSim.rigEvents: rigs[item].hitZones, what its rig file carries).
 */
import { normalizeZones } from '../models/hitZones.js';

const SETS = new Map();
const same = (a, b, eps = 1e-6) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= eps);

/** The user's zones of an item, beside its defaults (normalized zones too). */
export function setItemZones(item, zones, defaults = []) {
  const Z = normalizeZones(zones);
  const D = new Map(normalizeZones(defaults).map((z) => [z.id, z]));
  const byId = new Map();
  const extras = [];
  for (const z of Z) {
    const d = D.get(z.id);
    const custom = !d || z.effect !== d.effect || z.amount !== d.amount || z.hpMax !== d.hpMax || z.multiplier !== d.multiplier;
    const geom = !d || !same(z.center, d.center) || !same(z.size, d.size) || z.shape !== d.shape;
    const scale = d ? (d.multiplier > 0 ? z.multiplier / d.multiplier : z.multiplier) : z.multiplier;
    const rec = { ...z, custom, geom, scale, extra: !d };
    byId.set(z.id, rec);
    if (!d) extras.push(rec);
  }
  const removed = [...D.keys()].filter((k) => !byId.has(k));
  const set = { item, zones: [...byId.values()], byId, extras, removed, defaults: [...D.values()] };
  SETS.set(String(item), set);
  return set;
}
export const clearItemZones = (item) => SETS.delete(String(item));
export const clearAllItemZones = () => SETS.clear();
export const itemZoneSet = (item) => SETS.get(String(item)) ?? null;
export const itemsWithZones = () => [...SETS.keys()];

/** The user's zone k of the item (by id, or the zone linked to that part), or null. */
export function userZone(item, k) {
  const S = SETS.get(String(item));
  if (!S || k == null) return null;
  return S.byId.get(k) ?? S.zones.find((z) => z.linkedPart === k) ?? null;
}
/** The user's damage × over the default's for zone k (removed: 0; none set: 1). */
export function zoneScale(item, k) {
  const S = SETS.get(String(item));
  if (!S) return 1;
  if (S.removed.includes(k)) return 0;
  return S.byId.get(k)?.scale ?? 1;
}

/**
 * A point p (world) in an item's own frame, the item at `at` turned by yaw (its forward
 * (sin yaw, cos yaw), as the simulation's people and animals face). forward 'z': x its side, z
 * ahead (a person, an animal); 'x': x ahead, z its side (a vehicle's frame).
 */
export function toItemFrame(p, at, yaw = 0, forward = 'z') {
  const dx = p[0] - at[0], dy = p[1] - at[1], dz = p[2] - at[2];
  const s = Math.sin(yaw), c = Math.cos(yaw);
  const ahead = dx * s + dz * c;
  const side = dx * c - dz * s;
  return forward === 'x' ? [ahead, dy, -side] : [side, dy, ahead];
}

/** Is a point (item frame) inside zone z? (scale k: the item's size against the zone's.) */
export function inZone(z, q, k = 1) {
  const c = z.center.map((v) => v * k), h = z.size.map((v) => (v * k) / 2);
  if (z.shape === 'sphere') return Math.hypot(q[0] - c[0], q[1] - c[1], q[2] - c[2]) <= Math.max(...h);
  return [0, 1, 2].every((i) => Math.abs(q[i] - c[i]) <= h[i]);
}
/** The first zone the user added to the item that holds the point (item frame), or null. */
export function extraZoneAt(item, q, k = 1) {
  const S = SETS.get(String(item));
  if (!S?.extras.length) return null;
  return S.extras.find((z) => inZone(z, q, k)) ?? null;
}

/**
 * A hit of `damage` (after the zone's ×) on zone z of one thing (holder: a man, an animal, a
 * vehicle): its own hit points there (holder.zoneHp) fall; when they run out the zone's effect
 * plays, once. → { zone, damage, hpBefore, hpAfter, broken, effect, amount, fluid, killed }.
 */
export function strikeZone(holder, z, damage, fire = false) {
  const hp = (holder.zoneHp ??= {});
  const before = hp[z.id] ?? z.hpMax ?? z.hp ?? 100;
  const after = Math.max(0, before - Math.max(0, damage));
  hp[z.id] = after;
  const broken = before > 0 && after <= 0;
  const effect = fire ? 'fire' : broken ? z.effect : 'none';
  return { zone: z, damage, hpBefore: before, hpAfter: after, broken, effect, amount: effect === 'none' ? 0 : z.amount, fluid: z.fluid ?? null, killed: effect === 'kill' };
}

/** The zones saved with each rig item (its rig definition: rigs[item].hitZones). → { item: zones }. */
export function storedItemZones(storage = globalThis.localStorage) {
  try {
    const all = JSON.parse(storage?.getItem('fireSim.rigEvents') ?? '{}');
    const out = {};
    for (const [id, d] of Object.entries(all ?? {})) if (Array.isArray(d?.hitZones) && d.hitZones.length) out[id] = d.hitZones;
    return out;
  } catch {
    return {};
  }
}
