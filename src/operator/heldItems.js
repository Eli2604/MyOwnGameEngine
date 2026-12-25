/**
 * What he holds kept clear of his shield and of his own body (FEAT-271, WP-ARMS: the user, the armoury: "weapons that
 * are drawn through the shields"), over whatever the clip does with his arms (operator/kitGear.js kitPose calls it
 * after his left hand is on the shield's grip).
 *
 *   clearHeld(fig)   each item in a hand (the weapon, the second weapon, a tool, a wand or a staff, and the firearm on
 *                    his weapon bone when one hand holds it) sampled at points of its own; the deepest of them inside
 *                    the shield (its outline from its mesh, its thickness) or inside his body (the ragdoll's capsules of
 *                    his rig file: the pelvis, the torso, the head, the thighs and shins) is pushed out: the item turned
 *                    at the wrist (within the wrist's limits, the rig file's) and, past them, the arm at the shoulder.
 *                    Out of a shield the way the hand is from it: in front of it, forward (a cut goes round its face or
 *                    stops at it); beside it, sideways; behind it, back. A hand that was on the same item (the other
 *                    hand on a two-handed hilt) follows it.
 *   wristSwing(fig, s)   how far the hand is bent from the forearm's line (rad), and its twist about it
 *   WRISTS           the wrists' limits (human.rig.json ragdoll.wrists: swing, twist)
 *   bodyCapsules(fig)    the body's capsules where they are now: [{ name, a, b, r }] (world)
 *   heldPoints(obj)      an item's sample points in its own frame (one in each 5 mm cell of its meshes' vertices: a
 *                        coarser grid missed a blade's edge by up to its cell's diagonal, 2.3 cm through a scutum)
 *   gripOf(kind)         a held thing's grip by its kind or its 📦 object (its rig file's top-level grip: { radius, fore? },
 *                        rig/rigDetail.js; WP-ARMS2): every weapon's, shield's, tool's and the crutch's; null: none
 *   heldGripRadius(fig, s)  the radius his hand s closes round now (m: the fingers wrapped to it, operator/figureDetail.js
 *                        handPoseOf): the weapon, the second weapon, a tool, a staff, the bow, the crutch in it, the
 *                        shield's grip in the left; a firearm's by its hold (the rifle's and the carbine's sculpted grip:
 *                        null, as modelled); null: nothing in it
 *
 *   stopAtShields(fig, items)   a swing that meets another man's shield stopped at its face, not through it nor turned
 *                    round it (WP-ARMS2, FEAT-271): his arm turned back at the shoulder (else the elbow, the wrist) until
 *                    no point of the weapon is past the board's face; the hit registered on the shield as the combat
 *                    and the forces have it: on its bearer (fig.shieldHits), a push on his shield hand and the
 *                    swing's answer on the striker's (fig.loads: operator/figureDetail.js forcesNow), and the blade's
 *                    'impact' (audio/blades.js bladeHit, target 'shield') and 'shieldBlock' events, as sim/simulation.js
 *                    emits for a blow his shield takes (SHIELD_STOP.events; SHIELD_STOP.onHit(hit) when set)
 *
 * The bones it turns are put on fig.kitBent (restored before the next clip: kitUnpose).
 */
import * as THREE from 'three';
import { REST } from './rig.js';
import { rigFile, RIG_FILE_NAMES } from '../rig/rigFiles.js';
import { tuned } from '../rig/rigTuning.js';
import { bladeHit, edgeSpeed } from '../audio/blades.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

/** The wrists' limits (rad): the hand's bend from the forearm's line (swing) and its turn about it (twist). The human's rig file. */
export const WRISTS = { swing: 1.2, twist: 1.75 };
function readWrists() {
  const W = rigFile('human')?.rigs?.human?.ragdoll?.wrists;
  if (W) {
    if (Number.isFinite(W.swing)) WRISTS.swing = W.swing;
    if (Number.isFinite(W.twist)) WRISTS.twist = W.twist;
  }
  return WRISTS;
}
readWrists();

/* ---------------------------------------------------------------- the grips' sizes (the fingers wrapped to them) */
let GRIP_BY = null;
/** A held thing's grip ({ radius, fore? }, m) by its kind (a rig's id) or its 📦 object's id, from the rig files; null: none. */
export function gripOf(kind) {
  if (!GRIP_BY) {
    GRIP_BY = new Map();
    for (const f of RIG_FILE_NAMES)
      for (const [id, r] of Object.entries(rigFile(f)?.rigs ?? {})) {
        if (!(r?.grip?.radius > 0)) continue;
        if (!GRIP_BY.has(id)) GRIP_BY.set(id, r.grip);
        if (r.object && !GRIP_BY.has(r.object)) GRIP_BY.set(r.object, r.grip);
      }
  }
  return GRIP_BY.get(kind) ?? null;
}
/** The rig files read again (an edit kept): the grips looked up anew. */
export const regrip = () => void (GRIP_BY = null);
/** A firearm kind's rig (the flame gun is 'torch' to ai/weapons.js). */
const GUN_GRIP = { torch: 'flameGun' };
/** The firearms whose hands are the sculpt's own grip, as they were modelled round it (operator/figureDetail.js 'grip:bind'). */
const SCULPT_GUNS = { rifle: 1, carbine: 1 };
/** The radius a hand closes round on a firearm of kind (s: 'R' the grip, 'L' the fore-end); null: the sculpt's own. */
export function gunGrip(kind, s) {
  if (!kind || SCULPT_GUNS[kind]) return null;
  const G = gripOf(GUN_GRIP[kind] ?? kind);
  if (!G) return null;
  return s === 'L' ? G.fore ?? G.radius : G.radius;
}
/** What a hand holds of a known grip size: the radius it closes round (m), or null (see the top). */
export function heldGripRadius(fig, s) {
  const B = fig.bones, K = fig.kitGear;
  const hand = B?.['hand' + s];
  if (!hand) return null;
  if (K?.limbs?.['arm' + s] === 'paralysed') return null;
  const r = (k) => gripOf(k)?.radius ?? null;
  // (in the fist: a hand weapon, the bow, a second weapon, a tool, a staff or a wand)
  for (const o of [fig.sword, K?.held?.offhand, K?.held?.tool, K?.held?.wand]) {
    if (!o || o.parent !== hand || !visibleUp(o)) continue;
    return r(o.userData.kind ?? o.userData.wand) ?? r(o.userData.wand) ?? DEFAULT_GRIP;
  }
  if (K?.crutch?.side === s && K.crutch.obj?.parent === hand) return r('crutch') ?? DEFAULT_GRIP;
  if (s === 'L' && K?.shield?.parent) return r(K.shield.userData.kind) ?? DEFAULT_GRIP;
  return null;
}
/** (a thing in the fist of no known grip: a hand's width round, m) */
const DEFAULT_GRIP = 0.018;

