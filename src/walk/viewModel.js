import * as THREE from 'three';
import { P as RIG_P, REST as RIG_REST, BI as RIG_BI, MGRAB as RIG_MGRAB } from '../operator/rig.js';
import { attachGroup } from '../operator/attachMeshes.js';

/**
 * Your arms and weapon in first person (walk/walk.js updateGun builds the gun; this fits what is on
 * it: ai/attachments.js). The gun's own frame: the barrel along −z, y up, the receiver at 0, the
 * muzzle at z ≈ −0.56. Made again only when what is fitted changes (walk.js keeps the key).
 *
 *  - the optic: the red dot's hood (the gun's own, shown or hidden), a telescopic sight on its rings
 *  - the suppressor on the muzzle (the flash moved out to its end)
 *  - the launcher's tube and trigger housing under the handguard, or a vertical foregrip
 *  - the bipod's legs folded along the handguard, a light and a laser on its sides
 *  - your sleeves and gloves on the grip and the handguard (once)
 */
const steel = () => new THREE.MeshStandardMaterial({ color: 0x24272b, roughness: 0.45, metalness: 0.7 });
const poly = () => new THREE.MeshStandardMaterial({ color: 0x33362e, roughness: 0.8, metalness: 0.1 });

function tube(r0, r1, z0, z1, x, y, mat, seg = 14) {
  const c = new THREE.CylinderGeometry(r1, r0, Math.abs(z1 - z0), seg);
  c.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(c, mat);
  m.position.set(x, y, (z0 + z1) / 2);
  return m;
}
function box(sx, sy, sz, x, y, z, mat, rx = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
  m.position.set(x, y, z);
  m.rotation.x = rx;
  return m;
}

/** Your forearms and gloves holding it (added once). */
function fitArms(g) {
  if (g.userData.arms) return;
  const sleeve = new THREE.MeshStandardMaterial({ color: 0x4d5130, roughness: 0.92 });
  const glove = new THREE.MeshStandardMaterial({ color: 0x1b1b1a, roughness: 0.95 });
  const arms = new THREE.Group();
  arms.name = 'arms';
  // right: the hand round the pistol grip, the forearm back towards you
  const rf = box(0.075, 0.075, 0.32, 0.035, -0.135, 0.24, sleeve, -0.42);
  const rh = box(0.05, 0.07, 0.07, 0.004, -0.085, 0.085, glove, -0.35);
  // left: the hand under the handguard, the forearm down and out
  const lf = box(0.075, 0.075, 0.34, -0.085, -0.17, -0.12, sleeve, -0.55);
  lf.rotation.y = -0.45;
  const lh = box(0.06, 0.05, 0.08, -0.012, -0.06, -0.27, glove);
  arms.add(rf, rh, lf, lh);
  g.add(arms);
  g.userData.arms = arms;
}

