import * as THREE from 'three';
import { float, vec2, vec3, fract, floor, dot, sin, clamp, max, length, fwidth, smoothstep, select, positionView, screenCoordinate } from 'three/tsl';
import FUR_RULES from '../files/rules/fur.json' with { type: 'json' };

/**
 * The fur close up (WP-HUMANLABFIX, round 357, FEAT-454; the lead's shot of the lab's dog: its coat blocky and square at that
 * range and over its eyes). Shared by every shell coat (render/dogs.js, render/animals.js, render/beasts.js and their WebGPU
 * ports render/tslFur.js, render/tslBeastShell.js); the numbers in src/files/rules/fur.json close and face.
 *
 *  - **Round, tapered strands at the close rungs.** Past the rules' far distance (and wherever a strand's cell would be under
 *    close.px[0] pixels) a shell's strands are what they were: a cell of the surface a strand, cut square where it ends (cheap,
 *    nothing changed far off). Within close.near they are finer (close.fine × the coat's density) and round: each a ball about
 *    a point jittered in its cell, sliced by the shell, its radius tapering to its tip (close.taper) so it ends in a point, not a
 *    square, and its rim dithered away (close.soft: a soft edge the TAA and the MSAA smooth, as an alpha would be, with no
 *    sorting). Between near and far, and between px[0] and px[1], each pixel takes one or the other by a dither.
 *  - **Short fur round the eyes, the muzzle and the nose** (`shortFaceFur`): each furred part's vertices a share of the fur's
 *    length (aFurK, 1 elsewhere) by their distance from the eyes (× the eye's own radius) and from the nose (the front-most fur
 *    within face.noseReach × the eyes' spacing; × the eyes' distance to it), never under face.min. The shells over the eyes
 *    lie flat, the eyes and the nose show. render/animals.js mergeCreature carries it into the merged fur's length (aFurA.x)
 *    and keeps it (groomRest.face) for the coat cards: none where the fur is shorter than face.card (render/coatCards.js).
 *
 *   FUR_CLOSE                       the rules (fur.json close)
 *   FUR_CLOSE_GLSL                  the GLSL functions, after #include <common>: fcIgn(p), fcNear(dist, p, cellPx),
 *                                   fcStrand(gP, D, s, q, len) (out q its cell, len its length; → 1 on a strand)
 *   furCloseGlsl(gP, D, s, q, len, far)  the GLSL statement in a shell's colour (before the old cut): at the close rungs the
 *                                   round strands' cut (q and len set to its cell's), else `far` (the old cut as it was)
 *   furCloseTsl(gP, D, s, q, len)   the same on the WebGPU path: → { close (bool node), cut (bool node) }; q, len vars
 *                                   assigned the fine cell's where close
 *   shortFaceFur(F)                 the creature F's fur shortened round its eyes and nose (its furred parts' aFurK) → bool
 *   FUR_FACE                        the rules (fur.json face)
 */
export const FUR_CLOSE = FUR_RULES.close;
export const FUR_FACE = FUR_RULES.face;
const C = FUR_CLOSE;
const gl = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));

export const FUR_CLOSE_GLSL = `
float fcH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
// (interleaved gradient noise: a dither by the pixel)
float fcIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// (1: this pixel draws the close rung's strands: by its distance (near .. far) and its fine cell's size in pixels, dithered)
float fcNear(float dist, vec2 p, float cellPx) {
  float k = (1.0 - smoothstep(${gl(C.near)}, ${gl(C.far)}, dist)) * smoothstep(${gl(C.px[0])}, ${gl(C.px[1])}, cellPx);
  return k > fcIgn(p + 17.0) ? 1.0 : 0.0;
}
// (a round strand about a point jittered in its fine cell, tapering to its tip, its rim dithered: 1 on it)
float fcStrand(vec3 gP, float D, float s, out vec3 q, out float len) {
  vec3 p = gP * D * ${gl(C.fine)};
  q = floor(p);
  len = ${gl(C.len[0])} + ${gl(C.len[1])} * fcH(q);
  vec3 f = fract(p) - 0.5 - (vec3(fcH(q + 1.3), fcH(q + 2.7), fcH(q + 4.1)) - 0.5) * ${gl(C.jitter)};
  float r = ${gl(C.r)} * (1.0 - ${gl(C.taper)} * clamp(s / max(len, 0.05), 0.0, 1.0));
  float e = dot(f, f) / max(r * r, 1e-5);
  return (s < len && e < 1.0 - ${gl(C.soft)} * fcIgn(gl_FragCoord.xy)) ? 1.0 : 0.0;
}
`;

/**
 * The close rung's cut in a shell's colour chunk: gP the strand's point, D the density (expressions), s the shell, q and len
 * the shader's own variables (its cell and length, reassigned to the fine cell's at the close rung), far the old cut's
 * statement (kept as it was past the close rung). The pixel's distance from vViewPosition (every lit material's).
 */
export const furCloseGlsl = (gP, D, s, q, len, far) => `{
    float fcPx = 1.0 / max(length(fwidth(${gP} * (${D}) * ${gl(C.fine)})), 1e-4);
    if (fcNear(length(vViewPosition), gl_FragCoord.xy, fcPx) > 0.5) {
      if (${s} > 0.01 && fcStrand(${gP}, ${D}, ${s}, ${q}, ${len}) < 0.5) discard;
    } else {
      ${far}
    }
  }`;

