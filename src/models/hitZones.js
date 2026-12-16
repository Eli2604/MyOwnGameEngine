/**
 * Hit zones (FEAT-172, FEAT-174): one zone format for every item, the Rig's and the simulation's.
 * A zone: { id, name, shape (box | sphere), center, size (m, in the item's own frame), multiplier,
 * hp, hpMax, effect (none | bleed | leak | fire | smoke | break | slow | kill), amount, linkedPart
 * (the bone or part it follows), fluid (a leak's: oil or fuel) }. The 📦 Objects library's own
 * effect names (objects/partPhysics.js HIT_EFFECTS: blood, oil, fuel, fatal) are read as these;
 * toLibraryZone writes them back. The fixed tables of the simulation (sim/zoneTables.js) are the
 * defaults the zones are seeded from; sim/itemZones.js keeps the ones in force.
 *
 * Pure: no three.js, no DOM.
 */
/* ------------------------------------------------------------------ hit zones (FEAT-172, 174) */

export const ZONE_EFFECTS = {
  none: 'No effect',
  bleed: 'Bleeding',
  leak: 'Leaking oil or fuel',
  fire: 'Catches fire',
  break: 'Breaks a part off',
  slow: 'Slows it',
  smoke: 'Smokes',
  kill: 'Kills it',
};
export const ZONE_EFFECT_KEYS = Object.keys(ZONE_EFFECTS);
/** The library's effect names (objects/partPhysics.js HIT_EFFECTS) as the zones' own. */
export const EFFECT_ALIASES = { blood: 'bleed', oil: 'leak', fuel: 'leak', fatal: 'kill' };
export const effectOf = (e) => (ZONE_EFFECT_KEYS.includes(e) ? e : EFFECT_ALIASES[e] ?? 'none');
/** A zone as the 📦 Objects library keeps it on an entry (objects/partPhysics.js normalizeHitZone), with its amount. */
export function toLibraryZone(z) {
  const Z = normalizeZone(z);
  const effect = { bleed: 'blood', leak: Z.fluid ?? 'oil', kill: 'fatal' }[Z.effect] ?? Z.effect;
  return { id: Z.id, name: Z.name, shape: Z.shape, center: Z.center, size: Z.size, multiplier: Math.max(0.1, Z.multiplier), hp: Z.hpMax, effect, amount: Z.amount, linkedPart: Z.linkedPart };
}

const znum = (v, d, lo, hi) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const zstr = (v, d = '', n = 60) => String(v ?? d).trim().slice(0, n) || d;

export function normalizeZone(z = {}, k = 0) {
  const shape = ['box', 'sphere'].includes(z.shape) ? z.shape : 'box';
  const v3 = (a, d) => (Array.isArray(a) && a.length === 3 ? a.slice(0, 3).map((v) => (Number.isFinite(+v) ? +v : d)) : [d, d, d]);
  const name = zstr(z.name, `Zone ${k + 1}`);
  const effect = effectOf(z.effect);
  return {
    id: zstr(z.id) || `zone-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || k + 1}`,
    name,
    shape,
    center: v3(z.center, 0),
    size: v3(z.size, 0.5).map((v) => Math.max(0.01, Math.abs(v))),
    multiplier: znum(z.multiplier, 1, 0, 20),
    hp: znum(z.hp, 100, 0, 1e7),
    hpMax: znum(z.hpMax ?? z.hp, 100, 1, 1e7),
    effect,
    ...(effect === 'leak' ? { fluid: z.fluid === 'fuel' || z.effect === 'fuel' ? 'fuel' : 'oil' } : {}),
    amount: znum(z.amount, effect !== 'none' ? 1 : 0, 0, 1e6),
    linkedPart: zstr(z.linkedPart ?? z.bone ?? z.part, '', 60),
  };
}
export function normalizeZones(list) {
  const seen = new Set();
  return (Array.isArray(list) ? list : []).slice(0, 256).map((z, k) => {
    const Z = normalizeZone(z, k);
    if (seen.has(Z.id)) Z.id = `${Z.id}-${k}`;
    seen.add(Z.id);
    return Z;
  });
}
export const listZones = (entry) => normalizeZones(entry?.hitZones);
export function addZone(entry, z = {}) {
  const zones = listZones(entry);
  if (zones.length >= 256) throw new Error('No more hit zones: 256 is the limit.');
  const Z = normalizeZone(z, zones.length);
  if (zones.some((q) => q.id === Z.id || q.name.toLowerCase() === Z.name.toLowerCase())) throw new Error(`A hit zone “${Z.name}” is already there.`);
  return { ...entry, hitZones: [...zones, Z] };
}
export function updateZone(entry, ref, patch = {}) {
  const zones = listZones(entry);
  const k = zones.findIndex((q) => q.id === ref || q.name.toLowerCase() === String(ref).toLowerCase());
  if (k < 0) throw new Error(`No hit zone “${ref}”.`);
  // (its hit points set: whole at that, what Reset puts it back to)
  const p = patch.hp != null && patch.hpMax == null ? { ...patch, hpMax: patch.hp } : patch;
  zones[k] = normalizeZone({ ...zones[k], ...p, id: zones[k].id }, k);
  return { ...entry, hitZones: zones };
}
export function removeZone(entry, ref) {
  const zones = listZones(entry);
  const k = zones.findIndex((q) => q.id === ref || q.name.toLowerCase() === String(ref).toLowerCase());
  if (k < 0) throw new Error(`No hit zone “${ref}”.`);
  zones.splice(k, 1);
  return { ...entry, hitZones: zones };
}

