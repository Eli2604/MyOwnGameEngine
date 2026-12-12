/**
 * The kraken of the intro movie (sim/kraken.js, drawn by render/kraken.js) as an object of the 📦 Objects library:
 * its body baked from the renderer's own surface (render/kraken.js bodyGeometry: the ring of the arms' roots, the
 * head with its brow ridges, the mantle swelling and tapering), its eyes (eyeGeometry), and its eight arms as the
 * simulation sizes them (KRAKEN.arm × its mantle long, KRAKEN.armR0 → armR1 thick: tapered tubes, flatter on the
 * sucker side) laid out round it on the ground, their tips curling: an octopus at rest, the pose its skeleton is
 * fitted in (objects/rigFit.js fitOctopus: its arms in chains, rigged).
 *
 * Its frame: y up, its eyes looking along +z, its mantle leaning back over its head; its arms' undersides on the
 * ground (y = 0). Its regions: Head, Mantle, Underside, Eyes, Arms, Arm undersides (suckers), all of the sim's skin.
 *
 *   krakenMesh({ size (m: its mantle's length, 30 as the movie's), tilt (rad: its mantle back from upright) })
 *     → a designed mesh (objects/design.js) and its arms' lines: { mesh, arms: [[x, y, z] …] }
 */
import * as THREE from 'three';
import { bodyGeometry, eyeGeometry } from '../render/kraken.js';
import { KRAKEN } from '../sim/kraken.js';
import { MeshBuild } from './meshBuild.js';

