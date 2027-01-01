/**
 * The drawn frames a cable's pins follow (WP-CABLES4, FEAT-404 stage 2): the scene's objects as the props renderer
 * draws them (render/props.js: each placed group carries its prop, whose `owner` is the scene object's number), their
 * parts by name (a node of the drawn model: a mesh, a group, a bone), in the world's frame (the view's root).
 *
 *   partFramesFor(group, root)            → fn(owner, part) → { m: 16 numbers (column-major), part: bool } | null
 *                                           (sim/pinFollow.js setPartFrames takes it: the pins follow in Play)
 *   installPartFrames(world, group, root)  the same, given to the world's line simulation
 *   rootsOf(group, owner)                  the drawn groups of a scene object
 *   findPart(o, name)                      a part of a drawn object by its name (a bone of its skeleton too)
 *   partOfHit(o, hitObject, point)          the part a ray hit on a drawn object: its name, or null (the whole)
 *   pickPart(raycaster, group, root, owner, at?) the part of a scene object under the ray: { part, partLocal, point } | null
 *   partLocalOf(node, root, point)          a world point (the root's frame) in a part's own frame
 *
 * A part's name is kept only when it names one node of the object (two meshes called alike would be the wrong one
 * after a reload); an unnamed mesh takes its nearest named parent's; a skinned mesh's hit its nearest bone's.
 */
import * as THREE from 'three';
import { setPartFrames } from '../sim/pinFollow.js';

const M = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const V = new THREE.Vector3();
const W = new THREE.Vector3();
// (names the engine gives groups of its own: not a part of the model)
const OWN_NAMES = /^(lod-\d+|attachments|)$/;

/** The drawn groups of scene object `owner` among the props' groups (render/props.js place: o.userData.prop.owner). */
export function rootsOf(group, owner) {
  const out = [];
  for (const o of group?.children ?? []) if (o?.userData?.prop && o.userData.prop.owner === owner && !o.userData.prop.gone) out.push(o);
  return out;
}

/** A part of drawn object o by its name: a node of it, or a bone of a skeleton in it. */
export function findPart(o, name) {
  if (!o || !name) return null;
  const n = o.getObjectByName(name);
  if (n) return n;
  let bone = null;
  o.traverse((c) => {
    if (bone || !c.isSkinnedMesh) return;
    bone = c.skeleton?.bones?.find((b) => b.name === name) ?? null;
  });
  return bone;
}

/** How many nodes of o (and bones of its skeletons) are called name. */
function countNamed(o, name) {
  let k = 0;
  const seen = new Set();
  o.traverse((c) => {
    if (c.name === name && !seen.has(c)) (seen.add(c), k++);
    if (c.isSkinnedMesh) for (const b of c.skeleton?.bones ?? []) if (b.name === name && !seen.has(b)) (seen.add(b), k++);
  });
  return k;
}

const usable = (o, name) => typeof name === 'string' && name.trim() && !OWN_NAMES.test(name) && countNamed(o, name) === 1;

/**
 * The part a ray hit on drawn object o (hitObject: the mesh hit, point: the hit in the world, THREE.Vector3): a skinned
 * mesh's nearest bone, else the mesh's own name or its nearest named parent's below o. → its name, or null (the whole).
 */
export function partOfHit(o, hitObject, point) {
  if (!o || !hitObject) return null;
  if (hitObject.isSkinnedMesh && hitObject.skeleton?.bones?.length && point) {
    let best = null, bd = Infinity;
    for (const b of hitObject.skeleton.bones) {
      if (!usable(o, b.name)) continue;
      b.getWorldPosition(W);
      const d = W.distanceToSquared(point);
      if (d < bd) (bd = d), (best = b.name);
    }
    if (best) return best;
  }
  for (let c = hitObject; c && c !== o; c = c.parent) if (usable(o, c.name)) return c.name;
  return null;
}

/** Node's frame in the root's (the world's) frame: root⁻¹ · node (both brought up to date). */
export function frameIn(node, root) {
  node.updateWorldMatrix(true, false);
  if (root) {
    root.updateWorldMatrix(true, false);
    INV.copy(root.matrixWorld).invert();
    return M.multiplyMatrices(INV, node.matrixWorld);
  }
  return M.copy(node.matrixWorld);
}

/** A world point (the root's frame, [x, y, z]) in a part's own frame. */
export function partLocalOf(node, root, point) {
  const F = frameIn(node, root);
  V.set(point[0], point[1], point[2]).applyMatrix4(INV.copy(F).invert());
  return [V.x, V.y, V.z];
}

/**
 * The drawn frames of a props group's objects and their parts (sim/pinFollow.js): fn(owner, part) → { m, part } | null.
 * The part's frame when it is found, else the object's own group's; null when nothing draws the object.
 */
export function partFramesFor(group, root) {
  // (the owners' groups looked up once while the props group holds the same children)
  let n = -1, first = null;
  const cache = new Map();
  return (owner, part) => {
    const kids = group?.children ?? [];
    if (kids.length !== n || kids[0] !== first) (cache.clear(), (n = kids.length), (first = kids[0] ?? null));
    if (!cache.has(owner)) cache.set(owner, rootsOf(group, owner));
    const roots = cache.get(owner).filter((o) => !o.userData.prop?.gone);
    if (!roots.length) return null;
    if (part) {
      for (const o of roots) {
        const n = findPart(o, part);
        if (n) return { m: frameIn(n, root).elements.slice(), part: true };
      }
    }
    return { m: frameIn(roots[0], root).elements.slice(), part: false };
  };
}

/** The world's line simulation follows the props' drawn objects and parts (render/view.js, when its world is set). */
export function installPartFrames(world, group, root) {
  if (!world || !group) return null;
  const fn = partFramesFor(group, root);
  setPartFrames(world, fn);
  return fn;
}

/**
 * The part of scene object `owner` under the raycaster's ray (the editor's 🔌 Cable tool): { part, partLocal, point }
 * (point in the root's frame), or null (nothing of it drawn there, or no part with a name of its own).
 */
export function pickPart(raycaster, group, root, owner, at = null) {
  const roots = rootsOf(group, owner);
  if (!raycaster || !roots.length) return null;
  let best = null;
  for (const o of roots) {
    const hit = raycaster.intersectObject(o, true).find((q) => q.object?.isMesh && q.object.visible !== false);
    if (hit && (!best || hit.distance < best.hit.distance)) best = { o, hit };
  }
  if (!best) return null;
  const name = partOfHit(best.o, best.hit.object, best.hit.point);
  if (!name) return null;
  const node = findPart(best.o, name);
  if (!node) return null;
  const p = best.hit.point.clone();
  if (root) {
    root.updateWorldMatrix(true, false);
    root.worldToLocal(p);
  }
  // (the point the caller took, the view's pick, when given: else where the ray met the part)
  const point = Array.isArray(at) && at.length >= 3 ? at.slice(0, 3) : [p.x, p.y, p.z];
  return { part: name, partLocal: partLocalOf(node, root, point), point };
}

export default { rootsOf, findPart, partOfHit, partFramesFor, installPartFrames, pickPart, partLocalOf };
