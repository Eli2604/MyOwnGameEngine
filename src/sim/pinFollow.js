/**
 * Pins that follow an object, or a part of it, in Play (WP-CABLES4, FEAT-404 stage 2; FEAT-398's "a pin follows a
 * moving object only in the editor" fixed): a cable's end attached to a ship's mast or yard, a door's leaf, a rig's
 * bone, a car.
 *
 * A cable's compiled pin (models/cable.js compileCableLines) may carry `follow: { object, name?, part?, partLocal? }`:
 * the scene object it is on (its number in the scene's list, or its name), that object's name, the name of the part
 * (a node of its drawn model: a mesh, a group or a bone) and the point in that part's frame when it was picked.
 * sim/hangingCloth.js addBuiltNets hands it here (followPin); sim/lines.js stepLines moves every such pin before the
 * lines are stepped (followPins), so the line is pulled along by what it is tied to.
 *
 * Where the object, or its part, is now:
 *  1. its drawn frame, when a renderer has said how to find it (setPartFrames: render/cableFollow.js, from the props'
 *     drawn groups): fn(owner, part) → { m: 16 numbers (column-major, the world's frame), part: true when it is the
 *     part's own frame, false when the whole object's }. A part not found (not loaded yet, renamed) gives the whole
 *     object's frame; the part's, once it is there, takes over;
 *  2. else a moving body of the simulation with the object's owner (a car, a boat afloat: rules follow.movers):
 *     world = p + R·local (sim/movingBody.js);
 *  3. else nothing: the pin stays where it was built.
 * The point in the frame is taken when the frame is first found (from where the pin is then: it follows from there
 * on), except a part's frame with the picked point in it (partLocal), which puts the pin on that point of the part,
 * and a moving body that keeps the pose it was built at (pose0), taken with where the pin was built.
 *
 * No three.js here (the layering: sim/ imports nothing from render/); a renderer gives the frames as numbers.
 */
import RULES from '../files/rules/cableShapes.json' with { type: 'json' };

const FR = RULES.follow ?? { retryEvery: 60, still: 0.0005, movers: { lists: ['cars', 'floats'], fields: ['body', 'mb'] } };
const frames = new WeakMap();
const finite = (v) => Number.isFinite(+v);
const vec3 = (v) => (Array.isArray(v) && v.length >= 3 && v.slice(0, 3).every(finite) ? v.slice(0, 3).map(Number) : null);

/** A renderer's way to the drawn frames of world's objects and parts: fn(owner, part) → { m, part } | null (null: none). */
export function setPartFrames(world, fn) {
  if (!world || typeof world !== 'object') return;
  if (typeof fn === 'function') frames.set(world, fn);
  else frames.delete(world);
}

/** The renderer's frames of a world, or null. */
export const partFramesOf = (world) => (world && typeof world === 'object' ? frames.get(world) ?? null : null);

/** A follow spec made whole: { object, name, part, partLocal }, or null when it names no object. */
export function normalizeFollow(spec) {
  if (!spec || typeof spec !== 'object') return null;
  const object = typeof spec.object === 'number' && Number.isInteger(spec.object) ? spec.object : spec.object != null && String(spec.object) !== '' ? String(spec.object) : null;
  const name = typeof spec.name === 'string' && spec.name ? spec.name : null;
  if (object === null && !name) return null;
  const part = typeof spec.part === 'string' && spec.part.trim() ? spec.part.trim() : null;
  return { object, name, part, partLocal: part ? vec3(spec.partLocal) : null };
}

/** Pin i of net N follows `spec` from now on (kept on N.follows). → the follow record, or null. */
export function followPin(N, i, spec) {
  const F = normalizeFollow(spec);
  if (!F || !N?.pins?.has(i)) return null;
  const P = N.pins.get(i);
  const f = { i, ...F, at0: Array.isArray(P.at) ? P.at.slice(0, 3) : null, owner: undefined, tried: -Infinity, frame: null, local: null, body: null };
  (N.follows ??= []).push(f);
  return f;
}

const nameOf = (rec) => rec?.params?.name ?? rec?.name ?? rec?.id ?? null;

/** The owner index (the world's numbering of the scene's objects) of what a follow names, or null (looked for again later). */
export function followOwner(world, f) {
  if (f.owner !== undefined && f.owner !== null) return f.owner;
  const tick = world?._lineTick ?? 0;
  if (f.owner === null && tick - f.tried < FR.retryEvery) return null;
  f.tried = tick;
  const tree = world?.objectTree;
  let k = null;
  if (Array.isArray(tree) && tree.length) {
    const want = f.name ?? (typeof f.object === 'string' ? f.object : null);
    if (typeof f.object === 'number' && tree[f.object] && (!want || nameOf(tree[f.object].rec) === want)) k = f.object;
    else if (want) {
      const j = tree.findIndex((t) => nameOf(t?.rec) === want || t?.rec?.id === want || t?.rec?.ref === want);
      if (j >= 0) k = j;
    }
    if (k === null && typeof f.object === 'number' && tree[f.object]) k = f.object;
  } else if (typeof f.object === 'number') k = f.object;
  f.owner = k;
  return k;
}

