/**
 * Groups crossing zones (FEAT-475, WP-FALKLANDS2; docs/engine/world/movie-scene.md, groups that cross zones): in a world
 * of places each zone is its own world (sim/areas.js: side by side in one frame, w.beyond / w.beyondBuilt the zone past
 * an open edge, main.js areaBeyond). A placed group's members (library/models/agentGroup.json: men, dogs, animals, each
 * with the group's name) walk on over the edge (the ground beyond is the next zone's: sim/ground.js groundAt); once one is
 * past it by `past` m and the zone there is built, he is handed to that zone's world, as a shot in flight is
 * (sim/projectiles.js carryFlying): his points and his patrol's corners moved into its frame (minus d, the offset of
 * its origin from this one's), taken out of this world's list and put in that one's. There he keeps going on his
 * way: his route is the same in the world's frame. The story finds his group there (story/zoneMemory.js); a
 * 'groupCrossed' event is left in both worlds.
 *
 * A zone not built yet (nothing past the edge): he waits at the edge, on the ground carried on, till it is. Every
 * number is src/files/rules/groupCrossing.json's. Pure: no DOM, no three.js (test/groupCrossing.test.js).
 *
 *   pastEdge(w, p, m)               is p beyond the world's footprint by more than m
 *   shiftMember(m, d, R)            his points moved by −d (into the next zone's frame)
 *   carryGroups(w, R?) → [{ name, group, from?, to, list }]   the members handed over this step
 */
import RULES from '../files/rules/groupCrossing.json' with { type: 'json' };

export const GROUP_CROSSING = RULES;

/** Is p (x, y, z in the world's frame) past the world's footprint by more than m? */
export function pastEdge(w, p, m = RULES.past) {
  const S = w?.size;
  if (!S || !Array.isArray(p)) return false;
  return p[0] < -m || p[2] < -m || p[0] > S[0] + m || p[2] > S[2] + m;
}

const isPoint = (q) => Array.isArray(q) && q.length >= 3 && q.every((v) => typeof v === 'number');
const move = (q, d) => {
  for (let c = 0; c < 3; c++) q[c] -= d[c];
};
/** A point or a list of points moved by −d (in place). */
function shiftAny(v, d) {
  if (isPoint(v)) move(v, d);
  else if (Array.isArray(v)) for (const q of v) if (isPoint(q)) move(q, d);
}

/** His points (R.points) and his nested ones (R.nested: an act's goal, a patrol's corners and zone) moved by −d. */
export function shiftMember(m, d, R = RULES) {
  for (const k of R.points) shiftAny(m[k], d);
  for (const [k, keys] of Object.entries(R.nested ?? {})) {
    const o = m[k];
    if (!o || typeof o !== 'object') continue;
    for (const q of keys) shiftAny(o[q], d);
  }
  return m;
}

/**
 * The members of placed groups past this world's edge handed to the zone beyond (built: w.beyondBuilt). At most every
 * R.every s of the world's time. → the ones handed over.
 */
export function carryGroups(w, R = RULES) {
  const out = [];
  const beyond = w?.beyondBuilt ?? null;
  if (typeof beyond !== 'function' || !w.size) return out;
  const now = w.time ?? 0;
  if (w._groupCross != null && now - w._groupCross < R.every) return out;
  w._groupCross = now;
  for (const list of R.lists) {
    const L = w[list];
    if (!Array.isArray(L) || !L.length) continue;
    for (let i = L.length - 1; i >= 0; i--) {
      const m = L[i];
      if (!m || typeof m.group !== 'string' || !m.group || R.skip.some((k) => m[k])) continue;
      if (!pastEdge(w, m.p, R.past)) continue;
      const B = beyond(m.p[0], m.p[2]);
      if (!B?.world || B.world === w || !Array.isArray(B.d)) continue;
      L.splice(i, 1);
      shiftMember(m, B.d, R);
      (B.world[list] ??= []).push(m);
      m.crossed = (m.crossed ?? 0) + 1;
      const ev = { type: 'groupCrossed', group: m.group, name: m.name ?? m.species ?? m.group, to: B.name ?? null, time: now };
      (w.events ??= []).push(ev);
      (B.world.events ??= []).push({ ...ev, time: B.world.time ?? now });
      out.push({ name: ev.name, group: m.group, to: ev.to, list });
    }
  }
  return out;
}
