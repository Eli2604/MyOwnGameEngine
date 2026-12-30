import * as THREE from 'three';
import { P as RIG_P, REST as RIG_REST, BI as RIG_BI, MGRAB as RIG_MGRAB } from '../../operator/rig.js';
import { attachGroup } from '../../operator/attachMeshes.js';
import { mat } from '../../render/materials.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { alwaysDrawn } from '../../render/culling.js';

/**
 * Your arms and weapon in first person (player/walk.js updateGun builds the gun; this fits what is on
 * it: ai/attachments.js). The gun's own frame: the barrel along −z, y up, the receiver at 0, the
 * muzzle at z ≈ −0.56. Made again only when what is fitted changes (walk.js keeps the key).
 *
 *  - the optic: the red dot's hood (the gun's own, shown or hidden), a telescopic sight on its rings
 *  - the suppressor on the muzzle (the flash moved out to its end)
 *  - the launcher's tube and trigger housing under the handguard, or a vertical foregrip
 *  - the bipod's legs folded along the handguard, a light and a laser on its sides
 *  - your sleeves and gloves on the grip and the handguard (once)
 */
const steel = () => mat('gunmetal', { color: 0x24272b, rough: 0.45, wear: 0.25 });
const poly = () => mat('plasticMatte', { color: 0x33362e, rough: 0.8 });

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
  const sleeve = mat('fabric', { color: 0x4d5130 });
  const glove = mat('leather', { color: 0x1b1b1a, rough: 0.9 });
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
export const VM_POINTS = { left: [0.6, 0.045, 0], magGrab: [0.452, -0.175, 0], pouch: [0.18, -0.5, -0.2], bolt: [0.2, 0.07, -0.03] };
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

/*
 * The hands in the viewmodel (browser check round 5: the gloves were big tan balls, the cuffs pointing
 * at the figure's rest-pose elbows while the sleeves were turned to come from below, the right glove's
 * cuff a hand's breadth from your eye; the forefinger laid along the receiver; the pistol held in the
 * rifle's grip, the left hand out in the air where the rifle's handguard would be):
 *  - each glove's cuff turned with its sleeve (bendCuff) and a little slimmer;
 *  - the right forefinger curled onto the trigger (fingerOnTrigger);
 *  - the left hand moved from the vertical grip onto the handguard, under it, its fingers up its sides
 *    (moveGrip: a turn about the barrel's side axis), the rifle's vertical grip left out;
 *  - with a pistol, the left hand cupped round the right on the grip (a two-handed grip), the arms out.
 */
/**
 * Where the elbows go with a pistol held out (rifle-local, from the wrist): back towards you, down and out. (PLAN3 FO: they
 * were back towards the eye and only a little down, [-0.24, -0.09, ±0.08]: aimed, both forearms ran along the line of
 * sight, hid the hands and the grip, and their sleeves filled the lower third of the view, 13 % of it, the pistol's back
 * a sliver over them; now the forearms fall away to the lower corners as a V, the hands and the grip seen over them, the
 * sleeves ~8 %.)
 */
export const ELBOW_PISTOL = { right: [-0.2, -0.3, 0.14], left: [-0.2, -0.3, -0.16] };
/** Where the left hand holds, per kind (rifle-local x, y of the handguard's or the pump's axis). */
export const SUPPORT = { rifle: [0.6, 0.045], mg: [0.6, 0.045], carbine: [0.6, 0.018], marksman: [0.66, 0.02], shotgun: [0.57, 0.003] };
/** The trigger's face (rifle-local) where the forefinger's pad goes: the sculpted rifle's, the pistol's. */
export const TRIGGER = { rifle: [0.329, -0.046, 0], pistol: [0.318, -0.04, 0] };
/** The rifle's vertical grip (rifle-local box): left out, the left hand on the handguard instead. */
const FOREGRIP_BOX = [[0.53, 0.59], [-0.1, 0.005], [-0.03, 0.03]];
/** How far the pistol is raised in the viewmodel: its sights (rifle-local y 0.034) onto the line of sight. */
export const PISTOL_LIFT = VM_ORIGIN[1] - 0.034;
/**
 * The pistol in one hand at the hip, both when aimed (PLAN3 ET; the round-3 check: a pistol held with the rifle's two-handed
 * grip): the left hand's offset (rifle-local) from its cupped place round the right, by how far he aims (aim 0 the hip, 1
 * the eye): at the hip down and away out of view (the arm by his side), brought up to cup the grip as he raises it.
 */
