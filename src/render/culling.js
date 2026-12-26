import * as THREE from 'three';
import { walkCells } from '../sim/raycast.js';
import { MATERIALS } from '../sim/materials.js';
import { F_LIQUID, F_FALLING, F_HIDDEN } from '../sim/world.js';
import { velocityStill } from './velocity.js';

/**
 * The engine's culling, in one place (PLAN3 EY; docs/engine/performance-and-rendering.md "Culling").
 *
 * 1. The frustum. three.js tests every drawn object's bounding sphere against the camera of the pass
 *    (the eye's, the sun's shadow camera, a mirror's, the water's): per camera, for nothing. What
 *    broke it is a sphere that is wrong: a pool of instances that move, points written every frame,
 *    vertices a shader moves. Those used to switch the test off (`frustumCulled = false`) and were
 *    drawn by every pass, in view or not, empty or not. Here they get a sphere that is right:
 *
 *      cullStatic(o, pad)            the geometry's (an instanced mesh's: its instances') sphere, once,
 *                                    grown by `pad` m (what the shader moves its vertices at most)
 *      cullDynamic(o, { pad, attr }) the sphere round what is drawn now: an instanced mesh's
 *                                    instances (their matrices), else the `attr` (default 'position')
 *                                    of what its draw range or instance count holds; made again only
 *                                    when that buffer was written (its version) or the count changed.
 *                                    Nothing in it (count 0): an empty sphere, not drawn by any pass.
 *                                    `below`: places under this height are parked, not drawn (left out);
 *                                    `grow`: × the radius (a shader that swells the shape by a share of it);
 *                                    `quads`: an indexed pool of quads in a row (4 vertices, 6 indices each):
 *                                    only those the draw range holds
 *      cullSkinned(o, { pad, hair }) a skinned mesh: the sphere round its bones as they stand, grown by the
 *                                    skin's reach from them (from the bind pose, once) and the hair's length
 *      cullFollow(o, anchor, r, at)  a sphere of r m round `anchor` (an Object3D: a figure's root or
 *                                    hip bone), for skinned things
 *      alwaysDrawn(o, why)           the few that must: the sky's dome, a full-screen pass
 *
 *    And whatever is still never culled (a pool some renderer left so) is not drawn while there is nothing in it
 *    (an instanced mesh of count 0, an empty draw range): the frame's `skipEmpty`, no bounds needed. Most of
 *    the never-culled are such pools, empty most of the time (brass, tracers, splashes, markers …): each was
 *    a program bound and its uniforms sent by every pass for nothing.
 *
 *    The spheres are the object's own (`o.boundingSphere`, which three reads before the geometry's),
 *    so every pass culls by its own camera: a thing out of the eye's view still casts into the sun's
 *    map when it is in the sun's.
 *
 * 2. Occlusion: what stands wholly behind the voxel world (a wall, a hill, a floor) as the eye sees
 *    it is not drawn by the eye's passes. The occluders are the world's voxels themselves, on the
 *    CPU: no depth read back, no frame of latency, nothing to reproject. A thing registered with
 *    `occludee(o, …)` (a figure, a vehicle, an animal, a big prop: its whole group) is looked at
 *    with a few rays a frame from the eye to points over its sphere's disc (sim/raycast.js
 *    walkCells, the one walk):
 *
 *      - only voxels that fill their cell and are not seen through stop a ray (OPAQUE: stone, brick,
 *        soil, sand …; not glass, foliage, a door, a thin part, a mesh's stand-in, anything falling),
 *        and only where the 3 × 3 voxels of the face it came in by are all such: an opening is a voxel
 *        wider all round, an edge a voxel shorter (the occluders are eroded, never the occludee);
 *      - a ray stops counting at the sphere's near side: what is in or behind the thing never hides it;
 *      - hidden only after `hold` frames in a row with every ray stopped (the rays turn each frame, so
 *        that is hold × rays points); shown again the frame one ray gets through (the no-pop rule);
 *      - within `near` m, or the eye inside a solid voxel: shown;
 *      - wholly outside the eye's frustum (its sphere, grown): left out of the eye's draws as a whole group
 *        (three tests its meshes one by one; a figure is dozens).
 *
 *    Only the eye's passes hide them (Scene.onBeforeRender by the camera): the sun's shadow pass, the
 *    mirrors, the water's reflection and every other camera draw them as before (their skeletons
 *    brought up to date for the shadow). `o.userData.occluded` says so to its owner (render/people.js:
 *    a hidden figure asks for no more than the ladder's `figure` rung and animates at its slow rate).
 *
 *   const C = new Culling(view)           (render/view.js; the tier's occludeRays, occludeHold, occludeFar)
 *   C.update(world, camera, root, T)      before the frame's draws
 *   C.finish()                            after them
 *   C.stats                               what was looked at, hidden, and why (the overlay: ?cull=debug)
 */

// ---------------------------------------------------------------- the frustum's bounds

/** Every object given bounds here that are made again as it changes (weak: a renderer's dispose needs no call). */
const DYNAMIC = new Set();
/** Counts for the overlay and the audit. */
export const CULL_COUNTS = { static: 0, dynamic: 0, follow: 0, skinned: 0, always: 0 };
/** `?cull=0`: the old behaviour (nothing given bounds here is culled, nothing occluded), to measure against. */
export const CULL_SWITCH = { frustum: true, occlusion: true };

/**
 * The eye's view this frame, in the scene's frame: set by the view before the renderers write their pools
 * (render/view.js beginLod), read by a pool that draws fewer of its instances to the eye than to the sun and the
 * mirrors (render/crowdFigures.js: those in the eye's view written first). pv: projection × view, to know at the
 * draw that the camera is still where the pool was sorted for.
 */
export const EYE = { camera: null, frustum: new THREE.Frustum(), pv: new THREE.Matrix4(), ok: false };
export function eyeView(camera) {
  EYE.camera = camera;
  EYE.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  EYE.frustum.setFromProjectionMatrix(EYE.pv);
  EYE.ok = CULL_SWITCH.frustum;
  return EYE;
}

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();
const EMPTY_R = -Infinity; // (a sphere three's frustum test always fails: distance < -radius)

function ownSphere(o) {
  if (!o.boundingSphere) o.boundingSphere = new THREE.Sphere();
  return o.boundingSphere;
}

