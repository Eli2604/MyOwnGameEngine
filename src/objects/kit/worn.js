/**
 * What a figure wears that is small and close to him (FEAT-198): glasses (clear, sun, reading), a wristwatch, a
 * ring, a necklace with a pendant, earrings — 📦 library objects, each authored in the frame of the attach point it
 * is worn at (rig/attachPoints.js: the human's rig file), its origin the point (entry transform pivot 'origin'), so
 * operator/kitGear.js places it there as it is, and an edit of it in 📦 Objects is what he wears.
 *
 *   eyes    (the head's frame, origin the nose's bridge): the glasses' lenses on a shell round his face, each eye's
 *           rounded box (operator/sculpt.js's sunglasses were these: the lenses sim/traceMap.js's inLens), the frame
 *           round them, the bridge, the arms back to his ears
 *   wristL  (y along his forearm, z the back of his wrist): the watch's strap round it, its case, dial and crystal
 *   fingerL/R (y along the finger): a gold band
 *   neck    (y up his neck, z ahead): the chain round its base, the pendant at the front
 *   ears    (the head's frame, origin between his ears): a gold hoop at each lobe
 *
 * Also lensGeometry (the lens and its rim, head frame), shared with kitGear's fallback and the trace map's lenses.
 */
import * as THREE from 'three';
import { fromGeometry } from '../design.js';
import { paint, mergeAll, GLASS } from './pieceHelpers.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
/** The nose's bridge in the head's frame (the eyes point of rig/attachPoints.js's built-in file). */
export const EYES_AT = [0, 0.0285, 0.1097];

/**
 * A lens of a pair of glasses in his head's frame (an eye's rounded box, the outer side a little lower, on the shell
 * round his face): rings from its middle to its rim, each vertex on the shell. k: its size (1 the sunglasses'), dy:
 * lowered by (m; reading glasses' half-moons). → { lens (BufferGeometry), rim (the frame's line, Vector3s) }.
 */
export function lensGeometry(s, { k = 1, dy: lower = 0 } = {}) {
  const shellZ = (x, y) => 0.0115 + 0.1 * Math.sqrt(Math.max(0, 1 - (x / 0.087) ** 2 - ((y - 0.022) / 0.098) ** 2));
  const at = (dx, dy, lift) => {
    const x = s * (0.0345 + dx), y = 0.0215 - (0.0025 * dx) / 0.02 + dy - lower;
    return [x, y, shellZ(x, y) + lift];
  };
  const out = [];
  for (const [cx, cy, a0] of [[0.0145, 0.0075, 0], [-0.0145, 0.0075, 0.5], [-0.0145, -0.0075, 1], [0.0145, -0.0075, 1.5]])
    for (let i = 0; i < 10; i++) {
      const a = (a0 + (i / 9) * 0.5) * Math.PI;
      out.push([k * (cx + 0.0085 * Math.cos(a)), k * (cy + 0.0085 * Math.sin(a)) * (lower ? 0.7 : 1)]);
    }
  const R = 4, n = out.length, P = [], N = [], I = [];
  const push = (p) => {
    P.push(...p);
    const g = V(p[0] / 0.087 ** 2, (p[1] - 0.022) / 0.098 ** 2, (p[2] - 0.0115) / 0.1 ** 2).normalize();
    N.push(g.x, g.y, g.z);
  };
  push(at(0, 0, 0.0004));
  for (let r = 1; r <= R; r++) for (const [dx, dy] of out) push(at((dx * r) / R, (dy * r) / R, 0.0004));
  const vi = (r, i) => (r === 0 ? 0 : 1 + (r - 1) * n + (i % n));
  const tri = (a, b, c) => {
    // (wound to face out of the shell)
    const A = V(P[a * 3], P[a * 3 + 1], P[a * 3 + 2]), B = V(P[b * 3], P[b * 3 + 1], P[b * 3 + 2]), C2 = V(P[c * 3], P[c * 3 + 1], P[c * 3 + 2]);
    const f = B.sub(A).cross(C2.sub(A)).dot(V(N[a * 3], N[a * 3 + 1], N[a * 3 + 2]));
    if (f >= 0) I.push(a, b, c);
    else I.push(a, c, b);
  };
  for (let i = 0; i < n; i++) tri(0, vi(1, i), vi(1, i + 1));
  for (let r = 1; r < R; r++) for (let i = 0; i < n; i++) (tri(vi(r, i), vi(r + 1, i), vi(r + 1, i + 1)), tri(vi(r, i), vi(r + 1, i + 1), vi(r, i + 1)));
  const lens = new THREE.BufferGeometry();
  lens.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  lens.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  lens.setIndex(I);
  const rim = out.map(([dx, dy]) => V(...at(dx, dy, 0.0008)));
  return { lens, rim };
}

