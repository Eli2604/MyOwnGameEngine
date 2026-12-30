/**
 * The head jewellery library on a figure (FEAT-368, WP-JEWEL; sim/headJewellery.js its models and points): each model's 📦
 * object (kit/jewellery/<id>, operator/wornObjects.js wornParts: its parts in its point's frame) hung at each of its points on
 * his head's frame (operator/rig.js headFrame: the head-local frame of sim/headJewellery.js), its metal parts in his metal:
 *  - on the ICT head (every figure's default, operator/ictHead.js): each point snapped to his own head's skin at rest (the
 *    vertex nearest the point's place for his identity: an older face's lobe, a woman's nose), and following that vertex as
 *    his face moves (followHeadJewels: a lip ring with the lip, a nose stud with the nostril);
 *  - on the sculpted head: at the point's sculpted place.
 * Drawn at the close rung only with the rest of his jewellery (operator/kitGear.js wearJewellery: fig.jewels), none casting a
 * shadow.
 *
 *   headJewelParts(entry, metal, head) → [{ bone: 'headFrame', mesh, object }] (.objects: the object asked for; its parts not
 *                                    read yet: none, wearJewellery dresses him again when they come). entry: 'id' or
 *                                    'id:metal'; metal: his looks' (null: the model's own); head: { model 'ict' | 'sculpted',
 *                                    H (head-local at rest), n (its skin's vertices) }
 *   followHeadJewels(fig)          his ICT head's moved skin (its own copy) under each piece that follows it → whether any moved
 *   layerOf(entry, kind, point, bone, mesh) the userData.layer a necklace's, bracelet's or arm band's mesh carries (FEAT-368,
 *                                  WP-JEWEL3: worn over or under his clothes; its frame, its place as made), or null
 *   clothUnder(fig)                his garments' drapes an over piece lies on: [{ pos (bind space), half (m) }]
 *   overLift(meshes, Ly, cloth)    one piece's meshes (an entry at a point) laid on that cloth: widened about its axis
 *                                  (sim/headJewellery.js liftOver) → { s, d, h, far, n }
 */
import * as THREE from 'three';
import { mat } from '../render/materials.js';
import { wornParts } from './wornObjects.js';
import { SC } from './sculpt.js';
import { JEWEL_MODELS, JEWEL_POINTS, JEWEL_METALS, BODY_POINTS, HEAD_JEWELLERY, JEWEL_LAYERS, hasLayer, jewelEntry, entryPoints, jewelObjectId, pointFrame, snapPoint, jewelProfile, liftOver } from '../sim/headJewellery.js';
import { CLOTH_MATERIALS } from '../sim/clothPattern.js';
import { REST } from './rig.js';
import { rigFile } from '../rig/rigFiles.js';
import { prepared } from '../rig/rigDetail.js';
import { HAIR_ACC, HAIR_POINTS, bandFrame, patchFrame, bandFit, conformBand } from '../sim/hairAccessories.js';
import { ictSkull } from './hairStrands.js';

const BPR = HEAD_JEWELLERY.bodyPoints;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const nrm = (v) => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const crs = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
/** A frame from its z and a rough y (made square). */
const frameOf = (at, z, up) => {
  z = nrm(z);
  const d = up[0] * z[0] + up[1] * z[1] + up[2] * z[2];
  const y = nrm([up[0] - d * z[0], up[1] - d * z[1], up[2] - d * z[2]]);
  return { at, x: crs(y, z), y, z };
};
/**
 * A body point's place (FEAT-368, the user's addition; the figure's bind space): { bone, at, x, y, z, scale, digit (a finger's
 * joint bone the ring follows) } or null. The neck's two from the rules; a wrist and an upper arm along the limb's bone; a
 * finger's segment from the human rig file's digit joints (its middle, z along it, y the back of the hand; scale: the
 * finger's radius over the size the rings are baked at).
 */