/** The geometry's sphere (an instanced mesh's: round its instances), once, grown by pad m (what a shader moves the vertices at most). */
export function cullStatic(o, pad = 0) {
  CULL_COUNTS.static++;
  o.userData.cull = 'static';
  if (!CULL_SWITCH.frustum) return ((o.frustumCulled = false), o);
  const S = ownSphere(o);
  if (o.isInstancedMesh) instanceSphere(o, S, pad);
  else {
    const g = o.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    S.copy(g.boundingSphere);
    S.radius += pad;
  }
  o.frustumCulled = true;
  return o;
}

/** The sphere round what is drawn now, made again when its buffer was written or its count changed (see the head). */
export function cullDynamic(o, { pad = 0, attr = null, below = -Infinity, grow = 1, quads = false } = {}) {
  CULL_COUNTS.dynamic++;
  o.userData.cull = 'dynamic';
  if (!CULL_SWITCH.frustum) return ((o.frustumCulled = false), o);
  ownSphere(o).set(_v.set(0, 0, 0), EMPTY_R);
  o.frustumCulled = true;
  DYNAMIC.add(new WeakRef(o));
  o.userData.cullDyn = { pad, attr, below, grow, quads, ver: -1, n: -1, geo: null };
  return o;
}

/** A sphere of r m round `anchor` (an Object3D; `at`: a point in the anchor's frame), for skinned things: made again every frame. */
export function cullFollow(o, anchor, r, at = null) {
  CULL_COUNTS.follow++;
  o.userData.cull = 'follow';
  if (!CULL_SWITCH.frustum) return ((o.frustumCulled = false), o);
  ownSphere(o).set(_v.set(0, 0, 0), r);
  o.frustumCulled = true;
  DYNAMIC.add(new WeakRef(o));
  o.userData.cullDyn = { follow: anchor, r, at };
  return o;
}

/**
 * A skinned mesh by its skeleton: the sphere round its bones as they stand (in the mesh's frame), grown by how
 * far the skin reaches from the bones that carry it (worked out once per geometry from the bind pose: the
 * farthest a vertex is from a bone that weighs on it), by `pad` m (what the shader adds: fur, a swelling) and by
 * twice what the pose moved since the last frame (the bones' matrices are last frame's). Every frame; a few
 * dozen bones. `hair`: { attr, k }: a vertex attribute whose first number is a length the shader moves the
 * vertex by (a coat's hair), × k: its largest added to the reach.
 */
export function cullSkinned(o, { pad = 0, hair = null } = {}) {
  CULL_COUNTS.skinned++;
  o.userData.cull = 'skinned';
  if (!CULL_SWITCH.frustum || !o.skeleton) return ((o.frustumCulled = false), o);
  ownSphere(o).set(_v.set(0, 0, 0), Infinity);
  o.frustumCulled = true;
  DYNAMIC.add(new WeakRef(o));
  o.userData.cullDyn = { skinned: true, pad, hair, geo: null, reach: 0, px: NaN, py: 0, pz: 0 };
  return o;
}

/**
 * A figure's skinned parts (its body, its kit, a beard, a coat: operator/rig.js and kitGear.js make them never
 * culled): each by the bones that carry it. → how many were given bounds. Again now and then: what he puts on later.
 */
export function cullFigure(group, pad = 0.12) {
  let n = 0;
  group.traverse((o) => {
    if (o.isSkinnedMesh && o.frustumCulled === false && o.userData.cull !== 'always' && o.skeleton) {
      cullSkinned(o, { pad });
      n++;
    }
  });
  return n;
}

/**
 * A figure drawn outside render/enemies.js (a ship's crew, a boat's): its parts culled by their bones, and the
 * whole of him left out of the eye's draws behind the world (occludee: 1.4 m round his hips).
 */
export function figureCulled(fig, kind = 'figure') {
  if (!fig?.group) return fig;
  cullFigure(fig.group);
  occludee(fig.group, { anchor: fig.bones?.hips ?? null, center: [0, 0.95, 0], radius: 1.4, kind, upkeep: () => cullFigure(fig.group) });
  return fig;
}

const REACH = new WeakMap(); // geometry → the skin's reach from its bones (m, in the bind pose)
const _bp = new THREE.Vector3();
/** How far the skin of a skinned geometry reaches from the bones that weigh on each vertex, in the bind pose (m). */
export function skinReach(mesh, hair = null) {
  const g = mesh.geometry;
  const sk = mesh.skeleton;
  const r = REACH.get(g);
  if (r !== undefined && r.sk === sk && r.hair === (hair ? hair.attr + hair.k : '')) return r.reach;
  const P = g.attributes.position, I = g.attributes.skinIndex, W = g.attributes.skinWeight;
  let reach = 0;
  if (P && I && W && sk) {
    // (a bone's place in the bind pose, in the mesh's frame: bindMatrix⁻¹ · boneInverse⁻¹ · 0)
    const nb = sk.bones.length;
    const bx = new Float32Array(nb * 3);
    for (let b = 0; b < nb; b++) {
      _m.copy(sk.boneInverses[b]).invert();
      _bp.setFromMatrixPosition(_m).applyMatrix4(mesh.bindMatrixInverse);
      bx[b * 3] = _bp.x;
      bx[b * 3 + 1] = _bp.y;
      bx[b * 3 + 2] = _bp.z;
    }
    let d2 = 0;
    for (let i = 0, n = P.count; i < n; i++) {
      const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      for (let k = 0; k < 4; k++) {
        if (!(W.getComponent(i, k) > 0)) continue;
        const b = I.getComponent(i, k) * 3;
        if (b >= bx.length) continue;
        const dx = x - bx[b], dy = y - bx[b + 1], dz = z - bx[b + 2];
        const d = dx * dx + dy * dy + dz * dz;
        if (d > d2) d2 = d;
      }
    }
    reach = Math.sqrt(d2);
  }
  const H = hair && g.attributes[hair.attr];
  if (H) {
    let h = 0;
    for (let i = 0, n = H.count; i < n; i++) if (H.getX(i) > h) h = H.getX(i);
    reach += h * (hair.k ?? 1);
  }
  REACH.set(g, { sk, reach, hair: hair ? hair.attr + hair.k : '' });
  return reach;
}

