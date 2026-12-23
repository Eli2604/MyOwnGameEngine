/**
 * A rig's skeleton made or adapted in the Rig workbench (FEAT-175), for any object: its bones (add, move,
 * delete, parent, name; each with its pivot, its axis, the way it moves — a hinge turns, a slide runs —,
 * its limits, what drives it and the parts it moves: a parts rig's weights) and its IK chains (a chain of
 * bones to an end, with a target and the chain's limits). Seeded from a rig file's joints (FEAT-176: the
 * vehicles' pivots, rig/rigFiles.js) or a 📦 library entry's pivots (objects/rigFit.js), saved on the rig
 * (its `skeleton`, and back as its `joints`: what the drivers read from the file).
 *
 *   skeleton: { bones: [{ name, label, parent, pivot: [x, y, z], axis: 'x'|'y'|'z', type: 'hinge'|'slide',
 *                         min, max, drive, parts: [], tip: [x, y, z] (where it ends, in its frame: optional) }],
 *               ik: [{ id, label, chain: [bone, … root first], end: bone, target: [x, y, z] | null }] }
 *
 * One frame everywhere (FEAT-175, WP-C): each bone's pivot is in its PARENT's frame (from its parent's pivot; a root's
 * from the object's origin), as a rig file's joints and three.js bones are. Its tip is from its own pivot; an IK
 * target is a point of the object (the object's frame). Where a bone is in the object: bonePlaces(s). An old skeleton
 * written in the object's frame (`frame: 'object'`, rig files before version 2: rig/rigFiles.js upgradeRigFile) is
 * converted when read (normalizeSkeleton); a skeleton made in the object's frame (objects/rigPrep.js, a library
 * entry's pivots) is turned into the parent frame by parentFrameOf.
 *
 * Every edit returns a new skeleton (the one given is left as it was). Pure: no three.js, no DOM.
 */
const AXES = ['x', 'y', 'z'];
const num = (v, d) => (Number.isFinite(+v) && v !== null && v !== '' ? +v : d);
const vec = (v, d = [0, 0, 0]) => (Array.isArray(v) && v.length >= 3 ? v.slice(0, 3).map((x, k) => num(x, d[k])) : d.slice());
const clean = (s) => String(s ?? '').trim().replace(/[^\w .:-]/g, '').slice(0, 40);
/** An axis given as a word or a vector → 'x' | 'y' | 'z' (the vector's largest). */
export function axisName(a) {
  if (AXES.includes(a)) return a;
  if (Array.isArray(a)) {
    const k = [0, 1, 2].reduce((b, i) => (Math.abs(+a[i] || 0) > Math.abs(+a[b] || 0) ? i : b), 1);
    return AXES[k];
  }
  return 'y';
}

/** One bone kept clean. */
export function normalizeBone(b = {}, k = 0) {
  const name = clean(b.name) || `bone${k + 1}`;
  const type = b.type === 'slide' || b.joint === 'slide' ? 'slide' : 'hinge';
  const o = { name, label: String(b.label ?? name).slice(0, 60), parent: b.parent ? clean(b.parent) : null, pivot: vec(b.pivot ?? b.at), axis: axisName(b.axis), type };
  if (b.min !== undefined && b.min !== null) o.min = num(b.min, 0);
  if (b.max !== undefined && b.max !== null) o.max = num(b.max, 0);
  if (o.min !== undefined && o.max !== undefined && o.min > o.max) [o.min, o.max] = [o.max, o.min];
  if (b.drive) o.drive = Array.isArray(b.drive) ? b.drive.map(String) : String(b.drive);
  if (Array.isArray(b.parts) && b.parts.length) o.parts = b.parts.map(String);
  // (where it ends, in its own frame: its segment for the skin's weights, rig/skinWeights.js; else its children's pivots)
  if (Array.isArray(b.tip) && b.tip.length >= 3) o.tip = vec(b.tip);
  return o;
}
/** A skeleton kept whole: names unique, parents that exist (else the root), no loops, IK chains of its bones. */
export function normalizeSkeleton(s = {}) {
  // (an old skeleton in the object's frame: its pivots made its parents'-frame ones first)
  if (s?.frame === 'object') s = parentFrameOf(s);
  const seen = new Set();
  const bones = (Array.isArray(s?.bones) ? s.bones : []).map(normalizeBone).map((b) => {
    let n = b.name, i = 2;
    while (seen.has(n)) n = `${b.name}${i++}`;
    seen.add(n);
    return { ...b, name: n };
  });
  const by = new Map(bones.map((b) => [b.name, b]));
  for (const b of bones) {
    if (b.parent && (!by.has(b.parent) || b.parent === b.name)) b.parent = null;
    // (a loop broken: a bone whose parents come back to it is made a root)
    let p = b.parent, steps = 0;
    while (p && steps++ <= bones.length) {
      if (p === b.name) {
        b.parent = null;
        break;
      }
      p = by.get(p)?.parent ?? null;
    }
  }
  const ik = [];
  const ids = new Set();
  for (const [k, c] of (Array.isArray(s?.ik) ? s.ik : []).entries()) {
    const end = c?.end && by.has(c.end) ? c.end : null;
    const chain = (Array.isArray(c?.chain) ? c.chain : []).map(String).filter((n) => by.has(n) && n !== end);
    if (!end || !chain.length) continue;
    let id = clean(c.id) || `ik${k + 1}`;
    while (ids.has(id)) id += '_';
    ids.add(id);
    ik.push({ id, label: String(c.label ?? id).slice(0, 60), chain, end, target: Array.isArray(c.target) ? vec(c.target) : null });
  }
  return { bones, ik };
}