export function bodyPointFrame(name) {
  if (name === 'neck' || name === 'throat') {
    const P = BPR[name];
    return { bone: P.bone, ...frameOf(P.at, P.out, P.up), scale: 1 };
  }
  const B = BODY_POINTS[name];
  if (!B) return null;
  const s = name.match(/([LR])\d?$/)?.[1];
  for (const [k, L] of Object.entries(BPR.limbs)) {
    if (name !== k + s) continue;
    const a = REST[L.bone + s].toArray(), b = REST[L.to + s].toArray();
    const at = a.map((v, i) => v + (b[i] - v) * L.t);
    return { bone: L.bone + s, ...frameOf(at, sub(b, a), [0, 1, 0]), scale: 1 };
  }
  if (!B.digit) return null;
  const R = rigFile('human')?.rigs?.human;
  const N = R ? prepared(R) : null, d = N?.digits?.[B.digit];
  if (!d) return null;
  const k = B.segment - 1, j = d.joints[k], nx = d.joints[k + 1]?.at ?? d.tip;
  const at = j.at.map((v, i) => (v + nx[i]) / 2);
  // (the back of the hand: square to the knuckles' line and the hand, away from the thumb's tip)
  const H = REST['hand' + s].toArray(), D = N.digits;
  const k1 = D['index' + s]?.joints[0].at, k5 = D['little' + s]?.joints[0].at, th = D['thumb' + s]?.tip;
  let back = k1 && k5 ? nrm(crs(sub(k5, k1), sub(H, k1))) : [0, 1, 0];
  if (th && back[0] * (th[0] - k1[0]) + back[1] * (th[1] - k1[1]) + back[2] * (th[2] - k1[2]) > 0) back = back.map((v) => -v);
  return { bone: 'hand' + s, ...frameOf(at, sub(nx, j.at), back), scale: j.r / BPR.fingerRadius, digit: j.name, digitAt: j.at };
}
const _b = new THREE.Matrix4(), _t = new THREE.Matrix4();

const _m = new THREE.Matrix4();
/** The metal of a part (its look's kind) a model's metal parts are drawn in: his entry's, else his looks', else the model's. */
const metalOf = (e, looksMetal, M) => e.metal ?? (JEWEL_METALS[looksMetal] ? looksMetal : M.metal);

export function headJewelParts(entry, looksMetal = null, head = null) {
  const out = [];
  out.objects = [];
  const e = jewelEntry(entry), M = JEWEL_MODELS[e.id];
  if (!M) return out;
  const id = jewelObjectId(e.id);
  out.objects.push(id);
  const W = wornParts(id);
  if (!W?.parts?.length) return out;
  const metal = mat(metalOf(e, looksMetal, M));
  const ict = head?.model === 'ict' && head.H && head.n > 0;
  // (FEAT-459: worn in the hair)
  if (M.hair) return hairAccParts(out, e, M, W, metal, ict ? head : null, id);
  for (const pn of entryPoints(e)) {
    // (a body point: on its bone, in the bind pose; a finger's ring following the finger's own bone where it is made)
    const BF = BODY_POINTS[pn] ? bodyPointFrame(pn) : null;
    if (BF) {
      const rest = REST[BF.bone];
      if (!rest) continue;
      _b.makeBasis(new THREE.Vector3(...BF.x), new THREE.Vector3(...BF.y), new THREE.Vector3(...BF.z)).scale(new THREE.Vector3(BF.scale, BF.scale, BF.scale)).setPosition(...BF.at);
      for (const part of W.parts) {
        const m = new THREE.Mesh(part.geometry, JEWEL_METALS[part.kind] ? metal : part.material);
        _t.makeTranslation(-rest.x, -rest.y, -rest.z).multiply(_b).decompose(m.position, m.quaternion, m.scale);
        m.castShadow = false;
        m.name = 'jewel';
        if (BF.digit) m.userData.digit = { bone: BF.digit, at: BF.digitAt, hand: BF.bone, bind: _b.clone() };
        // (FEAT-368, WP-JEWEL3: a necklace, bracelet or arm band worn over his clothes or under them)
        const Ly = layerOf(entry, M.kind, pn, BF.bone, m, BF);
        if (Ly) m.userData.layer = Ly;
        out.push({ bone: BF.bone, mesh: m, object: id });
      }
      continue;
    }
    const P = JEWEL_POINTS[pn];
    if (!P) continue;
    const S = ict ? snapPoint(head.H, head.n, P) : null;
    const F = pointFrame(P, ict ? 'ict' : 'sculpt', S?.at ?? null);
    _m.makeBasis(new THREE.Vector3(...F.x), new THREE.Vector3(...F.y), new THREE.Vector3(...F.z)).setPosition(...F.at);
    for (const part of W.parts) {
      const m = new THREE.Mesh(part.geometry, JEWEL_METALS[part.kind] ? metal : part.material);
      _m.decompose(m.position, m.quaternion, m.scale);
      m.castShadow = false;
      m.name = 'jewel';
      m.userData.point = pn;
      if (S && S.i >= 0) m.userData.follow = { i: S.i, at: F.at.slice() };
      out.push({ bone: 'headFrame', mesh: m, object: id });
    }
  }
  return out;
}