const BONES = { scale: 1 };
const PASS = { id: 0, on: false }; // (refreshAllBounds' pass: a skeleton's bones are looked at once in it)
/** The sphere round a skeleton's bones now, turned into the frame `inv` gives (world → local), into S; BONES.scale: their largest scale. false with none. */
function bonesSphere(sk, inv, S) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, s2 = 0;
  for (const b of sk.bones) {
    const e = b.matrixWorld.elements;
    const x = e[12], y = e[13], z = e[14];
    if (!(x - x === 0 && y - y === 0 && z - z === 0)) continue;
    const k = Math.max(e[0] * e[0] + e[1] * e[1] + e[2] * e[2], e[4] * e[4] + e[5] * e[5] + e[6] * e[6], e[8] * e[8] + e[9] * e[9] + e[10] * e[10]);
    if (k > s2) s2 = k;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (x1 < x0) return false;
  S.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  if (inv) S.center.applyMatrix4(inv);
  S.radius = 0.5 * Math.hypot(x1 - x0, y1 - y0, z1 - z0);
  BONES.scale = Math.sqrt(s2);
  return true;
}

/**
 * One that every pass must draw (the sky's dome, a full-screen quad, what follows the camera): says why. Its matrix moving
 * is not its surface moving (laid out round the camera): no motion of its own for the TAA (render/velocity.js velocityStill).
 */
export function alwaysDrawn(o, why = '') {
  CULL_COUNTS.always++;
  o.frustumCulled = false;
  o.userData.cull = 'always';
  o.userData.alwaysDrawn = why;
  velocityStill(o);
  return o;
}

/** Is there nothing of it to draw (an instanced mesh of count 0, an instanced geometry of none, an empty draw range, no vertices)? */
export function nothingDrawn(o) {
  if (o.isInstancedMesh && o.count === 0) return true;
  const g = o.geometry;
  if (!g) return false;
  if (g.isInstancedBufferGeometry && g.instanceCount === 0) return true;
  if (g.drawRange.count === 0) return true;
  const p = g.attributes.position;
  return !!p && p.count === 0;
}

/** How many of an object are drawn now: an instanced mesh's count, an instanced geometry's, else the draw range's (Infinity: all). */
function drawnCount(o) {
  if (o.isInstancedMesh) return o.count;
  const g = o.geometry;
  if (g.isInstancedBufferGeometry && Number.isFinite(g.instanceCount)) return g.instanceCount;
  return g.drawRange.count;
}