/** A piece from a three.js geometry: one region (its name, colour, sim material, physics, look). */
export const gpiece = (name, geo, color, material, phys = { role: 'body' }, look = null) => {
  // (a look needs its name: render/materialLibrary.js normalizeLibMaterial keeps none without one, and the region then
  // falls back to its simulated stuff's look: a sunglass lens clear glass)
  const m = paint(fromGeometry(geo), { name, color, material, phys, ...(look ? { look: { name, ...look } } : {}) });
  geo.dispose();
  return m;
};
/** A rod from a to b (a frame's arm, the bridge). */
const rod = (a, b, r, seg = 6) => {
  const A = V(...a), B = V(...b);
  const g = new THREE.CylinderGeometry(r, r, A.distanceTo(B), seg, 1, false);
  const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), B.clone().sub(A).normalize());
  g.applyQuaternion(q);
  const c = A.clone().lerp(B, 0.5);
  g.translate(c.x, c.y, c.z);
  return g;
};
const toEyes = (g) => g.translate(-EYES_AT[0], -EYES_AT[1], -EYES_AT[2]);

/** A pair of glasses (head frame moved to the nose's bridge): Lens ×2, Frame (rims, bridge, arms). */
function glassesMesh({ lensCol, lensLook, frameCol, frameLook, wire = 0.0018, k = 1, dy = 0 }) {
  const out = [];
  for (const s of [-1, 1]) {
    const { lens, rim } = lensGeometry(s, { k, dy });
    out.push(gpiece('Lens', toEyes(lens), lensCol, 'glass', GLASS, lensLook));
    out.push(gpiece('Frame', toEyes(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(rim, true), 48, wire, 5, true)), frameCol, 'plastic', { role: 'body', hit: 'weak' }, frameLook));
    out.push(gpiece('Frame', toEyes(rod([s * 0.0745, 0.0305, 0.058], [s * 0.083, 0.029, -0.008], wire * 0.9)), frameCol, 'plastic', { role: 'body', hit: 'weak' }, frameLook));
    // (the arm's front: from the lens's outer rim back to the hinge)
    out.push(gpiece('Frame', toEyes(rod(rim[0].toArray(), [s * 0.0745, 0.0305, 0.058], wire * 0.9)), frameCol, 'plastic', { role: 'body', hit: 'weak' }, frameLook));
  }
  out.push(gpiece('Frame', toEyes(rod([-0.0105 * k, 0.0285 - dy, 0.1097], [0.0105 * k, 0.0285 - dy, 0.1097], wire * 1.05)), frameCol, 'plastic', { role: 'body', hit: 'weak' }, frameLook));
  return mergeAll(out);
}
const GOLD = { kind: 'gold', color: '#ffcc6a', rough: 0.22, metal: 1 };
const JEWEL = { role: 'metal part', hit: 'weak' };

