import { LIVE } from './quality.js';
import * as THREE from 'three';
import { SPIDER, webPoint, inWeb } from '../sim/giantSpider.js';
import { lcg } from '../sim/rng.js';
import { patchShader } from './shaderPatch.js';
import { partFigure, partFigureSettled } from './partFigures.js';
import { cullStatic, cullDynamic, cullSkinned } from './culling.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { flatRig, flatToLocal, localToFlat } from './boneRig.js';
import { clipOf, playClip } from '../rig/beastClips.js';

/**
 * The giant spider drawn (sim/giantSpider.js: w.giantSpiders), its lair's web and its cocoons.
 *
 *  - Its body: the carapace (a low dome, the head raised in front with the eyes on their mound,
 *    the fovea's groove and the striations radiating from it) and the abdomen (a swollen egg on
 *    its pedicel, the spinnerets at its tip), each a lofted surface in its own frame, drawn hairy:
 *    the skin and SHELLS shells over it a few millimetres further out each (one instanced draw),
 *    strands where a hash of the surface cell is longer than the shell is high; the shells darker
 *    at the root. Its colours: a dark umber carapace with pale hair at its rim and along the
 *    striations; on the abdomen's back the folium (a dark leaf with pale chevrons and a scalloped
 *    pale edge), its underside black; the hairs' tips rusty, a velvet sheen on them (the
 *    material's sheen).
 *  - Its legs: each a chain of rigid segments (exoskeleton), a bone each (coxa, femur, patella-tibia,
 *    metatarsus-tarsus: 8 legs, the palps two more of the last two: 36), all of them one skinned mesh
 *    (FEAT-208, PLAN3 HM: was an InstancedMesh per kind of segment), each bone placed from the joint
 *    positions the simulation solves (its frame from the joint to the next, its side out from the
 *    body, stretched to the segment's length: its normals by the same rule as an instance's); each segment's sclerites swelling between
 *    joints pinched in (the trochanter, the patella's knuckle, the tarsus inside them), bristling
 *    with rows of spines and a pelt of setae (slivers baked into the segment) over three shells of
 *    hair, claws at the foot; dark brown chitin (a faint clear coat, little sheen), pale bands at
 *    the joints. Past 22 m a lighter mesh (the skin and spines).
 *  - Its eyes: eight, on the ocular mound (two big front ones, the laterals, the posteriors):
 *    glossy black domes, a clear coat that catches the light, a faint amber eyeshine in the dark.
 *  - Its chelicerae (hairy, under the front of the head) and the fangs folded under them, opened
 *    and struck forward as it bites (S.fang); glossy, red-black.
 *  - Its web: ribbons of silk (camera-facing quads a couple of millimetres wide, at least about a
 *    pixel), lit as fibres (Kajiya-Kay: bright where the light meets a thread at a right angle to
 *    the eye), the frame, the radials, the capture spiral, the hub's mesh and a zigzag
 *    stabilimentum, guy lines to the trunks and the ground, a tangle of barrier threads behind;
 *    shaking where something is caught (the simulation's L.shake), swaying in the air; dew strung
 *    on the spiral in damp air (instanced drops). Holes where something tore through.
 *  - Its cocoons: lumpy wrapped bundles (an instanced lofted spindle), wound silk (bands round
 *    them at a few angles), hung from the web on a thread; the one it carries or wraps.
 *  - Its dragline (dropping, hanging) and the line to what it drags.
 * LOD by the eye's distance: near (< 22 m: all its shells, the dew), mid (< 60 m: fewer shells,
 * no dew), far (< 150 m: the skin only); past that only the web, past WEB_FAR nothing.
 * stats: { spiders, calls, triangles, ms }.
 */
const SHELLS = 7;
const LEG_SHELLS = 3;
const WEB_FAR = 90;
const TAU = Math.PI * 2;
const sm = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const rng = (seed) => lcg((seed * 2654435761) >>> 0 || 1);

/* ─────────────────────────── geometry: its file's ─────────────────────────── */

/**
 * The 📦 library object whose figure.glb is the spider's parts (FEAT-200, PLAN3 GY): each part's geometry once, in
 * metres for a 3.4 m spider (× its size k when placed) — the carapace and abdomen (lofted: the head raised, the fovea
 * and striations; the abdomen on its pedicel, the spinnerets), a chelicera, a fang, an eye, each kind of leg segment
 * (coxa, femur, patella-tibia, metatarsus-tarsus: a tube from y 0 to 1, its length the instance's, pinched at each
 * joint, its spines, setae and claws baked in, aV how far along, aJ how near a joint, aShell 0 the skin .. 1 the outer
 * shell, -1 a spine, -1..-2 a seta; and a lighter one for far off), the cocoon (a lumpy spindle, 1 long); in its data
 * the eyes' places on the ocular mound and the segments' profiles. Made by scripts/creatureFigures/makeSpider.mjs.
 */
export const SPIDER_FIGURE = 'creatures/fantasy/giant-spider';

/** Its figure's geometry key → a BufferGeometry (its own arrays). */
function figGeometry(fig, key) {
  const G = fig.geometries[key];
  const g = new THREE.BufferGeometry();
  for (const [n, a] of Object.entries(G.attributes)) g.setAttribute(n, new THREE.BufferAttribute(a.array.slice(), a.itemSize, a.normalized));
  if (G.index) g.setIndex(new THREE.BufferAttribute(G.index.array.slice(), 1));
  return g;
}

/** The leg segments' kinds, in order (each placed from one joint to the next by the sim's IK). */
const SEG_KINDS = ['coxa', 'femur', 'tibia', 'meta'];
/** Its legs' bones: each leg's four segments, then each palp's last two kinds (a bone a segment). */
export const LEG_SLOTS = [...Array.from({ length: 8 }, () => SEG_KINDS).flat(), 'tibia', 'meta', 'tibia', 'meta'];
/** The legs' segments as one geometry, each on its bone (LEG_SLOTS' order), from a kind → geometry table. */
function legSkinGeometry(byKind) {
  const parts = LEG_SLOTS.map((kind, i) => {
    const g = byKind[kind].clone();
    const n = g.attributes.position.count;
    const si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
    for (let v = 0; v < n; v++) (si[v * 4] = i), (sw[v * 4] = 1);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(si, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sw, 4));
    return g;
  });
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}

/* ─────────────────────────── materials ─────────────────────────── */

const NOISE = `
float sh(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
float vn3(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(sh(i), sh(i + vec3(1, 0, 0)), f.x), mix(sh(i + vec3(0, 1, 0)), sh(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(sh(i + vec3(0, 0, 1)), sh(i + vec3(1, 0, 1)), f.x), mix(sh(i + vec3(0, 1, 1)), sh(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}`;

/** The most the silk's shader moves a thread (the wind's sway and a shake; a ribbon's width): the pad of its bounds, m. */
const WEB_SWAY = 0.6;

/**
 * The hairy chitin: part 0 the carapace, 1 the abdomen, 2 a leg segment (aV along it), 3 a
 * chelicera. Shells by aShell (instanced for the body, baked for the legs; -1 a spine).
 */