/** The parts of the ragdoll that are his trunk, head and legs (not the arms: they hold the thing) and the bone each end is on. */
const BODY = ['pelvis', 'torso', 'head', 'thighR', 'shinR', 'thighL', 'shinL'];
/** (the torso's capsule spans the spine and the chest: its upper end goes with the chest) */
const END_BONE = { spine: 'chest' };
let PARTS = null;
function bodyParts() {
  if (PARTS) return PARTS;
  const R = rigFile('human')?.rigs?.human?.ragdoll?.parts ?? {};
  PARTS = BODY.filter((k) => R[k]).map((k) => {
    const p = R[k];
    const bone = p.bone ?? k;
    return { name: k, bone, bone2: END_BONE[bone] ?? bone, a: V(...p.a), b: V(...p.b), r: p.radius };
  });
  return PARTS;
}
const _m = V();
/** The body's capsules where his bones are now (world): [{ name, a, b, r }]. */
export function bodyCapsules(fig) {
  const B = fig.bones;
  const out = [];
  for (const P of bodyParts()) {
    const b1 = B[P.bone], b2 = B[P.bone2];
    if (!b1 || !b2 || !REST[P.bone] || !REST[P.bone2]) continue;
    out.push({ name: P.name, a: _m.copy(P.a).sub(REST[P.bone]).applyMatrix4(b1.matrixWorld).clone(), b: _m.copy(P.b).sub(REST[P.bone2]).applyMatrix4(b2.matrixWorld).clone(), r: P.r });
  }
  return out;
}

/** An item's sample points in its own frame: one vertex in each cell (5 mm) of its meshes (cached on it, made again when its meshes change). */
export function heldPoints(obj, cell = 0.005) {
  let n = 0;
  obj.traverse((m) => m.isMesh && n++);
  const C = obj.userData.heldPts;
  if (C && C.n === n) return C.pts;
  obj.updateMatrixWorld(true);
  const inv = obj.matrixWorld.clone().invert();
  const H = new Map(), M = new THREE.Matrix4(), v = V();
  obj.traverse((m) => {
    if (!m.isMesh || !m.visible || !m.geometry?.attributes?.position) return;
    const p = m.geometry.attributes.position;
    M.multiplyMatrices(inv, m.matrixWorld);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(M);
      const k = `${Math.floor(v.x / cell)},${Math.floor(v.y / cell)},${Math.floor(v.z / cell)}`;
      if (!H.has(k)) H.set(k, v.clone());
    }
  });
  const pts = [...H.values()];
  obj.userData.heldPts = { n, pts };
  return pts;
}

/** A shield's shape in its own frame (cached on it): its outline as rows of [x0, x1] up its height, its thickness (z). */
export function shieldShape(sh) {
  let n = 0;
  sh.traverse((m) => m.isMesh && n++);
  const C = sh.userData.shape;
  if (C && C.n === n) return C;
  const pts = heldPoints(sh, 0.015);
  if (!pts.length) return null;
  const b = new THREE.Box3().setFromPoints(pts);
  // (its outline as rows of [x0, x1] up its height; over a grid of cells across its face, the depth it has there: a
  // dished or curved shield's, [z0, z1] a cell)
  const rows = 16, cols = 12, R = Array.from({ length: rows }, () => [Infinity, -Infinity]);
  const Z = Array.from({ length: rows * cols }, () => [Infinity, -Infinity]);
  const H = b.max.y - b.min.y || 1, W = b.max.x - b.min.x || 1;
  for (const p of pts) {
    const i = Math.min(rows - 1, Math.max(0, Math.floor(((p.y - b.min.y) / H) * rows)));
    const j = Math.min(cols - 1, Math.max(0, Math.floor(((p.x - b.min.x) / W) * cols)));
    R[i][0] = Math.min(R[i][0], p.x);
    R[i][1] = Math.max(R[i][1], p.x);
    const z = Z[i * cols + j];
    z[0] = Math.min(z[0], p.z - SKIN);
    z[1] = Math.max(z[1], p.z + SKIN);
  }
  // (a cell its points missed, inside the outline: its neighbours' depth)
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      const z = Z[i * cols + j];
      if (z[0] <= z[1]) continue;
      for (const [di, dj] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
        const o = Z[(i + di) * cols + j + dj];
        if (i + di < 0 || i + di >= rows || j + dj < 0 || j + dj >= cols || !o || o[0] > o[1]) continue;
        z[0] = Math.min(z[0], o[0]);
        z[1] = Math.max(z[1], o[1]);
      }
    }
  const S = { n, b, R, Z, rows, cols, H, W };
  sh.userData.shape = S;
  return S;
}
/** (half the least thickness a shield's face is taken to have, m) */
const SKIN = 0.006;
/**
 * How far a point of a held item (the shield's frame) is in or through the shield, the item held at g (its grip, the
 * shield's frame): a point in the board, or past it on the side away from the hand where the item's line from the
 * grip to it goes through the board (not round its rim). The least way out: back to the hand's side (+z or -z, its
 * frame), or across to the nearest rim from where it goes through. 0: clear. Sets out (the way, the shield's frame).
 */
export function shieldDepth(S, q, g, out = null, face = false) {
  const { b, R, Z, rows, cols, H, W } = S;
  const row = (y) => Math.min(rows - 1, Math.max(0, Math.floor(((y - b.min.y) / H) * rows)));
  const cell = (x, y) => {
    if (y <= b.min.y || y >= b.max.y || x <= b.min.x || x >= b.max.x) return null;
    const i = row(y);
    if (!(x > R[i][0] && x < R[i][1])) return null;
    const j = Math.min(cols - 1, Math.max(0, Math.floor(((x - b.min.x) / W) * cols)));
    const z = Z[i * cols + j];
    return z[0] <= z[1] ? z : null;
  };
  const zq = cell(q.x, q.y);
  if (!zq) return 0;
  // (the hand's side: in front of the board or behind it, where it is; beside it, of its middle)
  const zm = (b.min.z + b.max.z) / 2;
  const zg = cell(g.x, g.y);
  const side = g.z >= (zg ? (zg[0] + zg[1]) / 2 : zm) ? 1 : -1;
  const d = side > 0 ? zq[1] - q.z : q.z - zq[0];
  if (d <= 0) return 0;
  // (where it goes through: the point itself in the board; past it on the far side, where its line from the grip
  // crosses the board, if it does: round the rim is clear)
  let cx = q.x, cy = q.y;
  if (side > 0 ? q.z < zq[0] : q.z > zq[1]) {
    const t = Math.abs(q.z - g.z) > 1e-6 ? (zm - g.z) / (q.z - g.z) : 0;
    cx = g.x + (q.x - g.x) * t;
    cy = g.y + (q.y - g.y) * t;
    if (t < 0 || t > 1 || !cell(cx, cy)) return 0;
  }
  // (the nearest rim from there: across its row, or up or down the rows to where the outline no longer has it)
  const i = row(cy);
  let e = cx - R[i][0], ex = -1, ey = 0;
  if (R[i][1] - cx < e) (e = R[i][1] - cx), (ex = 1);
  for (const dir of [1, -1]) {
    let k = i;
    while (k >= 0 && k < rows && cx > R[k][0] && cx < R[k][1]) k += dir;
    const edge = dir > 0 ? b.min.y + (H * k) / rows : b.min.y + (H * (k + 1)) / rows;
    const de = Math.abs(edge - cy);
    if (de < e) (e = de), (ex = 0), (ey = dir);
  }
  // (face: only out through the face the hand is on, as a blow stopped at the board is: not round its rim)
  if (e < d && !face) return out?.set(ex, ey, 0), e;
  out?.set(0, 0, side);
  return d;
}
/** How deep a point is in a capsule (0: not), out the way from its axis. */
function capsuleDepth(C, p, out) {
  const ab = _ab.subVectors(C.b, C.a);
  const t = Math.max(0, Math.min(1, _ap.subVectors(p, C.a).dot(ab) / (ab.lengthSq() || 1)));
  const c = _c.copy(C.a).addScaledVector(ab, t);
  const d = p.distanceTo(c);
  if (d >= C.r) return 0;
  out.subVectors(p, c);
  if (out.lengthSq() < 1e-10) out.set(0, 0, 1);
  out.normalize();
  return C.r - d;
}
const _ab = V(), _ap = V(), _c = V(), _n = V();