/** Clear glasses (FEAT-197's: what is thrown at him beads and runs on the lenses). */
export const clearGlassesMesh = () => glassesMesh({ lensCol: '#d4dde0', lensLook: { kind: 'glass', color: '#d4dde0', rough: 0.04 }, frameCol: '#17191b', frameLook: { kind: 'plastic', color: '#17191b', rough: 0.3 } });
/** Sunglasses (the soldier's: once sculpted into his head, operator/sculpt.js). */
export const sunglassesMesh = () => glassesMesh({ lensCol: '#0d0b08', lensLook: { kind: 'plastic', color: '#0d0b08', rough: 0.05 }, frameCol: '#151618', frameLook: { kind: 'plastic', color: '#151618', rough: 0.55 }, wire: 0.0022 });
/** Reading glasses: half-moon lenses lower on the nose, a thin gold wire frame. */
export const readingGlassesMesh = () => glassesMesh({ lensCol: '#e0e6e8', lensLook: { kind: 'glass', color: '#e0e6e8', rough: 0.04 }, frameCol: '#c9a24a', frameLook: GOLD, wire: 0.0011, k: 0.82, dy: 0.004 });

/** A wristwatch on the left wrist (y along the forearm, z the back of the wrist): Strap, Case, Dial, Crystal, Hands. */
export function watchMesh() {
  const strap = new THREE.TorusGeometry(0.033, 0.0055, 6, 32);
  strap.rotateX(Math.PI / 2);
  strap.scale(1, 1.6, 0.86);
  const cyl = (r, h, z, seg = 24) => new THREE.CylinderGeometry(r, r, h, seg).rotateX(Math.PI / 2).translate(0, 0, z);
  const hand = (w, l, a) => new THREE.BoxGeometry(w, l, 0.0006).translate(0, l / 2, 0).rotateZ(a).translate(0, 0, 0.0378);
  return mergeAll([
    gpiece('Strap', strap, '#3a2416', 'fabric', { role: 'body', hit: 'weak' }, { kind: 'leather', color: '#3a2416', rough: 0.55 }),
    gpiece('Case', cyl(0.0175, 0.008, 0.0325), '#b8bcc0', 'steel', { role: 'metal part', hit: 'normal' }, { kind: 'steel', color: '#b8bcc0', rough: 0.25, metal: 1 }),
    gpiece('Dial', cyl(0.0148, 0.0012, 0.0368), '#f2efe6', 'ceramic', { role: 'body', hit: 'weak' }, { kind: 'ceramic', color: '#f2efe6', rough: 0.3 }),
    gpiece('Hands', hand(0.0012, 0.009, 0.6), '#111111', 'steel', { role: 'metal part', hit: 'weak' }, { kind: 'paint', color: '#111111', rough: 0.4 }),
    gpiece('Hands', hand(0.0009, 0.0125, -1.9), '#111111', 'steel', { role: 'metal part', hit: 'weak' }, { kind: 'paint', color: '#111111', rough: 0.4 }),
    gpiece('Crystal', cyl(0.0152, 0.0012, 0.0384), '#e8f0f2', 'glass', GLASS, { kind: 'glass', color: '#e8f0f2', rough: 0.03 }),
    gpiece('Crown', new THREE.CylinderGeometry(0.0022, 0.0022, 0.004, 10).rotateZ(Math.PI / 2).translate(0.0195, 0, 0.0325), '#b8bcc0', 'steel', { role: 'metal part', hit: 'weak' }, { kind: 'steel', color: '#b8bcc0', rough: 0.25, metal: 1 }),
  ]);
}
/** A ring (y along the finger): a gold band. */
export function ringMesh() {
  const band = new THREE.TorusGeometry(0.0095, 0.0019, 8, 28);
  band.rotateX(Math.PI / 2);
  band.scale(1, 1.4, 1);
  return mergeAll([gpiece('Band', band, '#ffcc6a', 'brass', JEWEL, GOLD), gpiece('Stone', new THREE.IcosahedronGeometry(0.0026, 1).translate(0, 0, 0.0115), '#9a1426', 'glass', GLASS, { kind: 'glass', color: '#9a1426', rough: 0.05 })]);
}
/** A necklace round the neck's base (y up the neck): the Chain and a Pendant at the front. */
export function necklaceMesh() {
  const chain = new THREE.TorusGeometry(0.064, 0.0015, 5, 56);
  chain.rotateX(Math.PI / 2);
  chain.scale(1, 1, 0.9);
  const pend = new THREE.SphereGeometry(0.0058, 10, 8);
  pend.scale(1, 1.4, 0.6);
  pend.translate(0, -0.012, 0.0585);
  const bail = new THREE.TorusGeometry(0.0022, 0.0006, 4, 10).translate(0, -0.0035, 0.0578);
  return mergeAll([gpiece('Chain', chain, '#ffcc6a', 'brass', JEWEL, GOLD), gpiece('Pendant', pend, '#ffcc6a', 'brass', JEWEL, GOLD), gpiece('Pendant', bail, '#ffcc6a', 'brass', JEWEL, GOLD)]);
}
/** Earrings (the head's frame from between the ears): a gold Hoop at each lobe. */
export function earringsMesh() {
  return mergeAll([-1, 1].map((s) => gpiece('Hoop', new THREE.TorusGeometry(0.0075, 0.0011, 5, 20).rotateY(Math.PI / 2).translate(s * 0.079, 0, 0), '#ffcc6a', 'brass', JEWEL, GOLD)));
}