function hairMaterial(part, fur, density) {
  const U = { uFur: { value: fur }, uDensity: { value: density }, uPart: { value: part }, uRage: { value: 0 } };
  // (chitin: a waxy gloss on the legs and the carapace (a clear coat), only a faint sheen of hair over
  // it, dark; the abdomen's pelt velvety. A bright sheen on a near-black part turns it the colour of
  // the sheen: the legs read as pale wooden dowels with one.)
  const chitin = part === 0 || part === 2;
  const m = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: chitin ? 0.62 : 0.8,
    specularIntensity: chitin ? 0.4 : 0.3,
    metalness: 0,
    sheen: chitin ? 0.15 : 0.3,
    sheenRoughness: 0.5,
    sheenColor: chitin ? new THREE.Color(0.12, 0.08, 0.05) : new THREE.Color(0.2, 0.14, 0.09),
    clearcoat: chitin ? 0.12 : 0.04,
    clearcoatRoughness: chitin ? 0.5 : 0.6,
  });
  m.userData.U = U;
  patchShader(m, 'giantSpider:326', (s) => {
    Object.assign(s.uniforms, U);
    // (a leg skinned on its segments' bones, each stretched along its segment: its normal turned by the bone as an
    // instance's is by its matrix, each axis by its scale's inverse, not by the bone's matrix as it is)
    if (part === 2)
      s.vertexShader = s.vertexShader.replace('#include <skinnormal_vertex>', `vec3 nPre = objectNormal;
#include <skinnormal_vertex>
#ifdef USE_SKINNING
{ mat3 im = mat3(skinMatrix); objectNormal = im * (nPre / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2]))); }
#endif`);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>
attribute float aShell;
${part === 2 ? 'attribute float aV; attribute float aJ; varying float vJ;' : ''}
uniform float uFur;
varying float vShell;
varying vec3 vLP;
varying vec3 vLN;
varying float vV;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
vShell = aShell;
vLP = position;
vLN = normal;
${part === 2 ? 'vV = aV; vJ = aJ;' : 'vV = 0.0;'}
if (aShell > 0.0) {
  transformed += normal * aShell * uFur;
  ${part === 2 ? 'transformed.y += aShell * uFur * 0.8;' : 'transformed.y -= aShell * aShell * uFur * 0.25;'}
}`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
uniform float uDensity, uPart, uRage;
varying float vShell;
varying vec3 vLP;
varying vec3 vLN;
varying float vV;
${part === 2 ? 'varying float vJ;' : ''}
${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 P = vLP;
  vec3 N = normalize(vLN);
  // the strands: past the skin only where a strand is long enough
  vec3 q = floor(P * uDensity * (uPart > 1.5 && uPart < 2.5 ? vec3(1.0, 0.18, 1.0) : vec3(1.0)));
  float strand = sh(q);
  if (vShell > 0.001 && strand < vShell * 0.9 + 0.08) discard;
  // (linear albedo: a spider is dark; its paler hair a dull gold-brown, never bright)
  vec3 dark = vec3(0.012, 0.009, 0.007);
  vec3 umber = vec3(0.06, 0.035, 0.02);
  vec3 pale = vec3(0.3, 0.22, 0.14);
  vec3 rust = vec3(0.2, 0.09, 0.035);
  vec3 c = umber;
  float n1 = vn3(P * 22.0), n2 = vn3(P * 70.0);
  if (uPart < 0.5) {
    // the carapace: dark, pale hair along the striations and the rim, the head darker
    float ang = atan(P.x, P.z + 0.05);
    float stri = smoothstep(0.75, 1.0, cos(ang * 9.0)) * smoothstep(0.03, 0.12, length(P.xz + vec2(0.0, 0.05)));
    float rim = smoothstep(0.1, 0.02, abs(P.y)) * 0.9;
    c = mix(umber * 0.8, pale, 0.55 * stri + 0.6 * rim);
    c = mix(c, dark, smoothstep(0.08, 0.2, P.z) * 0.7);
  } else if (uPart < 1.5) {
    // the abdomen: the folium on its back (a dark leaf, pale chevrons, a scalloped pale edge), black under
    float t = clamp(-P.z / ${SPIDER.abdomen[0].toFixed(3)}, 0.0, 1.0);
    float w = (0.5 * sin(3.14159 * pow(t, 0.8)) + 0.06 * sin(t * 40.0)) * ${(SPIDER.abdomen[1] * 0.5).toFixed(3)} * 0.72;
    float leaf = smoothstep(w + 0.01, w - 0.02, abs(P.x));
    float edge = smoothstep(0.03, 0.0, abs(abs(P.x) - w)) * 0.9;
    float chev = smoothstep(0.55, 0.85, sin((t * 9.0 - abs(P.x) * 14.0) * 3.14159)) * leaf * step(0.15, t);
    float back = smoothstep(-0.05, 0.25, N.y);
    c = mix(rust * 0.6, umber, 0.5 + 0.5 * n1);
    c = mix(c, dark * 1.6, leaf * back);
    c = mix(c, pale * 0.9, (edge * back + chev * 0.8) * 0.85);
    c = mix(c, dark, 1.0 - smoothstep(-0.45, 0.0, N.y));
    // (the spinnerets: bare, dark)
    c = mix(c, dark, smoothstep(0.9, 0.98, t) * (1.0 - back));
  } else if (uPart < 2.5) {
    // a leg: the sclerites near black-brown, mottled, a band of paler hair before each joint (the
    // annulations), the soft membrane at the joint itself pale and dull; the spines black, the
    // setae dark at the root and pale at the tip
    #if ${part === 2 ? 1 : 0}
    c = mix(dark * 1.6, umber * 0.9, 0.35 + 0.4 * n1);
    c = mix(c, pale * 0.7, smoothstep(0.08, 0.5, vJ) * 0.6);
    c = mix(c, vec3(0.46, 0.38, 0.3), smoothstep(0.75, 1.0, vJ) * 0.7);
    c = mix(c, umber * 0.6, 0.25 * smoothstep(0.6, 0.95, N.x));
    if (vShell < -0.5) {
      float tipT = clamp(-vShell - 1.0, 0.0, 1.0);
      c = mix(dark * 0.7, mix(rust * 0.7, pale * 0.85, 0.5), tipT * 0.85);
    }
    #endif
  } else {
    // a chelicera: dark, a rusty sheen of hair
    c = mix(dark * 1.5, rust * 0.6, 0.4 * n1);
  }
  // each strand its own shade; the tips paler (rust), the roots dark
  float tipK = max(vShell, 0.0);
  c = mix(c, c * 0.5 + rust * 0.5, tipK * 0.5);
  c *= (0.75 + 0.35 * sh(q + 3.7)) * (0.5 + 0.5 * tipK + 0.12) * (0.85 + 0.3 * n2);
  diffuseColor.rgb = c;
}`);
  });
  m.customProgramCacheKey = () => `giant-spider-hair-${part}`;
  return m;
}