/* ---------------------------------------------------------------- the frames */
/**
 * Where each bone is in the object (its pivot added up its parents'): { name: [x, y, z] }. Read from the bones as
 * they are (a parent missing: from the origin; a loop: cut).
 */
export function bonePlaces(s) {
  if (s?.frame === 'object') s = parentFrameOf(s);
  const bones = Array.isArray(s?.bones) ? s.bones : [];
  const by = new Map(bones.map((b) => [b.name, b]));
  const out = {};
  const at = (b, depth = 0) => {
    if (out[b.name]) return out[b.name];
    const p = vec(b.pivot ?? b.at);
    const P = b.parent && b.parent !== b.name && by.has(b.parent) && depth < 64 ? at(by.get(b.parent), depth + 1) : [0, 0, 0];
    return (out[b.name] = [P[0] + p[0], P[1] + p[1], P[2] + p[2]]);
  };
  for (const b of bones) at(b);
  return out;
}
/**
 * The skeleton seen in the object's frame: each bone's pivot where it is in the object (bonePlaces). A working view
 * for what measures in the object (a mesh's points, a skin, a line's ends), not for saving: it says so (`frame:
 * 'object'`), so a reader handed it (normalizeSkeleton, bonePlaces) still reads it right.
 */
export function objectFrameView(s) {
  const P = bonePlaces(s);
  return { ...s, bones: (s?.bones ?? []).map((b) => ({ ...b, pivot: P[b.name].slice() })), frame: 'object' };
}
/**
 * A skeleton whose pivots are in the object's frame (an old file's `frame: 'object'`, what objects/rigPrep.js and a
 * library entry's pivots measure) → the same skeleton in the parent frame (each pivot from its parent's). Its
 * other fields kept, its `frame` field dropped; its tips and IK targets as they were (they are not from a parent).
 */
export function parentFrameOf(s) {
  const bones = Array.isArray(s?.bones) ? s.bones : [];
  const by = new Map(bones.map((b) => [b.name, b]));
  const out = { ...(s ?? {}) };
  delete out.frame;
  out.bones = bones.map((b) => {
    const p = vec(b.pivot ?? b.at);
    const q = b.parent && b.parent !== b.name && by.has(b.parent) ? vec(by.get(b.parent).pivot ?? by.get(b.parent).at) : [0, 0, 0];
    return { ...b, pivot: [p[0] - q[0], p[1] - q[1], p[2] - q[2]] };
  });
  return out;
}