/** A moving body of the simulation with this owner (a car, a boat afloat), or null. */
export function moverOf(world, owner) {
  const M = FR.movers ?? {};
  for (const key of M.lists ?? []) {
    const list = world?.[key];
    if (!Array.isArray(list)) continue;
    for (const e of list) {
      if (!e || typeof e !== 'object') continue;
      for (const fld of M.fields ?? []) {
        const B = e[fld];
        if (B?.pose?.p && B.pose.R && (B.owner === owner || (B.owner == null && e.owner === owner))) return B;
      }
    }
  }
  return null;
}

/** m (16, column-major) applied to point p. */
export function applyFrame(m, p) {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

/** The point q in frame m's own coordinates (m's inverse applied: scale and shear too), or null when m is flat. */
export function intoFrame(m, q) {
  const a = m[0], b = m[4], c = m[8], d = m[1], e = m[5], f = m[9], g = m[2], h = m[6], k = m[10];
  const det = a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g);
  if (!(Math.abs(det) > 1e-12)) return null;
  const x = q[0] - m[12], y = q[1] - m[13], z = q[2] - m[14];
  const i = 1 / det;
  return [
    ((e * k - f * h) * x + (c * h - b * k) * y + (b * f - c * e) * z) * i,
    ((f * g - d * k) * x + (a * k - c * g) * y + (c * d - a * f) * z) * i,
    ((d * h - e * g) * x + (b * g - a * h) * y + (a * e - b * d) * z) * i,
  ];
}

/** Where a follow puts its pin now (cur: where it is), or null (nothing found: it stays). */
export function followAt(world, f, cur) {
  const owner = followOwner(world, f);
  if (owner === null || owner === undefined) return null;
  const fn = frames.get(world);
  if (fn) {
    const F = fn(owner, f.part);
    if (F?.m) {
      const key = F.part ? 'part' : 'whole';
      if (f.frame !== key || !f.local) {
        f.local = key === 'part' && f.partLocal ? f.partLocal.slice() : intoFrame(F.m, cur);
        f.frame = key;
        if (!f.local) return null;
      }
      return applyFrame(F.m, f.local);
    }
  }
  const tick = world?._lineTick ?? 0;
  if (!f.body && (f.bodyTried === undefined || tick - f.bodyTried >= FR.retryEvery)) {
    f.bodyTried = tick;
    f.body = moverOf(world, owner);
  }
  const B = f.body;
  if (B?.pose) {
    const { p, R } = B.pose;
    if (f.frame !== 'body' || !f.local) {
      // (from the pose it was built at, when the body keeps it, and where the pin was built: it may have moved before the first step)
      const P0 = B.pose0?.p && B.pose0.R && f.at0 && f.frame === null ? B.pose0 : B.pose;
      const q0 = P0 === B.pose0 ? f.at0 : cur;
      const d = [q0[0] - P0.p[0], q0[1] - P0.p[1], q0[2] - P0.p[2]];
      const R0 = P0.R;
      f.local = [R0[0] * d[0] + R0[3] * d[1] + R0[6] * d[2], R0[1] * d[0] + R0[4] * d[1] + R0[7] * d[2], R0[2] * d[0] + R0[5] * d[1] + R0[8] * d[2]];
      f.frame = 'body';
    }
    const l = f.local;
    return [p[0] + R[0] * l[0] + R[1] * l[1] + R[2] * l[2], p[1] + R[3] * l[0] + R[4] * l[1] + R[5] * l[2], p[2] + R[6] * l[0] + R[7] * l[1] + R[8] * l[2]];
  }
  return null;
}

/**
 * Every following pin of net N put where its object or part is now (sim/lines.js stepLines, before the step). A pin let
 * go of (broken, cut, unpinned) is left alone. → the number of pins moved.
 */
export function followPins(world, N) {
  let moved = 0;
  for (const f of N.follows ?? []) {
    const P = N.pins.get(f.i);
    if (!P || !P.fixed || !Array.isArray(P.at)) continue;
    const q = followAt(world, f, P.at);
    if (!q) continue;
    if (Math.abs(q[0] - P.at[0]) + Math.abs(q[1] - P.at[1]) + Math.abs(q[2] - P.at[2]) <= FR.still) continue;
    P.at[0] = q[0];
    P.at[1] = q[1];
    P.at[2] = q[2];
    moved++;
  }
  if (moved) N.asleep = false;
  return moved;
}

export default { setPartFrames, partFramesOf, followPin, followPins, followAt, followOwner, moverOf };