/** The sphere round an instanced mesh's instances (their places; the geometry's radius × the largest scale), into S. Instances of no size are left out. */
export function instanceSphere(o, S, pad = 0) {
  const g = o.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  const gr = g.boundingSphere.radius + g.boundingSphere.center.length();
  const a = o.instanceMatrix.array;
  const n = o.count;
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, s2 = 0;
  for (let i = 0, k = 0; i < n; i++, k += 16) {
    const sx = a[k] * a[k] + a[k + 1] * a[k + 1] + a[k + 2] * a[k + 2];
    const sy = a[k + 4] * a[k + 4] + a[k + 5] * a[k + 5] + a[k + 6] * a[k + 6];
    const sz = a[k + 8] * a[k + 8] + a[k + 9] * a[k + 9] + a[k + 10] * a[k + 10];
    const s = sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz;
    if (!(s > 1e-12)) continue;
    if (s > s2) s2 = s;
    const x = a[k + 12], y = a[k + 13], z = a[k + 14];
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (x1 < x0) return S.set(_v.set(0, 0, 0), EMPTY_R);
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  S.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  S.radius = 0.5 * Math.sqrt(dx * dx + dy * dy + dz * dz) + gr * Math.sqrt(s2) + pad;
  return S;
}

/** The sphere round the first n items of an attribute (itemSize ≥ 3: places), into S; `base`: added to the radius. Items not finite are left out. */
export function attributeSphere(at, n, S, base = 0, start = 0, below = -Infinity) {
  const a = at.array, w = at.isInterleavedBufferAttribute ? at.data.stride : at.itemSize, off = at.isInterleavedBufferAttribute ? at.offset : 0;
  const arr = at.isInterleavedBufferAttribute ? at.data.array : a;
  n = Math.min(n, at.count);
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (let i = start, k = off + start * w; i < n; i++, k += w) {
    const x = arr[k], y = arr[k + 1], z = arr[k + 2];
    if (!(x - x === 0 && y - y === 0 && z - z === 0) || y < below) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
    if (z < z0) z0 = z;
    if (z > z1) z1 = z;
  }
  if (x1 < x0) return S.set(_v.set(0, 0, 0), EMPTY_R);
  const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
  S.center.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  S.radius = 0.5 * Math.sqrt(dx * dx + dy * dy + dz * dz) + base;
  return S;
}

/** One dynamic object's sphere brought up to date (true: made again). */
export function refreshBounds(o) {
  const D = o.userData.cullDyn;
  if (!D) return false;
  const S = o.boundingSphere;
  if (D.follow) {
    const A = D.follow;
    if (D.at) _v.copy(D.at).applyMatrix4(A.matrixWorld);
    else _v.setFromMatrixPosition(A.matrixWorld);
    S.center.copy(_v).applyMatrix4(_m.copy(o.matrixWorld).invert());
    const sc = o.matrixWorld.getMaxScaleOnAxis();
    S.radius = D.r / (sc > 1e-9 ? sc : 1);
    return true;
  }
  if (D.skinned) {
    const sk = o.skeleton;
    if (!sk || !sk.bones.length) return false;
    if (D.geo !== o.geometry) {
      D.geo = o.geometry;
      D.reach = skinReach(o, D.hair);
    }
    const sc = o.matrixWorld.getMaxScaleOnAxis() || 1;
    if (PASS.on && sk.cullPass === PASS.id) {
      // (its bones looked at already this frame, for another of the meshes it carries)
      if (!sk.cullOk) {
        S.radius = Infinity;
        return true;
      }
      S.center.copy(sk.cullC).applyMatrix4(_m.copy(o.matrixWorld).invert());
      S.radius = sk.cullR;
      BONES.scale = sk.cullS;
    } else {
      const ok = bonesSphere(sk, null, S);
      if (PASS.on) {
        sk.cullPass = PASS.id;
        sk.cullOk = ok;
        (sk.cullC ??= new THREE.Vector3()).copy(S.center);
        sk.cullR = S.radius;
        sk.cullS = BONES.scale;
      }
      if (!ok) {
        S.radius = Infinity;
        return true;
      }
      S.center.applyMatrix4(_m.copy(o.matrixWorld).invert());
    }
    const c = S.center;
    // (just made: its bones' matrices are not worked out yet: drawn, whatever the camera, this once)
    const moved = D.px === D.px ? Math.hypot(c.x - D.px, c.y - D.py, c.z - D.pz) : Infinity;
    D.px = c.x;
    D.py = c.y;
    D.pz = c.z;
    // (the bones' box and their scale are the world's; the sphere is in the mesh's frame: ÷ its scale)
    S.radius = (S.radius + D.reach * BONES.scale + D.pad) / sc + 2 * moved;
    return true;
  }
  const g = o.geometry;
  const n = drawnCount(o);
  if (o.isInstancedMesh && !D.attr) {
    const ver = o.instanceMatrix.version;
    if (ver === D.ver && n === D.n && g === D.geo) return false;
    D.ver = ver;
    D.n = n;
    D.geo = g;
    if (n <= 0) S.radius = EMPTY_R;
    else instanceSphere(o, S, D.pad);
    if (D.grow !== 1 && S.radius > 0) S.radius *= D.grow;
    return true;
  }
  const at = g.getAttribute(D.attr ?? 'position');
  if (!at) return false;
  const ver = at.isInterleavedBufferAttribute ? at.data.version : at.version;
  const from = g.drawRange.start;
  if (ver === D.ver && n === D.n && g === D.geo && at === D.at && D.pad === D.padWas && from === D.from) return false;
  D.padWas = D.pad; // (an owner may change the pad as it goes: render/particles.js, by the wind)
  D.from = from;
  D.ver = ver;
  D.n = n;
  D.geo = g;
  D.at = at;
  if (n <= 0) {
    S.radius = EMPTY_R;
    return true;
  }
  let base = D.pad;
  let count = n;
  let start = 0;
  if (D.attr && at.isInstancedBufferAttribute) {
    // (an instanced geometry placed by an attribute: its own shape round each place)
    if (!g.boundingSphere) g.computeBoundingSphere();
    const bs = g.boundingSphere;
    base += Number.isFinite(bs.radius) ? bs.radius + bs.center.length() : 0;
    if (!Number.isFinite(count)) count = at.count;
  } else if (g.index && D.quads && Number.isFinite(n)) count = Math.min(at.count, Math.ceil((g.drawRange.start + n) / 6) * 4); // (quads in a row, 4 vertices and 6 indices each)
  else if (g.index) count = at.count; // (indexed: the range counts indices; all its vertices)
  else {
    start = Math.min(at.count, g.drawRange.start);
    count = Math.min(at.count, start + (Number.isFinite(n) ? n : at.count));
  }
  attributeSphere(at, count, S, base, start, D.below);
  if (D.grow !== 1 && S.radius > 0) S.radius *= D.grow;
  return true;
}

/** Every dynamic object's sphere, before the frame's draws. Returns { n, made, empty }. */
export function refreshAllBounds(st = { n: 0, made: 0, empty: 0 }) {
  st.n = st.made = st.empty = 0;
  PASS.id++;
  PASS.on = true;
  for (const ref of DYNAMIC) {
    const o = ref.deref();
    if (!o) {
      DYNAMIC.delete(ref);
      continue;
    }
    if (!o.visible || !o.parent) continue;
    const D = o.userData.cullDyn;
    if (D?.skinned) {
      // (its owner hid it, or an ancestor: its bones' matrices stand where they were when it was last drawn.
      // The frame it is shown again it is drawn whatever the camera, as when it was made)
      let p = o.parent;
      while (p && p.visible) p = p.parent;
      if (p) {
        D.px = NaN;
        continue;
      }
    }
    st.n++;
    if (refreshBounds(o)) st.made++;
    if (o.boundingSphere.radius === EMPTY_R) st.empty++;
  }
  PASS.on = false;
  return st;
}

// ---------------------------------------------------------------- occlusion by the voxel world

/** The materials whose voxels fill their cell and are not seen through: what may hide a thing. */
const OPAQUE_NAMES = ['soil', 'wood', 'steel', 'basalt', 'aluminium', 'brick', 'concrete', 'plaster', 'ceilingTile', 'stone', 'deckSteel', 'bedrock', 'quarrySand', 'ossuary', 'tiles', 'shingles', 'ashlar', 'beachSand', 'hillRock', 'sandstone', 'mud', 'tephra', 'whiteSand', 'blackSand', 'desertSand', 'pebbles', 'sinter'];
let OPAQUE = null;
export function opaqueTable() {
  if (OPAQUE && OPAQUE.length === MATERIALS.length) return OPAQUE;
  OPAQUE = new Uint8Array(MATERIALS.length);
  const names = new Set(OPAQUE_NAMES);
  MATERIALS.forEach((M, i) => (OPAQUE[i] = names.has(M.name) ? 1 : 0));
  return OPAQUE;
}
const NOT_FULL = F_LIQUID | F_FALLING | F_HIDDEN;

/** Does voxel (x, y, z) of w fill its cell with something not seen through? */
export function opaqueVoxel(w, x, y, z) {
  if (x < 0 || y < 0 || z < 0 || x >= w.nx || y >= w.ny || z >= w.nz) return false;
  const i = x + w.nx * (y + w.ny * z);
  const m = w.mat[i];
  if (!m || !opaqueTable()[m]) return false;
  if (w.flags[i] & NOT_FULL) return false;
  if (w.dens && w.dens[i] < 1) return false;
  if (w.doorTag && w.doorTag[i]) return false;
  return true;
}

/** An occluding face: voxel (x, y, z) and the 8 round it in the plane across `axis` all opaque (the occluders eroded by a voxel). */
export function occludingFace(w, x, y, z, axis) {
  if (!opaqueVoxel(w, x, y, z)) return false;
  if (axis < 0) return false;
  for (let a = -1; a <= 1; a++)
    for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const ok = axis === 0 ? opaqueVoxel(w, x, y + a, z + b) : axis === 1 ? opaqueVoxel(w, x + a, y, z + b) : opaqueVoxel(w, x + a, y + b, z);
      if (!ok) return false;
    }
  return true;
}

const _from = [0, 0, 0];
const _dir = [0, 0, 0];
const RAY = { cells: 0 };
/** Is the ray from `eye` towards `to` (both in the world's frame, m) stopped by an occluding face before `maxT` m? */
export function rayBlocked(w, eye, to, maxT) {
  const dx = to[0] - eye[0], dy = to[1] - eye[1], dz = to[2] - eye[2];
  const L = Math.hypot(dx, dy, dz);
  if (!(L > 1e-6) || !(maxT > 0)) return false;
  _from[0] = eye[0];
  _from[1] = eye[1];
  _from[2] = eye[2];
  _dir[0] = dx / L;
  _dir[1] = dy / L;
  _dir[2] = dz / L;
  return walkCells(w.h, _from, _dir, Math.min(L, maxT), (x, y, z, t0, t1, axis) => {
    RAY.cells++;
    return occludingFace(w, x, y, z, axis);
  });
}