/** Fit the attachments (ai/attachments.js normalized) on the first-person gun group g. */
export function fitViewModel(g, attach = {}, kind = 'rifle') {
  fitArms(g);
  for (const c of g.children.filter((c) => c.userData.att)) {
    g.remove(c);
    c.traverse?.((o) => o.geometry?.dispose());
  }
  const add = (m) => {
    m.userData.att = true;
    g.add(m);
    return m;
  };
  const S = steel(), Pm = poly();
  // the gun's own red dot (its hood, glass and dot sit above y 0.05): only with a red dot fitted
  for (const c of g.children) if (!c.userData.att && c !== g.userData.arms && c.position.y > 0.05) c.visible = attach.optic === 'reddot';
  if (attach.optic === 'scope') {
    add(tube(0.017, 0.017, 0.07, -0.17, 0, 0.082, S));
    add(tube(0.017, 0.025, -0.17, -0.24, 0, 0.082, S)); // the objective's bell
    add(tube(0.02, 0.017, 0.13, 0.07, 0, 0.082, S)); // the eyepiece
    add(box(0.03, 0.03, 0.022, 0, 0.055, 0.02, S)); // the rings
    add(box(0.03, 0.03, 0.022, 0, 0.055, -0.12, S));
    add(box(0.012, 0.012, 0.02, 0.022, 0.082, -0.05, S)); // the turret
    add(box(0.012, 0.012, 0.02, 0, 0.104, -0.05, S));
  }
  const muzzleZ = -0.57;
  const flash = g.userData.flash, fl = g.userData.flashLight;
  if (attach.muzzle === 'suppressor') {
    add(tube(0.017, 0.017, muzzleZ + 0.01, muzzleZ - 0.17, 0, 0.004, S));
    if (flash) flash.position.z = -0.84;
    if (fl) fl.position.z = -0.86;
  } else {
    if (flash) flash.position.z = -0.66;
    if (fl) fl.position.z = -0.7;
  }
  if (attach.under === 'gl') {
    add(tube(0.021, 0.021, -0.14, -0.42, 0, -0.058, S));
    add(box(0.03, 0.05, 0.06, 0, -0.072, -0.11, S)); // its trigger housing
    add(box(0.03, 0.012, 0.02, 0, -0.03, -0.29, S)); // the mount
  } else if (attach.under === 'foregrip') add(box(0.026, 0.085, 0.032, 0, -0.075, -0.3, Pm, 0.1));
  if (attach.bipod) {
    add(box(0.008, 0.008, 0.19, 0.011, -0.045, -0.44, S));
    add(box(0.008, 0.008, 0.19, -0.011, -0.045, -0.44, S));
    add(box(0.03, 0.016, 0.025, 0, -0.035, -0.35, S));
  }
  if (attach.light) {
    add(tube(0.012, 0.014, -0.3, -0.39, 0.036, 0.002, S));
    add(new THREE.Mesh(new THREE.CircleGeometry(0.012, 12), new THREE.MeshBasicMaterial({ color: 0xfff6d8 }))).position.set(0.036, 0.002, -0.391);
  }
  if (attach.laser) {
    add(box(0.018, 0.02, 0.05, -0.036, 0.0, -0.33, Pm));
  }
  // a marksman rifle's longer barrel
  if (kind === 'marksman') add(tube(0.0095, 0.0105, -0.56, -0.66, 0, 0.004, S));
  return g;
}

/* ------------------------------------------------------------------------------------------------
 * The first-person viewmodel from the operator figure's sculpt (browser check round 3: the rifle was
 * a blocky black box model, the arms plain blocks): the sculpted rifle (operator/sculpt.js, the one
 * the soldiers and your third-person figure carry) with what is fitted to it (operator/attachMeshes.js
 * attachGroup), its magazine, his gloved hands (the figure's own) and his sleeves from the elbow (the
 * body's forearms), all in one skinned mesh drawn with the figure's material (operator/shader.js: its
 * camouflage, polymer, metal and gloves worked out per pixel), so it is lit and textured as the
 * soldiers are: one draw. Three bones: the gun (the right hand on its grip goes with it), the left
 * hand, the magazine; the reload moves the left hand to the magazine, out to the pouch and back, the
 * magazine with it (reloadPose), not the gun tipping. On its own camera layer (VIEWMODEL_LAYER: only
 * your eyes' camera draws it, no other camera, mirror or film camera of the scene).
 *
 * Its frame (the gun group's, a child of the camera): the barrel along -z, y up, x to the right; the
 * origin on the line of sight over the receiver (rifle-local VM_ORIGIN), so at the eye the sight is
 * on the camera's axis.
 * ---------------------------------------------------------------------------------------------- */

export const VIEWMODEL_LAYER = 3;
/** The rifle-local point at the viewmodel's origin: the sight line over the receiver (x along the barrel, y up). */
export const VM_ORIGIN = [0.33, 0.12, 0];
/** Where the primaries' meshes come from (operator/rig.js PRIMARY_MESH): the rifle's sculpt, their own, their own with the rifle's magazine, the rifle with extras. */
const MESH_OF = { rifle: 'rifle', mg: 'extra', shotgun: 'own', pistol: 'own', carbine: 'ownMag', marksman: 'ownMag' };
/** The grips and points the reload goes to (rifle-local): the left hand's on the handguard, the magazine's grab, the pouch, the charging handle. */
export const VM_POINTS = { left: [0.56, -0.046, 0], magGrab: [0.452, -0.175, 0], pouch: [0.18, -0.5, -0.2], bolt: [0.2, 0.07, -0.03] };
// the material ids of operator/shader.js for the attachments' and box-built guns' materials
const ID_METAL = 6, ID_POLY = 5, ID_LENS = 7, ID_TAN = 10;