/** The silk of the web and the cocoons' threads: camera-facing ribbons lit as fibres. */
function silkMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uShake: { value: 0 },
      uShakeAt: { value: new THREE.Vector3() },
      uN: { value: new THREE.Vector3(0, 0, 1) },
      uWind: { value: 0.3 },
      uPx: { value: 0.0012 },
      uW: { value: 0.0022 },
      uSun: { value: new THREE.Vector3(0.5, 0.8, 0.3) },
      uSunC: { value: new THREE.Color(1, 0.95, 0.85) },
      uAmb: { value: new THREE.Color(0.35, 0.38, 0.42) },
      uFade: { value: 1 },
    },
    vertexShader: `
attribute vec3 aOther;
attribute float aSide;
attribute float aSway;
attribute float aWidth;
uniform float uTime, uShake, uWind, uPx, uW;
uniform vec3 uN, uShakeAt;
varying vec3 vT;
varying vec3 vV;
varying float vA;
vec3 swayOf(vec3 p, float s) {
  float near = exp(-dot(p - uShakeAt, p - uShakeAt) * 0.6);
  return uN * s * (uWind * 0.025 * sin(uTime * 1.3 + p.y * 1.7 + p.x) + uShake * (0.02 + 0.05 * near) * sin(uTime * 23.0 + p.x * 9.0 + p.y * 7.0));
}
void main() {
  vec3 P = position + swayOf(position, aSway);
  vec3 Q = aOther + swayOf(aOther, aSway);
  vec4 wp = modelMatrix * vec4(P, 1.0);
  vec4 wq = modelMatrix * vec4(Q, 1.0);
  vec3 T = normalize(wq.xyz - wp.xyz + 1e-6);
  vec3 V = normalize(cameraPosition - wp.xyz);
  float dist = length(cameraPosition - wp.xyz);
  float w = max(uW * aWidth, uPx * dist * 1.1);
  vec3 side = normalize(cross(T, V) + 1e-6);
  wp.xyz += side * aSide * w * 0.5;
  vT = T;
  vV = V;
  // (thinner than a pixel: fainter, as a hair is)
  vA = clamp(uW * aWidth / max(uPx * dist, 1e-5), 0.25, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `
