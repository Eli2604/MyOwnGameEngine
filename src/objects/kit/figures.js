/**
 * Figures as objects of pieces (FEAT-204, PLAN3 HD): a whole person as a picture makes him (objects/photo.js,
 * TRELLIS: one standing shell, his arms hanging out, no skeleton), split into pieces in 📦 Objects, so his hat, jacket
 * and boots can be saved as garments (objects/garmentTag.js) and worn by another figure (sim/garmentFit.js). The
 * pirate here stands in for the one the user made from a picture (that one lives in his browser's library): the same
 * kind of object, built in code so the tests and the docs have one. Taller and broader than the soldier, his arms
 * out at about 14°, +z ahead, his soles at y 0.
 */
import * as THREE from 'three';
import { mergeAll } from './pieceHelpers.js';
import { gpiece } from './worn.js';
import { sourceJoints } from '../../sim/garmentFit.js';

const CLOTH = { role: 'body', body: 'cloth', wind: 'flutter', stiffness: 0.4, hit: 'weak' };
const STIFF = { role: 'body', body: 'cloth', wind: 'none', stiffness: 0.7, hit: 'weak' };
const SKIN = { role: 'body', hit: 'normal' };
const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);

/** A tube from a to b (open ends), its radius from r0 to r1, in segs rings (enough to bend at a joint). */
function tube(a, b, r0, r1, segs = 10, sides = 20) {
  const A = V(a), B = V(b);
  const g = new THREE.CylinderGeometry(r1, r0, A.distanceTo(B), sides, segs, true);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.clone().sub(A).normalize()));
  const c = A.clone().lerp(B, 0.5);
  return g.translate(c.x, c.y, c.z);
}
/** A lathe round the body's axis, its profile [[r, y]…] smoothed to steps, squashed front to back by kz. */
function body(profile, kz = 0.75, steps = 40, sides = 36) {
  const pts = [];
  for (let k = 0; k < steps; k++) {
    const t = (k / (steps - 1)) * (profile.length - 1);
    const i = Math.min(profile.length - 2, Math.floor(t)), f = t - i;
    const [r0, y0] = profile[i], [r1, y1] = profile[i + 1];
    const s = f * f * (3 - 2 * f);
    pts.push(new THREE.Vector2(r0 + (r1 - r0) * s, y0 + (y1 - y0) * f));
  }
  return new THREE.LatheGeometry(pts, sides).scale(1, 1, kz);
}

