/**
 * The crossbow's string on the figure (FEAT-198, WP-XBOW; its numbers from the crossbow's rig file through
 * ai/crossbow.js): the crossbow is its 📦 file (kit/weapons/crossbow: Stock, Prod, Trigger, String, Bolt, Bolt head;
 * operator/kitGear.js weaponModel keeps the Prod, String and Bolt its own meshes); here its string is drawn as the
 * bow's is (operator/drawnString.js: a cord from the prod's tips through its nock, in the String piece's own library
 * material), and moved through the shot:
 *
 *   cocked   (as it is carried, and once spanned and loaded) the string at the latch (XBOW.latch up the stock), the
 *            prod's tips bent back XBOW.bend, the bolt laid in the groove with its nock against the string
 *   loose    fig.loose(): the string off the latch, snapping forward to the tips' line, the bolt gone (the sim's bolt
 *            flies: ai/soldier.js host.loose); braced, it quivers out
 *   span     spanned by hand (FEAT-249, WP-SPAN): he plays the spanning clip (operator/rig.js xbowSpanPose, the kind's
 *            way by its rig file's span.by) held at the time since the shot; the crossbow set down from his hand onto
 *            its brace (the stirrup over his front foot's toes, or his right hip: operator/crossbowSpan.js braceFrame, from
 *            his foot where it stands); the string drawn by his hands' grips on it (the nock where the string through
 *            them meets the stock) or by the goat's-foot lever in his right hand (the lever's claws where its handle
 *            puts them); caught on the latch; a bolt from the quiver in his hand, laid in the groove; the crossbow
 *            lifted back into his hand. Without the clip (far off: no detail) the string goes by the times alone.
 *
 *   rigCrossbow(g)          its string, prod and bolt found in the weapon's group (null: its file not read yet)
 *   setCrossbowDraw(S, k, q) the string at draw k (0 at the tips' line .. 1 at the latch), q m of quiver
 *   crossbowStep(fig, dt, grips, foot)  each frame after the clip and the kit (OperatorFigure.update): s since
 *                           fig.loosedAt (grips: the hands' grip points in their bones' frames, operator/rig.js HAND_GRIP;
 *                           foot: his front foot, 'R' or 'L', the stirrup over its toes: operator/rig.js spanFoot)
 *   SPAN_CLIPS              the spanning clip of each way ({ stirrup, lever })
 *   crossbowNock(g)         the nock in the crossbow's frame (a Vector3), or null
 *
 * The crossbow's frame is its group's (the grip's: the stock up +y, the deck +z); the string's points are in it.
 */
import * as THREE from 'three';
import { XBOW, SPAN, xbowPhase, spanTimes, spanBy } from '../ai/crossbow.js';
import { makeCords, setCords, quiver } from './drawnString.js';
import { braceFrame, leverAt, leverPhi, nockFromHand } from './crossbowSpan.js';

/** The spanning clips (operator/rig.js): one for each way of spanning. */
export const SPAN_CLIPS = { stirrup: 'xbowSpanStirrup', lever: 'xbowSpanLever' };

/** The prod's tips: its vertices within this of its ends (m), averaged. */
const TIP_BAND = 0.012;

function meshNamed(g, name) {
  let out = null;
  g.traverse((m) => {
    if (!out && m.isMesh && m.name === name) out = m;
  });
  return out;
}