/** A figure-space point into rifle-local (the rifle's frame: operator/sculpt.js P.rl). */
const toLocal = (x, y, z) => RIG_P.rl([x, y, z]);
/** Rifle-local into the viewmodel's frame (x right = local z, y up, z = minus along the barrel), from VM_ORIGIN. */
export function localToVM(l) {
  return [l[2] - VM_ORIGIN[2], l[1] - VM_ORIGIN[1], -(l[0] - VM_ORIGIN[0])];
}
/** A rifle-local offset (a delta) into the viewmodel's frame. */
export const deltaToVM = (d) => [d[2], d[1], -d[0]];

/** The material id a plain material stands for in the figure's shader. */
function idOf(m) {
  if (!m) return ID_POLY;
  if (m.isMeshBasicMaterial || (m.roughness ?? 1) < 0.1) return ID_LENS;
  if ((m.metalness ?? 0) >= 0.45) return ID_METAL;
  const c = m.color;
  if (c && c.r > 0.15 && c.r > c.b * 1.3) return ID_TAN; // (wood, olive, tan)
  return ID_POLY;
}

/**
 * Parts in figure space into one geometry in the viewmodel's frame, skinned to its bones (one bone a
 * part): parts [{ geo, bone, tris?: Set of triangles to keep, id?: material id for one without aId }].
 */
function mergeParts(parts) {
  let nv = 0, ni = 0;
  const plan = parts.map((p) => {
    const g = p.geo;
    const idx = g.index ? g.index.array : null;
    const nTri = idx ? idx.length / 3 : g.attributes.position.count / 3;
    const keep = [];
    for (let t = 0; t < nTri; t++) if (!p.tris || p.tris.has(t)) keep.push(t);
    const used = new Map();
    for (const t of keep)
      for (let k = 0; k < 3; k++) {
        const v = idx ? idx[t * 3 + k] : t * 3 + k;
        if (!used.has(v)) used.set(v, used.size);
      }
    const r = { p, g, idx, keep, used, v0: nv };
    nv += used.size;
    ni += keep.length * 3;
    return r;
  });
  const pos = new Float32Array(nv * 3), nrm = new Float32Array(nv * 3), id = new Float32Array(nv), uv = new Float32Array(nv * 2), ao = new Float32Array(nv).fill(1), gg = new Float32Array(nv * 2);
  const si = new Uint16Array(nv * 4), sw = new Float32Array(nv * 4);
  const index = new Uint32Array(ni);
  let ii = 0;
  const o0 = toLocal(0, 0, 0), ax = [toLocal(1, 0, 0), toLocal(0, 1, 0), toLocal(0, 0, 1)].map((a) => [a[0] - o0[0], a[1] - o0[1], a[2] - o0[2]]);
  const dirLocal = (x, y, z) => [0, 1, 2].map((k) => ax[0][k] * x + ax[1][k] * y + ax[2][k] * z);
  for (const r of plan) {
    const A = r.g.attributes;
    for (const [v, j] of r.used) {
      const o = r.v0 + j;
      pos.set(localToVM(toLocal(A.position.getX(v), A.position.getY(v), A.position.getZ(v))), o * 3);
      if (A.normal) nrm.set(deltaToVM(dirLocal(A.normal.getX(v), A.normal.getY(v), A.normal.getZ(v))), o * 3);
      id[o] = A.aId ? A.aId.getX(v) : r.p.id ?? ID_POLY;
      if (A.aUV) uv.set([A.aUV.getX(v), A.aUV.getY(v)], o * 2);
      if (A.aAO) ao[o] = A.aAO.getX(v);
      if (A.aG) gg.set([A.aG.getX(v), A.aG.getY(v)], o * 2);
      si[o * 4] = r.p.bone;
      sw[o * 4] = 1;
    }
    for (const t of r.keep) for (let k = 0; k < 3; k++) index[ii++] = r.v0 + r.used.get(r.idx ? r.idx[t * 3 + k] : t * 3 + k);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  g.setAttribute('aId', new THREE.BufferAttribute(id, 1));
  g.setAttribute('aUV', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('aAO', new THREE.BufferAttribute(ao, 1));
  g.setAttribute('aG', new THREE.BufferAttribute(gg, 2));
  g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4));
  g.setIndex(new THREE.BufferAttribute(nv > 65535 ? index : new Uint16Array(index), 1));
  g.computeBoundingSphere();
  return g;
}