uniform vec3 uSun, uSunC, uAmb;
uniform float uFade;
varying vec3 vT;
varying vec3 vV;
varying float vA;
void main() {
  vec3 T = normalize(vT);
  vec3 L = normalize(uSun);
  vec3 H = normalize(L + normalize(vV));
  float th = dot(T, H);
  float spec = pow(sqrt(max(0.0, 1.0 - th * th)), 90.0);
  float tl = dot(T, L);
  float diff = sqrt(max(0.0, 1.0 - tl * tl));
  vec3 c = vec3(0.78, 0.8, 0.82) * (uAmb * 0.9 + uSunC * diff * 0.35) + uSunC * spec * 1.6;
  gl_FragColor = vec4(c, (0.38 + 0.5 * spec) * vA * uFade);
}`,
  });
}

/** Ribbons for segments [[a, b, sway, width]] (world space): position a end, aOther the other end. */
function ribbonGeometry(segs) {
  const n = segs.length;
  const pos = new Float32Array(n * 4 * 3), oth = new Float32Array(n * 4 * 3), side = new Float32Array(n * 4), sway = new Float32Array(n * 4), width = new Float32Array(n * 4);
  const idx = new Uint32Array(n * 6);
  segs.forEach(([a, b, s, w], k) => {
    const sa = Array.isArray(s) ? s[0] : s, sb = Array.isArray(s) ? s[1] : s;
    const v = k * 4;
    const put = (i, p, o, sd, sw) => {
      pos.set(p, (v + i) * 3);
      oth.set(o, (v + i) * 3);
      side[v + i] = sd;
      sway[v + i] = sw;
      width[v + i] = w ?? 1;
    };
    // (the far end's aOther points back: its side flips, so flip it again)
    put(0, a, b, 1, sa);
    put(1, a, b, -1, sa);
    put(2, b, a, -1, sb);
    put(3, b, a, 1, sb);
    idx.set([v, v + 1, v + 2, v, v + 2, v + 3], k * 6);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aOther', new THREE.BufferAttribute(oth, 3));
  g.setAttribute('aSide', new THREE.BufferAttribute(side, 1));
  g.setAttribute('aSway', new THREE.BufferAttribute(sway, 1));
  g.setAttribute('aWidth', new THREE.BufferAttribute(width, 1));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingSphere();
  return g;
}

/**
 * The lair's web as segments (world space): its frame round the oval, the radials, the capture
 * spiral (holes where it was torn), the hub's mesh, a zigzag stabilimentum above and below the
 * hub, guy lines out to the two trunks, up into their crowns and down to the ground, barrier
 * threads behind. Each [a, b, sway (0 at an anchor .. 1 at the hub), width ×]. Exported for the tests.
 */
export function lairWebSegments(L) {
  const R = rng(L.seed * 7 + 1);
  const segs = [];
  const P = (u, v) => webPoint(L, u, v);
  const nR = L.radials;
  // where the frame is at each radial's angle (the oval's edge, inside it a little)
  const frame = [];
  for (let k = 0; k < nR; k++) {
    const a = (k / nR) * TAU + (R() - 0.5) * 0.06;
    let lo = 0, hi = 6;
    for (let it = 0; it < 22; it++) {
      const m = (lo + hi) / 2;
      if (inWeb(L, Math.cos(a) * m, 0.1 + Math.sin(a) * m, 0.02)) lo = m;
      else hi = m;
    }
    frame.push({ a, r: lo });
  }
  const at = (k, f) => {
    const F = frame[((k % nR) + nR) % nR];
    return P(Math.cos(F.a) * F.r * f, 0.1 + Math.sin(F.a) * F.r * f);
  };
  const swayAt = (f) => Math.max(0, Math.min(1, 1 - f)) * 0.9 + 0.1;
  // the frame and the radials
  for (let k = 0; k < nR; k++) {
    segs.push([at(k, 1), at(k + 1, 1), 0.05, 1.6]);
    segs.push([at(k, 0.04), at(k, 1), [1, 0.05], 1.1]);
  }
  // the capture spiral: from the hub's edge out, its rungs between the radials
  const turns = L.turns;
  const torn = L.torn ?? 0;
  const hole = torn > 0 ? { k: Math.floor(R() * nR), f: 0.35 + 0.4 * R(), w: 0.15 + torn * 0.5 } : null;
  for (let s = 0; s < turns * nR; s++) {
    const k = s % nR;
    const f0 = 0.16 + (0.8 * s) / (turns * nR), f1 = 0.16 + (0.8 * (s + 1)) / (turns * nR);
    if (hole && Math.abs(((k - hole.k + nR / 2 + nR) % nR) - nR / 2) < hole.w * nR * 0.3 && Math.abs(f0 - hole.f) < hole.w) continue;
    // (a little sag between the radials)
    const a = at(k, f0), b = at(k + 1, f1);
    segs.push([a, b, [swayAt(f0), swayAt(f1)], 0.8]);
  }
  // the hub: a tight mesh
  for (let s = 0; s < 6 * nR; s++) {
    const k = s % nR;
    const f0 = 0.02 + (0.1 * s) / (6 * nR), f1 = 0.02 + (0.1 * (s + 1)) / (6 * nR);
    segs.push([at(k, f0), at(k + 1, f1), 1, 0.9]);
  }
  // the stabilimentum: a zigzag band of dense silk above and below the hub
  for (const dir of [1, -1]) {
    let prev = P(0, 0.1 + dir * 0.12);
    for (let i = 1; i <= 16; i++) {
      const v = 0.1 + dir * (0.12 + i * 0.05);
      if (!inWeb(L, 0, v, 0.3)) break;
      const q = P((i % 2 ? 1 : -1) * (0.05 + 0.04 * R()), v);
      segs.push([prev, q, 0.85, 4.5]);
      prev = q;
    }
  }
  // guy lines: the frame to the trunks (several at different heights), up, down to the ground
  for (const [T, sg] of [[L.A, -1], [L.B, 1]]) {
    for (let i = 0; i < 5; i++) {
      const v = L.y0 + (L.y1 - L.y0) * (0.1 + 0.2 * i) + (R() - 0.5) * 0.2;
      const k = frame.reduce((b, F, j) => (Math.abs(Math.cos(F.a) * F.r * sg * 1 - L.half) + Math.abs(Math.sin(F.a) * F.r + 0.1 - v) < Math.abs(Math.cos(frame[b].a) * frame[b].r * sg - L.half) + Math.abs(Math.sin(frame[b].a) * frame[b].r + 0.1 - v) ? j : b), 0);
      const a = at(k, 1);
      const y = L.hub[1] + v + (R() - 0.5) * 0.3;
      const tx = T.foot[0], tz = T.foot[2];
      const dx = a[0] - tx, dz = a[2] - tz, dl = Math.hypot(dx, dz) || 1;
      segs.push([a, [tx + (dx / dl) * T.r0 * 0.9, y, tz + (dz / dl) * T.r0 * 0.9], 0.02, 1.4]);
    }
  }
  for (let i = 0; i < 4; i++) {
    const k = Math.floor(nR * 0.75 + (i - 1.5) * 1.5) % nR; // (the bottom of the frame)
    const a = at(k, 1);
    segs.push([a, [a[0] + L.n[0] * (R() - 0.5) * 1.2 + L.U[0] * (R() - 0.5), L.ground + 0.02, a[2] + L.n[2] * (R() - 0.5) * 1.2 + L.U[2] * (R() - 0.5)], 0.02, 1.4]);
  }
  for (let i = 0; i < 5; i++) {
    const k = Math.floor(nR * 0.25 + (i - 2) * 1.2 + nR) % nR; // (the top of the frame, up into the crowns)
    const a = at(k, 1);
    const T = R() < 0.5 ? L.A : L.B;
    segs.push([a, [T.foot[0] + (R() - 0.5) * 0.6, Math.min(T.top - 0.2, a[1] + 0.6 + R() * 1.2), T.foot[2] + (R() - 0.5) * 0.6], 0.02, 1.2]);
  }
  // barrier threads behind it: a loose tangle
  for (let i = 0; i < 40; i++) {
    const u = (R() - 0.5) * L.half * 1.8, v = L.y0 + 0.2 + R() * (L.y1 - L.y0 - 0.4);
    const a = P(u, v);
    const back = 0.15 + R() * 0.6;
    const b = [a[0] - L.n[0] * back + (R() - 0.5) * 0.5, a[1] + (R() - 0.5) * 0.5, a[2] - L.n[2] * back + (R() - 0.5) * 0.5];
    segs.push([a, b, 0.3, 0.7]);
  }
  return { segs, frame };
}

function cocoonMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.6, sheen: 1, sheenRoughness: 0.3, sheenColor: new THREE.Color(0.95, 0.95, 0.9) });
  patchShader(m, 'giantSpider:621', (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCP = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCP;\n${NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  // wound silk: bands round it at a few angles, dirt and old silk greyer, the newest white
  float a = atan(vCP.z, vCP.x);
  float b1 = sin(vCP.y * 90.0 + a * 2.0 + vn3(vCP * 12.0) * 3.0);
  float b2 = sin(vCP.y * 70.0 - a * 3.0 + 1.7);
  float b3 = sin((vCP.y * 0.6 + vCP.x) * 80.0);
  float wound = max(max(smoothstep(0.6, 1.0, b1), smoothstep(0.75, 1.0, b2) * 0.8), smoothstep(0.85, 1.0, b3) * 0.6);
  vec3 c = mix(vec3(0.55, 0.53, 0.48), vec3(0.93, 0.92, 0.88), 0.35 + 0.65 * wound);
  c *= 0.85 + 0.15 * vn3(vCP * 30.0);
  c = mix(c, vec3(0.3, 0.27, 0.22), smoothstep(0.65, 0.8, vn3(vCP * 5.0 + 3.0)) * 0.5);
  diffuseColor.rgb = c;
}`);
  });
  m.customProgramCacheKey = () => 'giant-spider-cocoon';
  return m;
}

/* ─────────────────────────── one spider ─────────────────────────── */

const _m = new THREE.Matrix4();
const _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _p = new THREE.Vector3();
const _q = new THREE.Quaternion(), _s = new THREE.Vector3();

/** A matrix from a frame (x side, y up, z forward) at p, scaled k. */
function frameMatrix(o, s, u, f, p, k) {
  return o.set(s[0] * k, u[0] * k, f[0] * k, p[0], s[1] * k, u[1] * k, f[1] * k, p[1], s[2] * k, u[2] * k, f[2] * k, p[2], 0, 0, 0, 1);
}
/** A segment's matrix: from a to b (its y), its side `out` (its x), its radius × k. */
function segMatrix(o, a, b, out, k) {
  _y.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = _y.length() || 1e-4;
  _y.multiplyScalar(1 / L);
  _x.set(out[0], out[1], out[2]);
  _z.crossVectors(_x, _y);
  if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1).cross(_y);
  _z.normalize();
  _x.crossVectors(_y, _z).normalize();
  return o.set(_x.x * k, _y.x * L, _z.x * k, a[0], _x.y * k, _y.y * L, _z.y * k, a[1], _x.z * k, _y.z * L, _z.z * k, a[2], 0, 0, 0, 1);
}

/**
 * Its bones for a clip by keys (FEAT-208, PLAN3 HM): 'body' (the carapace's frame) and a segment each (`leg<i>` in
 * LEG_SLOTS' order: each leg's coxa, femur, tibia, metatarsus; then each palp's two), each leg's first under the body,
 * each next under the one before. Its act: dead, wrap, rush, stalk by its state; else walk or stand by its speed.
 */