const ORIGIN = { scale: 1, up: 'y', rot: [0, 0, 0], pivot: 'origin' };
/** The recipes (ai/agentKit.js FACEGEAR glasses, sunglasses, reading; ACCESSORIES watch, ringL/R, necklace, earrings). */
export const WORN_EXAMPLES = [
  { id: 'kit/headgear/glasses', name: 'Glasses (clear)', tags: ['garment', 'glasses', 'eyewear', 'worn:eyes'], kind: 'garment', kg: 0.03, transform: ORIGIN, notes: 'Clear glasses worn at the eyes (the nose’s bridge its origin): two Lenses on a shell round the face and the Frame. What is thrown at him beads and runs on the lenses (FEAT-197).', mesh: clearGlassesMesh },
  { id: 'kit/headgear/sunglasses', name: 'Sunglasses', tags: ['garment', 'glasses', 'eyewear', 'worn:eyes'], kind: 'garment', kg: 0.03, transform: ORIGIN, notes: 'Dark sunglasses worn at the eyes: the soldier’s, once sculpted into his head (operator/sculpt.js), now an object he wears.', mesh: sunglassesMesh },
  { id: 'kit/headgear/reading-glasses', name: 'Reading glasses', tags: ['garment', 'glasses', 'eyewear', 'worn:eyes'], kind: 'garment', kg: 0.02, transform: ORIGIN, notes: 'Half-moon reading glasses low on the nose, a thin gold wire frame.', mesh: readingGlassesMesh },
  { id: 'kit/jewellery/watch', name: 'Wristwatch', tags: ['garment', 'watch', 'jewellery', 'worn:wristL'], kind: 'gear', kg: 0.08, transform: ORIGIN, notes: 'A wristwatch worn at the left wrist (y along the forearm, its face on the back of the wrist): a leather Strap, a steel Case, the Dial, Hands and Crystal.', mesh: watchMesh },
  { id: 'kit/jewellery/ring', name: 'Ring', tags: ['garment', 'ring', 'jewellery', 'worn:fingerL'], kind: 'gear', kg: 0.01, transform: ORIGIN, notes: 'A gold ring with a red stone, worn on a ring finger (y along it).', mesh: ringMesh },
  { id: 'kit/jewellery/necklace', name: 'Necklace', tags: ['garment', 'necklace', 'jewellery', 'worn:neck'], kind: 'gear', kg: 0.03, transform: ORIGIN, notes: 'A gold chain round the neck’s base with a pendant at the front.', mesh: necklaceMesh },
  { id: 'kit/jewellery/earrings', name: 'Earrings', tags: ['garment', 'earrings', 'jewellery', 'worn:ears'], kind: 'gear', kg: 0.01, transform: ORIGIN, notes: 'A pair of gold hoops, one at each lobe (the origin between the ears).', mesh: earringsMesh },
];