/** The crossbow's parts and its string's state (g.userData.crossbow), or null while its file is coming. */
export function rigCrossbow(g) {
  if (g.userData.crossbow) return g.userData.crossbow;
  const prod = meshNamed(g, 'Prod'), file = meshNamed(g, 'String');
  if (!prod || !file) return null;
  const bolt = [meshNamed(g, 'Bolt'), meshNamed(g, 'Bolt head')].filter(Boolean);
  // (all in the crossbow's frame: its pieces' own places in it)
  for (const m of [prod, file, ...bolt]) m.updateMatrix();
  // (the prod's own geometry, bent in place along its y; its rest shape kept)
  prod.geometry = prod.geometry.clone();
  const P = prod.geometry.attributes.position;
  const rest = Float32Array.from(P.array);
  let xMax = 0;
  for (let i = 0; i < P.count; i++) xMax = Math.max(xMax, Math.abs(P.getX(i)));
  const tip = (side) => {
    const v = new THREE.Vector3();
    let n = 0;
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i);
      if (x * side > xMax - TIP_BAND) (v.x += x), (v.y += P.getY(i)), (v.z += P.getZ(i)), n++;
    }
    return v.multiplyScalar(1 / Math.max(1, n)).applyMatrix4(prod.matrix);
  };
  // (the file's string, spanned: the nock's height over the stock its lowest points'; the string drawn here instead)
  const fP = file.geometry.attributes.position, _p = new THREE.Vector3();
  let yMin = Infinity, nutZ = 0, nz = 0;
  for (let i = 0; i < fP.count; i++) yMin = Math.min(yMin, _p.fromBufferAttribute(fP, i).applyMatrix4(file.matrix).y);
  for (let i = 0; i < fP.count; i++) {
    _p.fromBufferAttribute(fP, i).applyMatrix4(file.matrix);
    if (_p.y < yMin + 0.004) (nutZ += _p.z), nz++;
  }
  nutZ /= Math.max(1, nz);
  const string = makeCords(file.material, 0.0012);
  file.parent.add(string);
  file.parent.remove(file);
  // (the bolt as laid in the file: its nock where the string is at the latch)
  let boltY = Infinity;
  for (const b of bolt) {
    b.geometry.computeBoundingBox();
    boltY = Math.min(boltY, b.geometry.boundingBox.min.y + b.position.y);
  }
  const S = {
    prod, string, bolt, rest, xMax, tipL: tip(-1), tipR: tip(1), nutZ,
    boltY0: bolt.map((b) => b.position.y), boltFrom: Number.isFinite(boltY) ? boltY : XBOW.latch,
    boltQ0: bolt.map((b) => b.quaternion.clone()), boltZ: bolt[0]?.position.z ?? 0,
    nock: new THREE.Vector3(), k: -1, shotSeen: null, lever: makeLever(meshNamed(g, 'Trigger')?.material ?? prod.material),
  };
  g.add(S.lever.group);
  g.userData.crossbow = S;
  setCrossbowDraw(S, 1, 0);
  setBolt(S, true);
  return S;
}

/** The goat's foot (its handle on the pegs, the claw arm to the string): bars in the crossbow's steel, hidden until used. */
function makeLever(material) {
  const group = new THREE.Group();
  const bar = (r) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 1, 6).translate(0, 0.5, 0), material);
    m.castShadow = true;
    group.add(m);
    return m;
  };
  const L = { group, handle: bar(0.007), arm: bar(0.005), claws: bar(0.004) };
  group.visible = false;
  return L;
}
const _y = new THREE.Vector3(0, 1, 0), _d = new THREE.Vector3();
/** A bar of the lever from a to b (the crossbow's frame). */
function barTo(m, a, b) {
  _d.subVectors(b, a);
  const l = _d.length();
  m.position.copy(a);
  m.quaternion.setFromUnitVectors(_y, l > 1e-6 ? _d.multiplyScalar(1 / l) : _y);
  m.scale.set(1, Math.max(1e-3, l), 1);
}
/** The lever at handle angle phi: the handle from the pegs, the claw arm from its joint to the claws on the string. */
function setLever(S, phi) {
  const L = S.lever, A = leverAt(phi, S.nutZ);
  barTo(L.handle, A.P, A.H);
  barTo(L.arm, A.J, A.C);
  // (the claws: across the string, either side of the stock)
  barTo(L.claws, _a.set(-0.025, A.C.y, A.C.z), _b.set(0.025, A.C.y, A.C.z));
  L.group.visible = true;
  return A;
}

/** The prod bent by k (0 braced .. 1 spanned): each point back towards the latch by bend × (x / its half span)². */
function bendProd(S, k) {
  const P = S.prod.geometry.attributes.position, R = S.rest, b = XBOW.bend * k;
  for (let i = 0; i < P.count; i++) {
    const x = R[i * 3], u = x / S.xMax;
    P.setXYZ(i, x, R[i * 3 + 1] - b * u * u, R[i * 3 + 2]);
  }
  P.needsUpdate = true;
  S.prod.geometry.computeVertexNormals();
  S.prod.geometry.computeBoundingBox();
  S.prod.geometry.computeBoundingSphere();
  S.k = k;
}

