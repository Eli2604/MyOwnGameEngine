import * as THREE from 'three';
import { material } from './pbr.js';
import { VillageDrawing } from './villageDrawing.js';
import { Parts, box, boxMinMax, beam, rod, lathe, lump, ring, mat4, tint, prism, merge, clean } from './villageKit.js';
import { MAT } from '../sim/materials.js';
import { F_HIDDEN } from '../sim/world.js';
import { jetPath, bridgeTip } from '../sim/castleCourt.js';
import { mulberry32 } from '../sim/rng.js';
import { patchShader } from './shaderPatch.js';
import { sagAt } from '../sim/lines.js';
import { mat } from './materials.js';
import { cullDynamic } from './culling.js';

/**
 * The castle's court and approach drawn (library/models/castleCourt.json, sim/castleCourt.js; PLAN3 BR),
 * in the castle's frame (the prop's place and heading are the castle's):
 *
 *  - the masonry, modelled over its voxels and tied to them as the village's is
 *    (render/villageDrawing.js: it chars, soots, goes as they go): the pond's coping (curved
 *    stones with a rounded nosing), its lining under the water, the flagstones round it and up to
 *    the fountain wall; the wall itself (a moulded plinth, coursed ashlar, pilasters, a cornice and
 *    a gabled coping, a scallop-shell niche over the middle spout, rosettes over the others) and its
 *    lion heads (a rayed mane, the brow, muzzle and open mouth, a bronze pipe); the ditch's
 *    revetment walls; the windlass in the gate passage;
 *  - the water's jets: a stream along each arc (its water streaming along it), spray shed from
 *    it, the splash where it comes down (the ripples are the pond's own: sim/wading.js rings);
 *    lily pads and two flowers on the pond;
 *  - the drawbridge on its hinge, turned as the simulation turns it: oak planks on stringers, iron
 *    straps and nails, the end beam and its eye plates, the hinge knuckles; charring as its voxels
 *    char, gone when they have burnt; the chains from it up into the gatehouse, wound in as it rises
 *    (taut moving, a little slack resting); the windlass's wheel turning;
 *  - an old tree's hollow (models/tree.js ancientOak: t.hollow), a dark opening in its bole.
 */

