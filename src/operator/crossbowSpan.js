/**
 * Spanning the crossbow by hand (FEAT-249, WP-SPAN): where the crossbow is braced and where on it his hands go, from
 * its rig file's span.* (ai/crossbow.js SPAN). The clip (operator/rig.js xbowSpanPose, baked in figure space) and the
 * crossbow on the figure (operator/crossbowRig.js: the crossbow set there, the string following his hands or the
 * lever) both read them here, so the two meet.
 *
 *   braceFrame(by, ankle)   the crossbow's frame in figure space while braced ({ p, q }): 'stirrup' nose down, its
 *                           stirrup (SPAN.stirrup) over his front foot's toes (ankle + SPAN.toe), the deck towards him, leant
 *                           SPAN.lean; 'lever' its grip at SPAN.hip, nose down SPAN.pitch, the deck up
 *   leverAt(phi, zs)        the goat's foot at handle angle phi (its frame): { P the pegs, J the claw arm's joint, C the
 *                           claws on the string (zs: the string's height off the deck), H the handle's end }
 *   leverPhi(H)             the handle's angle for a hand at H (the crossbow's frame)
 *   nockFromHand(G, tipX, tipY)  where the nock is (y up the stock) for a string through a hand's grip point G
 *
 * The crossbow's frame: its group's (the grip's): the stock up +y towards the prod, the deck +z, the prod across x.
 */
import * as THREE from 'three';
import { SPAN } from '../ai/crossbow.js';

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** The crossbow braced (figure space): its frame's place and turn. */
export function braceFrame(by, ankle) {
  let x, y;
  if (by === 'lever') {
    // (at his hip: the stock forward and down, the deck up; the prod across, its left at his right)
    const a = SPAN.pitch;
    x = new THREE.Vector3(-1, 0, 0);
    y = new THREE.Vector3(0, -Math.sin(a), Math.cos(a));
  } else {
    // (in the stirrup: nose down, the butt leant away from him, the deck towards him)
    const a = SPAN.lean;
    x = new THREE.Vector3(1, 0, 0);
    y = new THREE.Vector3(0, -Math.cos(a), -Math.sin(a));
  }
  const z = x.clone().cross(y);
  const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  let p;
  if (by === 'lever') p = V(SPAN.hip);
  else {
    const S = V(ankle).add(V(SPAN.toe));
    p = S.sub(V(SPAN.stirrup).applyQuaternion(q));
  }
  return { p, q };
}

/** The goat's foot at handle angle phi (from the stock's fore end, +y, towards the deck's side, +z). */
export function leverAt(phi, zs = SPAN.hook0[2]) {
  const P = V(SPAN.pegs), a = SPAN.crank, b = SPAN.link, c = Math.cos(phi), s = Math.sin(phi);
  const J = P.clone().add(new THREE.Vector3(0, a * c, a * s));
  const dz = J.z - zs;
  const C = new THREE.Vector3(0, J.y + Math.sqrt(Math.max(0, b * b - dz * dz)), zs);
  const H = P.clone().add(new THREE.Vector3(0, SPAN.handle * c, SPAN.handle * s));
  return { P, J, C, H };
}
/** The handle's angle with his hand at H (the crossbow's frame). */
export function leverPhi(H) {
  const P = SPAN.pegs;
  return Math.atan2(H.z - P[2], H.y - P[1]);
}

/**
 * The nock's height up the stock for the string through a hand's grip point G (the crossbow's frame): the string runs
 * straight from the nock to the tip on the hand's side (tipX its half span, tipY its height), so the nock is where
 * that line through G meets the stock.
 */
export function nockFromHand(G, tipX, tipY) {
  const f = Math.min(0.9, Math.abs(G.x) / Math.max(1e-3, tipX));
  return (G.y - tipY * f) / (1 - f);
}