const GOLDEN = 2.399963229728653;
const _to = [0, 0, 0];
/**
 * Is the sphere (centre c, radius r, the world's frame) hidden from `eye` behind the world's voxels, by `rays`
 * rays this frame? The first to the centre, the rest over the disc across the line of sight (a
 * sunflower's spiral, turned by `frame`: other points every frame). Each ray counts up to the
 * sphere's near side only. false as soon as one gets through. o.near: within this many m of the sphere: not hidden.
 */
export function sphereHidden(w, eye, c, r, rays, frame = 0, near = 1) {
  const dx = c[0] - eye[0], dy = c[1] - eye[1], dz = c[2] - eye[2];
  const d = Math.hypot(dx, dy, dz);
  if (!(d - r > near)) return false;
  const maxT = d - r;
  // (two axes across the line of sight)
  const fx = dx / d, fy = dy / d, fz = dz / d;
  let ux, uy, uz;
  if (Math.abs(fy) < 0.99) {
    // u = f × up
    const l = Math.hypot(fz, fx);
    ux = -fz / l;
    uy = 0;
    uz = fx / l;
  } else {
    ux = 1;
    uy = 0;
    uz = 0;
  }
  const vx = fy * uz - fz * uy, vy = fz * ux - fx * uz, vz = fx * uy - fy * ux;
  for (let k = 0; k < rays; k++) {
    let a = 0, b = 0;
    if (k > 0) {
      const rr = r * Math.sqrt((k - 0.5 + ((frame * 0.37) % 1) * 0.5) / (rays - 1));
      const th = k * GOLDEN + frame * 1.7;
      a = Math.cos(th) * rr;
      b = Math.sin(th) * rr;
    }
    _to[0] = c[0] + ux * a + vx * b;
    _to[1] = c[1] + uy * a + vy * b;
    _to[2] = c[2] + uz * a + vz * b;
    if (!rayBlocked(w, eye, _to, maxT)) return false;
  }
  return true;
}

const HALTON = (i, b) => {
  let f = 1, r = 0;
  while (i > 0) {
    f /= b;
    r += f * (i % b);
    i = Math.floor(i / b);
  }
  return r;
};
// (a box's 12 edges: from corner a to corner b, the corners numbered x + 2 y + 4 z)
const BOX_EDGES = [0, 1, 2, 3, 4, 5, 6, 7, 0, 2, 1, 3, 4, 6, 5, 7, 0, 4, 1, 5, 2, 6, 3, 7];
/**
 * Is the box (B: [x0, y0, z0, x1, y1, z1], the world's frame) hidden from `eye` behind the world's voxels, by
 * its 8 corners and `rays` rays more this time? What comes out from behind a straight edge (a ridge line, a
 * wall's end, a roof's line) shows a corner first: the box's outline as the eye sees it is convex, and a line
 * across it leaves a corner on the side it uncovers. So the corners every time; and for what is not a straight
 * edge (a window, a gap between two blocks narrower than the box) `rays` more: two in three into its volume
 * (evenly over what the eye sees of it: a hole a tenth of it across is found by one ray in ten), the third to
 * the face towards the eye's height or along an edge, other points every time (`seq`: each kind its own run of
 * Halton's points). Each ray counts up to where it enters the box only: the box's own voxels never hide it.
 * false as soon as one gets through, or with the eye in the box.
 */
export function boxHidden(w, eye, B, rays, seq = 0) {
  const ex = eye[0], ey = eye[1], ez = eye[2];
  if (ex >= B[0] && ex <= B[3] && ey >= B[1] && ey <= B[4] && ez >= B[2] && ez <= B[5]) return false;
  const sx = B[3] - B[0], sy = B[4] - B[1], sz = B[5] - B[2];
  for (let k = -8; k < rays; k++) {
    let px, py, pz;
    // (each kind counts its own points: a run of Halton's taken one in three covers a third of the box)
    const g = seq + k, m = k < 0 ? -1 : g % 3, g3 = Math.floor(g / 3);
    if (m < 0) {
      // (a corner: the top ones first)
      const c = k + 8;
      px = c & 1 ? B[3] : B[0];
      py = c & 4 ? B[1] : B[4];
      pz = c & 2 ? B[5] : B[2];
    } else if (m > 0) {
      const i = g3 * 2 + m;
      px = B[0] + HALTON(i, 2) * sx;
      py = B[1] + HALTON(i, 3) * sy;
      pz = B[2] + HALTON(i, 5) * sz;
    } else if (g3 & 1) {
      // (the face towards the eye's height: the top seen from above or level, the bottom from below)
      const i = (g3 >> 1) + 1;
      px = B[0] + HALTON(i, 2) * sx;
      py = ey < B[1] ? B[1] : B[4];
      pz = B[2] + HALTON(i, 3) * sz;
    } else {
      const i = (g3 >> 1) + 1, a = HALTON(i, 2);
      const e = ((g3 >> 1) % 12) * 2, c0 = BOX_EDGES[e], c1 = BOX_EDGES[e + 1];
      const x0 = c0 & 1, y0 = (c0 >> 1) & 1, z0 = (c0 >> 2) & 1, x1 = c1 & 1, y1 = (c1 >> 1) & 1, z1 = (c1 >> 2) & 1;
      px = B[0] + sx * (x0 + (x1 - x0) * a);
      py = B[1] + sy * (y0 + (y1 - y0) * a);
      pz = B[2] + sz * (z0 + (z1 - z0) * a);
    }
    // where the ray to it enters the box (the slabs)
    const dx = px - ex, dy = py - ey, dz = pz - ez;
    const L = Math.hypot(dx, dy, dz);
    if (!(L > 1e-6)) return false;
    let t0 = 0;
    if (dx !== 0) t0 = Math.max(t0, Math.min((B[0] - ex) / dx, (B[3] - ex) / dx));
    if (dy !== 0) t0 = Math.max(t0, Math.min((B[1] - ey) / dy, (B[4] - ey) / dy));
    if (dz !== 0) t0 = Math.max(t0, Math.min((B[2] - ez) / dz, (B[5] - ez) / dz));
    _to[0] = px;
    _to[1] = py;
    _to[2] = pz;
    if (!rayBlocked(w, eye, _to, Math.min(1, t0) * L - 0.02)) return false;
  }
  return true;
}
/** The rays a look at a box takes (its corners and the tier's). */
export const boxRays = (rays) => rays + 8;