export const KRAKEN_OBJECT = { size: 30, tilt: (35 * Math.PI) / 180, arms: 8, rings: 28, sides: 8, bodyS: 32, bodyV: 24, eye: 10 };

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** The kraken baked: { mesh, arms (each arm's centre line, root to tip) }. */
export function krakenMesh(o = {}) {
  const K = { ...KRAKEN_OBJECT, ...o };
  const S = K.size;
  const c = Math.cos(K.tilt), s = Math.sin(K.tilt);
  // its body's frame (render/kraken.js: x its side, y its back, z from its head to its mantle's end) in the object's:
  // its back up and forward (its eyes look ahead), its mantle up and back
  const toModel = new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, s, c), new THREE.Vector3(0, c, -s)).multiply(new THREE.Matrix4().makeScale(S, S, S));
  const rad = (u) => S * (KRAKEN.armR0 + (KRAKEN.armR1 - KRAKEN.armR0) * Math.pow(u, 0.8));
  const M = new MeshBuild();
  const skin = (name, color) => M.region(name, color, 'skin');
  const HEAD = skin('Head', '#7b3526'), MANTLE = skin('Mantle', '#6a2a20'), UNDER = skin('Underside', '#c7a487'), EYES = skin('Eyes', '#c9a24a');
  const ARMS = skin('Arms', '#743022'), SUCKERS = skin('Arm undersides (suckers)', '#d2b293');

  // the body where it sits: its lowest a little over the ground (on its arms' roots)
  const body = bodyGeometry(K.bodyS, K.bodyV);
  const bp = body.getAttribute('position').array, up = body.getAttribute('aUp').array;
  const placed = body.clone().applyMatrix4(toModel);
  let lo = Infinity;
  const pp = placed.getAttribute('position');
  for (let i = 0; i < pp.count; i++) lo = Math.min(lo, pp.getY(i));
  const lift = 0.35 * rad(0) - lo;
  toModel.premultiply(new THREE.Matrix4().makeTranslation(0, lift, 0));
  placed.translate(0, lift, 0);
  M.triangles(placed.getAttribute('position').array, body.index.array, (t, a, b, cc) => {
    const z = (bp[a * 3 + 2] + bp[b * 3 + 2] + bp[cc * 3 + 2]) / 3;
    if ((up[a] + up[b] + up[cc]) / 3 < -0.62) return UNDER;
    return z < 0.17 ? HEAD : MANTLE;
  });
  M.geometry(eyeGeometry(K.eye), EYES, toModel);

  // its arms: from their sockets on the ring round its mouth (sim/kraken.js socketOf), down to the ground and out
  const len = KRAKEN.arm * S;
  const V = (x, y, z) => new THREE.Vector3(x, y, z);
  const lines = [];
  for (let i = 0; i < K.arms; i++) {
    const psi = ((i + 0.5) / K.arms) * 2 * Math.PI; // (its way out, seen from above: from +z round to +x)
    // the socket whose way out (seen from above) is psi: on the ring at its angle phi from its back
    const phi = Math.atan2(-Math.sin(psi) * c, Math.cos(psi));
    const sock = V(Math.sin(phi) * 0.12, Math.cos(phi) * 0.12, -0.1).applyMatrix4(toModel);
    const curl = (i % 2 ? 1 : -1) * (0.9 + 0.25 * ((i * 37) % 3));
    const yAt = (u) => 0.8 * rad(u) + (sock.y - 0.8 * rad(0)) * (1 - smooth(0, 0.16, u));
    const pts = [sock.clone()];
    let x = sock.x, z = sock.z, y = sock.y;
    for (let j = 1; j <= K.rings; j++) {
      const u = j / K.rings;
      const ny = yAt(u), ds = len / K.rings;
      const dh = Math.sqrt(Math.max(0, ds * ds - (ny - y) ** 2));
      const ang = psi + curl * Math.pow(smooth(0.5, 1, u), 1.5);
      x += dh * Math.sin(ang);
      z += dh * Math.cos(ang);
      y = ny;
      pts.push(V(x, y, z));
    }
    lines.push(pts.map((p) => [p.x, p.y, p.z]));
    // rings round the line: an oval, flatter underneath (the sucker side)
    const pos = [], idx = [], reg = [];
    const nV = K.sides;
    for (let j = 0; j <= K.rings; j++) {
      const T = pts[Math.min(K.rings, j + 1)].clone().sub(pts[Math.max(0, j - 1)]).normalize();
      const N = V(0, 1, 0).addScaledVector(T, -T.y).normalize();
      const B = new THREE.Vector3().crossVectors(T, N);
      const r = rad(j / K.rings);
      for (let k = 0; k < nV; k++) {
        const th = (k / nV) * 2 * Math.PI; // (0 its back, π its suckers)
        const ct = Math.cos(th);
        const q = pts[j].clone().addScaledVector(N, ct * r * (ct < 0 ? 0.8 : 1)).addScaledVector(B, Math.sin(th) * r);
        pos.push(q.x, q.y, q.z);
      }
    }
    for (let j = 0; j < K.rings; j++)
      for (let k = 0; k < nV; k++) {
        const a = j * nV + k, b = j * nV + ((k + 1) % nV), d = a + nV, e = b + nV;
        const under = Math.cos(((k + 0.5) / nV) * 2 * Math.PI) < -0.5;
        idx.push(a, b, d, b, e, d);
        reg.push(under, under);
      }
    // its tip closed
    const T = pts[K.rings].clone().sub(pts[K.rings - 1]).normalize();
    const tip = pts[K.rings].clone().addScaledVector(T, rad(1) * 2);
    const t0 = pos.length / 3;
    pos.push(tip.x, tip.y, tip.z);
    for (let k = 0; k < nV; k++) {
      idx.push(K.rings * nV + k, K.rings * nV + ((k + 1) % nV), t0);
      reg.push(false);
    }
    M.triangles(pos, idx, (t) => (reg[t] ? SUCKERS : ARMS));
  }
  return { mesh: M.mesh(), arms: lines, size: S };
}

/**
 * The kraken as the library's example (objects/examples.js): its mesh base-centred and its octopus's skeleton fitted to
 * it as any object's would be (objects/rigFit.js fitOctopus: found from its vertices). → { mesh, rig }.
 */
export async function krakenExample(o = {}) {
  const { centreOnBase } = await import('./meshBuild.js');
  const { fitOctopus } = await import('./rigFit.js');
  const { mesh } = krakenMesh(o);
  centreOnBase(mesh);
  return { mesh, rig: fitOctopus(mesh.pos) };
}