export const PISTOL_SUPPORT = { hip: [-0.12, -0.42, -0.16], from: 0.15, to: 0.75 };
export function supportOffset(kind, aim = 1) {
  if (kind !== 'pistol') return [0, 0, 0];
  const S = PISTOL_SUPPORT, k = 1 - smooth(S.from, S.to, aim);
  return [S.hip[0] * k, S.hip[1] * k, S.hip[2] * k];
}
/** Where the viewmodel's origin sits before the eye (walk.js updateGun): at the hip and aimed, rifles and the pistol (out at arm's length). */
// (the pistol aimed at 0.56 m, the arms near straight: at 0.5 the cupped gloves filled a fifth of the view's width, PLAN3 FO)
export const VM_HOLD = { rifle: { hip: [0.12, -0.085, -0.5], eye: [0, 0, -0.27] }, pistol: { hip: [0.09, -0.13, -0.47], eye: [0, 0, -0.56] } };

const smooth = (a, b, x) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
/** Rifle-local into figure space (a matrix), and back. */
const RW = (() => {
  const o = RIG_P.rw([0, 0, 0]);
  const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((a) => new THREE.Vector3(...RIG_P.rw(a).map((v, k) => v - o[k])));
  return new THREE.Matrix4().makeBasis(ax[0], ax[1], ax[2]).setPosition(o[0], o[1], o[2]);
})();
const RW_INV = RW.clone().invert();
/** A grip moved (rifle-local: turned by angle about z round c, c then at `to`), as a figure-space matrix. */
export function moveGrip(c, angle, to) {
  const T = new THREE.Matrix4().makeTranslation(to[0], to[1], to[2]).multiply(new THREE.Matrix4().makeRotationZ(angle)).multiply(new THREE.Matrix4().makeTranslation(-c[0], -c[1], -c[2]));
  return RW.clone().multiply(T).multiply(RW_INV);
}
/** A rifle-local direction turned back by a turn about z (after the hand's turn it points as dir). */
const unturn = (d, a) => [d[0] * Math.cos(a) + d[1] * Math.sin(a), -d[0] * Math.sin(a) + d[1] * Math.cos(a), d[2]];

/**
 * A copy of a glove's geometry whose cuff (what lies beyond the wrist W towards the elbow E) is turned
 * as its sleeve is (turnedAbout: the elbow towards dir), blending in over the first 3 cm, and slimmed.
 */
function bendCuff(geo, W, E, dir, slim = 0.85) {
  const g = geo.clone();
  const w0 = new THREE.Vector3(...W), n = new THREE.Vector3(...E).sub(w0).normalize();
  const o = new THREE.Vector3(...RIG_P.rw([0, 0, 0]));
  const want = new THREE.Vector3(...RIG_P.rw(dir)).sub(o).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(n, want), I = new THREE.Quaternion(), qk = new THREE.Quaternion();
  const p = g.attributes.position, nr = g.attributes.normal, v = new THREE.Vector3(), r = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).sub(w0);
    const t = v.dot(n), k = smooth(-0.005, 0.03, t);
    if (k <= 0) continue;
    r.copy(n).multiplyScalar(t);
    v.sub(r).multiplyScalar(1 - (1 - slim) * k).add(r);
    qk.slerpQuaternions(I, q, k);
    v.applyQuaternion(qk).add(w0);
    p.setXYZ(i, v.x, v.y, v.z);
    if (nr) {
      r.fromBufferAttribute(nr, i).applyQuaternion(qk);
      nr.setXYZ(i, r.x, r.y, r.z);
    }
  }
  return g;
}