/** The court's static masonry and carving as village parts (tied to their voxels by the drawing). */
export function buildCourt(p, seed = 1) {
  const B = new Parts(seed * 31 + 7);
  const R = B.R;
  const { P, R: Rp, lining, fx, fz0, fz1, fH } = p;
  const stoneTint = () => tint(R, 0.07, 0.03, [0.98, 0.95, 0.9]);
  // ---- the pond's coping: curved stones round the water, a rounded nosing over it
  const n = 22;
  const r0 = Rp - 0.06, r1 = Rp + lining;
  const cop = (a0, da) => lathe([[r0, -0.04], [r0 - 0.02, 0.2], [r0 + 0.02, 0.29], [r0 + 0.08, 0.33], [r1 - 0.03, 0.33], [r1, 0.3], [r1, -0.04]], 5, a0, da);
  for (let k = 0; k < n; k++) {
    const a0 = (k / n) * Math.PI * 2 + 0.004, da = (Math.PI * 2) / n - 0.008;
    const g = cop(a0, da).translate(P[0], 0, P[2]);
    const am = a0 + da / 2;
    const cx = P[0] + Math.sin(am) * (Rp + lining / 2), cz = P[2] + Math.cos(am) * (Rp + lining / 2);
    B.piece('ashlar', g, { tint: stoneTint(), name: 'coping', bind: [[cx - 0.4, -0.1, cz - 0.4], [cx + 0.4, 0.35, cz + 0.4]] });
  }
  // its lining under the water (seen through it) and its floor
  B.piece('stone', lathe([[Rp, -p.D], [Rp, -0.02]], 40, 0, Math.PI * 2).translate(P[0], 0, P[2]), { tint: [0.62, 0.6, 0.52], name: 'lining', bind: [[P[0] - Rp - 0.3, -p.D - 0.3, P[2] - Rp - 0.3], [P[0] + Rp + 0.3, -0.1, P[2] + Rp + 0.3]] });
  // (the lathe faces outward: its inside is what is seen; a second, turned in)
  B.piece('stone', lathe([[Rp - 0.001, -0.02], [Rp - 0.001, -p.D]], 40).translate(P[0], 0, P[2]), { tint: [0.55, 0.55, 0.47], name: 'lining', bind: [[P[0] - Rp - 0.3, -p.D - 0.3, P[2] - Rp - 0.3], [P[0] + Rp + 0.3, -0.1, P[2] + Rp + 0.3]] });
  B.piece('stone', lathe([[0.001, -p.D], [Rp, -p.D]], 40).translate(P[0], 0, P[2]), { tint: [0.45, 0.46, 0.36], name: 'floor', bind: [[P[0] - Rp, -p.D - 0.35, P[2] - Rp], [P[0] + Rp, -p.D, P[2] + Rp]] });
  // ---- the flagstones round the pond, out to the wall: two rings of slabs, then a strip
  const slab = (pts, y0 = -0.05, y1 = 0.045) => {
    // (a convex slab: its outline in x-z; its top a touch domed at the middle)
    const c = pts.reduce((a, q) => [a[0] + q[0] / pts.length, a[1] + q[1] / pts.length], [0, 0]);
    const sh = pts.map((q) => [q[0] + (c[0] - q[0]) * 0.03, q[1] + (c[1] - q[1]) * 0.03]);
    const g = prism(ccw(sh.map(([x, z]) => [x, -z])), y1 - y0).rotateX(-Math.PI / 2).translate(0, y0, 0);
    return g;
  };
  for (const [ra, rb, m] of [[r1 + 0.01, r1 + 0.55, 26], [r1 + 0.56, r1 + 1.05, 32]]) {
    let a = R() * 0.2;
    while (a < Math.PI * 2 - 0.05) {
      const da = Math.min(Math.PI * 2 - a, ((Math.PI * 2) / m) * (0.7 + R() * 0.6));
      const q = [[ra, a], [rb, a], [rb, a + da], [ra, a + da]].map(([r, t]) => [P[0] + Math.sin(t) * r, P[2] + Math.cos(t) * r]);
      // (none under the fountain wall)
      if (!q.some(([x]) => x > fx - 0.02)) {
        const cx = (q[0][0] + q[2][0]) / 2, cz = (q[0][1] + q[2][1]) / 2;
        B.piece('ashlar', slab(q), { tint: tint(R, 0.09, 0.03, [0.9, 0.88, 0.84]), name: 'flag', bind: [[cx - 0.35, -0.3, cz - 0.35], [cx + 0.35, 0.05, cz + 0.35]] });
      }
      a += da;
    }
  }
  // (a strip of rectangular flags between the rings and the wall's foot)
  for (let x = P[0] + Rp; x < fx - 0.05; x += 0.5)
    for (let z = fz0 - 0.2; z < fz1 + 0.2; z += 0.6 + (R() - 0.5) * 0.1) {
      const xa = x, xb = Math.min(fx - 0.03, x + 0.48), za = z, zb = Math.min(fz1 + 0.2, z + 0.58);
      const mid = [(xa + xb) / 2, (za + zb) / 2];
      if (Math.hypot(mid[0] - P[0], mid[1] - P[2]) < r1 + 1.08 || xb - xa < 0.1) continue;
      B.piece('ashlar', slab([[xa, za], [xb, za], [xb, zb], [xa, zb]]), { tint: tint(R, 0.09, 0.03, [0.9, 0.88, 0.84]), name: 'flag', bind: [[xa, -0.3, za], [xb, 0.05, zb]] });
    }
  // ---- the fountain wall: plinth, coursed ashlar, pilasters, cornice, coping
  const t = 0.65;
  const xb = fx + t;
  const wb = (name) => ({ tint: stoneTint(), name, bind: null });
  B.piece('ashlar', [box(t + 0.24, 0.32, fz1 - fz0 + 0.24, fx + t / 2, 0.16, (fz0 + fz1) / 2), box(t + 0.12, 0.08, fz1 - fz0 + 0.12, fx + t / 2, 0.36, (fz0 + fz1) / 2)], { ...wb('plinth'), bind: [[fx - 0.12, -0.1, fz0 - 0.12], [xb + 0.12, 0.42, fz1 + 0.12]] });
  // (the mortar behind the blocks: their joints show it)
  B.piece('stone', box(t - 0.04, fH - 0.75, fz1 - fz0 - 0.04, fx + t / 2, 0.4 + (fH - 0.75) / 2, (fz0 + fz1) / 2), { tint: [0.62, 0.6, 0.56], name: 'stone', bind: [[fx, 0.4, fz0], [xb, fH - 0.35, fz1]] });
  const courses = Math.round((fH - 0.75) / 0.37);
  const ch = (fH - 0.75) / courses;
  for (let c = 0; c < courses; c++) {
    const y0 = 0.4 + c * ch;
    let z = fz0 + 0.42 + (c % 2 ? 0.3 : 0);
    let za = fz0 + 0.42;
    while (za < fz1 - 0.43) {
      const zb = Math.min(fz1 - 0.42, z + 0.55 + R() * 0.35);
      const len = zb - za - 0.012;
      if (len > 0.08) {
        const g = prism([[-t / 2 + 0.015, 0], [t / 2 - 0.015, 0], [t / 2, 0.02], [t / 2, ch - 0.032], [t / 2 - 0.015, ch - 0.012], [-t / 2 + 0.015, ch - 0.012], [-t / 2, ch - 0.032], [-t / 2, 0.02]].map(([a, b]) => [a, b]), len).translate(fx + t / 2, y0, za + 0.006);
        B.piece('ashlar', g, { tint: stoneTint(), name: 'block', bind: [[fx, y0, za], [xb, y0 + ch, zb]] });
      }
      za = zb;
      z = zb;
    }
  }
  // pilasters at its ends, standing proud, with a base and a capital
  for (const zc of [fz0 + 0.2, fz1 - 0.2]) {
    B.piece('ashlar', [box(t + 0.14, fH - 0.75, 0.46, fx + t / 2 - 0.02, 0.4 + (fH - 0.75) / 2, zc), box(t + 0.22, 0.12, 0.54, fx + t / 2 - 0.02, 0.46, zc), box(t + 0.24, 0.1, 0.56, fx + t / 2 - 0.02, fH - 0.4, zc)], { tint: stoneTint(), name: 'pilaster', bind: [[fx - 0.12, 0.4, zc - 0.28], [xb + 0.12, fH - 0.35, zc + 0.28]] });
  }
  // the cornice: fascia, corona, a cyma (stepped out over the face), and the gabled coping
  const zl = fz1 - fz0 + 0.3, zm = (fz0 + fz1) / 2;
  B.piece('ashlar', [box(t + 0.12, 0.1, zl - 0.1, fx + t / 2, fH - 0.3, zm), box(t + 0.26, 0.12, zl, fx + t / 2, fH - 0.19, zm), box(t + 0.32, 0.07, zl + 0.08, fx + t / 2, fH - 0.095, zm)], { ...wb('cornice'), bind: [[fx - 0.16, fH - 0.35, fz0 - 0.2], [xb + 0.16, fH, fz1 + 0.2]] });
  B.piece('ashlar', prism([[-t / 2 - 0.12, 0], [t / 2 + 0.12, 0], [0, 0.24]], zl + 0.02).translate(fx + t / 2, fH - 0.06, fz0 - 0.16), { ...wb('coping'), bind: [[fx - 0.16, fH - 0.1, fz0 - 0.2], [xb + 0.16, fH + 0.3, fz1 + 0.2]] });
  // ---- the carving: a scallop-shell niche over the middle spout, rosettes over the others, lions
  const mid = p.spouts[1];
  const shY = mid.p[1] + 0.42;
  {
    // the niche: an arched recess (a dark back), its shell: ribs fanning from its foot
    const sz = mid.p[2];
    B.piece('stone', box(0.02, 0.7, 0.62, fx - 0.004, shY + 0.1, sz), { tint: [0.38, 0.37, 0.35], name: 'niche', bind: [[fx - 0.05, shY - 0.25, sz - 0.35], [fx + 0.1, shY + 0.45, sz + 0.35]] });
    const ribs = [];
    for (let k = 0; k < 9; k++) {
      const a = -Math.PI / 2 + ((k + 0.5) / 9) * Math.PI;
      const tip = [fx - 0.07, shY - 0.18 + 0.42 * Math.cos(a), sz + 0.32 * Math.sin(a)];
      ribs.push(rod([fx - 0.03, shY - 0.18, sz], tip, 0.028, 0.045, 6));
    }
    ribs.push(lathe([[0.001, 0], [0.09, 0.02], [0.1, 0.05], [0.001, 0.06]], 10).rotateZ(Math.PI / 2).translate(fx + 0.02, shY - 0.18, sz));
    B.piece('ashlar', ribs, { tint: stoneTint(), name: 'shell', bind: [[fx - 0.12, shY - 0.25, sz - 0.4], [fx + 0.05, shY + 0.35, sz + 0.4]] });
  }
  for (const s of [p.spouts[0], p.spouts[2]]) {
    const ry = s.p[1] + 0.62, rz = s.p[2];
    const pet = [lathe([[0.001, 0], [0.07, 0.01], [0.08, 0.04], [0.001, 0.05]], 12).rotateZ(Math.PI / 2).translate(fx + 0.01, ry, rz)];
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      pet.push(lump(0.075, [0.45, 1, 0.55], 0.06, R, 1).rotateX(a).translate(fx - 0.02, ry + Math.cos(a) * 0.12, rz + Math.sin(a) * 0.12));
    }
    pet.push(lathe([[0.2, -0.01], [0.215, 0.02], [0.2, 0.04]], 24).rotateZ(Math.PI / 2).translate(fx + 0.02, ry, rz));
    B.piece('ashlar', pet, { tint: stoneTint(), name: 'rosette', bind: [[fx - 0.12, ry - 0.25, rz - 0.25], [fx + 0.05, ry + 0.25, rz + 0.25]] });
  }
  for (const s of p.spouts) lionHead(B, R, fx, s, stoneTint());
  // ---- the ditch's revetments: coursed blocks on its faces, a kerb along their tops
  const dd = p.ditchDepth;
  for (const [x, face] of [[p.ditchNear, -1], [p.ditchFar, 1]]) {
    const nC = Math.round(dd / 0.42);
    const hc = dd / nC;
    for (let c = 0; c < nC; c++) {
      const y0 = -dd + c * hc;
      let za = -p.ditchHalf + (c % 2 ? 0.35 : 0);
      if (c % 2) za = -p.ditchHalf;
      while (za < p.ditchHalf - 0.05) {
        const zb = Math.min(p.ditchHalf, za + 0.7 + R() * 0.45);
        const g = prism([[0, 0.01], [0.22, 0.01], [0.24, 0.03], [0.24, hc - 0.03], [0.22, hc - 0.01], [0, hc - 0.01]], zb - za - 0.012);
        g.translate(0, y0, za + 0.006);
        if (face > 0) g.scale(-1, 1, 1);
        g.translate(x + (face > 0 ? 0.02 : -0.02), 0, 0);
        if (face > 0) flipNormals(g);
        B.piece('ashlar', g, { tint: tint(R, 0.08, 0.03, [0.84, 0.82, 0.78]), name: 'revetment', bind: face < 0 ? [[x, y0, za], [x + 0.6, y0 + hc, zb]] : [[x - 0.6, y0, za], [x, y0 + hc, zb]] });
        za = zb;
      }
    }
    B.piece('ashlar', box(0.5, 0.16, p.ditchHalf * 2, x + (face < 0 ? 0.25 : -0.25), -0.06, 0), { tint: tint(R, 0.05, 0.02, [0.92, 0.9, 0.86]), name: 'kerb', bind: face < 0 ? [[x, -0.3, -p.ditchHalf], [x + 0.6, 0.1, p.ditchHalf]] : [[x - 0.6, -0.3, -p.ditchHalf], [x, 0.1, p.ditchHalf]] });
  }
  // ---- the windlass in the gate passage: its frames, its drum (the wheel turns: animated)
  {
    const wx = p.wx, zc = -p.gateWidth / 2 + 0.3;
    const posts = [];
    for (const x of [wx - 0.42, wx + 0.42]) {
      posts.push(beam([x, 0, zc - 0.22], [x, 1.1, zc - 0.05], 0.12, 0.12, 0.01));
      posts.push(beam([x, 0, zc + 0.22], [x, 1.1, zc + 0.05], 0.12, 0.12, 0.01));
      posts.push(beam([x, 0.05, zc - 0.25], [x, 0.05, zc + 0.25], 0.12, 0.1, 0.01));
    }
    B.piece('oak', posts, { tint: [0.78, 0.7, 0.62], name: 'windlass', bind: [[wx - 0.5, 0, zc - 0.3], [wx + 0.5, 1.25, zc + 0.3]] });
  }
  return { parts: B };
}

