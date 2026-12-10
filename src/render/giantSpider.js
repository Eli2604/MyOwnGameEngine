import { LIVE } from './quality.js';
import * as THREE from 'three';
import { SPIDER, webPoint, inWeb } from '../sim/giantSpider.js';
import { lcg } from '../sim/rng.js';
import { patchShader } from './shaderPatch.js';
import { cullStatic, cullDynamic } from './culling.js';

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
 *  - Its legs: each a chain of rigid segments (exoskeleton: no skinning), one InstancedMesh per
 *    kind of segment (coxa, femur, patella-tibia, metatarsus-tarsus: 8 legs, the palps two more
 *    of the last two), each placed from the joint positions the simulation solves (its frame from
 *    the joint to the next, its side out from the body); each segment's sclerites swelling between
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

/* ─────────────────────────── geometry ─────────────────────────── */

/** A closed lofted surface: f(u 0..1 along z, a round) → [x, y, z]; nU rings of nA. */
function loft(nU, nA, f) {
  const pos = [], idx = [], uv = [];
  for (let i = 0; i <= nU; i++)
    for (let j = 0; j <= nA; j++) {
      const p = f(i / nU, (j / nA) * TAU);
      pos.push(p[0], p[1], p[2]);
      uv.push(j / nA, i / nU);
    }
  const row = nA + 1;
  for (let i = 0; i < nU; i++)
    for (let j = 0; j < nA; j++) {
      const a = i * row + j, b = a + 1, c = a + row, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** The carapace (frame: x its side, y up, z forward; metres for a 3.4 m spider). */
function carapaceGeometry(n = 1) {
  const [L, W, H] = SPIDER.carapace;
  return loft(Math.round(26 * n), Math.round(40 * n), (u, a) => {
    const z = (u - 0.5) * L * 1.02;
    const t = u;
    // (an egg in plan: wider behind the middle, the head narrower and raised in front)
    let r = Math.sin(Math.PI * Math.min(1, Math.max(0, 0.02 + 0.96 * t))) ** 0.55;
    r *= 1 - 0.22 * sm(0.55, 1, t);
    const c = Math.cos(a), s = Math.sin(a);
    const up = c > 0;
    // (the dome: low over the thorax, the head raised; the fovea a groove behind the middle)
    let h = H * (0.62 + 0.38 * sm(0.45, 0.85, t)) * (up ? 1 : 0.55);
    const fov = Math.exp(-(((t - 0.38) / 0.06) ** 2 + (s / 0.18) ** 2));
    h *= 1 - 0.18 * fov * (up ? 1 : 0);
    // (the striations: shallow grooves from the fovea out to the rim)
    const ang = Math.atan2(s * W, (t - 0.38) * L);
    h *= 1 - (up ? 0.035 * Math.max(0, Math.cos(ang * 9)) * sm(0.1, 0.4, Math.abs(s)) * (1 - sm(0.6, 0.9, t)) : 0);
    return [s * r * W * 0.5, Math.abs(c) ** 0.8 * Math.sign(c) * r * h, z];
  });
}

/** The abdomen (frame: its pedicel at the origin, z back along it (negative), y up). */
function abdomenGeometry(n = 1) {
  const [L, W, H] = SPIDER.abdomen;
  return loft(Math.round(32 * n), Math.round(40 * n), (u, a) => {
    const t = u; // 0 the pedicel, 1 the spinnerets
    let r = Math.sin(Math.PI * Math.min(1, 0.015 + t * 0.985)) ** 0.62;
    r *= 1 + 0.12 * Math.exp(-(((t - 0.55) / 0.25) ** 2));
    const c = Math.cos(a), s = Math.sin(a);
    // (the spinnerets: a small cone at the tip, underneath)
    const sp = Math.exp(-(((t - 0.96) / 0.035) ** 2)) * Math.max(0, -c) ** 3;
    return [s * r * W * 0.5, c * r * H * 0.5 * (c > 0 ? 1.05 : 0.9) - sp * 0.03, -t * L - sp * 0.05];
  });
}

/** A chelicera: a hairy bulge under the front of the head (frame as the carapace's: one side). */
function cheliceraGeometry() {
  return loft(12, 16, (u, a) => {
    const r = Math.sin(Math.PI * Math.min(1, 0.03 + u * 0.97)) ** 0.7 * (0.07 - 0.02 * u);
    return [Math.sin(a) * r, Math.cos(a) * r * 1.1, u * 0.17];
  });
}

/** A fang: a curved, tapering horn along +y then hooking in (unit: 0.12 m). */
function fangGeometry() {
  return loft(14, 10, (u, a) => {
    const r = 0.018 * (1 - u) ** 0.9 + 0.0008;
    const bend = u * u * 0.06;
    return [Math.sin(a) * r, -u * 0.12, Math.cos(a) * r + bend];
  });
}

/**
 * A leg segment: a tube from y 0 to 1 (its length scaled by the instance), radius r(v) (m, for a
 * 3.4 m spider). Its profile (SEGS): the hard sclerites swelling between the joints, pinched at
 * each joint (its ends and the joints inside it: the patella's knuckle at the head of the
 * tibia, the tarsus below the metatarsus), the soft pale membrane there; an oval section (deeper
 * than wide). Bristling: macrosetae (stiff dark spines in rows on its underside and sides,
 * leaning to the tip) and a pelt of fine setae (thin slivers lying along it, their tips paler),
 * baked into the segment; LEG_SHELLS shells of hair over the skin; a tuft (the scopula) and the
 * claws at the foot. aV: how far along it a vertex is; aJ: how near a joint (the pale band);
 * aShell: 0 the skin .. 1 the outer shell, -1 a spine, -1 .. -2 a seta from its root to its tip.
 */
function segmentGeometry(spec, seed, lite = false) {
  const { r0, r1, spines, setae, joints = [], tuft = false, claws = false } = spec;
  // (lite: far off, the skin and its spines only: no shells, no pelt, fewer rings)
  const nU = lite ? 12 : 22, nA = lite ? 9 : 14, shells = lite ? 0 : LEG_SHELLS;
  const pos = [], nor = [], vv = [], jj = [], sh = [], idx = [];
  const ends = [0, ...joints, 1];
  const jointK = (v) => {
    let k = 0;
    for (const e of ends) k = Math.max(k, Math.exp(-(((v - e) / 0.022) ** 2)));
    return k;
  };
  const rad = (v) => {
    let r = r0 + (r1 - r0) * v;
    // each sclerite between two joints: swelling in its middle, pinched at its ends
    for (let i = 0; i + 1 < ends.length; i++) {
      const a = ends[i], b = ends[i + 1];
      if (v < a || v > b) continue;
      const t = (v - a) / (b - a);
      r *= 0.86 + 0.2 * Math.sin(Math.PI * Math.min(1, Math.max(0, t))) ** 0.6 + 0.07 * Math.exp(-(((t - 0.12) / 0.1) ** 2));
    }
    r *= 1 - 0.18 * jointK(v);
    if (tuft) r *= 1 + 0.3 * sm(0.86, 1, v) - 0.25 * sm(0.985, 1, v);
    return r;
  };
  const oval = (a) => 1 + 0.1 * Math.cos(2 * a); // (deeper than wide: x is its side)
  for (let s = 0; s <= shells; s++) {
    const base = pos.length / 3;
    for (let i = 0; i <= nU; i++) {
      const v = i / nU;
      const r = rad(v);
      for (let j = 0; j <= nA; j++) {
        const a = (j / nA) * TAU;
        const o = oval(a + Math.PI / 2);
        pos.push(Math.cos(a) * r * o, v, Math.sin(a) * r * o);
        nor.push(Math.cos(a), 0, Math.sin(a));
        vv.push(v);
        jj.push(jointK(v));
        sh.push(shells ? s / shells : 0);
      }
    }
    for (let i = 0; i < nU; i++)
      for (let j = 0; j < nA; j++) {
        const a = base + i * (nA + 1) + j, b = a + 1, c = a + nA + 1, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
  }
  // (the caps)
  for (const [v, sg] of [[0, -1], [1, 1]]) {
    const c = pos.length / 3;
    // (domed a little: the joint's knuckle, not a flat disc)
    pos.push(0, v + sg * 0.025, 0);
    nor.push(0, sg, 0);
    vv.push(v);
    jj.push(0.35);
    sh.push(0);
    const ring = v === 0 ? 0 : nU * (nA + 1);
    for (let j = 0; j < nA; j++) idx.push(c, ring + (sg > 0 ? j : j + 1), ring + (sg > 0 ? j + 1 : j));
  }
  const R = rng(seed);
  /** A sliver out of the skin at (v, a): its tip `L` m out and `up` (a fraction of the segment) on; `w` m wide at its root; aShell root..tip. */
  const sliver = (v, a, L, lean, up, w, s0, s1) => {
    const r = rad(v) * oval(a + Math.PI / 2);
    const out = [Math.cos(a), 0, Math.sin(a)];
    const root = [out[0] * r * 0.96, v, out[2] * r * 0.96];
    const tip = [root[0] + out[0] * L * lean, v + up, root[2] + out[2] * L * lean];
    const side = [-out[2], 0, out[0]];
    const b0 = pos.length / 3;
    for (const q of [[side[0] * w, 0, side[2] * w], [-side[0] * w, 0, -side[2] * w]]) {
      pos.push(root[0] + q[0], root[1] + q[1], root[2] + q[2]);
      nor.push(out[0], 0.3, out[2]);
      vv.push(v);
      jj.push(0);
      sh.push(s0);
    }
    pos.push(...tip);
    nor.push(out[0], 0.6, out[2]);
    vv.push(v);
    jj.push(0);
    sh.push(s1);
    // (both faces: a sliver has no back)
    idx.push(b0, b0 + 1, b0 + 2, b0 + 1, b0, b0 + 2);
  };
  // the macrosetae: stiff spines in rows (the underside, the two sides), leaning hard to the tip
  const rows = [Math.PI, Math.PI * 0.7, Math.PI * 1.3, Math.PI * 0.35, Math.PI * 1.65];
  for (let k = 0; k < spines; k++) {
    const v = 0.06 + ((k + R() * 0.5) / spines) * 0.88;
    if (jointK(v) > 0.3) continue;
    const a = rows[k % rows.length] + (R() - 0.5) * 0.25;
    const L = 0.05 + R() * 0.06;
    sliver(v, a, L, 0.55, (0.6 + R() * 0.3) * L / 0.9, 0.004, -1, -1);
  }
  // the fine setae: a pelt of thin hairs lying along it, all round
  for (let k = 0; k < (lite ? 0 : setae); k++) {
    const v = 0.02 + R() * 0.96, a = R() * TAU;
    const L = 0.03 + R() * 0.045;
    sliver(v, a, L, 0.4 + R() * 0.4, (0.5 + R() * 0.6) * L / 0.9, 0.0026, -1, -2);
  }
  // the claws: two curved hooks at the foot (and the scopula's tuft round them, as setae)
  if (claws)
    for (const sg of [-1, 1]) {
      const b0 = pos.length / 3;
      const pts = [[0, 1], [0.012, 1.025], [0.02, 1.045], [0.01, 1.06]];
      for (const [x, y] of pts) {
        for (const w of [-0.003, 0.003]) {
          pos.push(sg * 0.012 + w, y, x - 0.01);
          nor.push(0, 0, 1);
          vv.push(1);
          jj.push(0);
          sh.push(-1);
        }
      }
      for (let i = 0; i < pts.length - 1; i++) {
        const a = b0 + i * 2;
        idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2, a + 1, a, a + 2, a + 3, a + 1, a + 2);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aV', new THREE.Float32BufferAttribute(vv, 1));
  g.setAttribute('aJ', new THREE.Float32BufferAttribute(jj, 1));
  g.setAttribute('aShell', new THREE.Float32BufferAttribute(sh, 1));
  g.setIndex(idx);
  return g;
}

/**
 * The parts' segments (m for a 3.4 m spider): their radius at the top and the foot, their spines
 * and setae, the joints inside them (fractions along: the trochanter on the coxa; the patella's
 * knuckle on the tibia; the tarsus on the metatarsus), the scopula and the claws.
 */
export const SEGS = {
  coxa: { r0: 0.064, r1: 0.054, spines: 4, setae: 140, joints: [0.62] },
  femur: { r0: 0.056, r1: 0.044, spines: 26, setae: 520, joints: [] },
  tibia: { r0: 0.046, r1: 0.035, spines: 22, setae: 460, joints: [0.24] },
  meta: { r0: 0.032, r1: 0.016, spines: 16, setae: 380, joints: [0.74], tuft: true, claws: true },
};

/** A cocoon: a lumpy spindle (unit: 1 long along y, from its top 0 down to -1; 0.5 across). */
function cocoonGeometry() {
  return loft(24, 18, (u, a) => {
    const r = 0.5 * Math.sin(Math.PI * Math.min(1, 0.02 + u * 0.96)) ** 0.75 * (1 + 0.08 * Math.sin(u * 23 + a * 3) * Math.sin(a * 5 + u * 7) + 0.06 * Math.sin(u * 9 + 1.3));
    return [Math.cos(a) * r, -u, Math.sin(a) * r];
  });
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

/** The eyes on the ocular mound (carapace frame, for a 3.4 m spider): [x, y, z, r]. */
const EYES = [
  [0.034, 0.104, 0.19, 0.03], [-0.034, 0.104, 0.19, 0.03], // the anterior medians: big, forward
  [0.075, 0.09, 0.175, 0.018], [-0.075, 0.09, 0.175, 0.018], // the anterior laterals
  [0.03, 0.118, 0.155, 0.017], [-0.03, 0.118, 0.155, 0.017], // the posterior medians
  [0.085, 0.104, 0.145, 0.016], [-0.085, 0.104, 0.145, 0.016], // the posterior laterals
];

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
    this.eyes = new THREE.InstancedMesh(sh.eyeG, sh.eyeM, EYES.length);
    for (const m of [this.cheli, this.fangs, this.eyes]) {
      cullDynamic(m, { pad: 0.02 });
      m.matrixAutoUpdate = false;
      m.castShadow = m !== this.eyes;
    }
    this.cheli.geometry = sh.cheliG.clone();
    this.cheli.geometry.setAttribute('aShell', new THREE.InstancedBufferAttribute(new Float32Array(2), 1));
    this.legs = {};
    for (const kind of Object.keys(SEGS)) {
      const m = new THREE.InstancedMesh(sh.segG[kind], sh.legM, 10);
      cullDynamic(m, { pad: 0.05 }); // (its segments placed every frame; the hairs' shells)
      m.castShadow = true;
      m.matrixAutoUpdate = false;
      this.legs[kind] = m;
    }
    this.group.add(this.carapace, this.abdomen, this.cheli, this.fangs, this.eyes, ...Object.values(this.legs));
    this.stats = { calls: 0, triangles: 0 };
    this.lod = -1;
  }

  setLod(l) {
    if (l === this.lod) return;
    this.lod = l;
    // (the legs: far off, their skin and spines only)
    for (const [kind, m] of Object.entries(this.legs)) {
      m.castShadow = l < 2;
      m.geometry = l < 1 ? this.shared.segG[kind] : this.shared.segLite[kind];
    }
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
    EYES.forEach((E, i) => this.eyes.setMatrixAt(i, frameMatrix(_m, S.s, S.u, S.f, local(E[0], E[1], E[2]), E[3] * k)));
    this.eyes.instanceMatrix.needsUpdate = true;
    // the legs (and the palps on the last two kinds)
    const n = { coxa: 0, femur: 0, tibia: 0, meta: 0 };
    for (const L of S.legs) {
      if (!L.knee) continue;
      const out = [L.coxa[0] - L.hip[0], L.coxa[1] - L.hip[1], L.coxa[2] - L.hip[2]];
      this.legs.coxa.setMatrixAt(n.coxa++, segMatrix(_m, L.hip, L.coxa, out, k));
      this.legs.femur.setMatrixAt(n.femur++, segMatrix(_m, L.coxa, L.knee, out, k));
      this.legs.tibia.setMatrixAt(n.tibia++, segMatrix(_m, L.knee, L.ankle, out, k));
      this.legs.meta.setMatrixAt(n.meta++, segMatrix(_m, L.ankle, L.foot, out, k));
    }
    for (const P of S.palps) {
      if (!P.base) continue;
      const out = S.s.map((v) => v * P.side);
      this.legs.tibia.setMatrixAt(n.tibia++, segMatrix(_m, P.base, P.mid, out, k * 0.75));
      this.legs.meta.setMatrixAt(n.meta++, segMatrix(_m, P.mid, P.tip, out, k * 1.1));
    }
    for (const [kind, m] of Object.entries(this.legs)) {
      m.count = n[kind];
      m.instanceMatrix.needsUpdate = true;
    }
    // (the matrices are the world's: the group is at the origin)
    for (const m of [this.carapace, this.abdomen]) m.matrixWorldNeedsUpdate = true;
    let tris = 0, calls = 0;
    for (const m of this.group.children) {
      if (!m.visible || !m.count) continue;
      calls++;
      tris += ((m.geometry.index?.count ?? 0) / 3) * m.count;
    }
    this.stats.calls = calls;
    this.stats.triangles = tris;
  }

  dispose() {
    this.group.parent?.remove(this.group);
    this.carapace.geometry.dispose();
    this.abdomen.geometry.dispose();
    this.cheli.geometry.dispose();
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

  makeShared() {
    const segG = {};
    const segLite = {};
    Object.entries(SEGS).forEach(([kind, spec], i) => {
      segG[kind] = segmentGeometry(spec, 11 + i * 7);
      segLite[kind] = segmentGeometry(spec, 11 + i * 7, true);
    });
    const eyeM = new THREE.MeshPhysicalMaterial({ color: 0x050403, roughness: 0.04, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02, emissive: new THREE.Color(0.35, 0.16, 0.02), emissiveIntensity: 0 });
    this.shared = {
      carapaceG: carapaceGeometry(),
      abdomenG: abdomenGeometry(),
      cheliG: cheliceraGeometry(),
      fangG: fangGeometry(),
      eyeG: new THREE.SphereGeometry(1, 16, 12),
      segG,
      segLite,
      carapaceM: hairMaterial(0, 0.028, 420),
      abdomenM: hairMaterial(1, 0.034, 380),
      cheliM: hairMaterial(3, 0.0, 300),
      legM: hairMaterial(2, 0.016, 900),
      fangM: new THREE.MeshPhysicalMaterial({ color: 0x1a0705, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 }),
      eyeM,
      cocoonG: cocoonGeometry(),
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
    if (!this.shared) this.makeShared();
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