/** The pirate: Head, Hands, Hat (a tricorne), Jacket (a long coat, its sleeves), Shirt collar, Belt, Trousers, Boots. */
export function pirateMesh() {
  const J = sourceJoints(14);
  const parts = [];
  // his coat to the middle of his thighs, open below: wool, a deep red
  const coat = body([[0.25, 0.6], [0.215, 0.82], [0.18, 0.98], [0.195, 1.18], [0.205, 1.36], [0.15, 1.44], [0.075, 1.5]], 0.74);
  parts.push(gpiece('Jacket', coat, '#6e1d18', 'fabric', CLOTH, { kind: 'fabric', color: '#6e1d18', rough: 0.9 }));
  for (const s of ['L', 'R']) {
    const S = J['S' + s], W = J['W' + s];
    // (the sleeve from just in from the shoulder to the wrist, wide at the cuff)
    const a = [S[0] * 0.9, S[1] + 0.02, S[2]];
    parts.push(gpiece('Jacket', tube(a, W, 0.078, 0.066, 14), '#6e1d18', 'fabric', CLOTH, { kind: 'fabric', color: '#6e1d18', rough: 0.9 }));
    const H = J['H' + s];
    const hand = new THREE.SphereGeometry(0.048, 14, 10).scale(0.8, 1.5, 0.6);
    const c = V(W).lerp(V(H), 0.45);
    parts.push(gpiece('Hands', hand.translate(c.x, c.y, c.z), '#c4906c', 'skin', SKIN, { kind: 'skin', color: '#c4906c', rough: 0.6 }));
  }
  parts.push(gpiece('Shirt collar', body([[0.07, 1.46], [0.062, 1.52]], 0.9, 6, 24), '#e2dccb', 'cotton', CLOTH, { kind: 'fabric', color: '#e2dccb', rough: 0.85 }));
  // his head, his neck
  parts.push(gpiece('Head', new THREE.SphereGeometry(0.1, 24, 18).scale(0.86, 1.08, 0.98).translate(0, 1.645, 0.02), '#c4906c', 'skin', SKIN, { kind: 'skin', color: '#c4906c', rough: 0.6 }));
  parts.push(gpiece('Head', new THREE.CylinderGeometry(0.052, 0.058, 0.12, 16).translate(0, 1.52, 0.005), '#c4906c', 'skin', SKIN, { kind: 'skin', color: '#c4906c', rough: 0.6 }));
  // a tricorne: a felt crown and a brim cocked up in three corners
  const crown = new THREE.CylinderGeometry(0.098, 0.106, 0.11, 28, 2, false).translate(0, 1.755, 0.012);
  const brim = new THREE.LatheGeometry([[0.1, 0], [0.215, 0], [0.215, 0.008], [0.1, 0.008]].map(([x, y]) => new THREE.Vector2(x, y)), 64);
  const bp = brim.attributes.position;
  for (let i = 0; i < bp.count; i++) {
    const x = bp.getX(i), z = bp.getZ(i);
    const r = Math.hypot(x, z), th = Math.atan2(x, z);
    const up = Math.max(0, (r - 0.11) / 0.105) * 0.07 * (0.35 + 0.65 * Math.max(0, Math.cos(3 * th)));
    bp.setY(i, bp.getY(i) + 1.702 + up);
    bp.setZ(i, z * 0.92 + 0.012);
  }
  brim.computeVertexNormals();
  parts.push(gpiece('Hat', crown, '#1d1915', 'fabric', STIFF, { kind: 'fabric', color: '#1d1915', rough: 0.95 }));
  parts.push(gpiece('Hat', brim, '#1d1915', 'fabric', STIFF, { kind: 'fabric', color: '#1d1915', rough: 0.95 }));
  // a broad leather belt with a brass buckle over the coat
  parts.push(gpiece('Belt', body([[0.192, 0.95], [0.19, 1.01]], 0.76, 6, 36), '#2e1c10', 'fabric', STIFF, { kind: 'leather', color: '#2e1c10', rough: 0.55 }));
  parts.push(gpiece('Belt', new THREE.BoxGeometry(0.07, 0.065, 0.012).translate(0, 0.98, 0.147), '#b8913a', 'brass', { role: 'metal part', hit: 'normal' }, { kind: 'gold', color: '#b8913a', rough: 0.35, metal: 1 }));
  // his trousers: a seat under the coat, two legs into the boots
  parts.push(gpiece('Trousers', body([[0.17, 0.82], [0.175, 0.92], [0.17, 1.0]], 0.78, 8, 28), '#cfc4a2', 'cotton', CLOTH, { kind: 'fabric', color: '#cfc4a2', rough: 0.9 }));
  for (const s of ['L', 'R']) {
    const hip = J['hip' + s], knee = J['knee' + s];
    parts.push(gpiece('Trousers', tube([hip[0] * 1.02, 0.9, hip[2]], [knee[0], 0.42, knee[2] * 0.6], 0.095, 0.07, 14), '#cfc4a2', 'cotton', CLOTH, { kind: 'fabric', color: '#cfc4a2', rough: 0.9 }));
  }
  // sea boots to below the knee: a shaft, its turned-down cuff, the foot and its sole
  for (const s of ['L', 'R']) {
    const ank = J['ank' + s], knee = J['knee' + s];
    const leather = { kind: 'leather', color: '#2a1b11', rough: 0.5 };
    parts.push(gpiece('Boots', tube([ank[0], 0.08, ank[2]], [knee[0], 0.47, knee[2] * 0.7], 0.06, 0.07, 10), '#2a1b11', 'fabric', STIFF, leather));
    parts.push(gpiece('Boots', tube([knee[0], 0.44, knee[2] * 0.7], [knee[0], 0.52, knee[2] * 0.7], 0.082, 0.085, 2), '#3a2616', 'fabric', STIFF, { ...leather, color: '#3a2616' }));
    const foot = new THREE.SphereGeometry(0.06, 18, 10).scale(0.85, 0.75, 2.1).translate(ank[0], 0.05, ank[2] + 0.07);
    parts.push(gpiece('Boots', foot, '#2a1b11', 'fabric', STIFF, leather));
    parts.push(gpiece('Boots', new THREE.BoxGeometry(0.1, 0.02, 0.27).translate(ank[0], 0.01, ank[2] + 0.07), '#17100a', 'rubber', { role: 'body', hit: 'normal', body: 'soft' }, { kind: 'leather', color: '#17100a', rough: 0.7 }));
  }
  const m = mergeAll(parts);
  // taller and broader than the soldier (1.86 m): a figure made from another picture
  const sx = 1.12, sy = 1.86 / 1.755, sz = 1.1;
  for (let i = 0; i < m.pos.length; i += 3) (m.pos[i] *= sx), (m.pos[i + 1] *= sy), (m.pos[i + 2] *= sz);
  return m;
}

export const FIGURE_EXAMPLES = [
  {
    id: 'creatures/humans/pirate', name: 'Pirate', tags: ['figure', 'pirate', 'person', 'character'], kind: 'character', category: 'Figures (as a picture makes them)',
    notes: 'A pirate as a picture makes a figure (TRELLIS: one standing shell, no skeleton), split into pieces: Head, Hands, Hat (a tricorne), Jacket (a long red coat), Shirt collar, Belt, Trousers and Boots. Save a piece as a garment (📦 Objects › Pieces › 👕) and another figure wears it (FEAT-204): the hat at his head, the jacket and boots fitted to his body and skinned to his bones.',
    mesh: pirateMesh,
  },
];