/** Where the elbows go in the viewmodel (rifle-local, from the wrist): down, back along the stock, out to the side. */
export const ELBOW = { right: [-0.16, -0.2, 0.12], left: [-0.12, -0.22, -0.12] };
/** A copy of a figure-space geometry turned about the wrist W so that the elbow E comes to lie towards dir (rifle-local). */
function turnedAbout(geo, W, E, dir) {
  const w = new THREE.Vector3(...W), e = new THREE.Vector3(...E);
  const o = new THREE.Vector3(...RIG_P.rw([0, 0, 0]));
  const want = new THREE.Vector3(...RIG_P.rw(dir)).sub(o).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(e.sub(w).normalize(), want);
  const M = new THREE.Matrix4().makeTranslation(w.x, w.y, w.z).multiply(new THREE.Matrix4().makeRotationFromQuaternion(q)).multiply(new THREE.Matrix4().makeTranslation(-w.x, -w.y, -w.z));
  return geo.clone().applyMatrix4(M);
}
/** A copy of a geometry moved (by a matrix, then an offset: weapon-bone or magazine space into figure space). */
function offsetGeo(geo, off, matrix = null) {
  const g = geo.clone();
  if (matrix) g.applyMatrix4(matrix);
  g.translate(off.x, off.y, off.z);
  return g;
}
/** The meshes of a group (weapon-bone space, box-built: operator/rig.js weaponKit, attachMeshes.js) as parts on a bone. */
function groupParts(group, bone) {
  const out = [];
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  group.traverse((o) => {
    if (!o.isMesh || !o.geometry || o.visible === false) return;
    out.push({ geo: offsetGeo(o.geometry, RIG_REST.weapon, o.matrixWorld.clone().premultiply(inv)), bone, id: idOf(o.material), own: true });
  });
  return out;
}

/**
 * What of the sculpted rifle stands in the line of sight (rifle-local x, y, z ranges; operator/sculpt.js
 * gReceiver, gFront): the laser box on the rail's front, the rear and front sight blocks on the rail
 * (folded down, as one does under a red dot). In the first captures the rear block filled the sight.
 */
const SIGHT_LINE = [
  [[0.49, 0.6], [0.105, 0.17], [-0.035, 0.035]],
  [[0.27, 0.315], [0.1, 0.14], [-0.02, 0.02]],
  [[0.73, 0.76], [0.1, 0.14], [-0.02, 0.02]],
];
const LASER_BOX = SIGHT_LINE;
/** The triangles of a figure-space geometry whose middle is in none of the rifle-local boxes (all of them: null). */
function trisOutside(geo, boxes) {
  const idx = geo.index?.array, p = geo.attributes.position;
  if (!idx) return null;
  const set = new Set();
  for (let t = 0; t < idx.length / 3; t++) {
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) (x += p.getX(idx[t * 3 + k]) / 3), (y += p.getY(idx[t * 3 + k]) / 3), (z += p.getZ(idx[t * 3 + k]) / 3);
    const l = toLocal(x, y, z);
    if (!boxes.some((B) => l[0] > B[0][0] && l[0] < B[0][1] && l[1] > B[1][0] && l[1] < B[1][1] && l[2] > B[2][0] && l[2] < B[2][1])) set.add(t);
  }
  return set;
}

/** The dominant bone of each vertex of a skinned geometry. */
function boneOf(geo) {
  const S = geo.attributes.skinIndex, W = geo.attributes.skinWeight;
  const n = geo.attributes.position.count, out = new Int16Array(n).fill(-1);
  if (!S || !W) return out;
  for (let v = 0; v < n; v++) {
    let b = -1, bw = -1;
    for (let k = 0; k < 4; k++) {
      const w = W.getComponent(v, k);
      if (w > bw) (bw = w), (b = S.getComponent(v, k));
    }
    out[v] = b;
  }
  return out;
}
/** The triangles of a skinned geometry all of whose corners are on the given bones. */
function trisOn(geo, bones) {
  const B = boneOf(geo), idx = geo.index?.array;
  const set = new Set();
  if (!idx) return set;
  for (let t = 0; t < idx.length / 3; t++) if (bones.has(B[idx[t * 3]]) && bones.has(B[idx[t * 3 + 1]]) && bones.has(B[idx[t * 3 + 2]])) set.add(t);
  return set;
}

