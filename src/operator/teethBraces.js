/**
 * Dental braces on a figure (FEAT-376, WP-MOUTH): a bracket on the front of each present tooth and a wire through them a row,
 * on his own ICT head (operator/ictHead.js: the close rung's moving copy; its teeth as he wears them, sim/teethVary.js), one
 * mesh in his head's frame (operator/rig.js headFrame), its brackets and wire in the material library's kinds (the style's:
 * src/files/rules/teethVary.json braces.styles; no hand-made material). Each bracket and each ring of the wire follows its
 * tooth's vertex as the face moves (the jaw, the lips' shapes), as the head jewellery follows the skin (headJewels.js).
 *
 *   bracesGeometry(anchors)      → { geometry (groups: 0 the brackets, 1 the wire), base (head-local), from (each vertex's
 *                                 tooth vertex) } from braceAnchors (sim/teethVary.js)
 *   wearBraces(fig, face)        his braces made (again) for his face and his own ICT head at rest, or taken off → the mesh or null
 *   followBraces(fig)            the braces moved with his head's teeth as they are now → whether they moved
 *   showBraces(fig, lv)          drawn only on his own moving ICT head (the face's level 2) and where his rung shows jewellery
 */
import * as THREE from 'three';
import { mat } from '../render/materials.js';
import { SC } from './sculpt.js';
import { TEETH_VARY, BRACES_STYLES, bracesOf, braceAnchors } from '../sim/teethVary.js';
import { ictHeadReady } from './ictHead.js';

const B = TEETH_VARY.braces;

/** A box's 8 corners' quads (two triangles each) in its frame: c the middle, x y z its half-sizes along the frame's axes. */
function box(P, F, idx, c, X, Y, Z, hx, hy, hz, from) {
  const o = P.length / 3;
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    for (let k = 0; k < 3; k++) P.push(c[k] + sx * hx * X[k] + sy * hy * Y[k] + sz * hz * Z[k]);
    F.push(from);
  }
  // (corner index = (sx>0)*4 + (sy>0)*2 + (sz>0)); each quad wound to face out of the box (its normal away from c)
  const at = (j) => [P[(o + j) * 3] - c[0], P[(o + j) * 3 + 1] - c[1], P[(o + j) * 3 + 2] - c[2]];
  const q = (a, b, cc, d) => {
    const A = at(a), Bq = at(b), C = at(cc), M = [A, Bq, C, at(d)].reduce((s, v) => s.map((x, k) => x + v[k] / 4), [0, 0, 0]);
    const u = Bq.map((x, k) => x - A[k]), v = C.map((x, k) => x - A[k]);
    const nn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    if (nn[0] * M[0] + nn[1] * M[1] + nn[2] * M[2] >= 0) idx.push(o + a, o + b, o + cc, o + a, o + cc, o + d);
    else idx.push(o + a, o + cc, o + b, o + a, o + d, o + cc);
  };
  q(1, 5, 7, 3); // ±z
  q(0, 2, 6, 4);
  q(4, 6, 7, 5); // ±x
  q(0, 1, 3, 2);
  q(2, 3, 7, 6); // ±y
  q(0, 4, 5, 1);
}

/**
 * The braces' geometry from the brackets' anchors (sim/teethVary.js braceAnchors: head-local): each bracket a pad on the tooth
 * and its body with a slot (two boxes), the wire a tube through the brackets' slots a row. Its vertices' tooth vertex (from) and
 * head-local place at rest (base) kept for followBraces.
 */