export const SPIDER_KEYS = ['body', ...LEG_SLOTS.map((_, i) => `leg${i}`)];
function spiderKeyParent(n) {
  if (n === 'body') return null;
  const i = +n.slice(3), s = i < 32 ? i % 4 : (i - 32) % 2;
  return s ? `leg${i - 1}` : 'body';
}
const _kb = new THREE.Matrix4(), _kd = new THREE.Matrix4(), _ks = [], _kv = new THREE.Vector3();
export const spiderAct = (S) => (S.state === 'dead' || S.state === 'wrap' || S.state === 'rush' || S.state === 'stalk' ? S.state : Math.hypot(S.v?.[0] ?? 0, S.v?.[2] ?? 0) > 0.15 ? 'walk' : 'stand');
/**
 * A clip saved for its act (under species:giantSpider) over its pose: its body's and its segments' frames as proxies
 * (each under its parent: rig/boneRig.js flatToLocal), the clip on them, its bones' matrices again from them (each
 * segment its length kept); what is on its body (the abdomen, the chelicerae, the fangs, the eyes) carried with it.
 * With no clip nothing of this runs.
 */
function spiderKeys(it, M, time) {
  const F = it.F;
  F.act = it.act ?? spiderAct(it.S);
  const K = clipOf(F, F.act);
  if (!K && !it.keying) return;
  const B = it.bones, fl = it.flat, G = it.group.matrixWorld;
  M.decompose(fl[0].position, fl[0].quaternion, _kv);
  const k0 = _kv.x;
  B.forEach((b, i) => {
    _ks[i] ??= new THREE.Vector3();
    if (Math.abs(b.matrix.determinant()) < 1e-12) return void (_ks[i].set(0, 0, 0), fl[i + 1].position.set(0, 0, 0), fl[i + 1].quaternion.identity());
    b.matrix.decompose(fl[i + 1].position, fl[i + 1].quaternion, _ks[i]);
  });
  flatToLocal(it.R, fl);
  if (!K) return; // (keyed in the Rig: its proxies as posed, its keys applied by the stand-in: spiderStandIn)
  playClip(F, K, time, null);
  spiderFromKeys(it, k0, G);
}
/** Its bones' matrices (and what rides its body) from its proxies as keyed. */
function spiderFromKeys(it, k0, G = it.group.matrixWorld) {
  const B = it.bones, fl = it.flat;
  localToFlat(it.R, fl);
  B.forEach((b, i) => {
    b.matrix.compose(fl[i + 1].position, fl[i + 1].quaternion, _ks[i]);
    b.matrixWorld.multiplyMatrices(G, b.matrix);
  });
  _kb.compose(fl[0].position, fl[0].quaternion, _kv.set(k0, k0, k0));
  _kd.copy(it.carapace.matrix).invert().premultiply(_kb);
  it.carapace.matrix.copy(_kb);
  it.abdomen.matrix.premultiply(_kd);
  for (const m of [it.cheli, it.fangs, it.eyes]) {
    for (let i = 0; i < m.count; i++) m.setMatrixAt(i, m.getMatrixAt(i, _m).premultiply(_kd));
    m.instanceMatrix.needsUpdate = true;
  }
}