/* ---------- worn in the hair (FEAT-459, WP-HAIRACC; sim/hairAccessories.js) ---------- */
/** (his ICT head's skull as the hair lies over it, and each band bent to it: kept with his rest head's shape) */
const SKULLS = new WeakMap(), BENT = new WeakMap();
const skullOf = (head) => {
  let S = SKULLS.get(head.H);
  if (!S) SKULLS.set(head.H, (S = { skull: ictSkull(head.H, head.n), fits: new Map(), geos: new Map() }));
  return S;
};
/** (a band's part bent to his skull: its positions in the band's frame, ρ from its middle set to the skull's there plus the gap) */
function bentGeometry(S, band, part) {
  const key = band + '|' + part.geometry.uuid;
  let g = S.geos.get(key);
  if (g) return g;
  let fit = S.fits.get(band);
  if (!fit) S.fits.set(band, (fit = bandFit(bandFrame(band), (p) => S.skull.at(p), HAIR_ACC.bands[band].w)));
  const pos = part.geometry.getAttribute('position'), a = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) (a[i * 3] = pos.getX(i)), (a[i * 3 + 1] = pos.getY(i)), (a[i * 3 + 2] = pos.getZ(i));
  g = part.geometry.clone();
  g.setAttribute('position', new THREE.BufferAttribute(conformBand(a, HAIR_ACC.bands[band].R0, fit), 3));
  g.computeBoundingSphere();
  S.geos.set(key, g);
  return g;
}
/**
 * A hair accessory's meshes on his head's frame (FEAT-459): userData.hairAcc { kind 'band' | 'patch' | 'tie', point, slot,
 * hair (the model's) }.
 *  - a band (a tiara, a diadem, a hairband) in its band's frame (hairAccessories.json bands), on his ICT head bent to his own
 *    skull (bentGeometry: the hair pressed under it, hairStrands.js, lies inside it); on the sculpted head as made;
 *  - a clip or pins at each of its points on the hair: out from the head's middle to his skull there plus the clip's gap
 *    (his ICT head; else the point's own place), laid along the hair;
 *  - a tie: two sets (a braid each), not drawn (unplaced) till operator/hairGroom.js HairRig.placeTies hangs them where his
 *    hair is tied.
 */