/** Weapons and forces for “Hit it” (FEAT-174): damage in points, and what can follow. */
export const FORCES = {
  fist: { label: 'Fist', damage: 8 },
  knife: { label: 'Knife', damage: 24 },
  bullet: { label: 'Rifle bullet', damage: 60 },
  shell: { label: 'Tank shell', damage: 600 },
  fire: { label: 'Fire', damage: 35 },
  water: { label: 'Water (leak test)', damage: 0 },
};
export const FORCE_KEYS = Object.keys(FORCES);

/**
 * A hit on a zone (FEAT-174): { zone, force, damage, hpBefore, hpAfter, killed, effect,
 * amount, text }. The damage is the force's times the zone's multiplier; the zone's effect
 * plays when the zone is broken (hp reaches 0) or, for a fire hit, at once.
 */
export function hitZone(entry, zoneRef, forceKey = 'bullet') {
  const zone = listZones(entry).find((q) => q.id === zoneRef || q.name.toLowerCase() === String(zoneRef).toLowerCase());
  if (!zone) throw new Error(`No hit zone “${zoneRef}”.`);
  const F = FORCES[forceKey] ?? FORCES.bullet;
  const damage = Math.round(F.damage * zone.multiplier * 100) / 100;
  const hpBefore = zone.hp;
  const hpAfter = Math.max(0, hpBefore - damage);
  const broken = hpAfter <= 0 && hpBefore > 0;
  const fireNow = forceKey === 'fire';
  const effect = fireNow ? 'fire' : broken ? (zone.effect === 'none' ? 'break' : zone.effect) : 'none';
  const amount = effect === 'none' ? 0 : zone.effect === 'none' ? 1 : zone.amount;
  const dead = effect === 'kill';
  const text = effect === 'none'
    ? `${zone.name}: ${damage} damage (${hpBefore} → ${hpAfter} hp). It still works.`
    : `${zone.name}: ${damage} damage (${hpBefore} → ${hpAfter} hp). ${ZONE_EFFECTS[effect]}${amount ? ` (${amount})` : ''}${dead ? ': it dies' : ''}.`;
  return { zone, force: F.label, damage, hpBefore, hpAfter, broken, killed: dead, effect, amount, text };
}

/**
 * A hit kept on the item (FEAT-174): the zone's hp falls as hitZone says, and the entry with it.
 * → { entry, result } (result is hitZone's). A zone hit to 0 stays broken until it is reset.
 */
export function applyHit(entry, zoneRef, forceKey = 'bullet') {
  const result = hitZone(entry, zoneRef, forceKey);
  const zones = listZones(entry).map((q) => (q.id === result.zone.id ? { ...q, hp: result.hpAfter } : q));
  return { entry: { ...entry, hitZones: zones }, result };
}

/** Every zone of the entry back to whole (FEAT-174's Reset). */
export function resetZones(entry) {
  return { ...entry, hitZones: listZones(entry).map((q) => ({ ...q, hp: q.hpMax })) };
}