class SpiderMesh {
  constructor(S, parent, shared) {
    this.S = S;
    this.group = new THREE.Group();
    this.group.name = 'giantSpider';
    parent.add(this.group);
    const sh = shared;
    this.shared = shared;
    const shells = (geo, mat) => {
      const g = geo.clone();
      g.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, k) => k / (SHELLS - 1)), 1));
      const m = new THREE.InstancedMesh(g, mat, SHELLS);
      for (let k = 0; k < SHELLS; k++) m.setMatrixAt(k, new THREE.Matrix4());
      m.castShadow = true;
      cullStatic(m, 0.08); // (the hair's shells stand off the chitin: 2 × the longest, render/culling.js)
      m.matrixAutoUpdate = false;
      return m;
    };
    this.carapace = shells(sh.carapaceG, sh.carapaceM);
    this.abdomen = shells(sh.abdomenG, sh.abdomenM);
    this.cheli = new THREE.InstancedMesh(sh.cheliG, sh.cheliM, 2);
    this.fangs = new THREE.InstancedMesh(sh.fangG, sh.fangM, 2);
    this.eyes = new THREE.InstancedMesh(sh.eyeG, sh.eyeM, sh.eyes.length);
    for (const m of [this.cheli, this.fangs, this.eyes]) {
      cullDynamic(m, { pad: 0.02 });
      m.matrixAutoUpdate = false;
      m.castShadow = m !== this.eyes;
    }
    this.cheli.geometry = sh.cheliG.clone();
    this.cheli.geometry.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(2), 1));
    // (its legs: a bone a segment, set from the sim's joints each frame; one skinned mesh, culled by its bones, padded by
    // a segment's length past its bone and the hair)
    this.bones = LEG_SLOTS.map((kind, i) => {
      const b = new THREE.Bone();
      b.name = `leg${i}`;
      b.matrixAutoUpdate = false;
      return b;
    });
    this.skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    this.legs = new THREE.SkinnedMesh(sh.legSkin[0], sh.legM);
    this.legs.bind(this.skeleton, new THREE.Matrix4());
    this.legs.castShadow = true;
    cullSkinned(this.legs, { pad: 0.7 * (S.k ?? 1) + 0.05 });
    this.group.add(this.carapace, this.abdomen, this.cheli, this.fangs, this.eyes, ...this.bones, this.legs);
    this.stats = { calls: 0, triangles: 0 };
    // (keyable, FEAT-208: its body and each segment a bone of a hierarchy, a leg's under the one before it, its first
    // under the body; its bones are matrices set from the sim's joints, so a clip plays on proxies of them: spiderKeys)
    this.flat = [new THREE.Object3D(), ...this.bones.map(() => new THREE.Object3D())];
    this.R = flatRig(SPIDER_KEYS, spiderKeyParent);
    this.F = { root: this.group, b: this.R.b, R: this.R, clipKey: 'species:giantSpider', species: 'giantSpider', phase: 0, gait: null, act: null };
    this.lod = -1;
  }

  setLod(l) {
    if (l === this.lod) return;
    this.lod = l;
    // (the legs: far off, their skin and spines only)
    this.legs.castShadow = l < 2;
    this.legs.geometry = this.shared.legSkin[l < 1 ? 0 : 1];
    this.eyes.visible = this.cheli.visible = this.fangs.visible = l < 2;
  }

  update(time, eye) {
    const S = this.S;
    const k = S.k;
    const d = Math.hypot(eye.x - S.p[0], eye.y - S.p[1], eye.z - S.p[2]);
    this.group.visible = d < 150;
    if (!this.group.visible) return;
    this.setLod(d < 22 * LIVE.creatureLod ? 0 : d < 60 * LIVE.creatureLod ? 1 : 2);
    // the carapace in its frame
    const M = frameMatrix(_m, S.s, S.u, S.f, S.p, k);
    this.carapace.matrix.copy(M);
    // the abdomen: on its pedicel behind, lifted a little, breathing; tipped down to spin when wrapping
    const breathe = 1 + 0.012 * Math.sin(time * 1.7);
    const tip = S.state === 'wrap' ? 0.55 : S.state === 'dead' ? -0.15 : 0.12 + 0.03 * Math.sin(time * 0.9);
    const ped = [S.p[0] - S.f[0] * SPIDER.carapace[0] * 0.5 * k + S.u[0] * 0.03 * k, S.p[1] - S.f[1] * SPIDER.carapace[0] * 0.5 * k + S.u[1] * 0.03 * k, S.p[2] - S.f[2] * SPIDER.carapace[0] * 0.5 * k + S.u[2] * 0.03 * k];
    const c = Math.cos(tip), s = Math.sin(tip);
    // (pitched about its side: its back up, its axis back)
    const ua = [S.u[0] * c + S.f[0] * s, S.u[1] * c + S.f[1] * s, S.u[2] * c + S.f[2] * s];
    const fa = [S.f[0] * c - S.u[0] * s, S.f[1] * c - S.u[1] * s, S.f[2] * c - S.u[2] * s];
    frameMatrix(this.abdomen.matrix, S.s, ua, fa, ped, k * breathe);
    // the chelicerae and fangs, the eyes: in the carapace's frame
    const local = (x, y, z) => [S.p[0] + (S.s[0] * x + S.u[0] * y + S.f[0] * z) * k, S.p[1] + (S.s[1] * x + S.u[1] * y + S.f[1] * z) * k, S.p[2] + (S.s[2] * x + S.u[2] * y + S.f[2] * z) * k];
    const open = S.fang;
    for (let i = 0; i < 2; i++) {
      const sg = i ? 1 : -1;
      const base = local(sg * 0.045, 0.0, SPIDER.carapace[0] * 0.44);
      // (the chelicera hangs down and forward from under the head; opened, it swings forward)
      const pitch = 1.0 - open * 0.55;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const fz = [S.f[0] * cp - S.u[0] * sp, S.f[1] * cp - S.u[1] * sp, S.f[2] * cp - S.u[2] * sp];
      const uy = [S.u[0] * cp + S.f[0] * sp, S.u[1] * cp + S.f[1] * sp, S.u[2] * cp + S.f[2] * sp];
      this.cheli.setMatrixAt(i, frameMatrix(_m, S.s, uy, fz, base, k));
      const ftip = [base[0] + fz[0] * 0.15 * k, base[1] + fz[1] * 0.15 * k, base[2] + fz[2] * 0.15 * k];
      // the fang: folded in across under the chelicera, swung out and forward to bite
      const fa2 = (open * 1.3 - 0.2) * sg;
      const ca = Math.cos(fa2), sa = Math.sin(fa2);
      const fx = [S.s[0] * ca + fz[0] * sa, S.s[1] * ca + fz[1] * sa, S.s[2] * ca + fz[2] * sa];
      const fzz = [fz[0] * ca - S.s[0] * sa, fz[1] * ca - S.s[1] * sa, fz[2] * ca - S.s[2] * sa];
      const fu = [-S.s[0] * sg * 0.2 + uy[0], -S.s[1] * sg * 0.2 + uy[1], -S.s[2] * sg * 0.2 + uy[2]];
      this.fangs.setMatrixAt(i, frameMatrix(_m, fx, fu, fzz, ftip, k * (1 + 0.3 * open)));
    }
    this.cheli.instanceMatrix.needsUpdate = this.fangs.instanceMatrix.needsUpdate = true;
    this.shared.eyes.forEach((E, i) => this.eyes.setMatrixAt(i, frameMatrix(_m, S.s, S.u, S.f, local(E[0], E[1], E[2]), E[3] * k)));
    this.eyes.instanceMatrix.needsUpdate = true;
    // the legs (and the palps): each segment's bone from its joint to the next (a leg not there: its bones nothing)
    const B = this.bones, G = this.group.matrixWorld;
    const seg = (i, a, b, out, kk) => (a && b ? segMatrix(B[i].matrix, a, b, out, kk) : B[i].matrix.makeScale(0, 0, 0), B[i].matrixWorld.multiplyMatrices(G, B[i].matrix));
    S.legs.forEach((L, j) => {
      const out = L.knee ? [L.coxa[0] - L.hip[0], L.coxa[1] - L.hip[1], L.coxa[2] - L.hip[2]] : null;
      seg(j * 4, L.knee && L.hip, L.coxa, out, k);
      seg(j * 4 + 1, L.knee && L.coxa, L.knee, out, k);
      seg(j * 4 + 2, L.knee, L.ankle, out, k);
      seg(j * 4 + 3, L.knee && L.ankle, L.foot, out, k);
    });
    for (let j = S.legs.length; j < 8; j++) for (let s = 0; s < 4; s++) seg(j * 4 + s, null);
    for (let j = 0; j < 2; j++) {
      const P = S.palps[j];
      const out = P?.base ? S.s.map((v) => v * P.side) : null;
      seg(32 + j * 2, P?.base, P?.mid, out, k * 0.75);
      seg(33 + j * 2, P?.base && P.mid, P?.tip, out, k * 1.1);
    }
    // (the matrices are the world's: the group is at the origin)
    spiderKeys(this, this.carapace.matrix, time);
    for (const m of [this.carapace, this.abdomen]) m.matrixWorldNeedsUpdate = true;
    let tris = 0, calls = 0;
    for (const m of this.group.children) {
      const n = m.isInstancedMesh ? m.count : m.isMesh ? 1 : 0;
      if (!m.visible || !n) continue;
      calls++;
      tris += ((m.geometry.index?.count ?? 0) / 3) * n;
    }
    this.stats.calls = calls;
    this.stats.triangles = tris;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.carapace.geometry.dispose();
    this.abdomen.geometry.dispose();
    this.cheli.geometry.dispose();
    this.skeleton.dispose();
  }
}

/* ─────────────────────────── the lair ─────────────────────────── */

class LairMesh {
  constructor(L, parent, shared) {
    this.L = L;
    this.group = new THREE.Group();
    this.group.name = 'spiderLair';
    parent.add(this.group);
    this.shared = shared;
    this.mat = silkMaterial();
    this.torn = -1;
    this.build();
    this.dew = new THREE.InstancedMesh(shared.dewG, shared.dewM, 700);
    cullDynamic(this.dew, { pad: WEB_SWAY });
    this.dew.count = 0;
    this.group.add(this.dew);
    this.dewOn = -1;
  }

  build() {
    const L = this.L;
    if (this.web) {
      this.group.remove(this.web);
      this.web.geometry.dispose();
    }
    const { segs } = lairWebSegments(L);
    this.segs = segs;
    this.web = new THREE.Mesh(ribbonGeometry(segs), this.mat);
    cullStatic(this.web, WEB_SWAY);
    this.web.renderOrder = 2;
    this.group.add(this.web);
    this.torn = L.torn ?? 0;
    this.dewOn = -1;
  }