/** The hand's bend from the forearm's line and its twist about it (rad), from its bone's rotation against the forearm's. */
export function wristSwing(fig, s) {
  const H = fig.bones['hand' + s];
  const d = _d.copy(REST['hand' + s]).sub(REST['foreArm' + s]).normalize();
  const q = H.quaternion;
  const dd = _e.copy(d).applyQuaternion(q);
  const swing = Math.acos(Math.max(-1, Math.min(1, dd.dot(d))));
  // (the twist: what is left of the rotation once the swing is taken out)
  const qs = _q.setFromUnitVectors(d, dd);
  const qt = _q2.copy(qs).invert().multiply(q);
  const tw = 2 * Math.atan2(qt.x * d.x + qt.y * d.y + qt.z * d.z, qt.w);
  return { swing, twist: Math.abs(Math.atan2(Math.sin(tw), Math.cos(tw))) };
}
const _d = V(), _e = V(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

/** A wrist bent past its limit brought back within it (towards straight on the forearm, its twist kept). */
export function clampWrist(fig, s) {
  const { swing } = wristSwing(fig, s);
  if (swing <= WRISTS.swing) return;
  const H = fig.bones['hand' + s];
  const d = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize();
  const q = H.quaternion.clone();
  const dd = d.clone().applyQuaternion(q);
  // (the swing part taken back by the share over the limit: q = swing · twist)
  const sw = new THREE.Quaternion().setFromUnitVectors(d, dd);
  const tw = sw.clone().invert().multiply(q);
  const k = WRISTS.swing / swing;
  (fig.kitBent ??= []).push([H, q]);
  H.quaternion.copy(new THREE.Quaternion().slerp(sw, k).multiply(tw));
  H.updateMatrixWorld(true);
}
/** A bone turned by a world rotation R about its own origin (kept on kitBent to restore). */
function turnBone(fig, bone, R, keep = true) {
  if (keep) (fig.kitBent ??= []).push([bone, bone.quaternion.clone()]);
  const wq = bone.getWorldQuaternion(new THREE.Quaternion());
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(pq.multiply(R.clone().multiply(wq)));
  bone.updateMatrixWorld(true);
}

/** The items in his hands: [{ obj, s, follow }] (follow: the weapon bone's firearm, kept where it is on the hand). */
function heldItems(fig) {
  const B = fig.bones, K = fig.kitGear;
  const out = [];
  const inHand = (o) => o && o.parent && (o.parent === B.handR || o.parent === B.handL) && visibleUp(o);
  for (const o of new Set([fig.sword, K?.held?.offhand, K?.held?.tool, K?.held?.wand])) if (inHand(o)) out.push({ obj: o, s: o.parent === B.handL ? 'L' : 'R' });
  // the firearm on his weapon bone, held in his right hand alone (the left on the shield's grip): it goes with that hand
  const gun = fig.parts?.rifle;
  if (K?.shield && gun && gun.parent === B.weapon && visibleUp(gun) && fig.armed !== false && fig.weapon === 'primary') out.push({ obj: B.weapon, pts: gun, s: 'R', follow: true });
  return out;
}
const visibleUp = (o) => {
  for (let p = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

/** Switched off (the tests: what it was before), what he holds is left where the clip and the kit's pose put it. */
export const HELD_CLEAR = { on: true };
const TOL = 0.012, MARGIN = 0.01;
/**
 * With a shield on his left arm: his right hand moved out to his right (figure space, m) and the weapon in it leant
 * out that way (rad about his forward axis, within the wrist's limits), over the clip (made for both hands on a hilt).
 */
export const SHIELD_SIDE = { shift: [-0.15, 0, 0.04], lean: 0.25 };
function shieldSide(fig) {
  const B = fig.bones;
  const gq = fig.group.getWorldQuaternion(new THREE.Quaternion());
  const H = B.handR.getWorldPosition(V()).add(V(...SHIELD_SIDE.shift).applyQuaternion(gq));
  reachHand(fig, 'R', H);
  clampWrist(fig, 'R');
  const lim = Math.max(WRISTS.swing, wristSwing(fig, 'R').swing);
  const ax = V(0, 0, 1).applyQuaternion(gq);
  for (const k of [1, 0.5, 0.25]) {
    const q0 = B.handR.quaternion.clone();
    turnBone(fig, B.handR, new THREE.Quaternion().setFromAxisAngle(ax, SHIELD_SIDE.lean * k));
    if (wristSwing(fig, 'R').swing <= lim) break;
    B.handR.quaternion.copy(q0);
    B.handR.updateMatrixWorld(true);
    fig.kitBent.pop();
  }
}
/**
 * His held items out of his shield and his body (see the top). The bones turned on fig.kitBent; returns the deepest it
 * found before (m), for the tests.
 */
export function clearHeld(fig) {
  if (!HELD_CLEAR.on) return 0;
  readWrists();
  const B = fig.bones, K = fig.kitGear;
  // (a man with a shield: one a blow can meet; the pushes of the blows that met it, gone when they are over)
  if (K?.shield?.parent) BEARERS.add(fig);
  if (fig.loads?.length) fig.loads = fig.loads.filter((L) => !(L.until <= (fig.clock ?? 0)));
  const items = heldItems(fig);
  if (!items.length) return 0;
  fig.group.updateMatrixWorld(true);
  const sh = K?.shield && K.shield.parent ? K.shield : null;
  const S = sh ? shieldShape(sh) : null;
  // (his body and his shield do not move here: only the arms that hold things)
  const caps = bodyCapsules(fig);
  const Si = S ? sh.matrixWorld.clone().invert() : null;
  const Sq = S ? sh.getWorldQuaternion(new THREE.Quaternion()) : null;
  // (a long shaft by its grips first: its rig file's, gripShafts)
  gripShafts(fig, items);
  for (const it of items) {
    it.local = heldPoints(it.pts ?? it.obj);
    it.ptsObj = it.pts ?? it.obj;
    // (the other hand on it: where on it, to keep it there)
    const o = it.s === 'R' ? 'L' : 'R';
    const hp = B['hand' + o].getWorldPosition(V());
    const lp = hp.clone().applyMatrix4(it.ptsObj.matrixWorld.clone().invert());
    let near = Infinity;
    for (const p of it.local) near = Math.min(near, p.distanceTo(lp));
    it.other = !it.shaft?.off && near < 0.09 && !(o === 'L' && sh) && !items.some((x) => x.s === o) ? { s: o, at: lp } : null;
    if (it.follow) {
      it.rel = B['hand' + it.s].matrixWorld.clone().invert().multiply(it.obj.matrixWorld);
      (fig.kitBent ??= []).push([it.obj, it.obj.quaternion.clone(), it.obj.position.clone()]);
    }
  }
  // (with the shield on his left arm, the weapon hand held off to his right of where the clip has it for two hands,
  // its point leaning out to that side: the weapon beside the shield, not across it)
  // (not a shaft carried upright or on the march: that is at his side already)
  if (sh && items.some((it) => it.s === 'R' && (!it.shaft || it.shaft.mode === 'fight'))) {
    shieldSide(fig);
    for (const it of items) if (it.follow) setFollow(fig, it, false);
  }
  const p = V(), n = V(), sq = V(), hq = V();
  /** Its points in the shield or the body now: it.hits [point, way out, depth], it.deep the deepest. */
  const probe = (it) => {
    if (it.follow) setFollow(fig, it, false);
    const M = it.ptsObj.matrixWorld;
    if (S) hq.copy(B['hand' + it.s].getWorldPosition(V())).applyMatrix4(Si);
    it.hits = [];
    it.deep = 0;
    for (const l of it.local) {
      p.copy(l).applyMatrix4(M);
      let d = 0;
      if (S && it.s === 'R') {
        d = shieldDepth(S, sq.copy(p).applyMatrix4(Si), hq, n);
        if (d > 0) n.applyQuaternion(Sq);
      }
      if (!it.follow)
        for (const C of caps) {
          const dc = capsuleDepth(C, p, _n);
          if (dc > d) (d = dc), n.copy(_n);
        }
      if (d <= 0) continue;
      it.hits.push([p.clone(), n.clone(), d]);
      it.deep = Math.max(it.deep, d);
    }
    return it.deep;
  };
  let first = 0;
  for (const it of items) first = Math.max(first, probe(it));
  for (let iter = 0; iter < 16; iter++) {
    let wi = null;
    for (const it of items) if (it.deep > TOL && (!wi || it.deep > wi.deep)) wi = it;
    if (!wi) break;
    // turned about the wrist (as far as it goes), else the shoulder: about the axis all its points in the way push it
    // round (a blade between the knees: out from between them, not to and fro), by the angle of those tried that
    // leaves it least deep
    const s = wi.s;
    const hand = B['hand' + s], up = B['upperArm' + s];
    const lim = Math.max(WRISTS.swing, wristSwing(fig, s).swing);
    const d0 = wi.deep, hits = wi.hits;
    let moved = false;
    for (const bone of [hand, up]) {
      const piv = bone.getWorldPosition(V());
      // the ways to turn it: about the axis its points in the way push it round, and the one that moves the hand (or,
      // at the wrist, the middle of what is in the way) straight out along their mean way out
      const tq = V(), nm = V(), cm = V();
      for (const [hp, hn, hd] of hits) tq.add(hp.clone().sub(piv).cross(hn).multiplyScalar(hd)), nm.addScaledVector(hn, hd), cm.addScaledVector(hp, 1 / hits.length);
      const lever = bone === up ? hand.getWorldPosition(V()).sub(piv) : cm.sub(piv);
      const axes = [tq, lever.clone().cross(nm)].filter((x) => x.lengthSq() > 1e-12).map((x) => x.normalize());
      const q0 = bone.quaternion.clone();
      let best = null;
      for (const axis of axes) {
        let r = 0;
        for (const [hp, , hd] of hits) if (hd >= d0 - 1e-6) r = hp.clone().sub(piv).cross(axis).length();
        if (r < 0.03) continue;
        const a = Math.min(0.6, Math.atan2(d0 + MARGIN, r));
        for (const k of [1, 0.6, 0.3, 1.6]) {
          turnBone(fig, bone, new THREE.Quaternion().setFromAxisAngle(axis, a * k), false);
          const ok = bone !== hand || wristSwing(fig, s).swing <= lim;
          const d = ok ? probe(wi) : Infinity;
          if (d < d0 - 1e-3 && (!best || d < best.d)) best = { axis, a: a * k, d };
          bone.quaternion.copy(q0);
          bone.updateMatrixWorld(true);
        }
      }
      if (!best) continue;
      turnBone(fig, bone, new THREE.Quaternion().setFromAxisAngle(best.axis, best.a));
      moved = true;
      break;
    }
    probe(wi);
    if (!moved) break;
  }
  for (const it of items) {
    if (it.follow) setFollow(fig, it, false);
    if (it.other) reachHand(fig, it.other.s, it.other.at.clone().applyMatrix4(it.ptsObj.matrixWorld));
    // (a shaft's other hand back on it at its grip)
    if (it.shaft?.off) offHand(fig, it.obj, it.shaft.o, it.shaft.off, it.shaft.across);
  }
  // (a hand the turns above left twisted past its limit: the forearm rolled under it, the hand where it is)
  for (const s of new Set(items.flatMap((it) => [it.s, it.other?.s, it.shaft?.off && it.shaft.o].filter(Boolean)))) rollForearm(fig, s);
  // (and a swing that meets another man's shield stopped at it, with a hit)
  stopAtShields(fig, items);
  return first;
}

/* ---------------------------------------------------------------- a swing stopped at another man's shield */

/** The men with a shield (registered by clearHeld each frame; a man whose shield is gone dropped when looked at). */
const BEARERS = new Set();
/**
 * on: the stop (the tests switch it off to see what it fixes); events: the hits' events since the host last took them
 * (drained by it: the impact and shieldBlock events sim/simulation.js emits for a blow on a shield); onHit(hit): called
 * at each new hit; reach: how far off another man's shield is looked at (m); gap: a new hit after so long off it (s);
 * squeeze: the blow's impulse spread over this long on the hands (s); keep: how long the push lasts (s).
 */
export const SHIELD_STOP = { on: true, events: [], onHit: null, reach: 3, gap: 0.25, squeeze: 0.02, keep: 0.12 };
const rootOf = (o) => {
  while (o.parent) o = o.parent;
  return o;
};
/** The blade's name for its sound and its weight (audio/blades.js BLADES; a haft or a shaft as the longsword's). */
const bladeName = (k) => (k === 'katana' || k === 'wakizashi' ? 'katana' : k === 'dagger' ? 'knife' : 'longsword');
/**
 * Each item in his hands in a fight (gripMode 'fight': the guard, a cut, a thrust) kept out of every other man's shield
 * near him: stopped at its face (see the top). → the deepest it was before (m), 0 when none was met.
 */
export function stopAtShields(fig, items = heldItems(fig)) {
  if (!SHIELD_STOP.on || !items.length || gripMode(fig) !== 'fight') return 0;
  const B = fig.bones;
  const root = rootOf(fig.group);
  if (root === fig.group) return 0;
  const me = fig.group.getWorldPosition(V());
  const shields = [];
  for (const o of BEARERS) {
    const sh = o.kitGear?.shield;
    if (!sh?.parent) {
      BEARERS.delete(o);
      continue;
    }
    if (o === fig || !visibleUp(sh) || rootOf(o.group) !== root) continue;
    if (o.group.getWorldPosition(V()).distanceTo(me) > SHIELD_STOP.reach) continue;
    const S = shieldShape(sh);
    if (S) shields.push({ o, sh, S, Si: sh.matrixWorld.clone().invert(), Sq: sh.getWorldQuaternion(new THREE.Quaternion()) });
  }
  if (!shields.length) return 0;
  let first = 0;
  const p = V(), q = V(), n = V();
  for (const it of items) {
    if (it.follow) continue;
    const hand = B['hand' + it.s];
    const local = heldPoints(it.obj);
    // (its tip, the point furthest from the fist, where it is as the clip has it: its speed from the last frame's)
    const U = it.obj.userData;
    U.tipL ??= local.reduce((a, l) => (l.lengthSq() > a.lengthSq() ? l : a), V());
    const tip = U.tipL.clone().applyMatrix4(it.obj.matrixWorld);
    const prev = U.lastTip;
    U.lastTip = { p: tip, t: fig.clock ?? 0 };
    /** The points past a shield's face: [[point, way out (world), depth, shield]], the deepest. */
    const probe = () => {
      const hits = [];
      let deep = 0;
      const M = it.obj.matrixWorld;
      for (const Z of shields) {
        const g = hand.getWorldPosition(V()).applyMatrix4(Z.Si);
        for (const l of local) {
          p.copy(l).applyMatrix4(M);
          const d = shieldDepth(Z.S, q.copy(p).applyMatrix4(Z.Si), g, n, true);
          if (d <= 0) continue;
          hits.push([p.clone(), n.clone().applyQuaternion(Z.Sq), d, Z]);
          deep = Math.max(deep, d);
        }
      }
      return { hits, deep };
    };
    let P0 = probe();
    if (P0.deep <= TOL) continue;
    first = Math.max(first, P0.deep);
    const at = P0.hits.reduce((a, h) => (h[2] > a[2] ? h : a));
    // his arm turned back until it is at the face: the shoulder, else the elbow, else the wrist (each as far as it helps)
    let P = P0;
    for (let iter = 0; iter < 20 && P.deep > TOL; iter++) {
      let moved = false;
      for (const bone of [B['upperArm' + it.s], B['foreArm' + it.s], hand]) {
        const piv = bone.getWorldPosition(V());
        const tq = V();
        let far = 0;
        for (const [hp, hn, hd] of P.hits) {
          tq.add(hp.clone().sub(piv).cross(hn).multiplyScalar(hd));
          far = Math.max(far, hp.distanceTo(piv));
        }
        if (tq.lengthSq() < 1e-12 || far < 0.05) continue;
        const axis = tq.normalize();
        const a0 = Math.min(0.5, Math.atan2(P.deep + MARGIN, far));
        const q0 = bone.quaternion.clone();
        let best = null;
        for (const k of [1, 1.6, 0.6, 2.5, 4]) {
          turnBone(fig, bone, new THREE.Quaternion().setFromAxisAngle(axis, a0 * k), false);
          const ok = bone !== hand || wristSwing(fig, it.s).swing <= Math.max(WRISTS.swing, 1e-3);
          const d = ok ? probe().deep : Infinity;
          if (d < P.deep - 1e-3 && (!best || d < best.d)) best = { a: a0 * k, d };
          bone.quaternion.copy(q0);
          bone.updateMatrixWorld(true);
        }
        if (!best) continue;
        turnBone(fig, bone, new THREE.Quaternion().setFromAxisAngle(axis, best.a));
        moved = true;
        break;
      }
      P = probe();
      if (!moved) break;
    }
    shieldHit(fig, it, at, prev, tip);
  }
  return first;
}
/** The hit registered (see the top): once a meeting (a new one after SHIELD_STOP.gap s off that shield). */
function shieldHit(fig, it, [pt, nOut, depth, Z], prev, tip) {
  const t = fig.clock ?? 0;
  const C = fig.shieldContact;
  const fresh = !C || C.on !== Z.o || t - C.t > SHIELD_STOP.gap;
  fig.shieldContact = { on: Z.o, t };
  if (!fresh) return null;
  const kind = it.obj.userData.kind ?? it.obj.userData.wand ?? 'sword';
  const move = /thrust|stab/i.test(fig.shown ?? '') ? 'thrust' : 'cut';
  // (its speed: the point's since the last frame, else the blade's at a full swing)
  const dt = prev ? t - prev.t : 0;
  const v = dt > 1e-3 && dt < 0.2 ? prev.p.distanceTo(tip) / dt : null;
  const blow = bladeHit({ blade: bladeName(kind), target: 'shield', move, speed: v ?? edgeSpeed(bladeName(kind), move) * 0.8 });
  const F = (blow.mass * blow.speed) / SHIELD_STOP.squeeze;
  const pos = pt.toArray();
  const hit = { from: fig, on: Z.o, shield: Z.o.kitGear.shield.userData.kind ?? 'shield', weapon: kind, move, at: pos, n: nOut.toArray(), depth, speed: blow.speed, energy: blow.energy, F, time: t };
  const B2 = Z.o;
  (B2.shieldHits ??= []).push(hit);
  if (B2.shieldHits.length > 8) B2.shieldHits.shift();
  // (the forces: the blow on his shield hand, into the board; its answer on the striker's hand, back out of it)
  const into = nOut.clone().multiplyScalar(-F).toArray();
  (B2.loads ??= []).push({ bone: 'handL', F: into, at: pos, kind: 'shieldHit', label: 'a blow on his shield', area: 0.02, until: (B2.clock ?? t) + SHIELD_STOP.keep });
  (fig.loads ??= []).push({ bone: 'hand' + it.s, F: nOut.clone().multiplyScalar(F).toArray(), at: pos, kind: 'shieldHit', label: 'his blow stopped at a shield', area: 0.01, until: t + SHIELD_STOP.keep });
  SHIELD_STOP.events.push({ type: 'impact', pos, ...blow, time: t, kind: 'block', target: 'shield' }, { type: 'shieldBlock', pos, time: t, name: hit.shield });
  if (SHIELD_STOP.events.length > 64) SHIELD_STOP.events.splice(0, SHIELD_STOP.events.length - 64);
  SHIELD_STOP.onHit?.(hit);
  return hit;
}

/** The firearm back on the hand that holds it (where it was on it). */
function setFollow(fig, it, keep = true) {
  const bone = it.obj;
  if (keep) (fig.kitBent ??= []).push([bone, bone.quaternion.clone(), bone.position.clone()]);
  const W = fig.bones['hand' + it.s].matrixWorld.clone().multiply(it.rel);
  const L = bone.parent.matrixWorld.clone().invert().multiply(W);
  L.decompose(bone.position, bone.quaternion, _sc);
  bone.updateMatrixWorld(true);
}
const _sc = V();

/** A hand's wrist to a world point: the arm's two bones (the elbow out and down), its own rotation kept in the world. */
export function reachHand(fig, s, T, poleW = null) {
  const B = fig.bones;
  const up = B['upperArm' + s], fore = B['foreArm' + s], hand = B['hand' + s];
  const hw = hand.getWorldQuaternion(new THREE.Quaternion());
  const S = up.getWorldPosition(V()), E = fore.getWorldPosition(V()), W = hand.getWorldPosition(V());
  const a = S.distanceTo(E), b = E.distanceTo(W);
  const d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, S.distanceTo(T)));
  const dir = T.clone().sub(S).normalize();
  // (the elbow: towards poleW, else where it is now, else out and down)
  const pole = poleW ? poleW.clone() : E.clone().sub(S);
  pole.sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (pole.lengthSq() < 1e-6) pole.set(s === 'L' ? 1 : -1, -1, 0).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion()));
  pole.normalize();
  const c = Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d)));
  const E1 = S.clone().addScaledVector(dir, c * a).addScaledVector(pole, Math.sqrt(1 - c * c) * a);
  aimTo(fig, up, E.clone().sub(S), E1.clone().sub(S));
  const E2 = fore.getWorldPosition(V()), W2 = hand.getWorldPosition(V());
  aimTo(fig, fore, W2.sub(E2), T.clone().sub(E2));
  // (the hand as it was in the world)
  (fig.kitBent ??= []).push([hand, hand.quaternion.clone()]);
  const pq = hand.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  hand.quaternion.copy(pq.multiply(hw));
  hand.updateMatrixWorld(true);
}
function aimTo(fig, bone, from, to) {
  turnBone(fig, bone, new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize()));
}