/**
 * One thing's state from frame to frame: hidden only after `hold` frames in a row wholly stopped, shown the
 * frame it is not (the no-pop rule). st: { run } kept by the caller. Returns whether it is hidden now.
 */
export function occlusionStep(st, blocked, hold) {
  if (!blocked) {
    st.run = 0;
    return false;
  }
  st.run = Math.min((st.run ?? 0) + 1, hold);
  return st.run >= hold;
}

const OCCLUDEES = new Set();
/**
 * Register a thing the voxel world may hide from the eye: its whole group. o.radius (m) and o.center
 * ([x, y, z] in its frame: default its origin; or o.anchor, an Object3D under it: a figure's hip bone, whatever
 * its pose) give its sphere; o.kind names it in the overlay
 * ('figure', 'vehicle', 'animal', 'prop'); o.pad (m) is added, and twice what it moved since the last frame.
 * o.upkeep(obj): called now and then (twice a second) while it is in the scene: its owner's bounds for parts put on it since.
 */
export function occludee(obj, { radius = 1.2, center = null, anchor = null, kind = 'thing', pad = 0.3, upkeep = null } = {}) {
  obj.userData.occludee = { radius, center, anchor, kind, pad, upkeep, run: 0, px: NaN, py: 0, pz: 0 };
  obj.userData.occluded = false;
  OCCLUDEES.add(new WeakRef(obj));
  return obj;
}

/**
 * A big thing by its box (a batch of the world's surface, a building's shell): box, a THREE.Box3 in obj's frame.
 * Looked at with its corners and the tier's `occludeChunks` rays (boxHidden): one frame in eight while it is
 * shown (the frames shared out among them) and on while every ray is stopped, every frame once hidden; hidden
 * after twice the hold of such looks; never within o.near m of it.
 */
export function occludeeBox(obj, box, { kind = 'chunk', near = 3 } = {}) {
  obj.userData.occludee = { box: [box.min.x, box.min.y, box.min.z, box.max.x, box.max.y, box.max.z], kind, near, pad: 0, run: 0, seq: (obj.id * 7919) % 1024 };
  obj.userData.occluded = false;
  OCCLUDEES.add(new WeakRef(obj));
  return obj;
}

const _box = new THREE.Box3();
const _wb = [0, 0, 0, 0, 0, 0];
/**
 * The same for a group as it stands now (a vehicle's body just built): its sphere from the boxes of what is
 * under it, in its own frame, × o.grow (what turns on it: a door, a turret's gun), at least o.min m.
 */
export function occludeeOf(group, { kind = 'thing', grow = 1.1, min = 1, pad = 0.3 } = {}) {
  group.updateMatrixWorld(true);
  _box.setFromObject(group);
  if (_box.isEmpty()) return occludee(group, { radius: Math.max(min, 3), kind, pad });
  const S = _box.getBoundingSphere(new THREE.Sphere());
  S.center.applyMatrix4(_m.copy(group.matrixWorld).invert());
  const sc = group.matrixWorld.getMaxScaleOnAxis() || 1;
  return occludee(group, { center: S.center.toArray(), radius: Math.max(min, (S.radius / sc) * grow), kind, pad });
}

export class Culling {
  constructor(view = null) {
    this.view = view;
    this.frame = 0;
    this.hidden = []; // occluded this frame (their owners' visibility untouched outside the eye's draws)
    this.off = []; // those switched off for the draw in hand
    this.emptied = []; // never-culled things with nothing in them, not drawn this frame
    this.never = []; // the never-culled leaves of the scene (looked up again every second)
    this.neverAt = -1e9;
    this._frustum = new THREE.Frustum();
    this._pm = new THREE.Matrix4();
    this._s = new THREE.Sphere();
    this.stats = { bounds: { n: 0, made: 0, empty: 0 }, never: 0, emptied: 0, outside: 0, occludees: 0, tested: 0, occluded: 0, rays: 0, cells: 0, ms: 0, boundsMs: 0, byKind: {}, skipped: '', boxes: 0, boxesOut: 0, boxesTested: 0, ofKind: {} };
    this.enabled = true;
    this.debug = typeof location !== 'undefined' && /[?&]cull=debug/.test(location.search);
    this.hooked = new WeakSet();
    this._eye = [0, 0, 0];
    this._c = [0, 0, 0];
    this._inv = new THREE.Matrix4();
    this._bm = new THREE.Matrix4();
    this._b3 = new THREE.Box3();
    this.rayBudget = 25000; // voxels walked in a frame past which figures, vehicles and animals are shown unlooked at (~0.7 ms: a valley's herd cost 3 ms)
    this.hidBudget = 12000; // voxels walked in a frame past which the batches still hidden are shown instead of looked at (~0.4 ms)
    this.boxBudget = 6000; // voxels walked in a frame past which the shown boxes wait for their turn
  }

  /** The eye's draws hide what is occluded; every other camera's (and the shadow pass of any) show it. */
  hook(scene, renderer, camera) {
    this.camera = camera;
    if (scene && !this.hooked.has(scene)) {
      this.hooked.add(scene);
      const prev = scene.onBeforeRender;
      scene.onBeforeRender = (r, sc, cam, ...rest) => {
        prev?.call(sc, r, sc, cam, ...rest);
        if (cam === this.camera) this.hide();
        else this.show();
      };
    }
    const sm = renderer?.shadowMap;
    if (sm && !this.hooked.has(sm)) {
      this.hooked.add(sm);
      const render = sm.render;
      sm.render = (lights, sc, cam) => {
        // (the shadow pass comes after the eye's list is made: what the eye does not see still casts)
        if (this.off.length && lights.length) this.show(true);
        render.call(sm, lights, sc, cam);
      };
    }
  }

  hide() {
    if (this.off.length || this.dryRun) return; // (dryRun: everything worked out and counted, nothing hidden: the checks)
    for (const o of this.hidden)
      if (o.visible) {
        o.visible = false;
        this.off.push(o);
      }
  }

  /** skeletons: bring the shown things' bones up to date (three does it only for what the eye's list holds). */
  show(skeletons = false) {
    if (!this.off.length) return;
    const frame = this.view?.renderer?.info.render.frame ?? -1;
    for (const o of this.off) {
      o.visible = true;
      if (skeletons && !o.userData.occludee.out) {
        const sk = (o.userData.occludee.skels ??= skeletonsOf(o));
        for (const s of sk)
          if (s.frame !== frame) {
            s.update();
            s.frame = frame;
          }
      }
    }
    this.off.length = 0;
  }