  /** Dew on the spiral: a drop every few rungs (damp air), glinting. */
  setDew(on) {
    if (on === this.dewOn) return;
    this.dewOn = on;
    if (!on) {
      this.dew.count = 0;
      return;
    }
    const R = rng(this.L.seed + 5);
    let n = 0;
    for (const [a, b, , w] of this.segs) {
      if (w !== 0.8 || R() > 0.45 || n >= 700) continue;
      const t = R();
      const r = 0.0035 + R() * 0.004;
      _m.makeScale(r, r * 1.15, r);
      _m.setPosition(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - r * 0.4, a[2] + (b[2] - a[2]) * t);
      this.dew.setMatrixAt(n++, _m);
    }
    this.dew.count = n;
    this.dew.instanceMatrix.needsUpdate = true;
  }

  update(time, eye, env) {
    const L = this.L;
    const d = Math.hypot(eye.x - L.hub[0], eye.y - L.hub[1], eye.z - L.hub[2]);
    this.group.visible = d < WEB_FAR;
    if (!this.group.visible) return;
    if ((L.torn ?? 0) !== this.torn) this.build();
    const U = this.mat.uniforms;
    U.uTime.value = time;
    U.uShake.value = L.shake ?? 0;
    if (L.shakeAt) U.uShakeAt.value.set(...webPoint(L, L.shakeAt[0], L.shakeAt[1]));
    U.uN.value.set(L.n[0], L.n[1], L.n[2]);
    U.uWind.value = env.wind ?? 0.3;
    if (env.px) U.uPx.value = env.px;
    if (env.sun) U.uSun.value.copy(env.sun);
    if (env.sunColor) U.uSunC.value.copy(env.sunColor);
    if (env.amb) U.uAmb.value.copy(env.amb);
    U.uFade.value = 1 - sm(WEB_FAR * 0.6, WEB_FAR, d);
    this.setDew(d < 26 && (env.humidity ?? 0.5) > 0.75);
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.web?.geometry.dispose();
    this.mat.dispose();
  }
}

/* ─────────────────────────── the renderer ─────────────────────────── */

export class GiantSpiderRenderer {
  constructor(parent) {
    this.parent = parent;
    this.group = new THREE.Group();
    this.group.name = 'giantSpiders';
    parent.add(this.group);
    this.items = new Map();
    this.lairs = new Map();
    this.world = null;
    this.shared = null;
    this.stats = { spiders: 0, calls: 0, triangles: 0, ms: 0 };
  }

  /** The scene ready once its spiders' figure is in (render/sceneReady.js). */
  filesReady(world) {
    // (and one placed but not yet made: sim/giantSpider.js makes it at the first step: FEAT-223)
    const want = world?.giantSpiders?.length || world?.props?.some((pr) => pr.type === 'giantSpider' && !pr.spider);
    return !want || (partFigure(SPIDER_FIGURE), partFigureSettled(SPIDER_FIGURE));
  }

  /** Its shared geometries (its figure's) and materials; false while its figure is coming. */
  makeShared() {
    const fig = partFigure(SPIDER_FIGURE);
    if (!fig) return false;
    const segG = {};
    const segLite = {};
    for (const kind of SEG_KINDS) {
      segG[kind] = figGeometry(fig, kind);
      segLite[kind] = figGeometry(fig, fig.data.far[kind]);
    }
    const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x050403, roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, emissive: new THREE.Color(0.35, 0.16, 0.02), emissiveIntensity: 0 });
    this.shared = {
      carapaceG: figGeometry(fig, 'carapace'),
      abdomenG: figGeometry(fig, 'abdomen'),
      cheliG: figGeometry(fig, 'chelicera'),
      fangG: figGeometry(fig, 'fang'),
      eyeG: figGeometry(fig, 'eye'),
      eyes: fig.data.eyes,
      segG,
      segLite,
      // (its legs as one skinned geometry, near and far: a bone a segment)
      legSkin: [legSkinGeometry(segG), legSkinGeometry(segLite)],
      carapaceM: hairMaterial(0, 0.028, 420),
      abdomenM: hairMaterial(1, 0.034, 380),
      cheliM: hairMaterial(3, 0.0, 300),
      legM: hairMaterial(2, 0.016, 900),
      fangM: new THREE.MeshPhysicalMaterial({ color: 0x1a0705, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 }),
      eyeM,
      cocoonG: figGeometry(fig, 'cocoon'),
      cocoonM: cocoonMaterial(),
      dewG: new THREE.SphereGeometry(1, 8, 6),
      dewM: new THREE.MeshStandardMaterial({ color: 0xe4f0fa, roughness: 0.03, metalness: 0.3, transparent: true, opacity: 0.8, emissive: 0x30404c, emissiveIntensity: 0.5 }),
      threadM: silkMaterial(),
    };
    this.cocoons = new THREE.InstancedMesh(this.shared.cocoonG, this.shared.cocoonM, 48);
    this.cocoons.castShadow = true;
    cullDynamic(this.cocoons, { pad: 0.1 });
    this.cocoons.count = 0;
    this.threads = new THREE.Mesh(new THREE.BufferGeometry(), this.shared.threadM);
    cullDynamic(this.threads, { pad: WEB_SWAY });
    this.group.add(this.cocoons, this.threads);
    return true;
  }

  clear() {
    for (const it of this.items.values()) it.dispose();
    for (const it of this.lairs.values()) it.dispose();
    this.items.clear();
    this.lairs.clear();
  }

  /**
   * eye: the camera's position (the world's frame). env: { sun (a direction), sunColor, amb,
   * humidity, wind, px (a pixel's size at 1 m), night 0..1 }.
   */
  update(world, time, dt, eye, env = {}) {
    if (world !== this.world) {
      this.clear();
      this.world = world;
    }
    const list = world?.giantSpiders ?? [];
    if (!list.length && !this.items.size) return;
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    if (!this.shared && !this.makeShared()) return; // (its figure still coming: drawn once it is in)
    for (const [S, it] of this.items)
      if (!list.includes(S)) {
        it.dispose();
        this.items.delete(S);
      }
    const st = this.stats;
    st.spiders = list.length;
    st.calls = st.triangles = 0;
    // (its eyes shine a little in the dark: a light behind you catches them)
    this.shared.eyeM.emissiveIntensity = 0.25 * (env.night ?? 0);
    const threadSegs = [];
    const cocoons = [];
    for (const S of list) {
      let it = this.items.get(S);
      if (!it) this.items.set(S, (it = new SpiderMesh(S, this.group, this.shared)));
      it.update(time, eye);
      st.calls += it.stats.calls;
      st.triangles += it.stats.triangles;
      if (S.lair) {
        let lm = this.lairs.get(S.lair);
        if (!lm) this.lairs.set(S.lair, (lm = new LairMesh(S.lair, this.group, this.shared)));
        lm.update(time, eye, env);
        if (lm.group.visible) st.calls += 2;
        const L = S.lair;
        for (const C of L.cocoons) {
          const top = webPoint(L, C.u, C.v);
          const sw = 0.04 * Math.sin(time * 0.8 + C.phase) + (L.shake ?? 0) * 0.05 * Math.sin(time * 19 + C.phase);
          const hang = 0.12 + 0.05 * C.size;
          const p = [top[0] + L.n[0] * sw, top[1] - hang, top[2] + L.n[2] * sw];
          threadSegs.push([top, p, 0.3, 1.5]);
          cocoons.push({ p, size: C.size, kind: C.kind, yaw: C.phase, tilt: sw * 2, n: L.n });
        }
      }
      // the bundle it carries or wraps; its dragline; the line to what it drags
      const k = S.k;
      const spin = [S.p[0] - S.f[0] * (SPIDER.carapace[0] * 0.5 + SPIDER.abdomen[0] * 0.95) * k, S.p[1] - S.f[1] * (SPIDER.carapace[0] * 0.5 + SPIDER.abdomen[0] * 0.95) * k + S.u[1] * 0.1 * k, S.p[2] - S.f[2] * (SPIDER.carapace[0] * 0.5 + SPIDER.abdomen[0] * 0.95) * k];
      if (S.carry) {
        const C = S.carry;
        const w = C.wrap ?? 1;
        cocoons.push({ p: [C.p[0], C.p[1] + C.size * 0.5 * (S.mode === 'ground' ? 0.2 : 1), C.p[2]], size: C.size * (0.85 + 0.15 * w), kind: C.kind, yaw: C.spin ?? 0, tilt: S.mode === 'ground' ? Math.PI / 2 : 0, n: S.f, lying: S.mode === 'ground' });
        threadSegs.push([spin, C.p, 0.1, 1.6]);
      }
      if (S.thread) threadSegs.push([S.thread.a, spin, 0.2, 1.8]);
      for (const D of S.dropped ?? []) cocoons.push({ p: D.p, size: D.size, kind: D.kind, yaw: 0, tilt: Math.PI / 2, n: S.f, lying: true });
    }
    // the cocoons: lumpy spindles, upright hanging or lying
    let n = 0;
    for (const C of cocoons) {
      if (n >= 48) break;
      const long = C.size, wide = Math.max(0.12, C.kind === 'man' ? 0.42 : C.kind === 'deer' || C.kind === 'boar' ? 0.55 : C.size * 0.55);
      _s.set(wide, long, wide * 0.9);
      if (C.lying) _q.setFromEuler(new THREE.Euler(0, Math.atan2(C.n[0], C.n[2]), 0, 'YXZ')).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2));
      else _q.setFromEuler(new THREE.Euler(C.tilt, C.yaw, 0, 'YXZ'));
      _p.set(C.p[0], C.p[1] + (C.lying ? 0 : 0), C.p[2]);
      if (C.lying) _p.addScaledVector(new THREE.Vector3(C.n[0], 0, C.n[2]).normalize(), -long * 0.5);
      _m.compose(_p, _q, _s);
      this.cocoons.setMatrixAt(n++, _m);
    }
    this.cocoons.count = n;
    this.cocoons.instanceMatrix.needsUpdate = true;
    // the threads (rebuilt each frame: a few segments)
    this.threads.geometry.dispose();
    this.threads.geometry = threadSegs.length ? ribbonGeometry(threadSegs) : new THREE.BufferGeometry();
    const TU = this.shared.threadM.uniforms;
    TU.uTime.value = time;
    if (env.px) TU.uPx.value = env.px;
    if (env.sun) TU.uSun.value.copy(env.sun);
    if (env.sunColor) TU.uSunC.value.copy(env.sunColor);
    if (env.amb) TU.uAmb.value.copy(env.amb);
    TU.uW.value = 0.004;
    TU.uWind.value = 0;
    st.calls += 2;
    st.ms = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
    void dt;
  }

  dispose() {
    this.clear();
    this.parent.remove(this.group);
  }
}