/* ---------------------------------------------------------------- grips from the weapon's rig file */

/**
 * A long shaft's grips (FEAT-271: "the agents with staff or fire weapons hold them weird"), its rig file's tuning
 * group 'grip' (polearms.rig.json: the spear, the banner spear, the pike, the halberd, the goedendag, the staff; and
 * the tools held in the hand, tools.rig.json: the pickaxe, the torch, FEAT-313):
 *   main          where along it the main hand closes, from its origin (m, up its length)
 *   off           where the other hand closes when he fights with it, from the main hand along it (m; −: below)
 *   stand*        standing (not fighting, not on the march): the main hand (figure space), the shaft upright, its top
 *                 leant forward (standLean, rad), the other hand standOff along it from the main (0: his own)
 *   march*        on the march: the main hand at his side, the shaft pitched forward from upright (marchPitch, rad),
 *                 the rest of it under his forearm; the other hand his own
 * null: a weapon without grips (held as the clip has it).
 */
const GRIP_RIGS = { spear: 'polearms#spear', bannerSpear: 'polearms#bannerSpear', pike: 'polearms#pike', halberd: 'polearms#halberd', goedendag: 'polearms#goedendag', staff: 'polearms#staff', pickaxe: 'tools#pickaxe', torch: 'tools#torch' };
const GRIPS = new Map();
export function gripSpec(kind) {
  const ref = GRIP_RIGS[kind];
  if (!ref) return null;
  if (!GRIPS.has(kind)) {
    const T = tuned(ref, {}, { group: 'grip' });
    GRIPS.set(kind, Number.isFinite(T.main) ? T : null);
  }
  return GRIPS.get(kind);
}
/** The mode a clip holds a shaft in: 'fight' (the guard, the cuts and thrusts), 'march' (walking, running) or 'stand'. */
export function gripMode(fig) {
  const n = fig.shown ?? '';
  if (/^(sword|cut|thrust|parry|stab|block|spear)/.test(n) || /^sword/.test(fig.clipName?.(n) ?? '') && !/^(idle|walk|run)/.test(n)) return 'fight';
  if (/^(walk|run|sprint|jog)/.test(n)) return 'march';
  return 'stand';
}
/** Whether a hand has nothing of its own to hold (no shield, second weapon, tool, crutch; not a dead arm). */
function handFree(fig, s, items) {
  const K = fig.kitGear;
  if (items.some((it) => it.s === s)) return false;
  if (s === 'L' && K?.shield) return false;
  if (K?.crutch?.side === s) return false;
  if (K?.limbs?.['arm' + s] === 'paralysed') return false;
  return true;
}
const UP = V(0, 1, 0);
/** How far from his shoulder a hand closes round a shaft (m: the arm's two bones and the grip's way in the fist). */
const REACH = 0.62;
/** How much the elbow's choice weighs its way out (towards the pole) and staying near where it was, against the forearm square to the shaft. */
const POLE_K = 0.15, NEAR_K = 0.1;
/** A standing man's shoulder height (figure space, the idle clip): the shaft's carry heights are for it. */
const STAND_SHOULDER = 1.34;
/**
 * Each long shaft in his hands held by its grips (see gripSpec): slid in the fist to its main grip; standing, upright
 * beside him; on the march, pitched forward under his forearm; fighting, as the clip has it; the other hand, free,
 * closed round it at its other grip, its thumb along it. The wrists within their limits. Returns [{ obj, s, spec,
 * mode, off }] (off: the other hand's point on it, its frame; null: one hand), for the tests.
 */