/**
 * The viewmodel for a primary (kind: walk/arms.js gun kind; the compact carbine as the carbine) with
 * what is fitted (attach), from the operator's assets A (operator/rig.js loadOperatorAssets), drawn
 * with mat (the figure's material: operator/shader.js makeOperatorMaterial). Returns { group, mesh,
 * bones: { gun, left, mag }, muzzle (in the frame), hasMag, kind, draws }.
 */
export function buildViewModel(A, { kind = 'rifle', attach = {}, mat } = {}) {
  const pk = { secondary: 'carbine' }[kind] ?? kind;
  const how = MESH_OF[pk] ?? 'rifle';
  const parts = [];
  // the gun: the rifle's sculpt, or the primary's own (box-built: operator/rig.js weaponKit)
  // (the rifle's sculpt without the laser box on its rail's front: it stands in the line of sight)
  if (how === 'rifle' || how === 'extra') {
    const rg = offsetGeo(A.rifle, RIG_REST.weapon);
    parts.push({ geo: rg, bone: 0, own: true, tris: trisOutside(rg, LASER_BOX) });
  }
  const gunKey = pk === 'mg' ? 'mg' : pk;
  if (how !== 'rifle' && A.guns?.[gunKey]) parts.push(...groupParts(A.guns[gunKey], 0));
  // what is fitted to it (operator/attachMeshes.js, in weapon-bone space)
  const att = attachGroup(attach, pk, { hollow: true });
  parts.push(...groupParts(att, 0));
  att.traverse((o) => o.geometry?.dispose());
  // its magazine (on its own bone: the reload takes it out)
  const hasMag = how !== 'own' && !!A.mag;
  if (hasMag) parts.push({ geo: offsetGeo(A.mag, RIG_MGRAB), bone: 2, own: true });
  // his gloved hands (the figure's own, on the grips in its rest pose) and his sleeves from the elbow
  const hands = A.person?.[3], body = A.person?.[0];
  const L = new Set([RIG_BI.handL, RIG_BI.foreArmL]), Rr = new Set([RIG_BI.handR, RIG_BI.foreArmR]);
  if (hands?.attributes.skinIndex) {
    parts.push({ geo: hands, bone: 0, tris: trisOn(hands, Rr) });
    parts.push({ geo: hands, bone: 1, tris: trisOn(hands, L) });
  } else if (hands) parts.push({ geo: hands, bone: 0 });
  if (body?.attributes.skinIndex) {
    // (the sleeves turned about the wrist to come up from below and behind, as when aiming: in the
    // figure's rest pose the rifle is held low, so its elbows were over the rifle in its frame and a
    // sleeve crossed the view)
    parts.push({ geo: turnedAbout(body, RIG_P.WR, RIG_P.ER, ELBOW.right), bone: 0, tris: trisOn(body, Rr), own: true });
    parts.push({ geo: turnedAbout(body, RIG_P.WL, RIG_P.EL, ELBOW.left), bone: 1, tris: trisOn(body, L), own: true });
  }
  const geo = mergeParts(parts);
  for (const p of parts) if (p.own) p.geo.dispose();
  // one skinned mesh, three bones at its origin (identity binds: a bone's position is its part's offset)
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = 'viewmodel';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = true; // (as the figures are: the same program)
  const bones = { gun: new THREE.Bone(), left: new THREE.Bone(), mag: new THREE.Bone() };
  for (const b of Object.values(bones)) mesh.add(b);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton([bones.gun, bones.left, bones.mag]), new THREE.Matrix4());
  mesh.layers.set(VIEWMODEL_LAYER);
  const group = new THREE.Group();
  group.name = 'viewmodelGroup';
  group.add(mesh);
  const muzzleX = (pk === 'carbine' ? 0.84 : pk === 'marksman' ? 1.25 : pk === 'mg' ? 1.1 : pk === 'pistol' ? 0.43 : pk === 'shotgun' ? 0.97 : 0.99) + (attach.muzzle === 'suppressor' ? 0.2 : 0);
  const bore = pk === 'rifle' || pk === 'mg' ? 0.045 : 0.02;
  return { group, mesh, bones, hasMag, kind: pk, muzzle: localToVM([muzzleX + 0.03, bore, 0]), draws: 1 };
}