/** A bone added (a name made unique; its parent one of the bones or none). */
export function addBone(s, bone = {}) {
  const S = normalizeSkeleton(s);
  return normalizeSkeleton({ ...S, bones: [...S.bones, { name: `bone${S.bones.length + 1}`, ...bone }] });
}
/** A bone changed (a new name carried to its children and to the IK chains). */
export function updateBone(s, name, patch = {}) {
  const S = normalizeSkeleton(s);
  const b = S.bones.find((x) => x.name === name);
  if (!b) throw new Error(`No bone “${name}” (${S.bones.map((x) => x.name).join(', ') || 'none'})`);
  const to = patch.name !== undefined ? clean(patch.name) || b.name : b.name;
  if (to !== b.name && S.bones.some((x) => x.name === to)) throw new Error(`A bone is already called “${to}”`);
  const ren = (n) => (n === b.name ? to : n);
  return normalizeSkeleton({
    ...S,
    bones: S.bones.map((x) => (x.name === b.name ? { ...x, ...patch, name: to } : { ...x, parent: x.parent ? ren(x.parent) : null })),
    ik: S.ik.map((c) => ({ ...c, chain: c.chain.map(ren), end: ren(c.end) })),
  });
}
/** A bone deleted: its children to its parent, the IK chains without it (a chain left empty goes). */
export function removeBone(s, name) {
  const S = normalizeSkeleton(s);
  const b = S.bones.find((x) => x.name === name);
  if (!b) throw new Error(`No bone “${name}”`);
  return normalizeSkeleton({
    ...S,
    bones: S.bones.filter((x) => x.name !== name).map((x) => (x.parent === name ? { ...x, parent: b.parent } : x)),
    ik: S.ik.map((c) => ({ ...c, chain: c.chain.filter((n) => n !== name) })).filter((c) => c.end !== name),
  });
}
/** The chain from a bone up to (not past) its root, root first, of at most n bones: an IK chain's default. */
export function chainTo(s, end, n = 3) {
  const S = normalizeSkeleton(s);
  const by = new Map(S.bones.map((b) => [b.name, b]));
  const out = [];
  let p = by.get(end)?.parent ?? null;
  while (p && out.length < n) {
    out.unshift(p);
    p = by.get(p)?.parent ?? null;
  }
  return out;
}
/** An IK chain set (added, or replaced by id): { id, label, end, chain (default: up from the end), target }. */
export function setIK(s, c = {}) {
  const S = normalizeSkeleton(s);
  const chain = Array.isArray(c.chain) && c.chain.length ? c.chain : chainTo(S, c.end);
  const id = clean(c.id) || `ik-${c.end}`;
  return normalizeSkeleton({ ...S, ik: [...S.ik.filter((x) => x.id !== id), { ...c, id, chain }] });
}
export function removeIK(s, id) {
  const S = normalizeSkeleton(s);
  return { ...S, ik: S.ik.filter((x) => x.id !== id) };
}

/* ---------------------------------------------------------------- to and from what the drivers read */
/** A rig file's joints ({ id: { label, parent, pivot, axis, type, min, max, drive, … } }) as a skeleton. */
export function skeletonFromJoints(joints = {}) {
  return normalizeSkeleton({ bones: Object.entries(joints ?? {}).map(([name, J]) => ({ ...J, name })) });
}
/**
 * A 📦 library entry's pivots rig ({ kind: 'pivots', body, pivots: [{ name, parent, at, axis, min, max, joint, parts }] })
 * as a skeleton: its pivots' places (`at`, in the object's frame) each made its parent's-frame pivot.
 */
export function skeletonFromPivots(rig) {
  if (!rig?.pivots?.length) return normalizeSkeleton({});
  const names = new Set(rig.pivots.map((p) => p.name));
  return normalizeSkeleton(parentFrameOf({ bones: rig.pivots.map((p) => ({ ...p, pivot: p.at, parent: names.has(p.parent) ? p.parent : null })) }));
}
/**
 * The skeleton back as joints, over the joints it came from (their own values kept: a motion, a rate, a
 * span): what a rig file carries and its driver reads (FEAT-176).
 */
export function jointsFromSkeleton(s, joints = {}) {
  const out = {};
  for (const b of normalizeSkeleton(s).bones) {
    const J = { ...(joints?.[b.name] ?? {}), label: b.label, axis: b.axis };
    if (b.parent) J.parent = b.parent;
    else delete J.parent;
    if (b.type === 'slide') J.type = 'slide';
    else delete J.type;
    if (joints?.[b.name]?.pivot || b.pivot.some((v) => v)) J.pivot = b.pivot;
    for (const k of ['min', 'max', 'drive', 'parts']) {
      if (b[k] !== undefined) J[k] = b[k];
      else delete J[k];
    }
    out[b.name] = J;
  }
  return out;
}
/** A skeleton's tree as text lines (an indented outline: the workbench's and the assistant's). */
export function skeletonOutline(s) {
  const S = normalizeSkeleton(s);
  const kids = new Map();
  for (const b of S.bones) (kids.get(b.parent) ?? kids.set(b.parent, []).get(b.parent)).push(b);
  const out = [];
  const walk = (p, d) => {
    for (const b of kids.get(p) ?? []) {
      out.push(`${'  '.repeat(d)}${b.name} (${b.type} ${b.axis}${b.min !== undefined ? ` ${b.min}..${b.max}` : ''}${b.drive ? `, by ${[].concat(b.drive).join(' | ')}` : ''})`);
      walk(b.name, d + 1);
    }
  };
  walk(null, 0);
  return out;
}