export function gripShafts(fig, items = heldItems(fig)) {
  const B = fig.bones;
  const out = [];
  const gq = fig.group.getWorldQuaternion(new THREE.Quaternion());
  for (const it of items) {
    if (it.follow) continue;
    const kind = it.obj.userData.kind ?? it.obj.userData.wand;
    const G = gripSpec(kind);
    if (!G) continue;
    const s = it.s, o = s === 'R' ? 'L' : 'R';
    const hand = B['hand' + s];
    // (slid in the fist to its main grip: the item's own way up, in the hand's frame)
    const U = it.obj.userData;
    // (and across the fist, not on along the forearm as a knife's blade: grip.across)
    const F = shaftGrip(fig, s, G.across);
    U.gripBase = F.p;
    it.obj.quaternion.copy(F.q);
    it.obj.position.copy(F.p).addScaledVector(V(0, 1, 0).applyQuaternion(F.q), -G.main);
    it.obj.updateMatrixWorld(true);
    const mode = gripMode(fig);
    // (figure space: +x his left)
    const mx = s === 'L' ? 1 : -1;
    if (mode !== 'fight') {
      // the main hand where it is held, the shaft turned to its way (the hand turned so, as far as the wrist goes)
      const st = mode === 'stand';
      const at = V(mx * G[st ? 'standX' : 'marchX'], G[st ? 'standY' : 'marchY'], G[st ? 'standZ' : 'marchZ']);
      // (its heights are a standing man's: crouched, as far lower as his shoulder is)
      at.y += Math.min(0, fig.group.worldToLocal(B['upperArm' + s].getWorldPosition(V())).y - STAND_SHOULDER);
      const ang = st ? G.standLean : G.marchPitch;
      const way = V(0, Math.cos(ang), Math.sin(ang)).applyQuaternion(gq);
      const T = at.applyQuaternion(gq).add(fig.group.getWorldPosition(V()));
      // (the elbow back and out, down)
      const pole = V(mx * 0.6, -1, st ? -0.6 : -0.2).applyQuaternion(gq);
      holdAt(fig, s, { p: U.gripBase, q: it.obj.quaternion }, T, way, pole);
    } else {
      // fighting: the shaft on the clip's line (made for a hilt in both hands before him) moved out to the main hand's
      // side (fightX); the other hand where the clip has the hilt, the main hand off along the shaft from it (the
      // hands spread), the shaft slid along its line until both hands reach it
      const C = U.gripBase.clone().applyMatrix4(hand.matrixWorld).add(V(mx * G.fightX, 0, 0).applyQuaternion(gq));
      const D = V(0, 1, 0).applyQuaternion(it.obj.getWorldQuaternion(new THREE.Quaternion()));
      const free = handFree(fig, o, items);
      const spread = free ? G.off : 0;
      const So = B['upperArm' + o].getWorldPosition(V()), Sm = B['upperArm' + s].getWorldPosition(V());
      // (and, where sliding is not enough (a thrust at full stretch), drawn in towards his chest: it reaches less far)
      const mid = So.clone().add(Sm).multiplyScalar(0.5);
      const at = (j, k) => C.clone().lerp(mid, j).addScaledVector(D, k);
      const over = (j, k) => Math.max(free ? So.distanceTo(at(j, k)) - REACH : 0, Sm.distanceTo(at(j, k - spread)) - REACH, 0) + 0.02 * (j + Math.abs(k));
      let J = 0, k = 0;
      for (const j of [0, 0.05, 0.1, 0.15, 0.2, 0.3]) for (const t of [0, -0.05, -0.1, -0.15, -0.2, -0.3, -0.4, 0.05, 0.1, 0.2]) if (over(j, t) < over(J, k) - 1e-4) (J = j), (k = t);
      const T = at(J, k - spread);
      holdAt(fig, s, { p: U.gripBase, q: it.obj.quaternion }, T, D, V(mx * 0.8, -1, -0.3).applyQuaternion(gq));
    }
    const free = handFree(fig, o, items);
    const offAt = mode === 'fight' ? G.off : mode === 'stand' ? G.standOff : 0;
    const off = free && offAt ? V(0, G.main + offAt, 0) : null;
    if (off) offHand(fig, it.obj, o, off, G.across);
    it.shaft = { o, off, across: G.across, mode };
    out.push({ obj: it.obj, s, spec: G, mode, off });
  }
  return out;
}
/** The other hand closed round the shaft at its point on it (off, the item's frame), either way along it. */
export function offHand(fig, obj, o, off, across) {
  const gq = fig.group.getWorldQuaternion(new THREE.Quaternion());
  const P = off.clone().applyMatrix4(obj.matrixWorld);
  const way = V(0, 1, 0).applyQuaternion(obj.getWorldQuaternion(new THREE.Quaternion()));
  holdAt(fig, o, shaftGrip(fig, o, across), P, way, V((o === 'L' ? 1 : -1) * 0.8, -1, -0.3).applyQuaternion(gq), true);
}
/**
 * A hand closed round a shaft at a point P (world), the shaft along `way` (either way along it when `either`: the other
 * hand's thumb towards the head or the butt, whichever turns the wrist less): the elbow put where the forearm lies
 * square to the shaft (a fist holds a shaft across it), down and out of the body, near where it was; the hand straight
 * on the forearm and turned about it (within the twist's limit) to lay the grip's axis (F, the grip's frame in the
 * hand: { p, q }) along the shaft, what is left bent at the wrist within its limit; the grip at P.
 */