  /**
   * Before the frame's draws: the dynamic bounds; then every occludee looked at from the camera.
   * w: the voxel world; root: what carries it (its frame); T: { occludeRays, occludeHold, occludeFar }.
   */
  update(w, camera, root, T = {}) {
    const st = this.stats;
    this.show();
    this.hidden.length = 0;
    this.frame++;
    const tb = performance.now();
    refreshAllBounds(st.bounds);
    this.skipEmpty(this.view?.scene ?? null);
    st.boundsMs = performance.now() - tb;
    st.outside = 0;
    st.occludees = st.tested = st.occluded = st.rays = 0;
    st.boxes = st.boxesOut = st.boxesTested = 0;
    st.byKind = {};
    st.ofKind = {};
    st.skipped = '';
    const rays = T.occludeRays | 0;
    const on = this.enabled && CULL_SWITCH.occlusion && rays > 0 && w?.mat && camera && root;
    const t0 = on ? performance.now() : 0;
    RAY.cells = 0;
    let eyeIn = false;
    if (on) {
      const inv = this._inv.copy(root.matrixWorld).invert();
      _v.setFromMatrixPosition(camera.matrixWorld).applyMatrix4(inv);
      const E = this._eye;
      E[0] = _v.x;
      E[1] = _v.y;
      E[2] = _v.z;
      eyeIn = opaqueVoxel(w, Math.floor(E[0] / w.h), Math.floor(E[1] / w.h), Math.floor(E[2] / w.h));
      if (eyeIn) st.skipped = 'eye in a solid';
    } else st.skipped = !rays ? 'tier' : !CULL_SWITCH.occlusion || !this.enabled ? 'off' : 'no world';
    const groups = CULL_SWITCH.frustum && camera?.projectionMatrix && root;
    if (groups) {
      if (!on) this._inv.copy(root.matrixWorld).invert();
      // (in the world's frame: projection × view × root)
      this._frustum.setFromProjectionMatrix(this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(root.matrixWorld));
    }
    const hold = Math.max(1, T.occludeHold ?? 3);
    const far = T.occludeFar ?? 400;
    for (const ref of OCCLUDEES) {
      const o = ref.deref();
      if (!o) {
        OCCLUDEES.delete(ref);
        continue;
      }
      const U = o.userData.occludee;
      if (U.upkeep && CULL_SWITCH.frustum && o.visible && (!U.kept || (this.frame + o.id) % 30 === 0)) {
        U.kept = true;
        U.upkeep(o);
      }
      if (this.frame % 240 === 0) U.skels = null; // (what it wears changes: its skeletons looked up again now and then)
      if (!(on || groups) || !o.visible || !o.parent) {
        U.run = 0;
        o.userData.occluded = false;
        continue;
      }
      if (U.box) {
        this.lookAtBox(o, U, w, on && !eyeIn, groups, T, hold, far);
        continue;
      }
      st.occludees++;
      st.ofKind[U.kind] = (st.ofKind[U.kind] ?? 0) + 1;
      if (U.anchor) _v.setFromMatrixPosition(U.anchor.matrixWorld);
      else if (U.center) _v.set(U.center[0], U.center[1], U.center[2]).applyMatrix4(o.matrixWorld);
      else _v.setFromMatrixPosition(o.matrixWorld);
      _v.applyMatrix4(this._inv);
      const c = this._c;
      c[0] = _v.x;
      c[1] = _v.y;
      c[2] = _v.z;
      const d = Math.hypot(c[0] - this._eye[0], c[1] - this._eye[1], c[2] - this._eye[2]);
      // (its matrices are last frame's: twice what it moved since is added to its sphere)
      const moved = U.px === U.px ? Math.hypot(c[0] - U.px, c[1] - U.py, c[2] - U.pz) : 0;
      U.px = c[0];
      U.py = c[1];
      U.pz = c[2];
      let blocked = false;
      if (groups) {
        // (wholly out of the eye's view: the group left out of its draws; not `occluded`: its owner knows by its own test)
        this._s.center.set(c[0], c[1], c[2]);
        this._s.radius = U.radius + U.pad + 2 * moved + 0.5;
        if (!this._frustum.intersectsSphere(this._s)) {
          U.run = 0;
          o.userData.occluded = false;
          this.hidden.push(o);
          U.out = true;
          st.outside++;
          continue;
        }
        U.out = false;
      }
      // (within the frame's rays: past them a thing is not looked at, and so shown)
      if (on && !eyeIn && d < far && RAY.cells < this.rayBudget) {
        st.tested++;
        // (once hidden: all the rays every frame; while shown: the first that gets through ends it)
        blocked = sphereHidden(w, this._eye, c, U.radius + U.pad + 2 * moved, rays, this.frame + (o.id % 7), T.occludeNear ?? 1);
        st.rays += rays;
      }
      const hid = occlusionStep(U, blocked, hold);
      o.userData.occluded = hid;
      if (hid) {
        this.hidden.push(o);
        st.occluded++;
        st.byKind[U.kind] = (st.byKind[U.kind] ?? 0) + 1;
      }
    }
    st.cells = RAY.cells;
    if (on) st.ms = performance.now() - t0;
    else st.ms = 0;
    return st;
  }

