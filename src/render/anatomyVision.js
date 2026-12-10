import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { segmentsOf, structuresOf, posePoint, stanceOf, vesselRun } from '../sim/anatomy.js';
import { tissueOf } from '../sim/bodyLayers.js';
import { bodyKey } from '../sim/body.js';
import { patchShader } from './shaderPatch.js';
import { alwaysDrawn } from './culling.js';

/**
 * Seeing into people (sim/anatomy.js), through their clothes and through walls. What is drawn is
 * what the wounds meet (the anatomy's segments and STRUCTURES, PLAN3 DQ), not a picture of its own:
 *  - 'xray': a radiograph: the skeleton in its shapes (the skull and jaw, the vertebrae, the ribs as
 *    the model has them, curving round to their cartilages and the sternum, the clavicles and
 *    scapulae, the pelvis's wings, rami and sacrum, long bones swelling to their ends, the hands' and
 *    feet's small bones) bright where dense over the body's soft tissue in greys (the cartilage as
 *    faint as flesh), translucent, added up where they overlap, the scene behind darkened; a broken
 *    bone (a wound that hit it) marked red where it broke;
 *  - 'echo': the vascular system and the organs, as an ultrasound shows them: arteries red, veins
 *    blue (muted, glowing softly, speckled), wandering and narrowing along their run with side
 *    branches, the great vessels of the trunk where they run; the organs at their size and shape
 *    (the lungs filling the chest, the liver under the right ribs, ...); a cut vessel, a bleeding
 *    wound pulsing where it went in; his muscles as faint shells, each where it is (the deltoid, the
 *    pectorals, the quadriceps, ...), his fat a shell round each segment (sim/bodyLayers.js).
 * Off ('off'): nothing drawn. The view sets it (`View.setVision`): the walk-through (Y cycles it),
 * ?vision=xray|echo, a film camera's Vision.
 *
 * Each man's figure is built once per stance in his own frame (standing, crouched, lying: the
 * anatomy's posing) and his own body (e.body, sim/body.js: his bones' lengths and widths, the vessels
 * and organs moved with them: sim/anatomy.js segmentsOf), and moved with him; only men within `RANGE`
 * m of the camera are drawn. anatomyGroups: a body's, by segment, for the Rig's figure to wear on its bones.
 *
 * Cheap (x-ray and echo on four men fell to 8–17 fps at ~480 draw calls): a figure is one mesh per
 * see-through material (mergeByMaterial: 2 draws x-ray, 5 echo, was 34 and 67), the Rig's skinned to
 * his bones (operator/rig.js showAnatomy); further than LOD_FAR from the camera a coarser build (fewer
 * sides to the bones, vessels and organs: DETAIL).
 */
export const VISIONS = ['off', 'xray', 'echo'];
const RANGE = 45;
/** The sides of the bones' and shells' cylinders, the vessels' tubes and the organs' spheres: near, far. */
export const DETAIL = [
  { cyl: 8, tube: 5, tubeSeg: 3, sph: [14, 10], ring: [12, 8] },
  { cyl: 5, tube: 3, tubeSeg: 1.5, sph: [7, 5], ring: [7, 5] },
];
/** Beyond this (m) the world's vision draws a man with the far build. */
export const LOD_FAR = 14;
let D = DETAIL[0]; // (the build in progress's)

/** A point at t along a segment, round its axis by ang, off it by `off` (×r; the trunk's depth × dz), in a stance. */
function aroundAxis(seg, t, ang, off, stance, B = null) {
  const a = posePoint(seg.a, stance, B);
  const b = posePoint(seg.b, stance, B);
  const ax = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
  const rr = off * seg.r;
  const fx = Math.sin(ang) * rr;
  const fz = Math.cos(ang) * rr * (seg.dz ?? 1);
  // (lying on his back, as sim/anatomy.js poses him: his front up)
  return stance === 'lie' ? [ax[0] + fx, ax[1] + fz, ax[2]] : [ax[0] + fx, ax[1], ax[2] + fz];
}

/**
 * The see-through materials (shared: the world's vision and the Rig's figure, skinned there). X-ray:
 * a radiograph's greys, added up where they overlap (the denser, the brighter): the soft tissue
 * brightest where it is thickest (the middle of a limb), the bones brighter at their edges (the
 * cortex seen edge-on), soft rims. Echo: an ultrasound's muted reds and blues, glowing softly through
 * one another, a speckle over them. (Unlit: a basic material, its rim from the normal and the view.)
 */