function holdAt(fig, s, F, P, way, pole, either = false) {
  const B = fig.bones;
  const up = B['upperArm' + s], fore = B['foreArm' + s], hand = B['hand' + s];
  const w = way.clone().normalize();
  const d = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize();
  const a = V(0, 1, 0).applyQuaternion(F.q);
  (fig.kitBent ??= []).push([up, up.quaternion.clone()], [fore, fore.quaternion.clone()], [hand, hand.quaternion.clone()]);
  let W = P.clone().sub(F.p.clone().applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion())));
  for (let k = 0; k < 3; k++) {
    armTo(fig, s, W, w, pole);
    // the hand straight on the forearm, turned about it to lay the grip's axis along the shaft
    const fq = fore.getWorldQuaternion(new THREE.Quaternion());
    const wl = w.clone().applyQuaternion(fq.clone().invert());
    const aP = a.clone().addScaledVector(d, -a.dot(d)), wP = wl.clone().addScaledVector(d, -wl.dot(d));
    let th = Math.atan2(aP.clone().cross(wP).dot(d), aP.dot(wP));
    if (either) {
      const th2 = Math.atan2(aP.clone().cross(wP.clone().negate()).dot(d), -aP.dot(wP));
      if (Math.abs(th2) < Math.abs(th)) th = th2;
    }
    const sgn = either && Math.abs(th) > Math.PI / 2 ? -1 : 1;
    th = Math.max(-WRISTS.twist, Math.min(WRISTS.twist, th));
    hand.quaternion.setFromAxisAngle(d, th);
    hand.updateMatrixWorld(true);
    // (what is left: bent at the wrist, within its limit)
    const hq = hand.getWorldQuaternion(new THREE.Quaternion());
    const ax = a.clone().applyQuaternion(hq);
    const tgt = either && ax.dot(w) < 0 ? w.clone().negate() : w;
    void sgn;
    const bend = new THREE.Quaternion().setFromUnitVectors(ax, tgt);
    for (let t = 1, i = 0; i < 8; i++, t *= 0.7) {
      setWorldQ(hand, new THREE.Quaternion().slerp(bend, t).multiply(hq));
      if (wristSwing(fig, s).swing <= WRISTS.swing) break;
      if (i === 7) setWorldQ(hand, hq);
    }
    W = P.clone().sub(F.p.clone().applyQuaternion(hand.getWorldQuaternion(new THREE.Quaternion())));
  }
  // (the arm to the last wrist, the hand as it is turned in the world)
  const hw = hand.getWorldQuaternion(new THREE.Quaternion());
  armTo(fig, s, W, w, pole);
  setWorldQ(hand, hw);
  rollForearm(fig, s);
  clampWrist(fig, s);
}
/**
 * A hand bent at the wrist past its limit by its clip (the left hand under a rifle's fore-end, aiming: the clip's
 * elbow out and down, the hand turned to the gun) eased: the elbow moved round the circle it can be on (shoulder and
 * wrist where they are) to where the forearm runs most nearly as the hand points, not up past his shoulder; the hand
 * as it is in the world (on its grip), what is left twisted taken by the forearm (rollForearm). For a firearm in
 * his hands (rig.js update, after the kit's pose).
 */