function hairAccParts(out, e, M, W, metal, head, id) {
  const Hr = M.hair, S = head ? skullOf(head) : null, P = HAIR_ACC.press;
  const add = (part, geo, F, u) => {
    const m = new THREE.Mesh(geo, JEWEL_METALS[part.kind] ? metal : part.material);
    if (F) _m.makeBasis(new THREE.Vector3(...F.x), new THREE.Vector3(...F.y), new THREE.Vector3(...F.z)).setPosition(...F.at).decompose(m.position, m.quaternion, m.scale);
    m.castShadow = false;
    m.name = 'jewel';
    m.userData.point = u.point;
    m.userData.hairAcc = { ...u, hair: Hr };
    if (u.kind === 'tie') m.userData.unplaced = true;
    out.push({ bone: 'headFrame', mesh: m, object: id });
  };
  if (Hr.band) {
    const F = bandFrame(Hr.band);
    if (!F) return out;
    for (const part of W.parts) add(part, S ? bentGeometry(S, Hr.band, part) : part.geometry, F, { kind: 'band', point: 'crown' });
  } else if (Hr.patch) {
    for (const pn of entryPoints(e)) {
      const HP = HAIR_POINTS[pn];
      if (!HP) continue;
      const r = Math.hypot(...HP.at), out1 = (S ? S.skull.at(HP.at) : r) + P.clipGap + P.clear;
      const F = patchFrame(pn, HP.at.map((v) => (v / r) * out1));
      for (const part of W.parts) add(part, part.geometry, F, { kind: 'patch', point: pn });
    }
  } else if (Hr.tie) for (const slot of [0, 1]) for (const part of W.parts) add(part, part.geometry, null, { kind: 'tie', point: 'tie', slot });
  return out;
}

/**
 * The rings on his fingers following the fingers (FEAT-368): each on its finger's joint bone while the close rung has made
 * them (operator/figureDetail.js: fig.dd), else back on the hand's bone, in the place it was put in the bind pose.
 */
export function followFingerJewels(fig) {
  const parts = fig.jewels?.userData?.parts;
  if (!parts?.length) return;
  const S = fig.dd;
  for (const m of parts) {
    const g = m.userData.digit;
    if (!g) continue;
    const B = S?.attached ? S.bones?.[g.bone] : null;
    const host = B ?? fig.bones?.[g.hand];
    if (!host || m.parent === host) continue;
    const o = B ? g.at : REST[g.hand].toArray();
    host.add(m);
    _t.makeTranslation(-o[0], -o[1], -o[2]).multiply(g.bind).decompose(m.position, m.quaternion, m.scale);
  }
}

/**
 * The pieces that follow his ICT head's skin (userData.follow: its vertex, its place at rest) moved with it: the vertex's move
 * (his own copy's positions less its rest's, the figure's bind space) taken into the head's frame. → whether any moved.
 */
export function followHeadJewels(fig) {
  const parts = fig.jewels?.userData?.parts, I = fig.ictHead;
  if (!parts?.length || !I?.P0) return false;
  const p = I.geometry.getAttribute('position')?.array, p0 = I.P0, H = SC.P.H;
  if (!p) return false;
  let any = false;
  for (const m of parts) {
    const f = m.userData.follow;
    if (!f) continue;
    const k = f.i * 3, d = [p[k] - p0[k], p[k + 1] - p0[k + 1], p[k + 2] - p0[k + 2]];
    m.position.set(f.at[0] + d[0] * H.x[0] + d[1] * H.x[1] + d[2] * H.x[2], f.at[1] + d[0] * H.y[0] + d[1] * H.y[1] + d[2] * H.y[2], f.at[2] + d[0] * H.z[0] + d[1] * H.z[1] + d[2] * H.z[2]);
    any = true;
  }
  return any;
}

/* ---------- worn over the clothes or under them (FEAT-368, WP-JEWEL3) ---------- */
/**
 * The userData.layer of a mesh of a piece of a kind with a layer (a necklace, a bracelet, an arm band; null else): its entry
 * (its layer read from it each time: sim/headJewellery.js jewelLayer), its point's frame in bind space (F: given, else the
 * point's own: the kit's old objects), its bone, its place as made (base: position, quaternion, scale in its bone's frame),
 * legacy (the kit's old object: not made in its point's frame, widened all round about the point), key (its piece: the
 * entry at the point).
 */