let MATS = null;
const RIM_VERT = ['#include <common>', '#include <common>\nvarying vec3 vAnN;\nvarying vec3 vAnV;'];
const RIM_VERT2 = ['#include <project_vertex>', '#include <project_vertex>\n  vec3 anN = normal;\n#ifdef USE_SKINNING\n  anN = objectNormal;\n#endif\n  vAnN = normalize(normalMatrix * anN);\n  vAnV = normalize(-mvPosition.xyz);'];
/** A basic material's alpha (and colour) shaped by f = |n·v| (1 face on, 0 edge on): `code` GLSL setting diffuseColor. */
function rimShaded(M, key, code) {
  patchShader(M, 'anatomyVision:70', (sh) => {
    sh.vertexShader = sh.vertexShader.replace(...RIM_VERT).replace(...RIM_VERT2);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAnN;\nvarying vec3 vAnV;\nfloat anGrain(vec2 p) { return fract(sin(dot(floor(p), vec2(12.9898, 78.233))) * 43758.5453); }')
      .replace('#include <alphatest_fragment>', `{
    float f = abs(dot(normalize(vAnN), normalize(vAnV)));
    float g = anGrain(gl_FragCoord.xy * 0.5);
    ${code}
  }
#include <alphatest_fragment>`);
  });
  M.customProgramCacheKey = () => 'anatomy:' + key;
  return M;
}
export function visionMats() {
  if (MATS) return MATS;
  const seeThrough = (o) => ({ transparent: true, depthTest: false, depthWrite: false, ...o });
  const add = (o) => seeThrough({ blending: THREE.AdditiveBlending, ...o });
  // (x-ray) soft tissue: thickest in the middle; bone: its cortex bright edge-on, the marrow dimmer
  const xBody = 'diffuseColor.a *= pow(f, 1.4) * (0.9 + 0.2 * g);';
  const xBone = 'diffuseColor.a *= 0.42 + 0.58 * pow(1.0 - f, 1.3);\n    diffuseColor.rgb *= 0.92 + 0.12 * g;';
  // (echo) a soft glow, brightest along the middle of a vessel, fading to its rim; speckled
  const eGlow = 'diffuseColor.a *= (0.3 + 0.7 * pow(f, 0.8)) * (0.8 + 0.4 * g);';
  const eShell = 'diffuseColor.a *= pow(1.0 - f, 1.6) * (0.5 + 1.0 * g);';
  // (an organ: its rim brightest, its body faintly filled, so the lungs and the liver read as shapes)
  const eOrgan = 'diffuseColor.a *= (0.22 + 0.78 * pow(1.0 - f, 1.4)) * (0.6 + 0.8 * g);';
  return (MATS = {
    bone: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0xd6dade, opacity: 0.85 })), 'xBone', xBone),
    body: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0x8e979e, opacity: 0.16 })), 'xBody', xBody),
    broken: new THREE.MeshBasicMaterial(seeThrough({ color: 0xff3020, opacity: 0.95 })),
    artery: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0xd8645a, opacity: 1 })), 'eArt', eGlow),
    vein: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0x5c80d8, opacity: 0.95 })), 'eVein', eGlow),
    organ: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0xb08078, opacity: 0.5 })), 'eOrg2', eOrgan),
    bleed: new THREE.MeshBasicMaterial(seeThrough({ color: 0xd04030, opacity: 0.85 })),
    muscle: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0x6a4a44, opacity: 0.16 })), 'eMus', eShell),
    fat: rimShaded(new THREE.MeshBasicMaterial(add({ color: 0x7a7258, opacity: 0.12 })), 'eFat', eShell),
  });
}

/* ---------- the shapes (each built in his standing frame, then posed vertex by vertex) ---------- */

const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
/** A geometry with only its positions and normals, indexed (to merge). */
function clean(g) {
  for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
  if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]);
  return g;
}
/** A segment's standing frame: x across, y along a→b (m), z forward (up for a foot along the ground). */
function segFrame(seg) {
  const a = v3(...seg.a), b = v3(...seg.b);
  const Y = b.clone().sub(a);
  const len = Y.length() || 1e-3;
  Y.divideScalar(len);
  const Z = Math.abs(Y.z) > 0.8 ? v3(0, 1, 0) : v3(0, 0, 1);
  Z.addScaledVector(Y, -Z.dot(Y)).normalize();
  const X = new THREE.Vector3().crossVectors(Y, Z);
  return { M: new THREE.Matrix4().makeBasis(X, Y, Z).setPosition(a), len, X, Y, Z };
}
/** A long bone: a shaft swelling to its rounded ends (flare × r at each), round its y from 0 to len. */
function longBone(r, len, f0, f1) {
  const P = [[0, 0], [r * f0 * 0.7, len * 0.012], [r * f0, len * 0.05], [r * f0 * 0.85, len * 0.1], [r * 1.15, len * 0.2], [r, len * 0.32], [r * 0.92, len * 0.5], [r, len * 0.68], [r * 1.15, len * 0.8], [r * f1 * 0.85, len * 0.9], [r * f1, len * 0.95], [r * f1 * 0.7, len * 0.988], [0, len]];
  return clean(new THREE.LatheGeometry(P.map(([x, y]) => new THREE.Vector2(x, y)), D.cyl));
}
function blobAt(c, r, rot = null) {
  const g = new THREE.SphereGeometry(1, ...D.ring);
  g.scale(r[0], r[1], r[2]);
  if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
  g.translate(c[0], c[1], c[2]);
  return clean(g);
}
/**
 * A tube through pts tapering from r0 to r1 (a vessel narrowing to its end, a rib): the tube's rings
 * scaled about the curve.
 */