export function easeWrists(fig) {
  const B = fig.bones;
  if (!B) return;
  readWrists();
  fig.group.updateMatrixWorld(true);
  for (const s of ['R', 'L']) {
    if (wristSwing(fig, s).swing <= WRISTS.swing) continue;
    const up = B['upperArm' + s], fore = B['foreArm' + s], hand = B['hand' + s];
    (fig.kitBent ??= []).push([up, up.quaternion.clone()], [fore, fore.quaternion.clone()], [hand, hand.quaternion.clone()]);
    const S = up.getWorldPosition(V()), E = fore.getWorldPosition(V()), H = hand.getWorldPosition(V());
    const hw = hand.getWorldQuaternion(new THREE.Quaternion());
    const hd = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize().applyQuaternion(hw);
    const a = S.distanceTo(E), dist = S.distanceTo(H);
    const dir = H.clone().sub(S).normalize();
    const c = (a * a + dist * dist - E.distanceToSquared(H)) / (2 * a * dist);
    const C = S.clone().addScaledVector(dir, c * a), rho = Math.sqrt(Math.max(0, 1 - c * c)) * a;
    const u = (Math.abs(dir.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).cross(dir).normalize(), v = dir.clone().cross(u);
    const down = V(0, -1, 0).applyQuaternion(fig.group.getWorldQuaternion(new THREE.Quaternion()));
    let best = null;
    for (let i = 0; i < 36; i++) {
      const t = (i / 36) * Math.PI * 2;
      const El = C.clone().addScaledVector(u, Math.cos(t) * rho).addScaledVector(v, Math.sin(t) * rho);
      const sw = Math.acos(Math.max(-1, Math.min(1, H.clone().sub(El).normalize().dot(hd))));
      // (an elbow up above the line from shoulder to wrist is no way to hold a gun)
      const score = Math.max(sw, WRISTS.swing * 0.8) + 0.5 * Math.max(0, -El.clone().sub(C).normalize().dot(down)) + 0.05 * El.distanceTo(E);
      if (!best || score < best.score) best = { score, El };
    }
    aimTo(fig, up, E.clone().sub(S), best.El.clone().sub(S));
    const E2 = fore.getWorldPosition(V());
    aimTo(fig, fore, hand.getWorldPosition(V()).sub(E2), H.clone().sub(E2));
    setWorldQ(hand, hw);
    rollForearm(fig, s);
  }
}
/**
 * A hand twisted past its limit on the forearm (the arm turned under it by the last reach): the forearm rolled about
 * its own line by what is over (the hand stays as it is in the world), what is still over taken off the hand.
 */
function rollForearm(fig, s) {
  const fore = fig.bones['foreArm' + s], hand = fig.bones['hand' + s];
  const d = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize();
  const q = hand.quaternion.clone();
  const sw = new THREE.Quaternion().setFromUnitVectors(d, d.clone().applyQuaternion(q));
  const qt = sw.clone().invert().multiply(q);
  let tw = 2 * Math.atan2(qt.x * d.x + qt.y * d.y + qt.z * d.z, qt.w);
  tw = Math.atan2(Math.sin(tw), Math.cos(tw));
  const over = Math.abs(tw) - WRISTS.twist;
  if (over <= 0) return;
  const hw = hand.getWorldQuaternion(new THREE.Quaternion());
  const ax = d.clone().applyQuaternion(fore.getWorldQuaternion(new THREE.Quaternion()));
  turnBone(fig, fore, new THREE.Quaternion().setFromAxisAngle(ax, Math.sign(tw) * Math.min(over + 0.02, 0.8)));
  setWorldQ(hand, hw);
  const left = wristSwing(fig, s).twist - WRISTS.twist;
  if (left > 0) {
    const q2 = hand.quaternion.clone();
    const sw2 = new THREE.Quaternion().setFromUnitVectors(d, d.clone().applyQuaternion(q2));
    const t2 = sw2.clone().invert().multiply(q2);
    let a2 = 2 * Math.atan2(t2.x * d.x + t2.y * d.y + t2.z * d.z, t2.w);
    a2 = Math.atan2(Math.sin(a2), Math.cos(a2));
    hand.quaternion.copy(sw2.multiply(new THREE.Quaternion().setFromAxisAngle(d, Math.sign(a2) * WRISTS.twist)));
    hand.updateMatrixWorld(true);
  }
}
/**
 * The arm's two bones to a wrist point W (world): the elbow on the circle it can be on, where the forearm is most
 * nearly square to the shaft (along `way`), out and down (towards pole), and near where it was.
 */
function armTo(fig, s, W, way, pole) {
  const B = fig.bones;
  const up = B['upperArm' + s], fore = B['foreArm' + s], hand = B['hand' + s];
  const S = up.getWorldPosition(V()), E = fore.getWorldPosition(V()), H = hand.getWorldPosition(V());
  const a = S.distanceTo(E), b = E.distanceTo(H);
  const dist = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, S.distanceTo(W)));
  const dir = W.clone().sub(S).normalize();
  const Wt = S.clone().addScaledVector(dir, dist);
  const c = (a * a + dist * dist - b * b) / (2 * a * dist);
  const C = S.clone().addScaledVector(dir, c * a), rho = Math.sqrt(Math.max(0, 1 - c * c)) * a;
  const u = (Math.abs(dir.y) < 0.9 ? V(0, 1, 0) : V(1, 0, 0)).cross(dir).normalize(), v = dir.clone().cross(u);
  const pl = pole.clone().normalize();
  let best = null;
  for (let i = 0; i < 24; i++) {
    const t = (i / 24) * Math.PI * 2;
    const El = C.clone().addScaledVector(u, Math.cos(t) * rho).addScaledVector(v, Math.sin(t) * rho);
    const f = Wt.clone().sub(El).normalize();
    const out = El.clone().sub(C).normalize();
    const score = Math.abs(f.dot(way)) + POLE_K * (1 - out.dot(pl)) + NEAR_K * El.distanceTo(E);
    if (!best || score < best.score) best = { score, El };
  }
  aimTo(fig, up, E.clone().sub(S), best.El.clone().sub(S));
  const E2 = fore.getWorldPosition(V()), H2 = hand.getWorldPosition(V());
  aimTo(fig, fore, H2.sub(E2), Wt.clone().sub(E2));
}