const _a = new THREE.Vector3(), _b = new THREE.Vector3();
/** The string at draw k (0 at the tips' line, braced .. 1 at the latch), q m of quiver along the stock. */
export function setCrossbowDraw(S, k, q = 0) {
  if (Math.abs(k - S.k) > 0.002) bendProd(S, k);
  const back = XBOW.bend * S.k;
  _a.copy(S.tipL).setY(S.tipL.y - back);
  _b.copy(S.tipR).setY(S.tipR.y - back);
  const brace = (_a.y + _b.y) / 2, z0 = (_a.z + _b.z) / 2;
  S.nock.set(0, brace + (XBOW.latch - brace) * k + q, z0 + (S.nutZ - z0) * k);
  setCords(S.string, _a, S.nock, _b);
}
/** The bolt laid (its nock at the latch) or not there. */
function setBolt(S, on) {
  S.bolt.forEach((b, i) => {
    b.visible = on;
    b.position.set(0, S.boltY0[i] + XBOW.latch - S.boltFrom, S.boltZ);
    b.quaternion.copy(S.boltQ0[i]);
  });
}
const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1);
/** The bolt in his hand (its nock at N, along D: the crossbow's frame), on its way to the groove. */
function carryBolt(S, N, D) {
  // (each piece as laid, turned from the stock's +y to D about the laid nock, the nock put at N)
  _q.setFromUnitVectors(_y, D);
  const N0 = _v.set(0, XBOW.latch, S.boltZ);
  _m.makeTranslation(N.x, N.y, N.z).multiply(_m2.makeRotationFromQuaternion(_q)).multiply(new THREE.Matrix4().makeTranslation(-N0.x, -N0.y, -N0.z));
  S.bolt.forEach((b, i) => {
    b.visible = true;
    _m2.compose(_a.set(0, S.boltY0[i] + XBOW.latch - S.boltFrom, S.boltZ), S.boltQ0[i], _one);
    _m2.premultiply(_m).decompose(b.position, b.quaternion, b.scale);
  });
}

const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const _G = [new THREE.Vector3(), new THREE.Vector3()], _wp = new THREE.Vector3(), _wq = new THREE.Quaternion(), _hp = new THREE.Vector3(), _hq = new THREE.Quaternion();
/** A hand's grip point in the crossbow's frame. */
function gripIn(g, bone, local, out) {
  return g.worldToLocal(bone.localToWorld(out.copy(local)));
}

/**
 * Spanning (the clip playing, held at t s into it): the crossbow from his hand onto its brace and back, the string by
 * his hands or the lever, the bolt from the quiver to the groove. Its draw (0..1), or null when it is not his to span.
 */