function taperGeo(pts, r0, r1, seg = null) {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => (p.isVector3 ? p : v3(...p))));
  const n = seg ?? Math.max(4, Math.round(pts.length * D.tubeSeg));
  const g = new THREE.TubeGeometry(curve, n, 1, D.tube, false);
  const P = g.attributes.position, R = D.tube + 1, c = new THREE.Vector3(), v = new THREE.Vector3();
  for (let i = 0; i <= n; i++) {
    curve.getPointAt(i / n, c);
    const r = r0 + (r1 - r0) * (i / n);
    for (let j = 0; j < R; j++) {
      const k = i * R + j;
      v.fromBufferAttribute(P, k).sub(c).multiplyScalar(r).add(c);
      P.setXYZ(k, v.x, v.y, v.z);
    }
  }
  return clean(g);
}
/** Geometries in the frame M (standing) merged, posed point by point into the stance; one mesh. */
function posedMesh(geos, M, stance, B, mat) {
  for (const g of geos) if (M) g.applyMatrix4(M);
  const g = geos.length > 1 ? mergeGeometries(geos) : geos[0];
  if (geos.length > 1) for (const q of geos) q.dispose();
  if (stance !== 'stand') {
    const P = g.attributes.position;
    for (let i = 0; i < P.count; i++) {
      const q = posePoint([P.getX(i), P.getY(i), P.getZ(i)], stance, B);
      P.setXYZ(i, q[0], q[1], q[2]);
    }
    g.computeVertexNormals();
  }
  return new THREE.Mesh(g, mat);
}
/** The bones of a segment, as they are (in its frame F, but the trunk's and the head's upright about their a). */
function boneGeos(seg, F) {
  const id = seg.id.replace(/[LR]$/, '');
  const r = seg.bone.r, L = F.len;
  // (which way is in to the body, in the frame's x: the femur's head, the fibula outside the tibia)
  const s = Math.sign(seg.a[0]) || 1;
  const inX = Math.sign(F.X.x * -s) || 1;
  const fine = D === DETAIL[0];
  const out = [];
  if (id === 'upperArm') {
    out.push(longBone(r, L, 2.3, 1.9));
  } else if (id === 'foreArm') {
    // the radius and the ulna side by side, the ulna's end the elbow's point
    for (const k of [-1, 1]) {
      const g = longBone(r * 0.68, L, k < 0 ? 1.9 : 1.4, k < 0 ? 1.3 : 2.0);
      g.translate(k * r * 0.85, 0, -k * r * 0.2);
      out.push(g);
    }
  } else if (id === 'hand') {
    const w = r / 0.02;
    out.push(blobAt([0, L * 0.15, 0], [0.022 * w, 0.016 * w, 0.01 * w]));
    // the metacarpals and the fingers, fanning a little; the thumb off to the side
    for (let k = 0; k < 4; k++) {
      const x0 = (k - 1.5) * 0.011 * w;
      const fl = (k === 0 || k === 3 ? 0.85 : 1) * w;
      out.push(taperGeo([[x0, L * 0.25, 0], [x0 * 1.15, L * 0.75, 0.004], [x0 * 1.3, L * 0.75 + 0.05 * fl, 0.01], [x0 * 1.35, L * 0.75 + 0.085 * fl, 0.018]], 0.0045 * w, 0.0028 * w, fine ? 6 : 3));
    }
    out.push(taperGeo([[-inX * 0.016 * w, L * 0.2, 0.004], [-inX * 0.03 * w, L * 0.5, 0.014], [-inX * 0.036 * w, L * 0.8, 0.022]], 0.005 * w, 0.003 * w, fine ? 5 : 3));
  } else if (id === 'thigh') {
    out.push(longBone(r, L, 1.7, 2.4));
    // its neck and head, in to the hip's socket
    out.push(taperGeo([[0, L * 0.06, 0], [inX * 0.03, L * 0.02, 0.004], [inX * 0.05, -L * 0.015, 0.006]], r * 1.1, r * 0.9, fine ? 4 : 2));
    out.push(blobAt([inX * 0.055, -L * 0.02, 0.006], [r * 1.45, r * 1.45, r * 1.45]));
  } else if (id === 'shin') {
    out.push(longBone(r, L, 2.3, 1.6));
    const g = longBone(r * 0.42, L * 0.96, 1.6, 1.8);
    g.translate(-inX * r * 1.7, L * 0.02, -r * 0.6);
    out.push(g);
  } else if (id === 'foot') {
    const w = r / 0.025;
    // the heel and the ankle's bones, then the metatarsals and the toes spread
    out.push(blobAt([0, -0.035 * w, -0.012 * w], [0.022 * w, 0.03 * w, 0.02 * w]));
    out.push(blobAt([0, 0.02 * w, 0.004 * w], [0.026 * w, 0.03 * w, 0.016 * w]));
    for (let k = 0; k < 5; k++) {
      const x0 = (k - 2) * 0.012 * w;
      out.push(taperGeo([[x0 * 0.7, L * 0.35, 0.004], [x0, L * 0.85, -0.004], [x0 * 1.1, L * 1.12, -0.012]], (k === 0 || k === 4 ? 0.004 : 0.005) * w, 0.003 * w, fine ? 5 : 3));
    }
  } else if (id === 'head') {
    // the cranium, the face's bones under it in front, the jaw's U
    out.push(blobAt([0, L * 0.6, -r * 0.08], [r * 0.92, r * 1.02, r * 1.1]));
    out.push(blobAt([0, L * 0.28, r * 0.5], [r * 0.62, r * 0.42, r * 0.42]));
    for (const k of [-1, 1]) out.push(blobAt([k * r * 0.3, L * 0.42, r * 0.78], [r * 0.2, r * 0.17, r * 0.08])); // (the brows over the eyes)
    out.push(taperGeo([[-r * 0.68, L * 0.3, -r * 0.12], [-r * 0.58, L * 0.06, r * 0.32], [0, -L * 0.02, r * 0.86], [r * 0.58, L * 0.06, r * 0.32], [r * 0.68, L * 0.3, -r * 0.12]], 0.011, 0.011, fine ? 14 : 6));
  } else if (id === 'neck' || id === 'abdomen') {
    // vertebrae: a stack of bodies with their spines behind
    const n = id === 'neck' ? 7 : 5, k0 = id === 'neck' ? 1 : 1.25;
    const bk = seg.bone.back ?? 0;
    for (let i = 0; i < n; i++) {
      const y = (L * (i + 0.5)) / n;
      out.push(blobAt([0, y, -bk], [r * 1.1 * k0, (L / n) * 0.36, r * 0.95 * k0]));
      if (fine) out.push(blobAt([0, y, -bk - r * 1.3], [r * 0.3, (L / n) * 0.25, r * 0.7]));
    }
  } else if (id === 'chest') {
    // the thoracic vertebrae, T1 to T12 (1.475 to 1.217 m; their ribs, sternum, clavicles and
    // scapulae are the anatomy's STRUCTURES, drawn from them)
    const bk = seg.bone.back ?? 0.05;
    const k = L / 0.26, top = 0.355 * k, bot = 0.097 * k;
    for (let i = 0; i < 12; i++) {
      const y = top - ((top - bot) * i) / 11;
      out.push(blobAt([0, y, -bk], [r * 0.85, (top - bot) / 30, r * 0.8]));
    }
  } else if (id === 'pelvis') {
    // (upright about its middle: the rings round the obturator foramina; its wings, rami, sockets
    // and sacrum are the anatomy's STRUCTURES, drawn from them)
    const w = r / 0.1;
    for (const sd of [-1, 1]) {
      const t = new THREE.TorusGeometry(0.022 * w, 0.005 * w, D.tube + 1, fine ? 14 : 8);
      t.rotateY(sd * 0.45);
      t.translate(sd * 0.045 * w, -0.045 * w, 0.03 * w);
      out.push(clean(t));
    }
  } else out.push(longBone(r, L, 1.5, 1.5));
  return out;
}
/** The trunk's and the head's bones stand upright (about their a, or the pelvis's middle), not along their axis. */
function boneFrame(seg, F) {
  const id = seg.id;
  if (id === 'pelvis') return new THREE.Matrix4().makeTranslation((seg.a[0] + seg.b[0]) / 2, (seg.a[1] + seg.b[1]) / 2, (seg.a[2] + seg.b[2]) / 2);
  if (id === 'head' || id === 'neck' || id === 'chest' || id === 'abdomen') return new THREE.Matrix4().makeTranslation(seg.a[0], seg.a[1], seg.a[2]);
  return F.M;
}
/** A segment's soft tissue for the x-ray: rounded (a capsule; the head an egg), not a hard-edged cylinder. */
function bodyGeo(seg, F) {
  if (seg.id === 'head') return blobAt([0, F.len * 0.5, 0], [seg.r * 0.9, seg.r * 1.15, seg.r * 1.05]);
  const g = new THREE.CapsuleGeometry(seg.r, Math.max(0.001, F.len - seg.r * 0.6), D === DETAIL[0] ? 4 : 2, D.cyl + 2);
  g.translate(0, F.len / 2, 0);
  // (the trunk's cross-section an ellipse: its depth dz × its breadth)
  if (seg.dz) g.scale(1, 1, seg.dz);
  return clean(g);
}
/** A vessel's points: along its run round the axis, wandering a little (not a straight line), in the standing frame. */
function vesselPts(seg, v, B, k = 12, dAng = 0, seed = 0) {
  const pts = [];
  const h = (seg.id.length * 7.3 + v.name.length * 3.1 + seed) % 6.28;
  for (let i = 0; i <= k; i++) {
    const t = v.t[0] + ((v.t[1] - v.t[0]) * i) / k;
    // (along its run, wandering a little about it)
    const [a0, o0] = vesselRun(v, t);
    const ang = a0 + dAng + 0.12 * Math.sin(t * 9.0 + h) + 0.05 * Math.sin(t * 23.0 + 2 * h);
    const off = o0 * (1 + 0.08 * Math.sin(t * 13.0 + 3 * h));
    pts.push(v3(...aroundAxis(seg, t, ang, off, 'stand', B)));
  }
  return pts;
}
/** Its side branches: short, wandering out from it and tapering to nothing (two, at a third and two thirds). */
function branchGeos(seg, v, B, r) {
  const out = [];
  [0.35, 0.68].forEach((u, j) => {
    const t0 = v.t[0] + (v.t[1] - v.t[0]) * u;
    const sg = j ? -1 : 1;
    const dt = (v.t[1] - v.t[0]) * 0.22;
    const pts = [];
    const [a0, o0] = vesselRun(v, t0);
    for (let i = 0; i <= 4; i++) pts.push(v3(...aroundAxis(seg, t0 + (dt * i) / 4, a0 + sg * (0.18 * i + 0.08 * Math.sin(i * 2.1)), o0 * (1 + 0.16 * i), 'stand', B)));
    out.push(taperGeo(pts, r * 0.55, r * 0.12, D === DETAIL[0] ? 6 : 3));
  });
  return out;
}