/** The grip frame of a hand (operator/rig.js knifeHand; the left hand's its mirror): { p, q } in the hand's frame. */
function handGrip(fig, s) {
  const T = fig.A?.knifeHand;
  if (!T) return { p: V(), q: new THREE.Quaternion() };
  if (s === 'R') return { p: T.p.clone(), q: T.q.clone() };
  const M = new THREE.Matrix4().makeRotationFromQuaternion(T.q);
  const x = V(), y = V(), z = V();
  M.extractBasis(x, y, z);
  const mx = (v) => V(-v.x, v.y, v.z);
  const E = mx(x), Bv = mx(y);
  return { p: mx(T.p), q: new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(E, Bv, E.clone().cross(Bv))) };
}
/**
 * A shaft's frame in a fist: the knife's grip (handGrip) turned so the shaft lies `across` (rad) from the forearm's
 * line, towards the thumb's side (π/2: square across the fist), round the same point.
 */
export function shaftGrip(fig, s, across = Math.PI / 2) {
  const F = handGrip(fig, s);
  const d = REST['hand' + s].clone().sub(REST['foreArm' + s]).normalize();
  const a = V(0, 1, 0).applyQuaternion(F.q);
  const ap = a.clone().addScaledVector(d, -a.dot(d)).normalize();
  const t = d.clone().multiplyScalar(Math.cos(across)).addScaledVector(ap, Math.sin(across));
  return { p: F.p, q: new THREE.Quaternion().setFromUnitVectors(a, t).multiply(F.q) };
}
function setWorldQ(bone, q) {
  const pq = bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
  bone.quaternion.copy(pq.multiply(q));
  bone.updateMatrixWorld(true);
}
