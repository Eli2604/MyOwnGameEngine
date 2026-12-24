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
 *   span     drawn back to the latch, the prod bending with it; then a bolt laid
 *
 *   rigCrossbow(g)          its string, prod and bolt found in the weapon's group (null: its file not read yet)
 *   setCrossbowDraw(S, k, q) the string at draw k (0 at the tips' line .. 1 at the latch), q m of quiver
 *   crossbowStep(fig, dt)   each frame after the clip and the kit (OperatorFigure.update): s since fig.loosedAt
 *   crossbowNock(g)         the nock in the crossbow's frame (a Vector3), or null
 *
 * The crossbow's frame is its group's (the grip's: the stock up +y, the deck +z); the string's points are in it.
 */
import * as THREE from 'three';
import { XBOW, xbowPhase } from '../ai/crossbow.js';
import { makeCords, setCords, quiver } from './drawnString.js';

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
    nock: new THREE.Vector3(), k: -1, shotSeen: null,
  };
  g.userData.crossbow = S;
  setCrossbowDraw(S, 1, 0);
  setBolt(S, true);
  return S;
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
    b.position.y = S.boltY0[i] + XBOW.latch - S.boltFrom;
  });
}

/** Each frame: the string by the time since the figure's last shot (fig.loose()), the prod with it, the bolt. */
export function crossbowStep(fig, dt) {
  const g = fig.sword;
  if (g?.userData.kind !== 'crossbow') return;
  const S = rigCrossbow(g);
  if (!S) return;
  const s = fig.loosedAt != null ? fig.clock - fig.loosedAt : Infinity;
  const ph = xbowPhase(s);
  setCrossbowDraw(S, ph.draw, quiver(ph.since, XBOW.quiver));
  setBolt(S, ph.bolt);
  S.stage = ph.stage;
}

/** The string's nock in the crossbow's frame, or null (none, or its file not read yet). */
export function crossbowNock(g) {
  const S = g?.userData.crossbow ?? (g ? rigCrossbow(g) : null);
  return S ? S.nock.clone() : null;
}
