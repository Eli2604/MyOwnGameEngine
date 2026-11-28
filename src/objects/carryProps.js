/**
 * What an agent carries of the 📦 Objects library (the Rig's Gear & loadout › Props from 📦 Objects),
 * as saved with the agent (ai/agents.js `props`) and handed to his figure in the world: each
 *
 *   { object: library id, name, at: 'handR' | 'handL' | 'back' | 'belt', grip: 'one' | 'two' | 'shoulder',
 *     offset: [x, y, z] (m, in the socket's frame), rot: [x, y, z] (degrees), scale }
 *
 * at: the socket (a bone the kit hangs on too: the hand, the chest for the back, the hips for the
 * belt); grip: how he holds it (one hand; two, the other hand on it; over the shoulder, on the chest's
 * shoulder side with the hand on it). Pure data (no three.js): objects/carry.js draws it.
 */
export const CARRY_AT = { handR: 'Right hand', handL: 'Left hand', back: 'On the back', belt: 'On the belt' };
export const CARRY_GRIPS = { one: 'One hand', two: 'Two hands', shoulder: 'Over the shoulder' };
export const MAX_PROPS = 4;

const num = (v, d = 0, lo = -5, hi = 5) => (Number.isFinite(+v) ? Math.max(lo, Math.min(hi, +v)) : d);
const v3 = (a, d, lo, hi) => [0, 1, 2].map((k) => +num(a?.[k], d[k], lo, hi).toFixed(4));

/** A carried object as kept (null: not one). */
export function normalizeProp(p) {
  if (!p || typeof p !== 'object' || !p.object) return null;
  const at = CARRY_AT[p.at] ? p.at : 'handR';
  return {
    object: String(p.object).slice(0, 80),
    name: String(p.name ?? '').slice(0, 60),
    at,
    grip: CARRY_GRIPS[p.grip] ? p.grip : 'one',
    offset: v3(p.offset, [0, 0, 0], -1.5, 1.5),
    rot: v3(p.rot, [0, 0, 0], -360, 360),
    scale: +num(p.scale, 1, 0.05, 10).toFixed(3),
  };
}
/** The list (at most MAX_PROPS), or null when there is none. */
export function normalizeProps(list) {
  const L = (Array.isArray(list) ? list : []).map(normalizeProp).filter(Boolean).slice(0, MAX_PROPS);
  return L.length ? L : null;
}
/** A new carried object for a library entry, as picked: in the right hand, held in one. */
export const propFor = (E, at = 'handR') => normalizeProp({ object: E.id, name: E.name, at, grip: 'one' });