const lerp3 = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const ease = (k) => (k <= 0 ? 0 : k >= 1 ? 1 : k * k * (3 - 2 * k));
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];

/**
 * The reload in the viewmodel at t s into its plan (ai/weaponState.js reloadPlan: release, draw,
 * insert, bolt): where the left hand and the magazine are (rifle-local offsets from where they sit),
 * whether the magazine is shown, and a little cant of the gun towards the hand (rad). Pure.
 *   release  the left hand off the handguard to the magazine; the empty one drops out of the well
 *   draw     the hand down to the pouch (out of view) and back with a fresh one under the well
 *   insert   the magazine up into the well; the hand back to the handguard (when there is no bolt)
 *   bolt     the hand up to the charging handle, a pull, and back to the handguard
 */
export function reloadPose(plan, t) {
  const rest = [0, 0, 0];
  const P = VM_POINTS;
  const toMag = sub3(P.magGrab, P.left), toPouch = sub3(P.pouch, P.left), toBolt = sub3(P.bolt, P.left);
  const ph = plan?.phases ?? [];
  const at = (n) => ph.find((p) => p.name === n)?.at;
  const total = plan?.total ?? 0;
  if (!plan || !(t >= 0) || t >= total) return { hand: rest, mag: [0, 0, 0], shown: true, cant: 0 };
  const tD = at('draw') ?? total, tI = at('insert') ?? total, tB = at('bolt');
  const end = tB ?? total;
  const held = (h) => sub3(h, toMag); // (the magazine in the hand: its grab where the hand is)
  const under = sub3(toMag, [0, 0.07, 0]);
  if (t < tD) {
    // release: the hand to the magazine (the first 55 %), then the empty one drops away
    const k = t / Math.max(1e-3, tD);
    const f = Math.max(0, (k - 0.5) / 0.5);
    return { hand: lerp3(rest, toMag, ease(k / 0.55)), mag: [0.02 * f, -0.6 * f * f - 0.05 * f, -0.04 * f], shown: f < 0.95, cant: 0.12 * ease(k / 0.4) };
  }
  if (t < tI) {
    // draw: down to the pouch and back under the well with a fresh one
    const k = (t - tD) / Math.max(1e-3, tI - tD);
    const hand = k < 0.5 ? lerp3(toMag, toPouch, ease(k / 0.5)) : lerp3(toPouch, under, ease((k - 0.5) / 0.5));
    return { hand, mag: held(hand), shown: k > 0.35, cant: 0.12 };
  }
  if (t < end) {
    // insert: up into the well, then the hand back (when there is no bolt to work)
    const k = (t - tI) / Math.max(1e-3, end - tI);
    const back = tB == null ? ease((k - 0.55) / 0.45) : 0;
    const hand = k < 0.45 ? lerp3(under, toMag, ease(k / 0.45)) : lerp3(toMag, rest, back);
    return { hand, mag: k < 0.45 ? held(hand) : [0, 0, 0], shown: true, cant: 0.12 * (1 - back) };
  }
  // the bolt: up to the charging handle, pulled back, let go, the hand back on the handguard
  const k = (t - end) / Math.max(1e-3, total - end);
  const pulled = sub3(toBolt, [0.07, 0, 0]);
  const hand = k < 0.35 ? lerp3(toMag, toBolt, ease(k / 0.35)) : k < 0.55 ? lerp3(toBolt, pulled, Math.sin(((k - 0.35) / 0.2) * Math.PI)) : lerp3(toBolt, rest, ease((k - 0.55) / 0.45));
  return { hand, mag: [0, 0, 0], shown: true, cant: 0.12 * (1 - ease((k - 0.5) / 0.5)) };
}