/**
 * The giant spider alone, for the Rig's stand-in (FEAT-208, PLAN3 HM; rig/creatureStandIns.js): a world of it alone
 * (the simulation's own spider, its legs stepping by its gait), drawn by this renderer, kept at the stage's origin
 * (its group moved under it). Its act: 'stand' (its goal where it is), 'walk' and 'rush' (a goal ahead, round it in a
 * ring), 'stalk', 'wrap', 'dead' (its state so); a clip saved for the act over its pose (spiderKeys). The keys being
 * edited: its proxies as the pose left them, then keyed (applyPose) and its bones from them (keyed()).
 * → { F, root, tall, pose(anim, t, dt), keyed() }
 */
export async function spiderStandIn() {
  const { partFiguresReady } = await import('./partFigures.js');
  await partFiguresReady([SPIDER_FIGURE]);
  const { createSimulation } = await import('../sim/createSimulation.js');
  const sim = createSimulation({
    world: { size: [40, 12, 40], h: 0.25, ground: 'grass' },
    weather: { windSpeed: 0 },
    noFire: true,
    objects: [{ type: 'giantSpider', params: { cocoons: 0, lair: false, state: 'ground', seed: 3 }, x: 10, z: 10, y: 'auto' }],
  });
  const root = new THREE.Group();
  const R = new GiantSpiderRenderer(root);
  // (its spider spawned on the world's first step)
  for (let i = 0; i < 3 && !sim.world.giantSpiders?.length; i++) sim.step(sim.dt);
  const S = sim.world.giantSpiders?.[0];
  if (!S) throw new Error('The giant spider could not be made');
  const eye = new THREE.Vector3();
  const draw = (t, dt) => {
    R.group.position.set(-S.p[0], -S.groundY + 0.02, -S.p[2]);
    R.group.updateMatrixWorld(true);
    eye.set(S.p[0], S.p[1] + 2, S.p[2] + 4);
    R.update(sim.world, t, dt, eye);
  };
  draw(0, 0);
  const it = R.items.get(S);
  if (!it) throw new Error('The giant spider could not be built');
  it.keying = true;
  const F = it.F;
  // (its proxies as a hierarchy under its root here, so 🦴 Keys can show and drag them)
  for (const { o, p } of it.R.list) (p < 0 ? R.group : it.R.list.find((q) => q.i === p).o).add(o);
  let ring = 0;
  return {
    F,
    root,
    tall: SPIDER.stance * S.k * 2,
    pose(anim, t, dt) {
      it.act = anim;
      const moving = anim === 'walk' || anim === 'rush';
      if (moving && (!S.goal || Math.hypot(S.goal[0] - S.p[0], S.goal[2] - S.p[2]) < 1.5)) S.goal = [20 + 7 * Math.cos((ring += 1.3)), S.p[1], 20 + 7 * Math.sin(ring)];
      if (!moving) S.goal = [S.p[0], S.p[1], S.p[2]];
      if (anim === 'dead' || anim === 'wrap' || anim === 'rush' || anim === 'stalk') S.state = anim;
      else if (S.state !== 'home') S.state = 'home';
      if (dt > 0) sim.step(Math.min(dt, sim.dt));
      draw(t, dt || 0);
    },
    keyed: () => spiderFromKeys(it, S.k),
  };
}