/** A polygon counter-clockwise (prism's sections are: their sides face out). */
function ccw(poly) {
  let a = 0;
  for (let k = 0; k < poly.length; k++) {
    const p = poly[k], q = poly[(k + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a < 0 ? poly.slice().reverse() : poly;
}

/** n of a mirrored geometry flipped back outward (its winding turned). */
function flipNormals(g) {
  const p = g.attributes.position.array;
  for (let k = 0; k < p.length; k += 9)
    for (let e = 0; e < 3; e++) {
      const t = p[k + 3 + e];
      p[k + 3 + e] = p[k + 6 + e];
      p[k + 6 + e] = t;
    }
  const n = g.attributes.normal.array;
  for (let k = 0; k < n.length; k += 9)
    for (let e = 0; e < 3; e++) {
      const t = n[k + 3 + e];
      n[k + 3 + e] = n[k + 6 + e];
      n[k + 6 + e] = t;
    }
  g.attributes.position.needsUpdate = true;
  g.attributes.normal.needsUpdate = true;
  return g;
}

/** A lion's head on the wall at a spout: a rayed mane, brow and muzzle, the open mouth and its bronze pipe. */
function lionHead(B, R, fx, s, tnt) {
  const [mx, my, mz] = s.p; // (the jet's mouth)
  const cx = fx, cy = my + 0.1, cz = mz;
  const g = [];
  // the mane: a disc of locks fanning out round the face, two rows
  g.push(lump(0.27, [0.32, 1, 1], 0.12, R, 1).translate(cx - 0.04, cy, cz));
  for (let row = 0; row < 2; row++)
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + row * 0.22;
      const rr = row ? 0.25 : 0.19;
      g.push(lump(row ? 0.08 : 0.075, [0.6, 1.25, 0.8], 0.1, R, 1).rotateX(-a).translate(cx - 0.08 - (row ? 0 : 0.03), cy + Math.cos(a) * rr, cz + Math.sin(a) * rr));
    }
  // the face: brow, eyes deep under it, the nose's ridge, the cheeks and muzzle, the chin, ears
  g.push(lump(0.15, [0.75, 1.0, 0.82], 0.05, R, 1).translate(cx - 0.17, cy + 0.02, cz));
  g.push(lump(0.1, [0.6, 0.38, 1.25], 0.05, R, 1).translate(cx - 0.25, cy + 0.1, cz));
  g.push(lump(0.05, [1.5, 0.8, 0.75], 0.04, R, 1).translate(cx - 0.3, cy + 0.0, cz));
  for (const sd of [-1, 1]) {
    g.push(lump(0.075, [0.8, 0.8, 0.85], 0.05, R, 1).translate(cx - 0.29, cy - 0.07, cz + sd * 0.06));
    g.push(lump(0.045, [0.7, 1, 0.8], 0.08, R, 1).translate(cx - 0.12, cy + 0.17, cz + sd * 0.13));
  }
  g.push(lump(0.06, [0.8, 0.55, 0.9], 0.05, R, 1).translate(cx - 0.25, cy - 0.17, cz));
  B.piece('ashlar', g, { tint: tnt.map((c) => c * 1.03), name: 'lion', bind: [[cx - 0.4, cy - 0.35, cz - 0.38], [cx + 0.05, cy + 0.38, cz + 0.38]] });
  // the eyes and the mouth: dark hollows
  const dark = [];
  for (const sd of [-1, 1]) dark.push(lump(0.024, [0.6, 0.8, 1.2], 0.05, R, 0).translate(cx - 0.265, cy + 0.06, cz + sd * 0.065));
  dark.push(lump(0.05, [0.6, 0.6, 1.1], 0.05, R, 0).translate(cx - 0.31, cy - 0.12, cz));
  B.piece('coal', dark, { tint: [0.5, 0.48, 0.45], name: 'lion eyes', detail: true, bind: [[cx - 0.4, cy - 0.2, cz - 0.1], [cx - 0.2, cy + 0.1, cz + 0.1]] });
  // the bronze pipe out of its mouth, green with verdigris
  B.piece('steel', [rod([cx - 0.27, my, mz], [mx - 0.02, my, mz], 0.026, 0.022, 10), lathe([[0.022, 0], [0.032, 0.01], [0.03, 0.04], [0.022, 0.045]], 10).rotateZ(Math.PI / 2).translate(mx + 0.015, my, mz)], { tint: [0.42, 0.58, 0.5], name: 'spout', bind: [[mx - 0.05, my - 0.08, mz - 0.08], [cx - 0.2, my + 0.08, mz + 0.08]] });
}

/** A soft round dot (the spray's drops). */
/** The splash of a jet on the pond: its radius (m) on the water. */
export const SPLASH_R = 0.45;
const fr = (v) => v - Math.floor(v);
const spH = (x, y) => fr(Math.sin(x * 127.1 + y * 311.7) * 43758.5453);
function spN(x, y) {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  const a = spH(ix, iy), b = spH(ix + 1, iy), c = spH(ix, iy + 1), d = spH(ix + 1, iy + 1);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}
const sst = (e0, e1, x) => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
/**
 * How white the splash is at (x, z) m from where the jet lands, at time t (s), seed its own (the
 * shader's spCover, mirrored for the tests): churned, broken white water at its foot; three rings
 * running out from it, each broken along its round and fading as it spreads; flecks of foam
 * between; nothing at its rim (no disc's edge).
 */
export function splashCover(x, z, t, seed = 0) {
  const qx = x / (2 * SPLASH_R), qz = z / (2 * SPLASH_R);
  const r = Math.hypot(qx, qz) * 2;
  if (r >= 1) return 0;
  const ang = Math.atan2(qz, qx);
  const n = spN(qx * 14 + seed * 7, qz * 14 + t * 3) * 0.6 + spN(qx * 31 - t * 2, qz * 31 - seed) * 0.4;
  const core = (1 - sst(0.1, 0.34, r)) * sst(0.42, 0.6, n + 0.08 * (1 - r));
  let rings = 0;
  for (let k = 0; k < 3; k++) {
    const ph = fr(t * 0.9 + k / 3 + seed);
    const rr = 0.16 + 0.78 * ph, w = 0.035 + 0.03 * ph;
    const broken = sst(0.3, 0.62, spN(ang * 4 + k * 3.1 + seed * 11, ph * 3 + k));
    rings += Math.exp(-(((r - rr) / w) ** 2)) * (1 - ph) * broken;
  }
  const flecks = sst(0.7, 0.88, spN(qx * 45 + seed * 3 + t * 0.5, qz * 45)) * (1 - sst(0.3, 0.9, r));
  return Math.min(1, Math.max(core, rings * 0.75, flecks * 0.6)) * (1 - sst(0.85, 1, r));
}
const SPLASH_GLSL = /* glsl */ `
uniform float uSpT, uSpSeed;
varying vec2 vSpQ;
float spH(vec2 p) { return fract(sin(p.x * 127.1 + p.y * 311.7) * 43758.5453); }
float spN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = spH(i), b = spH(i + vec2(1.0, 0.0)), c = spH(i + vec2(0.0, 1.0)), d = spH(i + vec2(1.0, 1.0));
  return a + (b - a) * f.x + (c - a) * f.y + (a - b - c + d) * f.x * f.y;
}
float spCover(vec2 q, float t, float seed) {
  float r = length(q) * 2.0;
  if (r >= 1.0) return 0.0;
  float ang = atan(q.y, q.x);
  float n = spN(q * 14.0 + vec2(seed * 7.0, t * 3.0)) * 0.6 + spN(q * 31.0 - vec2(t * 2.0, seed)) * 0.4;
  float core = (1.0 - smoothstep(0.1, 0.34, r)) * smoothstep(0.42, 0.6, n + 0.08 * (1.0 - r));
  float rings = 0.0;
  for (int k = 0; k < 3; k++) {
    float ph = fract(t * 0.9 + float(k) / 3.0 + seed);
    float rr = 0.16 + 0.78 * ph, w = 0.035 + 0.03 * ph;
    float broken = smoothstep(0.3, 0.62, spN(vec2(ang * 4.0 + float(k) * 3.1 + seed * 11.0, ph * 3.0 + float(k))));
    rings += exp(-pow((r - rr) / w, 2.0)) * (1.0 - ph) * broken;
  }
  float flecks = smoothstep(0.7, 0.88, spN(q * 45.0 + vec2(seed * 3.0 + t * 0.5, 0.0))) * (1.0 - smoothstep(0.3, 0.9, r));
  return min(1.0, max(core, max(rings * 0.75, flecks * 0.6))) * (1.0 - smoothstep(0.85, 1.0, r));
}`;
/** The splash's material: lit foam, its cover (spCover) its alpha; userData.uTime its clock. */
function splashMaterial(seed) {
  const m = new THREE.MeshStandardMaterial({ color: 0xf2f6f8, roughness: 0.45, transparent: true, depthWrite: false });
  const uT = { value: 0 }, uS = { value: seed };
  m.userData.uTime = uT;
  patchShader(m, 'castleCourt:310', (sh) => {
    sh.uniforms.uSpT = uT;
    sh.uniforms.uSpSeed = uS;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSpQ;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>\nvSpQ = vec2(position.x, position.z) / ${(2 * SPLASH_R).toFixed(3)};`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\n' + SPLASH_GLSL)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= spCover(vSpQ, uSpT, uSpSeed);\nif (diffuseColor.a < 0.01) discard;');
  });
  m.customProgramCacheKey = () => 'jet-splash1';
  return m;
}

function dropTexture() {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 32;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.35, 'rgba(235,245,255,0.85)');
  g.addColorStop(1, 'rgba(220,235,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 32, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Streaks of water along a jet (u along it): bright threads and gaps, scrolled as it flows. */
function streamTexture() {
  if (typeof document === 'undefined' || typeof document.createElement('canvas').getContext !== 'function') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 64;
  const x = c.getContext('2d');
  x.fillStyle = 'rgb(150,150,150)';
  x.fillRect(0, 0, 256, 64);
  for (let k = 0; k < 140; k++) {
    const y = Math.random() * 64, L = 20 + Math.random() * 90, x0 = Math.random() * 256;
    const v = 170 + Math.random() * 85;
    x.strokeStyle = `rgba(${v},${v},${v},${0.35 + Math.random() * 0.5})`;
    x.lineWidth = 1 + Math.random() * 3;
    x.beginPath();
    x.moveTo(x0, y);
    x.lineTo(x0 + L, y + (Math.random() - 0.5) * 3);
    x.stroke();
    x.beginPath();
    x.moveTo(x0 - 256, y);
    x.lineTo(x0 - 256 + L, y);
    x.stroke();
  }
  for (let k = 0; k < 40; k++) {
    x.fillStyle = `rgba(40,40,40,${0.2 + Math.random() * 0.3})`;
    x.fillRect(Math.random() * 256, Math.random() * 64, 6 + Math.random() * 20, 2 + Math.random() * 6);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A tube along pts, its radius r(t) (t 0..1 along it), u along it, v round it. */
function sweptTube(pts, r, sides = 10) {
  const curve = new THREE.CatmullRomCurve3(pts.map((q) => new THREE.Vector3(...q)));
  const n = 48;
  const frames = curve.computeFrenetFrames(n, false);
  const P = [], N = [], U = [], I = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const c = curve.getPointAt(t);
    const rr = r(t);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const nx = Math.cos(a) * frames.normals[i].x + Math.sin(a) * frames.binormals[i].x;
      const ny = Math.cos(a) * frames.normals[i].y + Math.sin(a) * frames.binormals[i].y;
      const nz = Math.cos(a) * frames.normals[i].z + Math.sin(a) * frames.binormals[i].z;
      P.push(c.x + nx * rr, c.y + ny * rr, c.z + nz * rr);
      N.push(nx, ny, nz);
      U.push(t * 3, j / sides);
    }
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j, b = a + sides + 1;
      I.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
  g.setIndex(I);
  return g;
}

/** The drawbridge in its own frame (x out from the hinge along the deck, y up, z across): planks, timbers, iron. */
function bridgeGeometry(L, bw, R) {
  const wood = [], beams = [], iron = [];
  // stringers under it, edge timbers along its sides
  for (const z of [-bw / 2 + 0.35, 0, bw / 2 - 0.35]) beams.push(beam([0.05, -0.12, z], [L - 0.05, -0.12, z], 0.2, 0.18, 0.015));
  for (const s of [-1, 1]) beams.push(beam([0, -0.02, s * (bw / 2 - 0.08)], [L, -0.02, s * (bw / 2 - 0.08)], 0.16, 0.2, 0.02));
  // the deck: planks across, a little uneven, their ends square
  const n = Math.round(L / 0.3);
  for (let k = 0; k < n; k++) {
    const x0 = (k * L) / n + 0.006, x1 = ((k + 1) * L) / n - 0.006;
    const y = 0.02 + (R() - 0.5) * 0.008;
    wood.push(beam([(x0 + x1) / 2, y, -bw / 2 + 0.16], [(x0 + x1) / 2, y, bw / 2 - 0.16], x1 - x0, 0.065, 0.01));
  }
  // the heavy end beam (it bears on the far side) and the hinge's sill beam
  beams.push(beam([L - 0.12, -0.06, -bw / 2], [L - 0.12, -0.06, bw / 2], 0.24, 0.26, 0.02));
  beams.push(beam([0.1, -0.06, -bw / 2], [0.1, -0.06, bw / 2], 0.2, 0.24, 0.02));
  // iron: straps along it, nails in rows, the eye plates and their rings, the hinge knuckles
  for (const z of [-bw / 2 + 0.55, -0.45, 0.45, bw / 2 - 0.55]) {
    iron.push(box(L - 0.1, 0.012, 0.07, L / 2, 0.059, z));
    for (let x = 0.2; x < L - 0.1; x += 0.3) iron.push(lathe([[0.001, 0.064], [0.012, 0.064], [0.009, 0.072], [0.001, 0.074]], 6).translate(x, 0, z));
  }
  for (const s of [-1, 1]) {
    const z = s * (bw / 2 - 0.2);
    iron.push(box(0.36, 0.3, 0.03, L - 0.2, 0.08, z + s * 0.03));
    iron.push(ring(0.07, 0.016, 14, 6).rotateX(Math.PI / 2).translate(L - 0.25, 0.28, z + s * 0.05));
    iron.push(rod([0.06, -0.12, z - s * 0.25], [0.06, -0.12, z + s * 0.05], 0.075, 0.075, 12));
    iron.push(box(0.5, 0.012, 0.1, 0.3, 0.059, z - s * 0.1));
  }
  return { wood: merge(wood), beams: merge(beams), iron: merge(iron) };
}

export class CastleCourtDrawing {
  constructor(pr, world) {
    this.pr = pr;
    this.world = world;
    this.p = pr.params ?? {};
    this.group = new THREE.Group();
    this.group.name = 'castleCourt';
    this.t = 0;
    const p = this.p;
    // the masonry and carving: village parts, tied to their voxels
    const parts = buildCourt(p, (pr.owner ?? 0) + 1);
    this.masonry = new CourtMasonry(pr, world, { parts: parts.parts });
    this.group.add(this.masonry.group);
    this.buildJets();
    this.buildLilies();
    this.buildBridge();
    this.buildHollows();
  }

  get B() {
    return (this.world?.drawbridges ?? []).find((b) => b.owner === this.pr.owner) ?? null;
  }
  get F() {
    return (this.world?.fountains ?? []).find((f) => f.owner === this.pr.owner) ?? null;
  }

  // ------------------------------------------------------------ the water

  buildJets() {
    const p = this.p;
    const level = 0.0;
    const tex = (this.streamTex ??= streamTexture());
    this.jets = [];
    const mat = new THREE.MeshStandardMaterial({ color: 0xe6f2ff, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.62, depthWrite: false, alphaMap: tex ?? null, map: tex ?? null, emissive: 0x223038, side: THREE.DoubleSide });
    this.jetMat = mat;
    const dropTex = dropTexture();
    for (const s of p.spouts ?? []) {
      const J = jetPath(s, level, 16);
      const g = sweptTube(J.pts, (t) => 0.022 + 0.012 * t + 0.01 * Math.max(0, t - 0.85) * 6, 10);
      const m = new THREE.Mesh(g, mat);
      m.renderOrder = 3;
      m.castShadow = false;
      m.userData.noShadow = true;
      this.group.add(m);
      // the spray (drops shed from the stream) and the splash where it comes down
      const N = 90;
      const pos = new Float32Array(N * 3);
      const drops = [];
      for (let k = 0; k < N; k++) drops.push({ p: [0, -10, 0], v: [0, 0, 0], life: -Math.random() * 0.8 });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const pts = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.045, map: dropTex, color: 0xeaf4ff, transparent: true, opacity: 0.85, depthWrite: false, sizeAttenuation: true }));
      cullDynamic(pts, { pad: 0.1, below: -9 }); // (the drops in the air; those not shed yet wait 10 m under)
      pts.renderOrder = 4;
      this.group.add(pts);
      // the splash where it lands: broken white water churned at its foot, rings of it running out
      // and breaking up, flecks between (splashCover; a flat white disc was what it was)
      const foam = new THREE.Mesh(new THREE.PlaneGeometry(2 * SPLASH_R, 2 * SPLASH_R).rotateX(-Math.PI / 2), splashMaterial(this.jets.length * 0.37 + 0.11));
      foam.position.set(J.land[0], level + 0.012, J.land[2]);
      foam.renderOrder = 2;
      foam.userData.noShadow = true;
      this.group.add(foam);
      this.jets.push({ s, J, mesh: m, pts, drops, foam });
    }
  }

  stepJets(dt) {
    const on = this.F ? this.F.on !== false : true;
    if (this.jetMat?.map) this.jetMat.map.offset.x -= dt * 1.6;
    for (const j of this.jets) {
      j.mesh.visible = on;
      j.pts.visible = on;
      j.foam.visible = on;
      if (!on) continue;
      j.foam.material.userData.uTime.value = this.t;
      const arr = j.pts.geometry.attributes.position.array;
      const { pts, T, land } = j.J;
      j.drops.forEach((d, k) => {
        d.life -= dt;
        if (d.life <= 0 || d.p[1] < -0.02) {
          // reborn: two in three shed along the stream, the rest thrown up in the splash
          if (k % 3) {
            const u = Math.random() * 0.95;
            const q = pts[Math.min(pts.length - 1, Math.floor(u * (pts.length - 1)))];
            d.p = [q[0] + (Math.random() - 0.5) * 0.03, q[1], q[2] + (Math.random() - 0.5) * 0.03];
            d.v = [j.s.v[0] * (0.95 + Math.random() * 0.1), j.s.v[1] - 9.81 * u * T + (Math.random() - 0.5) * 0.3, j.s.v[2] + (Math.random() - 0.5) * 0.25];
          } else {
            const a = Math.random() * Math.PI * 2, sp = 0.25 + Math.random() * 0.7;
            d.p = [land[0] + Math.cos(a) * 0.05, 0.01, land[2] + Math.sin(a) * 0.05];
            d.v = [Math.cos(a) * sp + j.s.v[0] * 0.15, 0.6 + Math.random() * 1.2, Math.sin(a) * sp];
          }
          d.life = 1.5;
        }
        d.v[1] -= 9.81 * dt;
        for (let e = 0; e < 3; e++) d.p[e] += d.v[e] * dt;
        arr[k * 3] = d.p[0];
        arr[k * 3 + 1] = d.p[1];
        arr[k * 3 + 2] = d.p[2];
      });
      j.pts.geometry.attributes.position.needsUpdate = true;
    }
  }

  buildLilies() {
    const p = this.p;
    if (!p.P) return;
    const R = mulberry((this.pr.owner ?? 1) * 97 + 5);
    const pads = [];
    const flowers = [];
    const away = (x, z) => this.jets.every((j) => Math.hypot(x - j.J.land[0], z - j.J.land[2]) > 0.75);
    let n = 0;
    for (let k = 0; k < 60 && n < 11; k++) {
      const a = R() * Math.PI * 2, r = (0.35 + 0.6 * Math.sqrt(R())) * (p.R - 0.35);
      const x = p.P[0] + Math.cos(a) * r, z = p.P[2] + Math.sin(a) * r;
      if (!away(x, z)) continue;
      const s = 0.13 + R() * 0.1;
      const notch = 0.25 + R() * 0.15;
      pads.push(new THREE.CircleGeometry(s, 18, notch, Math.PI * 2 - notch).rotateX(-Math.PI / 2).rotateY(R() * 6.3).translate(x, 0.012 + R() * 0.004, z));
      n++;
      if (n % 5 === 1) {
        // a water lily in flower: two rows of pointed petals round a yellow heart
        for (let row = 0; row < 2; row++)
          for (let q = 0; q < 8; q++) {
            const pa = (q / 8) * Math.PI * 2 + row * 0.39;
            const pet = new THREE.SphereGeometry(0.05, 6, 4).scale(0.45, 0.22, 1).translate(0, 0, 0.045);
            pet.rotateX(-(row ? 0.75 : 0.35)).rotateY(pa).translate(x + 0.04, 0.04 + row * 0.015, z + 0.03);
            flowers.push(pet);
          }
        flowers.push(new THREE.SphereGeometry(0.022, 8, 6).translate(x + 0.04, 0.06, z + 0.03));
      }
    }
    if (!pads.length) return;
    const padMat = material('moss', { scale: 0.25, color: [0.75, 1.0, 0.6], space: 'object' });
    const pm = new THREE.Mesh(merge(pads.map(clean)), padMat);
    pm.receiveShadow = true;
    this.group.add(pm);
    if (flowers.length) {
      const fm = new THREE.Mesh(merge(flowers.map(clean)), mat('foliage', { color: 0xf6e4ec, rough: 0.6, emissive: 0x241a1e }));
      this.group.add(fm);
    }
  }

  // ------------------------------------------------------------ the drawbridge

  buildBridge() {
    const p = this.p;
    if (!p.L) return;
    const R = mulberry(41);
    const G = bridgeGeometry(p.L, p.bw, R);
    // (its pivot at the hinge, its deck out along -x of the castle's frame: turned so x runs out)
    this.pivot = new THREE.Group();
    this.pivot.position.set(p.gx0, 0, 0);
    const leaf = new THREE.Group();
    leaf.rotation.y = Math.PI; // (its frame's x out of the gate: the castle's -x)
    this.pivot.add(leaf);
    this.bridgeMats = {
      wood: material('timberPlanks', { scale: 0.3, color: [0.92, 0.84, 0.76], space: 'object' }),
      beams: material('timberBeam', { scale: 0.5, color: [0.8, 0.72, 0.64], space: 'object' }),
      iron: material('wroughtIron', { scale: 0.5, space: 'object' }),
    };
    this.bridgeTint = Object.fromEntries(Object.entries(this.bridgeMats).map(([k, m]) => [k, m.userData.pbrUniforms.uPbrTint.value.clone()]));
    for (const k of ['wood', 'beams', 'iron']) {
      const m = new THREE.Mesh(G[k], this.bridgeMats[k]);
      m.castShadow = true;
      m.receiveShadow = true;
      leaf.add(m);
    }
    this.group.add(this.pivot);
    // the chains: links from the eye plates up to the holes in the gatehouse's face
    const link = clean(new THREE.TorusGeometry(0.05, 0.013, 6, 12)).scale(1.45, 1, 1);
    this.linkN = 90;
    this.chains = [0, 1].map(() => {
      const m = new THREE.InstancedMesh(link, this.bridgeMats.iron, this.linkN);
      m.castShadow = true;
      cullDynamic(m, { pad: 0.05 }); // (the chain's links as the bridge stands)
      this.group.add(m);
      return m;
    });
    // the holes the chains go in by, ringed with iron; the windlass's drum and wheel
    const holes = [];
    for (const z of [-p.bw / 2 + 0.2, p.bw / 2 - 0.2]) holes.push(ring(0.09, 0.025, 14, 6).rotateZ(Math.PI / 2).translate(p.gx0 - 0.02, p.gh + 2.5, z));
    this.group.add(new THREE.Mesh(merge(holes), this.bridgeMats.iron));
    const hd = new THREE.Mesh(new THREE.CircleGeometry(0.075, 12).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x050403 }));
    for (const z of [-p.bw / 2 + 0.2, p.bw / 2 - 0.2]) {
      const h = hd.clone();
      h.position.set(p.gx0 - 0.025, p.gh + 2.5, z);
      this.group.add(h);
    }
    const zc = -p.gateWidth / 2 + 0.3;
    this.wheel = new THREE.Group();
    this.wheel.position.set(p.wx, 0.85, zc);
    const spokes = [rod([-0.42, 0, 0], [0.42, 0, 0], 0.11, 0.11, 14)];
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2;
      spokes.push(rod([0.47, 0, 0], [0.47, Math.cos(a) * 0.42, Math.sin(a) * 0.42], 0.025, 0.02, 6));
    }
    spokes.push(ring(0.42, 0.03, 24, 6).rotateZ(Math.PI / 2).translate(0.47, 0, 0));
    const wheelMesh = new THREE.Mesh(merge(spokes), this.bridgeMats.beams);
    wheelMesh.castShadow = true;
    this.wheel.add(wheelMesh);
    // (the chain wound on the drum)
    const coils = [];
    for (let k = 0; k < 7; k++) coils.push(ring(0.125, 0.014, 16, 5).rotateZ(Math.PI / 2).translate(-0.3 + k * 0.1, 0, 0));
    this.wheel.add(new THREE.Mesh(merge(coils), this.bridgeMats.iron));
    this.group.add(this.wheel);
  }

  stepBridge() {
    const p = this.p;
    if (!this.pivot) return;
    const B = this.B;
    const ang = B ? B.angle : p.raised ? Math.PI / 2 : 0;
    this.pivot.rotation.z = -ang;
    this.wheel.rotation.x = ang * 6;
    const gone = B?.state === 'burnt';
    this.pivot.visible = !gone;
    for (const c of this.chains) c.visible = !gone;
    // charring: as its voxels char (its deck's when down, its standing leaf's when up)
    const w = this.world;
    if (B && w && (this.charT = (this.charT ?? 0) - 1) <= 0) {
      this.charT = 20;
      const d = w.doors?.[B.state === 'up' ? B.upd : B.deck];
      let ch = 0, n = 0;
      for (const i of d?.voxels ?? []) if (w.mat[i] && w.doorTag[i]) (ch += w.char[i]), n++;
      for (const st of d?.saved ?? []) (ch += st.char), n++;
      const c = n ? ch / n : 0;
      for (const k of ['wood', 'beams']) this.bridgeMats[k].userData.pbrUniforms.uPbrTint.value.copy(this.bridgeTint[k]).multiplyScalar(1 - 0.85 * c);
    }
    if (gone) return;
    // the chains: from each eye plate up to its hole, the links along a slight sag
    const L = p.L - 0.25;
    const c = Math.cos(ang), s = Math.sin(ang);
    const tipX = p.gx0 - c * L + 0.28 * s, tipY = s * L + 0.28 * c;
    const moving = B && (B.state === 'raising' || B.state === 'lowering');
    const sag = moving ? 0.03 : 0.12;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), v = new THREE.Vector3();
    [-1, 1].forEach((sd, ci) => {
      const z = sd * (p.bw / 2 - 0.2);
      const a = [tipX, tipY, z + sd * 0.05], b = [p.gx0 - 0.03, p.gh + 2.5, z];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.min(this.linkN, Math.max(2, Math.round(len / 0.085)));
      const dir = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const M = this.chains[ci];
      for (let k = 0; k < this.linkN; k++) {
        if (k >= n) {
          M.setMatrixAt(k, m.makeScale(0, 0, 0));
          continue;
        }
        const t = (k + 0.5) / n;
        const sp = sagAt(a, b, sag, t);
        v.set(sp[0], sp[1], z);
        e.set(k % 2 ? Math.PI / 2 : 0, 0, dir, 'ZYX');
        q.setFromEuler(e);
        M.setMatrixAt(k, m.compose(v, q, one));
      }
      M.instanceMatrix.needsUpdate = true;
    });
  }

  // ------------------------------------------------------------ an old tree's hollow

  buildHollows() {
    const w = this.world;
    if (!w) return;
    const O = this.pr.p ?? [0, 0, 0];
    const a = this.pr.heading ?? 0, c = Math.cos(a), s = Math.sin(a);
    const toL = (x, y, z) => [c * (x - O[0]) - s * (z - O[2]), y - O[1], s * (x - O[0]) + c * (z - O[2])];
    for (const t of w.trees ?? []) {
      const H = t.hollow;
      if (!H) continue;
      const pl = toL(...H.p);
      // (only the trees in the court: within its walls)
      if (Math.hypot(pl[0], pl[2]) > 20) continue;
      const nl = [c * H.n[0] - s * H.n[2], H.n[1], s * H.n[0] + c * H.n[2]];
      // a dark cavity: a deep bowl turned into the bole, its rim ragged
      const R = mulberry(7);
      const prof = [];
      for (let k = 0; k <= 8; k++) prof.push([Math.sin((k / 8) * Math.PI * 0.5) * 0.5 * (1 + (R() - 0.5) * 0.15), -Math.cos((k / 8) * Math.PI * 0.5) * 0.6]);
      const g = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(Math.max(0.001, r), y)), 14).rotateX(Math.PI / 2);
      g.scale(H.w, H.h, 0.9);
      const m = new THREE.Mesh(g, mat('soot', { color: 0x0d0906, rough: 1, side: THREE.BackSide }));
      const out = new THREE.Vector3(nl[0], 0, nl[2]).normalize();
      m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), out);
      m.position.set(pl[0] + out.x * 0.19, pl[1], pl[2] + out.z * 0.19);
      this.group.add(m);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.5, 0.07, 6, 18), material('bark', { scale: 0.6, color: [0.7, 0.62, 0.55], space: 'object' }));
      rim.scale.set(H.w, H.h, 0.6);
      rim.quaternion.copy(m.quaternion);
      rim.position.copy(m.position);
      this.group.add(rim);
    }
  }

  update(dt) {
    this.t += dt;
    this.masonry.update(dt);
    this.stepJets(Math.min(dt, 0.05));
    this.stepBridge();
  }

  pick(ray) {
    return this.masonry.pick?.(ray) ?? null;
  }
}

/** The court's masonry: a village drawing, its water left to the water's renderer. */
class CourtMasonry extends VillageDrawing {
  bind() {
    super.bind();
    const w = this.world;
    // (the pond's voxels are the water's, drawn as water: not tied, not hidden)
    for (const p of this.parts.list) {
      if (!p.cells) continue;
      const keep = [];
      const m0 = [];
      for (let k = 0; k < p.cells.length; k++)
        if (p.mat0[k] !== MAT.water) {
          keep.push(p.cells[k]);
          m0.push(p.mat0[k]);
        } else w.flags[p.cells[k]] &= ~F_HIDDEN;
      p.cells = Int32Array.from(keep);
      p.mat0 = Uint8Array.from(m0);
    }
    w.geomVersion++;
  }
}

const mulberry = mulberry32;

export { bridgeTip };