function spanStep(fig, g, S, ph, by, grips, foot) {
  const B = fig.bones;
  const root = B.root;
  // (the crossbow taken off his hand onto the brace: where it sat in his hand kept, to give it back)
  if (g.parent !== root) {
    S.inHand = { parent: g.parent, p: g.position.clone(), q: g.quaternion.clone() };
    root.add(g);
  }
  fig.group.updateMatrixWorld(true);
  const inv = _m.copy(root.matrixWorld).invert();
  // where it would be in his hand now (the root's frame)
  _m2.compose(S.inHand.p, S.inHand.q, _one).premultiply(S.inHand.parent.matrixWorld).premultiply(inv).decompose(_hp, _hq, _v);
  // where it is braced: over his front foot's toes as it stands (the stirrup), or at his hip (the lever)
  const ankle = by === 'stirrup' ? B['foot' + foot].getWorldPosition(_wp).applyMatrix4(inv).toArray() : null;
  const F = braceFrame(by, ankle);
  const { step, u } = ph;
  const w = step === 'brace' ? sm(u) : step === 'lift' ? 1 - sm((u - 0.3) / 0.7) : 1;
  g.position.lerpVectors(_hp, F.p, w);
  g.quaternion.slerpQuaternions(_hq, F.q, w);
  g.updateMatrixWorld(true);
  // the string: by his hands on it (the stirrup) or the lever in his right hand, as he draws; then on the latch
  const brace = S.tipR.y - XBOW.bend * Math.max(0, S.k), span = brace - XBOW.latch;
  let k = 0;
  S.lever.group.visible = false;
  if (step === 'draw' || (by === 'lever' && step === 'hook' && u > 0.3)) {
    const R = gripIn(g, B.handR, grips.R, _G[0]);
    if (by === 'lever') {
      const sw = SPAN.swing;
      const phi = step === 'hook' ? sw[0] : Math.min(sw[1], Math.max(sw[0], leverPhi(R)));
      k = (brace - setLever(S, phi).C.y) / span;
    } else if (step === 'draw') {
      const L = gripIn(g, B.handL, grips.L, _G[1]);
      k = (brace - (nockFromHand(R, S.tipR.x, brace) + nockFromHand(L, S.tipR.x, brace)) / 2) / span;
    }
  } else if (step !== 'brace' && step !== 'hook') k = 1;
  // the bolt: none until his hand closes on one in the quiver; in his hand to the groove; laid
  if (ph.carry >= 0) {
    const N = gripIn(g, B.handR, grips.R, _G[0]);
    // (out of the quiver point up, laid along the stock: its nock against the string)
    const up = _d.set(0, 1, 0).applyQuaternion(g.getWorldQuaternion(_wq).invert());
    const D = up.lerp(_y, ph.carry).normalize();
    N.lerp(_v.set(0, XBOW.latch, S.boltZ), sm((ph.carry - 0.6) / 0.4));
    carryBolt(S, N, D);
  } else setBolt(S, ph.bolt);
  return Math.max(0, Math.min(1, k));
}
/** The crossbow back in his hand where it sat (the clip over or cut short). */
function backInHand(g, S) {
  if (!S.inHand) return;
  S.inHand.parent.add(g);
  g.position.copy(S.inHand.p);
  g.quaternion.copy(S.inHand.q);
  S.inHand = null;
  S.lever.group.visible = false;
}

/**
 * Each frame: the string by the time since the figure's last shot (fig.loose()), the prod with it, the bolt; spanned
 * by hand through the spanning clip (grips: his hands' grip points; none, or no detail: by the times alone).
 */
export function crossbowStep(fig, dt, grips = null, foot = 'R') {
  const g = fig.sword;
  if (g?.userData.kind !== 'crossbow') return;
  const S = rigCrossbow(g);
  if (!S) return;
  const s = fig.loosedAt != null ? fig.clock - fig.loosedAt : Infinity;
  const ph = xbowPhase(s);
  const by = spanBy(), clip = SPAN_CLIPS[by];
  const can = !!grips && !!fig.bones?.root && !!fig.actions?.[clip] && fig.detail !== false && fig.shown !== 'die';
  S.stage = ph.stage;
  S.step = null;
  if (can && ph.t >= 0) {
    if (fig.spanning !== clip) {
      fig.spanning = null;
      fig.play(clip, { restart: true, fade: 0.2 });
      fig.spanning = clip;
    }
    fig.setPhase(ph.t / spanTimes().clip);
    S.step = ph.step;
    const k = spanStep(fig, g, S, ph, by, grips, foot);
    setCrossbowDraw(S, k, 0);
    return;
  }
  // (the clip over, or cut short: the crossbow back in his hand, he goes on with what he was doing)
  if (fig.spanning) {
    fig.spanning = null;
    backInHand(g, S);
    if (fig.shown !== 'die') fig.play(fig.resume || 'idle', { fade: 0.25 });
  }
  backInHand(g, S);
  setCrossbowDraw(S, ph.draw, quiver(ph.since, XBOW.quiver));
  setBolt(S, ph.bolt);
}

/** The string's nock in the crossbow's frame, or null (none, or its file not read yet). */
export function crossbowNock(g) {
  const S = g?.userData.crossbow ?? (g ? rigCrossbow(g) : null);
  return S ? S.nock.clone() : null;
}