export function layerOf(entry, kind, point, bone, mesh, F = null, legacy = false) {
  if (!hasLayer(kind)) return null;
  F ??= bodyPointFrame(point);
  if (!F) return null;
  return { entry: String(entry), kind, point, key: entry + '|' + point, bone, legacy, F: { at: F.at, x: F.x, y: F.y, z: F.z }, base: { p: mesh.position.clone(), q: mesh.quaternion.clone(), s: mesh.scale.clone() } };
}
/** His garments' drapes an over piece lies on (their still mid-surface in bind space, half their cloth's thickness): not one a blade cut, not a shell, not a sheer cloth. */
export function clothUnder(fig) {
  const L = JEWEL_LAYERS.lift, out = [];
  for (const it of fig?.cloth?.items ?? []) {
    const g = it.g, D = it.D;
    if (!g || !D?.pos || it.cutter || g.shell) continue;
    const M = CLOTH_MATERIALS[g.mat];
    if ((M?.open ?? 0) >= L.sheer) continue;
    out.push({ pos: D.pos, half: (g.thick ?? M?.thick ?? 1) / 2000 });
  }
  return out;
}
const _lm = new THREE.Matrix4(), _lv = new THREE.Vector3();
/**
 * One piece worn over his clothes laid on them: its shape round its axis (from its meshes as made, once), the cloth's
 * outer face round it (sim/headJewellery.js liftOver), each mesh widened by s about the axis (a model of the library is
 * made in its point's frame: its own two axes across; the kit's old object all round about the point) and moved by d along
 * the frame's first axis across (the neck's forward) and by h along its axis (the neck's up). → { s, d, h, far, n }.
 */
export function overLift(meshes, Ly, cloth) {
  const axis = JEWEL_LAYERS.axis[Ly.kind] ?? 'y', rest = REST[Ly.bone];
  if (!Ly.prof) {
    const sets = [];
    for (const m of meshes) {
      const B = m.userData.layer?.base ?? Ly.base, pos = m.geometry?.getAttribute?.('position');
      if (!pos || !rest) continue;
      _lm.compose(B.p, B.q, B.s);
      const a = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        _lv.fromBufferAttribute(pos, i).applyMatrix4(_lm).add(rest);
        a[i * 3] = _lv.x;
        a[i * 3 + 1] = _lv.y;
        a[i * 3 + 2] = _lv.z;
      }
      sets.push(a);
    }
    Ly.prof = jewelProfile(sets, Ly.F, axis);
  }
  const R = cloth?.length ? liftOver(Ly.F, axis, Ly.prof, cloth, JEWEL_LAYERS.lift, JEWEL_LAYERS.move?.[Ly.kind]) : { s: 1, d: 0, h: 0, far: false, n: 0 };
  // (moved along its frame's first axis across (the neck's forward) and along its axis (the neck's up))
  const dir = Ly.F[{ x: 'y', y: 'z', z: 'x' }[axis]], move = new THREE.Vector3(...dir).multiplyScalar(R.d).addScaledVector(new THREE.Vector3(...Ly.F[axis]), R.h);
  for (const m of meshes) {
    const B = m.userData.layer?.base ?? Ly.base;
    m.quaternion.copy(B.q);
    if (Ly.legacy && rest) {
      // (all round about the point: its place moved out from it as much)
      _lv.copy(B.p).add(rest).sub(new THREE.Vector3(...Ly.F.at)).multiplyScalar(R.s).add(new THREE.Vector3(...Ly.F.at)).sub(rest).add(move);
      m.position.copy(_lv);
      m.scale.copy(B.s).multiplyScalar(R.s);
      continue;
    }
    m.position.copy(B.p).add(move);
    m.scale.copy(B.s);
    if (axis !== 'x') m.scale.x *= R.s;
    if (axis !== 'y') m.scale.y *= R.s;
    if (axis !== 'z') m.scale.z *= R.s;
  }
  return R;
}