/** A point at arc length s along a polyline. */
function along(pts, s) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    if (s <= L || i === pts.length - 1) {
      const k = L ? Math.min(1, s / L) : 0;
      return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
    }
    s -= L;
  }
  return pts[pts.length - 1];
}
const polyLen = (pts) => pts.slice(1).reduce((s, b, i) => s + Math.hypot(b[0] - pts[i][0], b[1] - pts[i][1], b[2] - pts[i][2]), 0);
/** The forefinger's line in the sculpt (operator/sculpt.js buildHand, pistol: straight along the receiver's side), and curled onto the trigger T. */
export function fingerLines(T) {
  const G = RIG_P.pgM, sz = -G.s[2];
  const k0 = RIG_P.gp(G, -0.046, -0.006, -0.034);
  const straight = [k0, [0.355, -0.024, 0.031 * sz], [0.392, -0.026, 0.029 * sz]];
  const curled = [k0, [k0[0] + 0.03, k0[1] - 0.004, k0[2] - 0.004 * sz], [T[0] + 0.017, T[1] + 0.004, T[2] + 0.017 * sz], [T[0] + 0.004, T[1] - 0.004, T[2] + 0.004 * sz]];
  return { straight, curled };
}
/** A copy of the right glove (figure space) with its forefinger curled from along the receiver onto the trigger T (rifle-local). */
function fingerOnTrigger(geo, T) {
  const g = geo.clone();
  const { straight, curled } = fingerLines(T);
  const L0 = polyLen(straight), L1 = polyLen(curled);
  const p = g.attributes.position;
  const loc = [0, 0, 0];
  for (let i = 0; i < p.count; i++) {
    const l = toLocal(p.getX(i), p.getY(i), p.getZ(i));
    if (l[0] < straight[0][0] - 0.004) continue;
    // the nearest point of the straight finger's line: its arc length, the distance
    let best = 1e9, bs = 0, s0 = 0;
    for (let k = 1; k < straight.length; k++) {
      const a = straight[k - 1], b = straight[k];
      const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(ab[0], ab[1], ab[2]);
      const t = Math.max(0, Math.min(1, ((l[0] - a[0]) * ab[0] + (l[1] - a[1]) * ab[1] + (l[2] - a[2]) * ab[2]) / (L * L)));
      const d = Math.hypot(l[0] - a[0] - ab[0] * t, l[1] - a[1] - ab[1] * t, l[2] - a[2] - ab[2] * t);
      if (d < best) (best = d), (bs = s0 + t * L);
      s0 += L;
    }
    const w = smooth(0.004, 0.018, bs) * (1 - smooth(0.012, 0.017, best));
    if (w <= 0) continue;
    const from = along(straight, bs), to = along(curled, (bs / L0) * L1);
    for (let k = 0; k < 3; k++) loc[k] = l[k] + (to[k] - from[k]) * w;
    const f = RIG_P.rw(loc);
    p.setXYZ(i, f[0], f[1], f[2]);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * The pistol in the viewmodel (rifle-local, its grip where the rifle's is): the slide with its rear
 * serrations, ejection port and sights (a notch, a post), the frame and its dust cover, the trigger
 * guard and the trigger, the grip with its beavertail and the magazine's base plate. Figure-space
 * parts with their material ids (metal, polymer).
 */
function pistolParts() {
  const out = [];
  const put = (g, id) => {
    g.deleteAttribute('uv');
    g.applyMatrix4(RW);
    out.push({ geo: g, bone: 0, id, own: true });
  };
  const box = (w, h, d, x, y, z, id, rz = 0) => put(new THREE.BoxGeometry(w, h, d).rotateZ(rz).translate(x, y, z), id);
  // (PLAN3 ET: its big blocks with rounded edges, as a machined slide and a moulded frame are, not a box's hard ones)
  const rbox = (w, h, d, x, y, z, id, rz = 0, r = 0.003) => put(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.2, h / 2.2, d / 2.2)).rotateZ(rz).translate(x, y, z), id);
  // the slide, its top narrower, the serrations at its back and front, the ejection port, the bore
  rbox(0.19, 0.026, 0.026, 0.335, 0.007, 0, ID_METAL, 0, 0.0035);
  rbox(0.19, 0.009, 0.02, 0.335, 0.021, 0, ID_METAL, 0, 0.003);
  for (let k = 0; k < 6; k++) box(0.0025, 0.022, 0.0275, 0.248 + k * 0.006, 0.008, 0, ID_METAL);
  for (let k = 0; k < 4; k++) box(0.002, 0.016, 0.0272, 0.392 + k * 0.005, 0.006, 0, ID_METAL);
  // the slide stop, the takedown lever (his thumb's side), the magazine release behind the trigger guard
  rbox(0.03, 0.004, 0.003, 0.33, -0.009, 0.0135, ID_METAL, 0, 0.0012);
  rbox(0.008, 0.006, 0.003, 0.365, -0.012, 0.0135, ID_METAL, 0, 0.0012);
  rbox(0.007, 0.009, 0.004, 0.296, -0.03, 0.013, ID_POLY, 0, 0.0015);
  box(0.04, 0.004, 0.0205, 0.36, 0.026, 0.001, ID_POLY);
  put(new THREE.CylinderGeometry(0.0055, 0.0055, 0.004, 12).rotateZ(-Math.PI / 2).translate(0.4305, 0.009, 0), ID_POLY);
  // the sights: a notch at the back (two posts on a base), a post at the front
  box(0.008, 0.006, 0.022, 0.246, 0.028, 0, ID_METAL);
  box(0.008, 0.006, 0.006, 0.246, 0.033, 0.008, ID_METAL);
  box(0.008, 0.006, 0.006, 0.246, 0.033, -0.008, ID_METAL);
  box(0.005, 0.01, 0.004, 0.418, 0.031, 0, ID_METAL);
  // the frame and its dust cover (a rail's three slots under it), the trigger guard, the trigger
  rbox(0.15, 0.02, 0.024, 0.35, -0.016, 0, ID_POLY, 0, 0.004);
  box(0.06, 0.004, 0.026, 0.385, -0.026, 0, ID_POLY);
  for (let k = 0; k < 3; k++) box(0.004, 0.003, 0.027, 0.37 + k * 0.012, -0.0285, 0, ID_POLY);
  box(0.055, 0.02, 0.024, 0.3, -0.028, 0, ID_POLY);
  box(0.006, 0.03, 0.012, 0.347, -0.04, 0, ID_POLY, -0.35);
  box(0.052, 0.006, 0.012, 0.318, -0.054, 0, ID_POLY);
  box(0.005, 0.02, 0.006, 0.318, -0.036, 0, ID_METAL, 0.25);
  // the grip (raked back, rounded), its beavertail over the web of the hand, the front strap's finger grooves, the
  // magazine's base plate
  rbox(0.034, 0.105, 0.03, 0.276, -0.075, 0, ID_POLY, -0.35, 0.007);
  rbox(0.024, 0.01, 0.026, 0.245, -0.008, 0, ID_POLY, 0.3, 0.004);
  for (let k = 0; k < 3; k++) {
    const t = 0.25 + k * 0.25, gx = 0.276 + 0.017 * Math.cos(0.35) - (t - 0.5) * 0.105 * Math.sin(0.35), gy = -0.075 + (0.5 - t) * 0.105 * Math.cos(0.35) - 0.017 * Math.sin(0.35);
    put(new THREE.CylinderGeometry(0.004, 0.004, 0.028, 8).rotateX(Math.PI / 2).translate(gx + 0.002, gy, 0), ID_POLY);
  }
  rbox(0.038, 0.008, 0.032, 0.257, -0.127, 0, ID_METAL, -0.35, 0.002);
  return out;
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
 * The viewmodel for a primary (kind: player/arms.js gun kind; the compact carbine as the carbine) with
 * what is fitted (attach), from the operator's assets A (operator/rig.js loadOperatorAssets), drawn
 * with mat (the figure's material: operator/shader.js makeOperatorMaterial). Returns { group, mesh,
 * bones: { gun, left, mag }, muzzle (in the frame), hasMag, kind, draws }.
 */
export function buildViewModel(A, { kind = 'rifle', attach = {}, mat } = {}) {
  const pk = { secondary: 'carbine' }[kind] ?? kind;
  const how = MESH_OF[pk] ?? 'rifle';
  const pistol = pk === 'pistol';
  const parts = [];
  // the gun: the rifle's sculpt, or the primary's own (box-built: operator/rig.js weaponKit; the
  // pistol's own here: pistolParts)
  // (the rifle's sculpt without the laser box on its rail's front: it stands in the line of sight;
  // nor its vertical grip: the left hand is on the handguard)
  if (how === 'rifle' || how === 'extra') {
    const rg = offsetGeo(A.rifle, RIG_REST.weapon);
    parts.push({ geo: rg, bone: 0, own: true, tris: trisOutside(rg, [...LASER_BOX, FOREGRIP_BOX]) });
  }
  const gunKey = pk === 'mg' ? 'mg' : pk;
  if (pistol) parts.push(...pistolParts());
  else if (how !== 'rifle' && A.guns?.[gunKey]) parts.push(...groupParts(A.guns[gunKey], 0));
  // what is fitted to it (operator/attachMeshes.js, in weapon-bone space)
  const att = attachGroup(attach, pk, { hollow: true });
  parts.push(...groupParts(att, 0));
  att.traverse((o) => o.geometry?.dispose());
  // its magazine (on its own bone: the reload takes it out)
  const hasMag = how !== 'own' && !!A.mag;
  if (hasMag) parts.push({ geo: offsetGeo(A.mag, RIG_MGRAB), bone: 2, own: true });
  // his gloved hands (the figure's own, sculpted on the grips) and his sleeves from the elbow: the
  // cuffs turned with the sleeves, the forefinger on the trigger, the left hand on the handguard (with
  // a pistol: cupped round the right one)
  const hands = A.person?.[3], body = A.person?.[0];
  const L = new Set([RIG_BI.handL, RIG_BI.foreArmL]), Rr = new Set([RIG_BI.handR, RIG_BI.foreArmR]);
  const EL = pistol ? ELBOW_PISTOL : ELBOW;
  const sup = SUPPORT[pk] ?? SUPPORT.rifle;
  const turnL = pistol ? -0.35 : Math.PI / 2;
  const toL = pistol ? [RIG_P.pg.c[0] + 0.02, RIG_P.pg.c[1] - 0.012, -0.012] : [sup[0], sup[1], 0];
  const ML = moveGrip(RIG_P.fgp.c, turnL, toL);
  const dirL = unturn(EL.left, turnL);
  // (turned about where the wrists were before WP-HANDS3 moved their pivots 3 cm back (RIG_P.WRc, WLc): the cuffs' bend
  // and the sleeves' turn as before, the longer palm with the hand)
  const WR = RIG_P.WRc ?? RIG_P.WR, WL = RIG_P.WLc ?? RIG_P.WL;
  if (hands?.attributes.skinIndex) {
    parts.push({ geo: fingerOnTrigger(bendCuff(hands, WR, RIG_P.ER, EL.right), TRIGGER[pistol ? 'pistol' : 'rifle']), bone: 0, tris: trisOn(hands, Rr), own: true });
    parts.push({ geo: bendCuff(hands, WL, RIG_P.EL, dirL).applyMatrix4(ML), bone: 1, tris: trisOn(hands, L), own: true });
  } else if (hands) parts.push({ geo: hands, bone: 0 });
  if (body?.attributes.skinIndex) {
    // (the sleeves turned about the wrist to come up from below and behind, as when aiming: in the
    // figure's rest pose the rifle is held low, so its elbows were over the rifle in its frame and a
    // sleeve crossed the view; the left one then moved with its hand)
    parts.push({ geo: turnedAbout(body, WR, RIG_P.ER, EL.right), bone: 0, tris: trisOn(body, Rr), own: true });
    parts.push({ geo: turnedAbout(body, WL, RIG_P.EL, dirL).applyMatrix4(ML), bone: 1, tris: trisOn(body, L), own: true });
  }
  const geo = mergeParts(parts);
  for (const p of parts) if (p.own) p.geo.dispose();
  // (the pistol raised so that its sights are on the line of sight)
  const lift = pistol ? PISTOL_LIFT : 0;
  if (lift) geo.translate(0, lift, 0);
  // one skinned mesh, three bones at its origin (identity binds: a bone's position is its part's offset)
  const mesh = new THREE.SkinnedMesh(geo, mat);
  mesh.name = 'viewmodel';
  alwaysDrawn(mesh, "held before the eye, on the view model's own layer: only the eye's camera draws it");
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
  const muzzleX = (pk === 'carbine' ? 0.84 : pk === 'marksman' ? 1.25 : pk === 'mg' ? 1.1 : pistol ? 0.4 : pk === 'shotgun' ? 0.97 : 0.99) + (attach.muzzle === 'suppressor' ? 0.2 : 0);
  const bore = pk === 'rifle' || pk === 'mg' ? 0.045 : pistol ? 0.009 : 0.02;
  const muzzle = localToVM([muzzleX + 0.03, bore, 0]);
  muzzle[1] += lift;
  // (where its origin sits before the eye, at the hip and aimed: walk.js updateGun)
  const hold = VM_HOLD[pistol ? 'pistol' : 'rifle'];
  return { group, mesh, bones, hasMag, kind: pk, muzzle, draws: 1, hip: hold.hip, eye: hold.eye };
}

/**
 * Where the left hand's grip sits in the viewmodel's frame with its bone at rest (buildViewModel's toL: on the handguard,
 * or cupped round the pistol's grip, raised with it), for a hand sent to a point (walk.js updateGun: the bone's offset is
 * the point less this; player/view/vmReach.js, AAA-23 stage 4).
 */
export function vmLeftRest(kind = 'rifle') {
  const pk = { secondary: 'carbine' }[kind] ?? kind;
  if (pk === 'pistol') {
    const r = localToVM([RIG_P.pg.c[0] + 0.02, RIG_P.pg.c[1] - 0.012, -0.012]);
    r[1] += PISTOL_LIFT;
    return r;
  }
  const sup = SUPPORT[pk] ?? SUPPORT.rifle;
  return localToVM([sup[0], sup[1], 0]);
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