export function bracesGeometry(A) {
  const P = [], F = [], I = [], W = [];
  const { w, h, d, pad } = B.bracket, r = B.wire.r, sides = B.wire.sides;
  const Y = [0, 1, 0];
  for (const a of A) {
    const n = a.n, X = a.x;
    // (the pad on the tooth, the body standing out of it with a slot across for the wire: an upper and a lower half)
    box(P, F, I, a.at.map((v, k) => v + n[k] * pad * 0.5), X, Y, n, w * 0.55, h * 0.55, pad * 0.5, a.i);
    const half = (h - B.wire.slot) / 4;
    for (const s of [-1, 1]) box(P, F, I, a.at.map((v, k) => v + n[k] * (pad + d * 0.5) + Y[k] * s * (B.wire.slot / 2 + half)), X, Y, n, w * 0.5, half, d * 0.5, a.i);
  }
  const nb = I.length;
  // the wire: a ring at each bracket's slot, a row from his right to his left
  for (const row of [0, 1]) {
    const R = A.filter((a) => a.row === row).sort((p, q) => p.slot - q.slot);
    if (R.length < 2) continue;
    const C = R.map((a) => a.at.map((v, k) => v + a.n[k] * (pad + d * 0.7)));
    const o = P.length / 3;
    R.forEach((a, j) => {
      const p = C[Math.max(0, j - 1)], q = C[Math.min(C.length - 1, j + 1)];
      let tx = q[0] - p[0], ty = q[1] - p[1], tz = q[2] - p[2];
      const l = Math.hypot(tx, ty, tz) || 1;
      (tx /= l), (ty /= l), (tz /= l);
      // (the ring square to the wire: its up the head's, made square; its side across)
      const dt = ty;
      let ux = -dt * tx, uy = 1 - dt * ty, uz = -dt * tz;
      const lu = Math.hypot(ux, uy, uz) || 1;
      (ux /= lu), (uy /= lu), (uz /= lu);
      const sx = ty * uz - tz * uy, sy = tz * ux - tx * uz, sz = tx * uy - ty * ux;
      for (let k = 0; k < sides; k++) {
        const an = (k / sides) * Math.PI * 2, cs = Math.cos(an) * r, sn = Math.sin(an) * r;
        P.push(C[j][0] + ux * cs + sx * sn, C[j][1] + uy * cs + sy * sn, C[j][2] + uz * cs + sz * sn);
        F.push(a.i);
      }
    });
    for (let j = 0; j + 1 < R.length; j++) for (let k = 0; k < sides; k++) {
      const a0 = o + j * sides + k, a1 = o + j * sides + ((k + 1) % sides), b0 = a0 + sides, b1 = a1 + sides;
      W.push(a0, b1, b0, a0, a1, b1);
    }
  }
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(P);
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex([...I, ...W]);
  g.addGroup(0, nb, 0);
  g.addGroup(nb, W.length, 1);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return { geometry: g, base: pos.slice(), from: Int32Array.from(F) };
}

/** The style's materials: the brackets' and the wire's (the material library's kinds). */
const MATS = new Map();
function materialsOf(style) {
  if (!MATS.has(style)) {
    const S = BRACES_STYLES[style];
    MATS.set(style, [mat(S.bracket, S.colour ? { color: S.colour } : {}), mat(S.wire)]);
  }
  return MATS.get(style);
}

/** Taken off (its geometry freed). */
function dropBraces(fig) {
  const M = fig.braces;
  if (!M) return;
  M.parent?.remove(M);
  M.geometry.dispose();
  fig.braces = null;
}

/**
 * His braces for his face (face.braces: a style, sim/teethVary.js bracesOf): made on his own ICT head at rest (fig.ictHead.H:
 * his teeth as he wears them), in his head's frame; none (or no own ICT head yet): taken off. Made again only when the style
 * or his head at rest changes. → the mesh or null.
 */
export function wearBraces(fig, face) {
  const style = bracesOf(face), I = fig.ictHead, D = ictHeadReady();
  if (!style || !I?.H || !D || !fig.headFrame) {
    dropBraces(fig);
    return null;
  }
  if (fig.braces && fig.braces.userData.style === style && fig.braces.userData.H === I.H) return fig.braces;
  dropBraces(fig);
  const G = bracesGeometry(braceAnchors(D, I.H));
  const m = new THREE.Mesh(G.geometry, materialsOf(style));
  m.name = 'braces';
  m.castShadow = false;
  m.frustumCulled = false;
  m.userData = { style, H: I.H, base: G.base, from: G.from };
  m.visible = false;
  fig.headFrame.add(m);
  fig.braces = m;
  followBraces(fig);
  return m;
}

/** The braces moved with his teeth: each vertex by its tooth vertex's move (his own copy's positions less its rest's, the figure's bind space) in the head's frame. → whether they moved. */
export function followBraces(fig) {
  const M = fig.braces, I = fig.ictHead;
  if (!M || !I?.P0) return false;
  const p = I.geometry.getAttribute('position')?.array, p0 = I.P0, H = SC.P.H;
  if (!p) return false;
  const { base, from } = M.userData, A = M.geometry.getAttribute('position'), out = A.array;
  for (let v = 0; v < from.length; v++) {
    const k = from[v] * 3, dx = p[k] - p0[k], dy = p[k + 1] - p0[k + 1], dz = p[k + 2] - p0[k + 2];
    out[v * 3] = base[v * 3] + dx * H.x[0] + dy * H.x[1] + dz * H.x[2];
    out[v * 3 + 1] = base[v * 3 + 1] + dx * H.y[0] + dy * H.y[1] + dz * H.y[2];
    out[v * 3 + 2] = base[v * 3 + 2] + dx * H.z[0] + dy * H.z[1] + dz * H.z[2];
  }
  A.needsUpdate = true;
  return true;
}

/** Drawn on his own moving ICT head only (the face's level 2, his own copy on the mesh) and where his rung shows jewellery. */
export function showBraces(fig, lv) {
  const M = fig.braces;
  if (!M) return;
  const on = lv === 2 && !!fig.ictOn && !!fig.ictHead && fig.ictMesh?.geometry === fig.ictHead.geometry && fig.rungAllows?.jewel !== false;
  if (M.visible !== on) M.visible = on;
}