  /** One box occludee this frame (update's loop; see occludeeBox). */
  lookAtBox(o, U, w, on, groups, T, hold, far) {
    const st = this.stats;
    const rays = T.occludeChunks | 0;
    if (!on || !(rays > 0)) {
      U.run = 0;
      o.userData.occluded = false;
      return;
    }
    st.boxes++;
    // (its box in the world's frame: its corners through its matrix)
    const B = U.box, m = this._bm.multiplyMatrices(this._inv, o.matrixWorld).elements, W = _wb;
    W[0] = W[1] = W[2] = Infinity;
    W[3] = W[4] = W[5] = -Infinity;
    for (let c = 0; c < 8; c++) {
      const x = B[c & 1 ? 3 : 0], y = B[c & 2 ? 4 : 1], z = B[c & 4 ? 5 : 2];
      const wx = m[0] * x + m[4] * y + m[8] * z + m[12], wy = m[1] * x + m[5] * y + m[9] * z + m[13], wz = m[2] * x + m[6] * y + m[10] * z + m[14];
      if (wx < W[0]) W[0] = wx;
      if (wx > W[3]) W[3] = wx;
      if (wy < W[1]) W[1] = wy;
      if (wy > W[4]) W[4] = wy;
      if (wz < W[2]) W[2] = wz;
      if (wz > W[5]) W[5] = wz;
    }
    if (groups) {
      this._b3.min.set(W[0], W[1], W[2]);
      this._b3.max.set(W[3], W[4], W[5]);
      if (!this._frustum.intersectsBox(this._b3)) {
        // (out of the eye's view: three leaves its mesh out itself; looked at afresh when it comes back)
        U.run = 0;
        o.userData.occluded = false;
        st.boxesOut++;
        return;
      }
    }
    const E = this._eye;
    const dx = Math.max(W[0] - E[0], 0, E[0] - W[3]), dy = Math.max(W[1] - E[1], 0, E[1] - W[4]), dz = Math.max(W[2] - E[2], 0, E[2] - W[5]);
    const d = Math.hypot(dx, dy, dz);
    const holdB = hold * 2;
    let hid = U.run >= holdB;
    if (d < U.near || d > far || (hid && RAY.cells > this.hidBudget)) {
      // (too near, too far; or the frame's rays are spent: a hidden batch not looked at this frame is shown, never left hidden unseen)
      U.run = 0;
      hid = false;
    } else if (hid || ((((this.frame + o.id) & 7) === 0 || U.run > 0) && RAY.cells < this.boxBudget)) {
      // (shown: one frame in eight, and on while the rays are stopped; hidden: every frame)
      st.boxesTested++;
      const blocked = boxHidden(w, E, W, rays, U.seq);
      U.seq = (U.seq + rays) % 60000;
      st.rays += boxRays(rays);
      hid = occlusionStep(U, blocked, holdB);
    }
    o.userData.occluded = hid;
    if (hid) {
      this.hidden.push(o);
      st.occluded++;
      st.byKind[U.kind] = (st.byKind[U.kind] ?? 0) + 1;
    }
  }

  /** After the frame's draws: everything as its owner left it. */
  finish() {
    this.show();
    for (const o of this.emptied) o.visible = true;
    this.emptied.length = 0;
  }

  /**
   * The never-culled things with nothing in them left out of this frame (every pass): an instanced mesh of
   * count 0, an instanced geometry of none, a draw range of none. The list of the never-culled leaves is made
   * again every second (one that came since is drawn as before till then).
   */
  skipEmpty(scene) {
    const st = this.stats;
    st.emptied = 0;
    if (!scene || !CULL_SWITCH.frustum || this.dryRun) return;
    const now = this.frame;
    if (now - this.neverAt >= 60 || this.neverScene !== scene) {
      this.neverAt = now;
      this.neverScene = scene;
      const L = this.never;
      L.length = 0;
      scene.traverse((o) => {
        if (o.frustumCulled === false && (o.isMesh || o.isPoints || o.isLine) && !o.children.length && o.geometry) L.push(o);
      });
    }
    st.never = this.never.length;
    for (const o of this.never) {
      if (!o.visible || o.frustumCulled !== false || !o.geometry) continue;
      // (one drawn empty on purpose so its program compiles with the scene's: its first frame, or till its
      // file is in (render/fileWait.js drawnFirstFrame, waitingForFile). Left out here, it was never drawn
      // empty, and its program compiled at its first real use, after the scene had said ready; PLAN3 HJ)
      if (o.userData.firstFrame || o.userData.waitsFile) continue;
      if (nothingDrawn(o)) {
        o.visible = false;
        this.emptied.push(o);
      }
    }
    st.emptied = this.emptied.length;
  }

  /** The overlay's lines (?cull=debug; the profiler's foot). */
  report(renderer = this.view?.renderer) {
    const s = this.stats;
    const kinds = Object.entries(s.byKind).map(([k, n]) => `${k} ${n}${s.ofKind[k] ? ' of ' + s.ofKind[k] : ''}`).join(', ');
    const lines = [
      `culling: bounds ${CULL_COUNTS.static} static, ${CULL_COUNTS.skinned} by their bones, ${s.bounds.n} dynamic in the scene (${s.bounds.empty} empty; ${s.bounds.made} made again, ${s.boundsMs.toFixed(2)} ms); never culled ${s.never}, of them ${s.emptied} empty: not drawn; ${CULL_COUNTS.always} always drawn by rule`,
      `groups: ${s.outside} of ${s.occludees} out of the eye's view; occlusion${s.skipped ? ' (' + s.skipped + ')' : ''}: ${s.occluded} hidden behind the world${kinds ? ' (' + kinds + ')' : ''}; ${s.tested} looked at, ${s.cells} voxels walked, ${s.ms.toFixed(2)} ms`,
      `the world's surface: ${s.boxes} batches (${s.boxesOut} out of view), ${s.byKind.chunk ?? 0} hidden behind the world, ${s.boxesTested} looked at this frame`,
    ];
    if (renderer) lines.push(`last draw: ${renderer.info.render.calls} calls, ${renderer.info.render.triangles} triangles`);
    return lines;
  }
}

function skeletonsOf(o) {
  const set = new Set();
  o.traverse((c) => c.isSkinnedMesh && c.skeleton && set.add(c.skeleton));
  return [...set];
}

/** The page's switch (?cull=0: as before this phase; ?cull=frustum: bounds only; ?cull=debug: the overlay). */
export function cullSwitchFromQuery(search) {
  const q = new URLSearchParams(search ?? '').get('cull');
  if (q === '0' || q === 'off') CULL_SWITCH.frustum = CULL_SWITCH.occlusion = false;
  else if (q === 'frustum') CULL_SWITCH.occlusion = false;
  return q;
}

/** The overlay (?cull=debug): what was culled and why, four times a second. */
Culling.prototype.overlay = function () {
  if (typeof document === 'undefined') return;
  const now = performance.now();
  if (now - (this._ovT ?? 0) < 250) return;
  this._ovT = now;
  if (!this._ov) {
    const el = (this._ov = document.createElement('pre'));
    el.id = 'cullOverlay';
    el.style.cssText = 'position:fixed;left:8px;bottom:8px;z-index:50;margin:0;padding:6px 8px;font:11px/1.35 monospace;color:#cfe;background:rgba(0,0,0,.6);pointer-events:none;white-space:pre-wrap;max-width:70vw';
    document.body.appendChild(el);
  }
  this._ov.textContent = this.report().join('\n');
};

if (typeof location !== 'undefined') cullSwitchFromQuery(location.search);