const fcH = (p) => fract(sin(dot(p, vec3(127.1, 311.7, 74.7))).mul(43758.5453));
const fcIgn = (p) => fract(fract(dot(p, vec2(0.06711056, 0.00583715))).mul(52.9829189));

/**
 * The same on the WebGPU path (call inside the colour's Fn, before any discard: its derivatives): gP, D, s nodes; q, len
 * the colour's vars (toVar), reassigned to the fine cell's where the pixel is at the close rung. → { close, cut }: close
 * the pixel's rung (bool), cut whether the round strand leaves it (bool; only where close).
 */
export function furCloseTsl(gP, D, s, q, len) {
  const p = gP.mul(D).mul(C.fine);
  const cellPx = float(1).div(max(length(fwidth(p)), 1e-4));
  const k = float(1).sub(smoothstep(C.near, C.far, length(positionView))).mul(smoothstep(C.px[0], C.px[1], cellPx));
  const close = k.greaterThan(fcIgn(screenCoordinate.xy.add(17)));
  const qc = floor(p);
  const lc = float(C.len[0]).add(fcH(qc).mul(C.len[1]));
  const f = fract(p).sub(0.5).sub(vec3(fcH(qc.add(1.3)), fcH(qc.add(2.7)), fcH(qc.add(4.1))).sub(0.5).mul(C.jitter));
  const r = float(C.r).mul(float(1).sub(clamp(s.div(max(lc, 0.05)), 0.0, 1.0).mul(C.taper)));
  const e = dot(f, f).div(max(r.mul(r), 1e-5));
  const off = s.greaterThanEqual(lc).or(e.greaterThanEqual(float(1).sub(fcIgn(screenCoordinate.xy).mul(C.soft))));
  q.assign(select(close, qc, q));
  len.assign(select(close, lc, len));
  return { close, cut: close.and(s.greaterThan(0.01)).and(off) };
}

/* ───────────────────────── the face's short fur ───────────────────────── */

const _m = new THREE.Matrix4(), _inv = new THREE.Matrix4(), _v = new THREE.Vector3(), _b = new THREE.Box3();
const ss = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a || 1e-6)));
  return t * t * (3 - 2 * t);
};

/** A furred part's own length share (aFurK, one a vertex, 1: its fur as long as its part's): render/dogs.js, render/animals.js furred. */
export function furKAttribute(geo) {
  const n = geo.attributes.position.count;
  geo.setAttribute('aFurK', new THREE.BufferAttribute(new Float32Array(n).fill(1), 1));
  return geo;
}

/**
 * The creature F's fur short round its eyes and its nose (its rest pose: call it as it is built, before it is posed or
 * merged): each furred part's aFurK (render/dogs.js, render/animals.js furred) by the rules' face. F.eyes its eyes (none: left
 * as it is). → true when shortened; F.faceFur { eyes: [{ c, r }], nose } in its root's frame.
 */
export function shortFaceFur(F, R = FUR_FACE) {
  const eyes = (F?.eyes ?? []).filter((e) => e?.isObject3D);
  if (!eyes.length || !F.root) return false;
  F.root.updateMatrixWorld(true);
  _inv.copy(F.root.matrixWorld).invert();
  const E = [];
  for (const e of eyes) {
    _b.setFromObject(e);
    if (_b.isEmpty()) continue;
    _b.applyMatrix4(_inv);
    const s = _b.getSize(new THREE.Vector3());
    E.push({ c: _b.getCenter(new THREE.Vector3()), r: Math.max(s.x, s.y, s.z) / 2 });
  }
  if (!E.length) return false;
  const parts = [];
  F.root.traverse((o) => o.isInstancedMesh && o.geometry?.attributes?.aFurK && parts.push(o));
  if (!parts.length) return false;
  const mid = E.reduce((a, e) => a.add(e.c), new THREE.Vector3()).divideScalar(E.length);
  const spacing = E.length > 1 ? Math.max(...E.map((e) => e.c.distanceTo(mid))) * 2 : E[0].r * 6;
  const reach = R.noseReach * spacing;
  // (each part's vertices in the root's frame)
  const rest = parts.map((o) => {
    _m.multiplyMatrices(_inv, o.matrixWorld);
    const P = o.geometry.attributes.position, out = new Float32Array(P.count * 3);
    for (let i = 0; i < P.count; i++) _v.fromBufferAttribute(P, i).applyMatrix4(_m).toArray(out, i * 3);
    return out;
  });
  // (the nose: the front-most fur (+z, the creature's rest frame) near the eyes)
  let nose = null;
  for (const a of rest)
    for (let i = 0; i < a.length; i += 3) {
      _v.fromArray(a, i);
      if (_v.distanceTo(mid) <= reach && (!nose || _v.z > nose.z)) nose = _v.clone();
    }
  const L = nose ? Math.max(nose.distanceTo(mid), 1e-3) : 0;
  parts.forEach((o, k) => {
    const a = rest[k], K = o.geometry.attributes.aFurK;
    for (let i = 0; i < K.count; i++) {
      _v.fromArray(a, i * 3);
      let t = 1;
      for (const e of E) t = Math.min(t, ss(e.r * R.eye[0], e.r * R.eye[1], _v.distanceTo(e.c)));
      if (nose) t = Math.min(t, ss(L * R.nose[0], L * R.nose[1], _v.distanceTo(nose)));
      K.setX(i, R.min + (1 - R.min) * t);
    }
    K.needsUpdate = true;
  });
  F.faceFur = { eyes: E.map((e) => ({ c: e.c.toArray(), r: e.r })), nose: nose?.toArray() ?? null };
  return true;
}