/** One segment of a body as a mode draws it, in a stance (his own frame): its meshes. */
function segmentMeshes(seg, mode, stance, B, mats) {
  const out = [];
  const F = segFrame(seg);
  if (mode === 'xray') {
    // (each segment's soft tissue one mesh, its bones one: its bones merged)
    out.push(posedMesh([bodyGeo(seg, F)], F.M, stance, B, mats.body));
    out.push(posedMesh(boneGeos(seg, F), boneFrame(seg, F), stance, B, mats.bone));
    return out;
  }
  // his muscles (under the fat and skin), each over its sector of the segment, and his fat (to the skin): shells
  const T = seg.tissue ?? tissueOf(null, seg.id);
  if (mats.muscle && seg.id !== 'head') {
    const rm = Math.max(seg.bone.r * 1.5, seg.r - T.fat - T.skin) / seg.r;
    const geos = (seg.muscles ?? []).map((m) => muscleGeo(seg, m, rm, B));
    if (geos.length) out.push(posedMesh(geos, null, stance, B, mats.muscle));
    out.push(posedMesh([bodyGeo(seg, F)], F.M, stance, B, mats.fat));
  }
  // the vessels: wandering, narrowing along their run, a branch or two off each (one mesh each)
  for (const v of seg.vessels ?? []) {
    const r = Math.max(0.005, v.r * 1.3);
    const geos = [taperGeo(vesselPts(seg, v, B), r, r * 0.6)];
    if (D === DETAIL[0] || v.r > 0.004) geos.push(...branchGeos(seg, v, B, r));
    out.push(posedMesh(geos, null, stance, B, /vein/.test(v.name) ? mats.vein : mats.artery));
  }
  return out;
}
/** A muscle's sector of a segment: its outer face, from its t0 to t1 (into the rounded ends a little), its angles. */
function muscleGeo(seg, m, rm, B) {
  const t0 = Math.max(-0.35, m.t[0]), t1 = Math.min(1.35, m.t[1]);
  const nt = D === DETAIL[0] ? 6 : 3, na = Math.max(3, Math.round((m.hw / Math.PI) * (D === DETAIL[0] ? 12 : 6)));
  const len = Math.hypot(...seg.b.map((v, k) => v - seg.a[k])) || 1;
  const P = [], I = [];
  for (let i = 0; i <= nt; i++) {
    const t = t0 + ((t1 - t0) * i) / nt;
    // (past its ends the segment's rounded caps: the face drawn in toward the axis)
    const over = t < 0 ? -t : t > 1 ? t - 1 : 0;
    const shrink = Math.sqrt(Math.max(0.05, 1 - ((over * len) / seg.r) ** 2));
    for (let j = 0; j <= na; j++) P.push(...aroundAxis(seg, t, m.ang - m.hw + (2 * m.hw * j) / na, rm * 0.97 * shrink, 'stand', B));
  }
  for (let i = 0; i < nt; i++)
    for (let j = 0; j < na; j++) {
      const k = i * (na + 1) + j;
      I.push(k, k + 1, k + na + 1, k + 1, k + na + 2, k + na + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setIndex(I);
  g.computeVertexNormals();
  return g;
}
/**
 * The anatomy's STRUCTURES (his own: structuresOf) as a mode draws them, by the segment each moves
 * with: Map seg → meshes. X-ray the bones (bright) and the cartilage (faint as flesh); echo the
 * vessels, the organs and the muscles off the axes.
 */
function structureMeshes(mode, stance, B, mats) {
  const by = new Map();
  const fine = D === DETAIL[0];
  for (const S of structuresOf(B)) {
    const hard = S.kind === 'bone' || S.kind === 'cartilage';
    if ((mode === 'xray') !== hard) continue;
    let g;
    if (S.tube) {
      // (a vessel a little wandering, as the limbs' are; bone and the rest as they run)
      const vess = S.kind === 'artery' || S.kind === 'vein';
      const pts = [];
      for (let i = 0; i < S.tube.length - 1; i++) {
        const p = S.tube[i], q = S.tube[i + 1];
        const n = vess ? 3 : 2;
        for (let k = 0; k < n; k++) {
          const u = k / n;
          const w = vess && i + k > 0 ? 0.002 : 0;
          pts.push(v3(p[0] + (q[0] - p[0]) * u + w * Math.sin(i * 2.3 + k * 1.7), p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u + w * Math.cos(i * 1.9 + k)));
        }
      }
      const l = S.tube[S.tube.length - 1];
      pts.push(v3(l[0], l[1], l[2]));
      const R = vess ? (r) => Math.max(0.004, r * 1.15) : (r) => r;
      g = taperGeo(pts, R(S.tube[0][3]), R(l[3]), Math.max(4, Math.round(pts.length * (fine ? 2 : 1))));
    } else {
      g = new THREE.SphereGeometry(1, ...(S.kind === 'organ' || S.kind === 'muscle' ? D.sph : D.ring));
      const [a0, a1, a2] = S.ell.ax;
      g.applyMatrix4(new THREE.Matrix4().makeBasis(v3(...a0), v3(...a1), v3(...a2)).setPosition(...S.ell.c));
      g = clean(g);
    }
    if (!by.has(S.seg)) by.set(S.seg, new Map());
    const m = by.get(S.seg);
    if (!m.has(S.kind)) m.set(S.kind, []);
    m.get(S.kind).push(g);
  }
  const MAT = { bone: mats.bone, cartilage: mats.body, artery: mats.artery, vein: mats.vein, organ: mats.organ, muscle: mats.muscle };
  const out = new Map();
  for (const [seg, kinds] of by) {
    const list = [];
    for (const [kind, geos] of kinds) if (MAT[kind]) list.push(posedMesh(geos, null, stance, B, MAT[kind]));
    out.set(seg, list);
  }
  return out;
}
/*
 * What people wear and carry, in the visions (browser check round 5: the knights' great helms and plate
 * were dark opaque slabs over the radiograph and the echo, hiding the head and the vessels): drawn
 * see-through over the dark, graded by density. In the x-ray metal (plate, a helm, a blade, a barrel)
 * a pale translucent shell, brightest edge-on where the ray crosses most of it, faint face-on so the
 * skull and bones inside show; cloth, leather and polymer fainter still. In the echo hardly anything:
 * metal a faint rim, the rest all but gone (sound does not cross a helm's air gap; the vessels are
 * what is drawn). The vision current for the renderers: VISION.mode (AnatomyVision.setMode).
 */
export const VISION = { mode: 'off' };
let KIT_MATS = null;
/** The kit's materials in a vision: { xray: { metal, soft }, echo: { metal, soft } }. */
export function kitVisionMats() {
  if (KIT_MATS) return KIT_MATS;
  const see = (o) => ({ transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending, ...o });
  const edge = (lo, p) => `diffuseColor.a *= ${lo} + ${(1 - lo).toFixed(2)} * pow(1.0 - f, ${p});`;
  return (KIT_MATS = {
    xray: {
      metal: rimShaded(new THREE.MeshBasicMaterial(see({ color: 0xc4cad0, opacity: 0.34 })), 'kXMetal', edge(0.18, '1.2')),
      soft: rimShaded(new THREE.MeshBasicMaterial(see({ color: 0x8e979e, opacity: 0.09 })), 'kXSoft', edge(0.15, '1.6')),
    },
    echo: {
      metal: rimShaded(new THREE.MeshBasicMaterial(see({ color: 0x6f7c86, opacity: 0.07 })), 'kEMetal', `diffuseColor.a *= pow(1.0 - f, 2.0) * (0.6 + 0.8 * g);`),
      soft: rimShaded(new THREE.MeshBasicMaterial(see({ color: 0x5a6068, opacity: 0.015 })), 'kESoft', `diffuseColor.a *= pow(1.0 - f, 2.0);`),
    },
  });
}
/** How dense a material reads: 'metal' (metalness ≥ 0.45) or 'soft'. */
export const densityOf = (m) => ((Array.isArray(m) ? m[0] : m)?.metalness ?? 0) >= 0.45 ? 'metal' : 'soft';
/**
 * A figure's kit dressed for a vision (mode 'xray' or 'echo'), or given back its own materials ('off'):
 * every mesh under root but his body (skip(mesh) true) and the anatomy drawn on him. metal(mesh): true
 * for a mesh to read as metal whatever its material (a weapon drawn with the figure's own shader).
 * Drawn after the vision's darkening (renderOrder 10). Returns how many meshes it dressed.
 */
export function dressForVision(root, mode, { skip = () => false, metal = () => false } = {}) {
  const on = mode === 'xray' || mode === 'echo';
  const M = on ? kitVisionMats()[mode] : null;
  let n = 0;
  root.traverse((o) => {
    if (!o.isMesh || o.userData.anatomy) return;
    const pre = o.userData.preVision;
    if (!on || skip(o)) {
      if (pre) {
        o.material = pre.material;
        o.renderOrder = pre.renderOrder;
        delete o.userData.preVision;
      }
      return;
    }
    if (!pre) o.userData.preVision = { material: o.material, renderOrder: o.renderOrder };
    o.material = M[metal(o) ? 'metal' : densityOf(o.userData.preVision.material)];
    o.renderOrder = 10;
    n++;
  });
  return n;
}

/**
 * A body's anatomy as a mode draws it, standing, by segment: Map id → Group (with the STRUCTURES
 * that move with that segment), each in his own frame. The Rig's figure hangs each on its bone
 * (operator/rig.js showAnatomy). B: his body (sim/body.js; none the average man's).
 */
export function anatomyGroups(mode, B = null, mats = visionMats(), lod = 0) {
  D = DETAIL[lod] ?? DETAIL[0];
  const out = new Map();
  const st = structureMeshes(mode, 'stand', B, mats);
  for (const seg of segmentsOf(B)) {
    const g = new THREE.Group();
    for (const m of segmentMeshes(seg, mode, 'stand', B, mats)) g.add(m);
    for (const m of st.get(seg.id) ?? []) g.add(m);
    out.set(seg.id, g);
  }
  D = DETAIL[0];
  return out;
}

/**
 * Meshes merged into one a material (their geometries in the frame `frame(m)` gives: by default each
 * mesh's own matrixWorld), their positions and normals kept (the materials are unlit, their rims by the normal); attrs(geo, m) may add
 * attributes to each piece first (the Rig's skin indices). → [{ material, geometry }], each
 * geometry's userData.parts how many meshes went into it.
 */
export function mergeByMaterial(meshes, frame = (m) => m.matrixWorld, attrs = null) {
  const by = new Map();
  for (const m of meshes) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', m.geometry.attributes.position.clone());
    // (and its normals: the see-through materials shade their rims by them)
    if (m.geometry.attributes.normal) g.setAttribute('normal', m.geometry.attributes.normal.clone());
    if (m.geometry.index) g.setIndex(m.geometry.index.clone());
    else g.setIndex([...Array(g.attributes.position.count).keys()]);
    g.applyMatrix4(frame(m));
    attrs?.(g, m);
    if (!by.has(m.material)) by.set(m.material, []);
    by.get(m.material).push(g);
    m.geometry.dispose();
  }
  return [...by].map(([material, gs]) => {
    const geometry = mergeGeometries(gs);
    geometry.userData.parts = gs.length;
    for (const g of gs) g.dispose();
    return { material, geometry };
  });
}

export class AnatomyVision {
  constructor(root) {
    this.group = new THREE.Group();
    this.group.name = 'anatomyVision';
    this.group.renderOrder = 10;
    // (hidden until a vision is chosen: the group holds the overlay that darkens the whole screen. It
    // was left visible at 'off', so from the overlay's addition every scene was drawn through it,
    // 96 % dark: the Terrain CW showcase a summer afternoon at a fifth of its brightness, the great
    // forest's "dark rectangle", every tier alike)
    this.group.visible = false;
    root.add(this.group);
    this.mode = 'off';
    this.items = new Map();
    this.world = null;
    this.time = 0;
    this.mats = visionMats();
    this.cache = {}; // per mode, stance and body: the figure's group (cloned per man)
    // the view behind them darkened (one draw over the whole screen, under the figures; nearly opaque:
    // the scene is drawn in HDR before its tone mapping, a bright sky through 25 % stayed white): a
    // radiograph's black for the x-ray, an ultrasound's speckled dark for the echo
    this.overlayU = { uCol: { value: new THREE.Color(0.015, 0.018, 0.022) }, uAlpha: { value: 0.96 }, uGrain: { value: 0 } };
    this.overlay = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: this.overlayU,
        vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: 'uniform vec3 uCol; uniform float uAlpha, uGrain; void main() { float g = fract(sin(dot(floor(gl_FragCoord.xy * 0.5), vec2(12.9898, 78.233))) * 43758.5453); gl_FragColor = vec4(uCol * (1.0 + uGrain * (g - 0.5) * 2.0), uAlpha); }',
        transparent: true, depthTest: false, depthWrite: false, fog: false,
      }),
    );
    alwaysDrawn(this.overlay, "a full-screen quad: the vision's tint");
    this.overlay.renderOrder = 9;
    this.overlay.userData.noAO = true;
    this.group.add(this.overlay);
  }

  setWorld(world) {
    for (const it of this.items.values()) this.group.remove(it.obj);
    this.items.clear();
    this.world = world;
  }

  setMode(mode) {
    this.mode = VISIONS.includes(mode) ? mode : 'off';
    this.group.visible = this.mode !== 'off';
    VISION.mode = this.mode; // (the figures' kit dressed for it: operator/rig.js visionKit, render/enemies.js)
    if (this.mode === 'echo') this.overlayU.uCol.value.setRGB(0.02, 0.022, 0.026), (this.overlayU.uAlpha.value = 0.93), (this.overlayU.uGrain.value = 0.25);
    else this.overlayU.uCol.value.setRGB(0.015, 0.018, 0.022), (this.overlayU.uAlpha.value = 0.96), (this.overlayU.uGrain.value = 0);
    for (const it of this.items.values()) this.group.remove(it.obj);
    this.items.clear();
    return this.mode;
  }

  /**
   * The figure of a mode in a stance (his own frame) for a body (sim/body.js; none the average man's)
   * at a detail (0 near, 1 far: DETAIL), built once and shared: one mesh a material.
   */
  figure(mode, stance, B = null, lod = 0) {
    const key = mode + ':' + stance + ':' + bodyKey(B) + ':' + lod;
    if (this.cache[key]) return this.cache[key];
    D = DETAIL[lod] ?? DETAIL[0];
    const parts = [];
    for (const seg of segmentsOf(B)) parts.push(...segmentMeshes(seg, mode, stance, B, this.mats));
    for (const list of structureMeshes(mode, stance, B, this.mats).values()) parts.push(...list);
    D = DETAIL[0];
    for (const m of parts) m.updateMatrix();
    const g = new THREE.Group();
    for (const { material, geometry } of mergeByMaterial(parts, (m) => m.matrix)) {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.userData.parts = geometry.userData.parts;
      g.add(mesh);
    }
    return (this.cache[key] = g);
  }

  /** Every frame: the men near the camera, in this mode. `cam`: the camera's position [x, y, z] (the world's frame). */
  update(dt, cam) {
    this.time += dt;
    if (this.mode === 'off' || !this.world) return;
    const live = new Set();
    for (const e of this.world.enemies ?? []) {
      if (!e.p) continue;
      if (cam && Math.hypot(e.p[0] - cam[0], e.p[2] - cam[2]) > RANGE) continue;
      live.add(e);
      const stance = stanceOf(e);
      // (the far build beyond LOD_FAR, a little either way before it changes: no flicker)
      const dist = cam ? Math.hypot(e.p[0] - cam[0], e.p[1] - cam[1], e.p[2] - cam[2]) : 0;
      let it = this.items.get(e);
      const lod = it ? (dist > LOD_FAR * (it.lod ? 0.9 : 1.1) ? 1 : 0) : dist > LOD_FAR ? 1 : 0;
      if (!it || it.stance !== stance || it.body !== (e.body ?? null) || it.lod !== lod) {
        if (it) this.group.remove(it.obj);
        const obj = new THREE.Group();
        obj.add(this.figure(this.mode, stance, e.body, lod).clone());
        it = { obj, stance, lod, body: e.body ?? null, marks: new THREE.Group(), nMarks: -1 };
        obj.add(it.marks);
        this.group.add(obj);
        this.items.set(e, it);
      }
      it.obj.position.set(e.p[0], e.p[1], e.p[2]);
      it.obj.rotation.y = e.yaw ?? 0;
      // his wounds (sim/wounds.js anatomy records): a break, a bleed, where it went in
      const W = e.woundList ?? [];
      if (W.length !== it.nMarks) {
        it.marks.clear();
        for (const r of W) {
          const show = this.mode === 'xray' ? r.bone : r.bleed > 0 || r.type !== 'blunt';
          if (!show) continue;
          const m = new THREE.Mesh(new THREE.SphereGeometry(this.mode === 'xray' ? 0.025 : 0.02 + Math.min(0.03, r.bleed * 0.01), 10, 8), this.mode === 'xray' ? this.mats.broken : this.mats.bleed);
          m.position.set(...r.at); // (where it went in, in his frame as he was when hit)
          it.marks.add(m);
        }
        it.nMarks = W.length;
      }
      // a bleed pulses with his heart
      if (this.mode === 'echo' && it.marks.children.length) {
        const s = 1 + 0.35 * Math.max(0, Math.sin(this.time * 7.5));
        for (const m of it.marks.children) m.scale.setScalar(s);
      }
    }
    for (const [e, it] of this.items)
      if (!live.has(e)) {
        this.group.remove(it.obj);
        this.items.delete(e);
      }
  }
}
